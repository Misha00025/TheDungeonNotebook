# Implementation Plan: Campaign Quests and Promises — Backend

**Status:** Approved · **Date:** 2026-12-18 · [Approved specification](spec.md) · [Web plan](plan-web.md)

## Scope and shared decisions

Campaign Service owns the journal, participation, status definitions and deadlines.
Each iteration delivers usable operations through API Gateway without requiring Web.
Paths below are relative to `apps/backend/campaign-service`.

Treat a quest and a promise as two kinds of one journal record. Both have the same
identity, two parties, permissions and lifecycle. The author supplies the kind at
creation. The first and second parties mean requester and performer for a quest,
giver and recipient for a promise. Do not infer the kind from the caller or create a
second record when someone accepts a request.

Use the [shared journal HTTP contract](web-api-contract.md). B1 delivers records
and participant changes, B2 adds statuses and B3 adds deadlines, due summaries
and calendar conflict responses. Keep `status` and `deadline` null until their
respective operations are available. Do not duplicate the calendar contract or
change its response shapes.

## B1 — Record, share and close an undated agreement

**Consumer:** GM and player API clients. **Requires:** existing campaign membership and
[character assignments](../../apps/backend/campaign-service/docs/characters.md).
**Covers:** QP-01–08, 11, 16–22 and 25 as applicable to undated records. No calendar
or status list is required.

### Data and operations

1. Add a journal domain and application service under `Source/` and an EF store in
   `Source/Persistence/`. Map a campaign-owned record table and an ordered participant
   table in `CampaignDbContext.cs`, with migration and snapshot. Store author identity
   from the verified subject, kind, title, act, closure and revision. Each participant
   belongs to a side and holds either a same-campaign character link or a text name.
   Keep both sides nonempty. Resolve linked names from character metadata.
2. Deliver creation, listing by kind and closure, detail, editing, closing, reopening
   and deletion. New records are open. Apply changes to both parties and the record
   atomically against the expected revision. A stale change cannot replace newer links.
   Deleting a record removes its participation rows, not its characters. Remove owned
   journal data on campaign deletion. Do not create rows for existing campaigns.
3. Integrate with `Source/Persistence/EfResourceStore.cs` in the existing
   `DeleteCharacterAsync` transaction. While the character is locked, capture its last
   name, replace links on both sides with that text and advance affected record revisions
   before removing character metadata. Preserve `Source/Sheets/CharacterDeletionService.cs`
   cleanup and unknown-outcome behavior. Do not claim SQL rollback restores external content.

### Access and safe edits

Use campaign access and the existing `SheetService.EnsureCharacterAccessAsync` rules.
Distinguish campaign-wide GM requests from requests made for one character. A scoped
read always requires that specific character's participation, even if the caller has
other assignments. Never widen a missing or invalid player context to campaign scope.

| Context | Read | Write |
|---|---|---|
| Campaign administrator managing the journal | All campaign records | All record operations |
| Player with a writable character | Only records linking that character | Create with that character linked; change or delete only as author while participating |
| Player with a read-only character | Only records linking that character | None, even as author |
| No assignment or no participation | No record data | None |

Use the same visibility predicate for lists, direct reads and later deadline queries.
Check the saved participation and current assignment before authorizing an edit, not
the replacement parties in the request. Recheck new links against the caller's
readable characters. Reject out-of-campaign and inaccessible targets without disclosing
whether a hidden character exists. If an edit removes access, do not return formerly
visible record content to the caller.

Return an inaccessible participant in precisely the same shape as a typed name.
Never serialize a hidden character ID or a link flag. Do not accept a replacement
of the entire participant list reconstructed from this lossy view. Apply explicit
participant changes by side and original position within the expected revision.
An untouched position keeps its stored value, even when two names are identical.
The GM can replace one text entry with an authorized link. No name matching.

**Final acceptance criterion:** Iva creates an undated quest with Ren as text. Ren has no access.
The GM links Ren and Ren can read it. Iva still receives only the name; an unrelated
description edit preserves the link. Inspecting another character on the same account
does not reveal Iva's private promise. Closing, reopening and deleting work without
status definitions. Deleting a linked character preserves the name and the record.

## B2 — Manage campaign statuses independently of closure

**Consumer:** GM managing labels and eligible authors tracking progress.
**Requires:** B1 only. **Covers:** QP-03–04, 07, 09, 11, 20 and 23.

- Add a campaign-owned status table and nullable same-campaign reference on records
  through the EF model, migration and snapshot. Existing records remain unlabelled.
  Supply the current label on reads instead of storing copies on each record.
- Expose one readable status list for both kinds. Only campaign administrators create,
  rename and delete definitions. Use B1 permissions for setting or clearing the status
  of an existing record. Reject unknown or cross-campaign references. Keep creation
  open and unlabelled; no status transition changes closure or vice versa.
- On deletion clear all assignments and update affected record revisions in the same
  transaction as removing the definition. Prevent concurrent edits from restoring
  a removed status. A label change must be visible on subsequent journal reads.

**Final acceptance criterion:** Assign one label to a quest and a promise. Close one and rename the
label. Both display the new name. Removing the definition clears both labels without
changing either closure state. An ordinary author cannot manage definitions.

## B3 — Schedule deadlines and protect them across calendar changes

**Consumer:** Journal and calendar clients. **Requires:** B1–B2 and
[calendar B1](../006-campaign-calendar/plan-backend.md#b1--configure-inspect-correct-and-remove-a-calendar).
Calendar shifts are not a prerequisite. **Covers:** QP-05–07, 10–15, 20 and 24–25.

1. Add optional live numeric date coordinates or historical date text to the record,
   never both. Keep undated CRUD independent of calendar configuration. On creation
   or explicit date change, validate against the saved calendar using its existing
   domain rules. Unrelated edits preserve the deadline. Assigning a new live date
   replaces historical text. Moving today never changes a record or computes lateness.
2. Add a month-scoped read on the journal collection for due titles, record identity,
   date and closure. Apply B1 visibility before returning results. Include closed
   records; exclude historical and undated records. Use the calendar revision to
   distinguish the month being displayed from one computed under different rules.
   Return no hidden counts, participant data or placeholders.
3. Coordinate calendar rule replacement and removal **outside the calendar domain**.
   At the campaign application boundary, route the existing public PUT and DELETE
   through journal-owned coordination in the same service. Invoke the existing
   calendar operations once. No calendar dependency on journal types, storage or
   policies, no parallel public write path, and no Web-only preflight.
4. For deadline writes and calendar mutations lock the same campaign calendar state
   before affected records in one SQL transaction. Recheck expected revisions.
   For rule replacement validate the proposed calendar and then every live deadline,
   including closed records. Preserve numeric coordinates. If any fail, return a
   journal-defined conflict identifying blocking records, titles and dates to the
   authorized GM. Commit neither rules nor record changes on failure.
5. On removal render the old dates with the old month names before removing the
   calendar. Convert live dates to text, advance affected revisions and remove the
   calendar atomically. Preserve previous historical text and all other record fields.
   Never relink on calendar recreation. Deliver these protections with the first
   writable deadline, not in a follow-up release.

**Final acceptance criterion:** A closed record due on day 30 blocks a direct API edit shortening
the month to 28 even when today and the anchor remain valid. After correcting that
deadline, the edit succeeds. Removal leaves readable historical dates, no due results
and no automatic restoration. Changing character context cannot reveal hidden titles.

## Constitution check and verification

- **Boundaries:** register HTTP actions in `Source/Http/` and services in
  `Source/CampaignApplication.cs`. In each iteration expose the matching methods in
  `../api-gateway/configs/routes.yaml`. Preserve the verified subject, queries,
  bodies, status, Location and ProblemDetails. Follow the [Gateway rules](../../apps/backend/campaign-service/docs/gateway.md).
  Preserve existing character and calendar routes. Document B3's additional conflict
  in the journal contract. No separate storage service or authorization system.
- **Recovery:** use existing revision and publication conventions. A rejected write
  leaves saved state intact. Distinguish an uncertain outcome from rejection; do not
  blindly replay creation, replacement or deletion. Reread authoritative state where
  possible. Return no private data in an error to an unauthorized caller.
- **Each iteration:** before test work run `dotnet build CampaignService.csproj` in
  the service and `make build-api-gateway` at repository root. After the production gate, recheck existing
  coverage and limit new unit work to the uncovered main result: B1 preserving the
  GM-linked participant on an author edit, B2 clearing a shared status without
  changing closure, B3 rejecting a rules edit that invalidates a live deadline.
  Use the real domain rules and run only the selected case with
  `dotnet test CampaignService.sln --filter FullyQualifiedName~<selected-test>`.
- **Finish each iteration:** document verified behavior in the service API docs,
  `docs/gateway.md` and `../api-gateway/README.md`. Run `dotnet build CampaignService.sln`
  in the service and `make build-api-gateway` at repository root. Record actual
  results separately from unverified behavior.
- **User acceptance:** assess the criteria only after both features' Backend and
  Web stages and their required technical checks are complete.

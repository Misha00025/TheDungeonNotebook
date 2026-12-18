# Tasks: Campaign Quests and Promises — Backend

**Status:** Approved · **Date:** 2026-12-18

**Inputs:** [Specification](spec.md) · [Backend plan](plan-backend.md) · [HTTP contract](web-api-contract.md)

Paths are relative to `apps/backend/campaign-service`. Public operations below use
`/api/campaigns/{campaignId}/chronology`. Each iteration delivers a working API
through Gateway without requiring Web.

## B1 — Record, share and close an undated agreement

**Requires:** existing campaign and character access only. **Outcome:** The GM and
players can maintain a private journal without a calendar or status definitions.
**Scope:** QP-01–08, 11, 16–22 and 25 for undated records.

### Production

- [ ] **B001 — Store both kinds of record.** In `Source/Journal/` and
  `Source/Persistence/CampaignDbContext.cs`, define one record with kind, verified
  author, title, description, closure and revision. Map ordered participants by
  side to their own table, with a character link or a text name. Add the EF
  migration and snapshot in `Source/Persistence/Migrations/`. Remove owned data
  on campaign deletion; leave existing campaigns empty.
- [ ] **B002 — Scope reads and writes.** In the journal service and EF store,
  reuse campaign access and `Source/Sheets/SheetService.cs` character checks.
  Distinguish unscoped GM access from a single `characterId`. Apply saved
  participation before filtering, returning details or checking revisions.
  Compute `canManage` from live permissions and authorship. Never combine
  assignments or expose a hidden record through errors or totals.
- [ ] **B003 — Project and change parties safely.** Implement the
  [participant contract](web-api-contract.md#participant-visibility-and-changes).
  Return inaccessible links as names only. Check new links for same-campaign
  read access. Apply explicit changes at original positions against the expected
  revision. Preserve untouched links, including duplicate names. Require two
  nonempty sides and a real link to the writable character on scoped creation.
- [ ] **B004 — Deliver the record lifecycle.** Implement list filters, detail,
  creation, partial changes, close, reopen and deletion in `Source/Journal/`.
  Create open records with null status and deadline. Keep author and kind fixed.
  Commit record and party changes together. Return no record body when an edit
  removes the scoped character's last link. Delete only the record and its parties.
- [ ] **B005 — Preserve names on character deletion.** Inside the existing
  `Source/Persistence/EfResourceStore.cs` character deletion transaction, use the
  locked character's last name to replace all affected links and advance record
  revisions before deleting metadata. Preserve the existing cleanup and unknown
  outcome behavior in `Source/Sheets/CharacterDeletionService.cs`.
- [ ] **B006 — Publish records through Gateway.** Register dependencies in
  `Source/CampaignApplication.cs`. In `Source/Http/` and
  `../api-gateway/configs/routes.yaml`, expose GET/POST `/records` and
  GET/PATCH/DELETE `/records/{recordId}`. Match the contract's query parameters,
  scoped `Location`, success bodies, bodyless responses and errors. Forward only
  the verified subject. Do not expose unfinished status or deadline operations.

### Verification and handoff

- [ ] **B007 — Pass the production gate** described below for B1.
- [ ] **B008 — Check the main participation scenario after B007.** If uncovered,
  add `JournalServiceTests.PreserveLinkedParticipant` in `Tests/JournalServiceTests.cs`.
  The GM replaces Ren's name with a link. Iva sees only the name and edits the
  description. Verify that Ren still has access through the saved link.
- [ ] **B009 — Verify B1 through Gateway.** Create an undated promise, switch
  between two characters on one account and check scope isolation. Confirm
  read-only authors cannot write. Exercise closure, reopening, character deletion
  and record deletion. Complete the iteration checks below. W1 can now use B1.

## B2 — Manage shared statuses independently of closure

**Requires:** B1 only. **Outcome:** The GM manages one list for both kinds, and
eligible authors can label their records. **Scope:** QP-03–04, 07, 09, 11, 20, 23.

- [ ] **B010 — Persist status definitions.** Extend the journal model, EF mapping,
  migration and snapshot with campaign-owned status definitions, their revisions
  and an optional same-campaign record reference. Keep existing records unlabelled.
- [ ] **B011 — Manage definitions and assignments.** In `Source/Journal/`, allow
  members to read definitions and only the GM to create, rename or delete them.
  Resolve labels on read. Support record `statusId` assignment and explicit null
  through B1 authorization. Reject foreign definitions. Atomically clear references
  and advance affected record revisions on deletion without changing closure.
- [ ] **B012 — Publish status operations.** Extend the controller and Gateway
  routes for GET/POST `/statuses` and GET/PUT/DELETE `/statuses/{statusId}`.
  Return the current status in record summaries and details. Keep record and
  definition revisions independent.
- [ ] **B013 — Pass the production gate** for B2.
- [ ] **B014 — Check the main status scenario after B013.** If uncovered, add
  `JournalServiceTests.ClearSharedStatus` in `Tests/JournalServiceTests.cs`.
  Delete a definition used by an open quest and a closed promise. Verify both
  assignments disappear and each record retains its closure state.
- [ ] **B015 — Verify B2 through Gateway.** Assign, rename and remove one label
  across both kinds. Verify an author can assign but cannot manage definitions.
  Complete the iteration checks below. W2 can now use B2.

## B3 — Schedule deadlines and protect saved dates

**Requires:** B2 and [calendar B1](../006-campaign-calendar/tasks-backend.md).
**Outcome:** Authorized clients can schedule and read deadlines; direct calendar
writes cannot invalidate or silently discard them. **Scope:** QP-05–07, 10–15, 20, 24–25.

- [ ] **B016 — Store and validate deadlines.** Add mutually exclusive live date
  coordinates and historical text to the journal EF model, migration and snapshot.
  Extend record creation, PATCH and reads. Reuse calendar validation, compare
  `calendarRevision` and distinguish omitted, cleared and replaced dates. Preserve
  historical text until a new live date replaces it. Leave undated operations usable
  without a calendar.
- [ ] **B017 — Return due titles.** Implement GET `/records/due` in the journal
  service, controller and Gateway. Distinguish this literal path from record IDs.
  Check year, month and calendar revision. Apply B002 before projecting one entry
  per visible live deadline, including closed records. Never include historical
  text, hidden counts or parties in the result.
- [ ] **B018 — Coordinate calendar writes at the campaign boundary.** Route
  existing calendar PUT and DELETE through journal-owned coordination, not a
  second public path. Serialize deadline changes and calendar mutations against
  the same calendar state before locking affected records. Recheck revisions in
  the transaction. Keep journal dependencies out of the calendar domain.
- [ ] **B019 — Protect numeric deadlines on rule changes.** After intrinsic
  calendar checks, validate all live deadlines under the proposed rules. Reject
  the whole update with `409 journal_deadline_conflict` and the contracted GM-only
  blockers. Preserve numeric dates on success. Forward the conflict through Gateway.
- [ ] **B020 — Preserve historical dates on calendar removal.** Convert live dates
  using the old names, advance affected record revisions and delete the calendar
  in one transaction. Preserve earlier text. Do not restore dates on recreation.
  Deliver B016–B020 together before exposing writable deadlines.
- [ ] **B021 — Pass the production gate** for B3.
- [ ] **B022 — Check the main deadline scenario after B021.** If uncovered, add
  `JournalCalendarTests.RejectInvalidatingRules` in `Tests/JournalCalendarTests.cs`.
  A closed record due on day 30 blocks shortening to 28 despite valid today and
  anchor. Verify the rejected change preserves both rules and deadline.
- [ ] **B023 — Verify B3 through Gateway.** Exercise the conflict by direct PUT,
  correct the deadline and retry. Check character-scoped due results and removal
  followed by recreation. Confirm no private data enters calendar reads. Complete
  the iteration checks below. W3 can now use B3.

## Checks required in each iteration

- **Production gate:** run `dotnet build CampaignService.csproj` in the service and
  `make build-api-gateway` at repository root. Resolve failures and repeat before
  writing or running any selected unit test.
- **Selected unit check:** first inspect existing coverage. If the main result is
  uncovered, use the real domain behavior for the named case only. Check compilation
  and run `dotnet test CampaignService.sln --filter FullyQualifiedName~<named-case>`
  in the service. Repeat the production gate after any production correction.
- **Finish:** document verified operations in `docs/`, including the API index and
  `docs/gateway.md`, and update `../api-gateway/README.md`. Run
  `dotnet build CampaignService.sln` in the service and `make build-api-gateway`
  at repository root. Record commands, directories, results and any unverified
  acceptance steps. Build success alone does not establish API behavior.

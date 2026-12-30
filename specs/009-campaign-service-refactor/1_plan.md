# Stage 1 — Switch campaigns, calendars and journals to the new architecture

**Status:** Stage 1 technical specification · **Date:** 2026-12-29 · **Delivery:** Development build, not a production release

## 1. Outcome and scope

An API client can manage a campaign, its membership, definition-access settings, calendar and journal through the Gateway. The twelve campaign operations in §2 and the operations in D and E use the new projects and real stores. Existing template, character, catalog, bestiary, material and presentation operations must work in newly created campaigns. Membership changes take effect immediately.

Deliver A–F in order. The public surface comprises 12 campaign operations, 7 calendar operations and 9 journal operations. Use §2 and the companion `1_calendar_journal_contract.md` as the wire contract. Sections 6, 7 and 12 define the domain and implementation constraints for those 16 operations. No private design notes are required.

Campaign, calendar and journal form one migration unit. A–F are development checkpoints within one stage, not six deployable upgrades. During A–E use isolated target stores for the operations already implemented. Do not publish an intermediate build to existing installations, mark an incomplete migration successful or let a partially converted installation serve requests. The first cumulative upgrade and complete Compose inspection are stage-level deliverables in F.

Keep the other domains' current public contracts, storage shapes, revision semantics and calculations until their own stages. Adapt character lookup, access and deletion to the new journal links. Do not move character text, change catalog schemas, rename presentation or bestiary routes, or remove character permissions in this stage. Keep the bot `computed-sheet` route and its current response intact.

## 2. Public contract and caller rights

`C = /api/campaigns`, `K = /api/campaigns/{campaignId}`. IDs in these paths are integers. The field lists below describe JSON objects, not wrappers:

| Shape | Fields |
|---|---|
| Campaign Metadata | `id` integer, `name` non-blank string |
| Full campaign | Metadata plus read-only `permissions` with booleans `canWrite` and `canManageAccess` |
| Membership | `userId` signed integer, `isAdmin` boolean |
| Settings | `access` object containing boolean `membersCanReadDefinitions` |

| Iteration | Method and path | Request | Result |
|---|---|---|---|
| A | `GET C` | `search`, `sort=id` or `name`, `order=asc` or `desc`, `offset`, `limit` | `200` Metadata array |
| A | `POST C` | `{"name":"Ashlands"}` only | `201` full campaign and `Location` of K |
| A | `GET K` | — | `200` full campaign |
| A | `PUT K` | Complete writable Metadata: `name` | `200` Metadata |
| A | `PATCH K` | Metadata merge patch | `200` Metadata |
| B | `GET K/members` | — | `200` membership array |
| B | `PUT K/members/{userId}` | Required `isAdmin` | `201` and membership `Location` for insertion, `200` for replacement; membership in either case |
| B | `DELETE K/members/{userId}` | — | `204` |
| C | `GET K/settings` | — | `200` effective settings |
| C | `PUT K/settings` | Complete settings | `200` saved settings |
| C | `PATCH K/settings` | Settings merge patch | `200` saved settings |
| F | `DELETE K` | — | `204` after confirmed SQL commit |

Use `application/json` except PATCH requests, which use `application/merge-patch+json` (RFC 7396). Omission preserves a value; explicit `false` is a value; `null` removes only an optional property. Validate the resulting state. Do not accept client control of identity, permissions or initial administrator. No campaign or membership revision fields, version preconditions, `requestId`, `administratorUserId`, creation lookup, campaign `/permissions`, `/data` or `/content`. No automatic retry of an ambiguous POST.

Gateway authenticates and enforces token restrictions. Campaign Service derives the caller from the verified subject only. Apply one campaign access decision both to authorization and to the two flags. Do not infer access management from write access. In this domain both flags are true for administrators and false for ordinary members.

* `User`: list only joined campaigns; create as the first administrator. Members can open the campaign and read settings. Only administrator members manage membership, rename, delete or change settings.
* `Group`: deny enumeration and creation. Grant administrative access only to the campaign whose ID matches the group.
* `Admin`: list all and administer any campaign. Create without members, then grant access through membership PUT. Never synthesize a user ID or add a new public mechanism for claiming this subject type.

Return Problem Details with a stable `code` for service errors. Distinguish invalid inputs (`400`), missing authentication (`401` at the authentication boundary), forbidden actions (`403`), absent or unreadable resources (`404`), domain conflicts (`409`), unavailable dependencies (`503`) and unexpected failures (`500`). Preserve existing token denials. Do not report a storage outage as an empty list, missing owner or default settings.

## 3. A — Create, discover, open and rename

**Entry:** the existing single-project service and its last pre-refactor schema. **Exit:** the first five operations in §2 work through the public routes against the new owner. A new campaign can be opened and renamed. Apply the same checks to imported campaigns at the full migration checkpoint.

### Project switch

Replace the `CampaignService.csproj` production entry and its recursive `Source/**/*.cs` compilation with five .NET 10 projects under `Source/<project>/<project>.csproj` inside `campaign-service`. Keep `CampaignService.sln`, the test project, one image and one Compose service.

| Project | Direct references | Stage 1 deliverable |
|---|---|---|
| `Campaign.Domain` | None | Campaign, membership, settings, game dates, calendar arithmetic, journal values and invariants; no transport, EF, BSON or file dependencies |
| `Campaign.Application` | Domain | All three areas' use cases, effective access, deletion coordination and narrow persistence interfaces |
| `Campaign.Infrastructure` | Application, Domain | Single EF context and Fluent mappings, scoped SQL queries, transaction and lock operations, MongoDB settings, calendars and Data, migration and retained-store adapters |
| `Campaign.Api` | Application | All 28 endpoints, verified subject binding, merge patch, error and response mapping |
| `Campaign.Host` | Api, Application, Infrastructure | Sole executable; configuration, registration, migration before HTTP, controller discovery and startup |

Keep legacy code that still couples HTTP, services and drivers outside the new core. For this transition, compile retained storage and coupled service implementations in an isolated Infrastructure legacy area. Keep their still-coupled controllers in a temporary Host area and register the new Api assembly with MVC. This uses the existing Host references without an Api → Infrastructure dependency or a sixth production project. Move each retained controller to Api when its use case no longer needs those concrete dependencies. Do not compile a file twice or expose two controllers for the same route. Remove migrated campaign handlers rather than wrapping them in an alternative public API.

Update solution and test references, Docker restore inputs, Host publish and entry point, configuration loading, design-time EF tooling and documented run commands together. Preserve `Database`, `Access`, `Characters`, MongoDB, Redis and `WorldContent` configuration consumed by retained areas. Keep the original working directory and persistent mounts meaningful. Do not let the former startup sequence migrate or purge source data before the new runner classifies it.

### Operations and retained callers

1. Implement campaign visibility and role lookup once. Replace direct dependencies on the old campaign management service in sheets, calendar, catalogs, catalog groups, materials, journal and journal-calendar coordination with the narrow access capability. Adapt legacy callers at the outer boundary, not by referencing old models from Domain or Application.
2. In SQL, intersect authorized scope with the name search, order by the selected field with an ID tie-breaker, and then apply offset and limit. Default to ascending ID. For both list contracts use literal case-insensitive substring search, a nonnegative offset and a positive limit when supplied. Reject invalid sort fields, directions and ranges with `400`. With no pagination return the full selection. Send `X-Total-Count` for the accessible filtered set before pagination. No per-row access requests, MongoDB reads or file reads.
3. Validate `name`. Insert the campaign, singleton `CampaignTemplates` row named after the campaign, and initial `User` membership in one SQL transaction. A dependent failure leaves none of them. `Admin` creation omits only the membership. No empty MongoDB documents, file writes or Redis replay records. Return the same representation as immediate GET.
4. Rename only `Campaign.Name`. Do not rename the template or touch another store. Retain the full-response permissions on the client when applying a Metadata-only response, or fetch the full entity again.
5. From the first switch onward, route all working campaign operations to the same SQL owner. Never write both old and new campaign tables. Do not require old calendar or journal endpoints to work against a half-converted root between internal iterations. Both domains switch with the root at the stage boundary.

**Evidence:** list visibility and totals reflect the caller, a group cannot enumerate, both creation modes produce the correct membership count, a failed dependent write leaves no campaign, and renaming preserves the original template name. Verify that retained operations can resolve a newly created campaign without a matching row in `Campaigns`.

## 4. B — Grant, change and revoke access

**Entry:** A supplies the authoritative campaign and access decision. **Exit:** an administrator can manage participants, including the first membership after global administrator creation.

* Use `(CampaignId, UserId)` as the link identity. Preserve signed IDs. PUT inserts or replaces the role without a revision or a duplicate link. Do not create a user record, profile copy or foreign key to the account service.
* Serialize competing membership edits for the campaign using the same parent row lock. Within the transaction, recheck caller authority, the targeted membership and administrator count before changing a role or deleting a member. Count only administrator memberships. Two concurrent operations may not remove the last two administrators.
* Refuse removal or demotion of the last administrator with `409 last_campaign_admin` before deleting any assignments. The rule does not reject initial creation without members, prevent an administrator from repairing an imported campaign, or block whole-campaign deletion.
* On permitted removal, delete `CharacterAssignments` for that campaign and user before deleting the membership, in the same SQL transaction. Remove the old `member_has_assignments` rejection. Do not delete characters, user accounts, authored content, authorship or assignments in other campaigns.

**Evidence:** replacing membership leaves one link; removal revokes access through retained character operations; a failed change preserves both assignments and role; the last-administrator rule holds for competing changes. Other campaigns remain unchanged.

## 5. C — Implement shared settings through campaign access

**Entry:** A and B supply access and membership. **Exit:** an administrator can change one campaign's definition access without changing other campaigns or restarting the service.

### Settings

Use `campaignSettings` in MongoDB keyed by integer campaign ID. The stored document has `_id` and `access.membersCanReadDefinitions`. Use the shared settings store and the effective campaign access decision. If no document exists, use `Access:MembersCanReadDefinitions` without writing. Preserve the effective pre-transition value for existing campaigns. Do not change `Characters:DefaultImportance` or relocate it into campaign settings.

Replace the direct global flag check in the definition-read path currently owned by `SheetService`. Use the same scoped decision for template, formula, view and presentation reads that depend on this rule. Administrator access remains independent of that flag. It grants no additional character access. After a successful edit, the next applicable read must use the new setting without restarting. Keep catalog settings out of the document.

**Evidence:** members can read but cannot edit settings. The next definition read observes a saved change only in the affected campaign. A settings outage does not silently grant access.

## 6. D — Game dates and the campaign calendar

**Entry:** use campaign identity and access from A–C. **Exit:** members can read the calendar and calculated months; administrators can configure, set, shift and remove it without a journal dependency.

* Expose the calendar as the campaign's singleton resource at `K/calendar`. Do not add it to campaign Metadata, settings or a new campaign Data document. Keep the current date and rules with the calendar. Treat setting a date as an edit and shifting it as an action at `K/calendar/commands`.
* Define `GameDate` as a value of year, month and day. Reuse existing domain arithmetic for month lengths, leap cycles, weekday anchors and shifts. Keep validation against a specific calendar separate from the ability to store a date.
* Remove calendar dependencies on journal stores, deadline blockers, historical conversion, shared transactions and `Campaigns.CalendarRevision`. Do not build an interim adapter to the outgoing journal. Calendar changes validate only calendar state. Never lose one of two concurrent shifts.

**Evidence:** compare imported rules, date, weekday and month boundaries with the source. Absence stays absence. A valid rule edit can make a journal date uninterpretable without changing the record. An invalid current calendar date is still rejected.

## 7. E — Journal entries and participants

**Entry:** reuse A's visibility and selection, B's relationship handling and D's game-date value and calendar arithmetic. **Exit:** the new journal owns all record operations. No production path calls the old journal or status services.

* Use one `JournalRecord` model, table, service and lifecycle. `kind` distinguishes `quest` from `promise` for filtering and client labels only. Reuse common collection, Metadata, Data and deletion behavior. Do not derive a journal entry from an item, skill or world material.
* MySQL owns title, kind, `closed`, optional player author ID, optional deadline and ordered participant relationships. MongoDB owns `description` in record Data. No status selection, journal settings, revision preconditions or mandatory document.
* Implement `/journal`, `/journal/{recordId}` and `/journal/{recordId}/data`. PATCH `closed` to `true` to close or `false` to reopen without changing other fields. Preserve filtering by `closed`.
* Project one `participants` array with `side` on each element. Both sides are optional. Administrators may create without participants. For player creation require a link to a writable character on either side. Use narrow character rights and identity lookups rather than the sheet service. Update character deletion to handle the target participant table before removing a referenced character.
* Interpret dates from the journal side only. Calendar edits and deletion must neither scan nor rewrite records. A missing calendar or an invalidated date must not block reading, editing unrelated fields or clearing the deadline. Preserve imported historical text.

**Evidence:** an administrator can save a record with no participants and a player can save a single-sided record with a writable character. A player cannot create with only free names. Closing and reopening preserve links, description and deadline. A restricted reader cannot enumerate other records or obtain hidden character IDs. Calendar deletion leaves numeric deadlines unchanged. A migrated named participant and a linked character retain their distinct meanings and order.

## 8. F — Delete the whole campaign

**Entry:** A–E supply the active ownership and storage mappings. **Exit:** whole-campaign deletion covers the new calendar, journal and all retained child domains.

Authorize and lock the target campaign. Use the existing ownership map for unmigrated children through an Infrastructure adapter, not their public DELETE methods. Collect cleanup IDs before SQL removal. Replace the former pre-commit external cleanup and campaign revision check.

1. In one SQL transaction remove assignments, character item and skill instances, bestiary choices, journal participants and records, characters, creatures, formulas, views, item and skill definitions, world materials, memberships and template, then the campaign. Collect record IDs before deletion. Remove only rows of this campaign.
2. Only after confirmed commit, attempt cleanup of `campaignSettings` and `campaignCalendars` by campaign ID, `journalRecords` by collected record IDs, the applicable live legacy MongoDB collections and the campaign's live file directory. Do not touch preserved baseline copies, another campaign or shared user accounts.
3. Do not clear files or documents on SQL rejection or unknown commit outcome. Do not claim `204` without confirmed SQL success. After commit, missing external data or a failed cleanup does not reverse deletion; return `204`. No retry worker. Replace each retained cleanup mapping in the stage that replaces its owner.

**Evidence:** an ordinary member cannot delete. A rejected deletion leaves the calendar, journal and files intact. After successful deletion no child can be read through the API, including when a physical cleanup attempt fails.

## 9. First cumulative migration — campaign, calendar and journal

Package one restartable transformation for campaigns, memberships, calendars, journal records, participants and settings. Record completion only after all three areas pass verification. An interruption between copying SQL Metadata and MongoDB Data leaves this migration unfinished. No operator-run conversion, extra container, database switch or intermediate image is required. The same transformation must remain executable in the final image followed by all later transformations.

### Source and target

Recognize the last pre-refactor MySQL model through `20261218000400_JournalDeadlines`, actual tables, foreign keys, MongoDB and file roots. Do not rely on an EF history row alone. Inspect before schema changes. Replace the uncoordinated `DatabaseMigrationService` startup with one ordered runner. Remove the unconditional `LegacyCatalogCleanupService` startup registration. An unavailable store is not an empty installation.

### Execution ownership and durable state

The first entry in the ordered migration list is `001_CampaignCalendarJournal`. Host awaits Infrastructure's runner before HTTP startup. Use the same entry in every later image. A connection-scoped MySQL named lock for this campaign database serializes competing startup runners. Keep the owning connection open throughout; on loss stop processing, do not reconnect midway. Release on exit. This lock does not stop older servers: Compose must replace the old writer before the conversion, not run both against the same stores.

Use one MySQL `DataMigration` row per step: `Id` (string primary key), `SourceKind` (`empty` or `upgrade` for step 001), `AppliedAt` (nullable UTC timestamp). A null timestamp identifies started work, **not success**. Persist the classified mode before any target change beyond creating this control table. The mode distinguishes an interrupted clean install from an interrupted import. No per-entity progress table, release version or success flag for the entire chain.

| Observed state under the lock | Required action |
|---|---|
| No row; empty campaign-owned namespaces | Start `empty`. Ignore unrelated applications' stores and an empty control table left by an interrupted bootstrap. |
| No row; supported source and no conflicting targets | Validate the baseline, then start `upgrade`. Presence of an initialized source schema with zero campaigns still means upgrade. |
| Started row with recognized partial structures | Reconcile the recorded path and resume. Do not infer completion from the presence of tables or documents. |
| Applied row in the ordered completed prefix | Skip import and source comparisons, even after edits or deletions. Continue to the next packaged step. |
| Unknown history, partial target without ownership evidence, unavailable required stores or conflicting shapes | Stop before serving. Identify the failing step and affected safe keys. Do not erase, adopt or silently repair unknown data. |

Preserve the default automatic startup behavior. If automatic migrations are explicitly disabled, allow serving only an already current installation. Do not bypass the migration gate or mark work done. Do not expose a migration endpoint or require an operator to set a new deployment flag.

### Empty installation

Use a target EF Core baseline for the active Stage 1 model. Keep the pre-refactor migrations and history separate from the new runtime chain; use a distinct target EF history table. Do not run the old destructive schema sequence, generate fake records in its history or mix `EnsureCreated` with subsequent EF migrations. Update the design-time factory and model snapshot to use the same provider, mappings and target history as runtime.

The baseline creates `Campaign`, `CampaignMember`, `JournalRecord`, `JournalParticipant` and the still-live tables for templates, characters, assignments, creatures, definitions, instances, choices, formulas, views and materials. Their FKs must already point at the active owners. Do not create the old campaign, calendar, journal, status or obsolete catalog tables. Create no example campaigns, calendars, MongoDB documents or Markdown. Verify the empty active schema before setting `AppliedAt`. A later build must recognize this as an initialized predecessor, not a new empty database.

### Upgrade mapping

Use the **same active schema** as a clean install. Reuse unchanged active tables without replaying their creation. Stage target tables and indexes first, copy parents before adding dependent links, and finish FK rebinding before recording the target EF baseline. Use distinct constraint names from the archived schema. A schema record means DDL completed, not that data conversion succeeded. Preserve the old EF history and source row values.

| Source | Action and acceptance condition |
|---|---|
| `Campaigns.Id`, `Name` | Copy to `Campaign(Id, Name)` with integer generated key. Preserve exact IDs and names. Capture the source next auto-increment value before conversion and do not lower it to `MAX(Id)+1`. |
| `Campaigns.MetadataRevision`, `CreationRequestId`, `CreatedByType`, `CreatedById` | Omit from the target. No inferred owner or new membership. |
| `Campaigns.CalendarRevision` | Omit from the target campaign. Do not create an intermediate counter store or infer calendar existence from the counter. |
| `CampaignCalendars` | Write `campaignCalendars` with integer `_id = CampaignId`, `rules` decoded from `RulesJson` and `currentDate` from `CurrentYear`, `CurrentMonth`, `CurrentDay`. Omit `Revision`. Absence remains absence. |
| `JournalStatuses`, `JournalRecords.StatusId` | Retain only in the preserved source. Do not import definitions or selections, create settings, infer completion or drop source data. |
| `JournalRecords` | Copy `Id`, `CampaignId`, `Kind`, `Title`, `Closed` to `JournalRecord`. For user authors, keep `AuthorId` unless the source membership lists that user as an administrator of the same campaign. Use `NULL` for those administrators, groups and global administrators. Apply this mapping during both copy and verification. Copy `DeadlineYear/Month/Day` without reinterpretation. Preserve `HistoricalDeadline` verbatim. For non-empty `Description`, write `journalRecords` with `_id` equal to the canonical hyphenated record UUID string and `description` unchanged. Empty string needs no document. Omit `AuthorType` and `Revision`. |
| `JournalParticipants` | Preserve `CampaignId`, `RecordId`, `Side`, `Position` and exactly one of `CharacterId` or `Name`. Verify character links within campaign, ordering and duplicates. Never convert unresolved links into invented names. |
| `CampaignMembers.CampaignId`, `UserId`, `IsAdmin` | Copy to `CampaignMember` with composite primary key, parent FK and user index. Preserve all roles, signed IDs and campaigns with zero administrators. Omit `MetadataRevision`. |
| Templates, characters, assignments and other retained dependents | Preserve IDs, names, contents, roles and links. Retarget live relationships; never reseed templates or create membership on import. |
| Effective definition access | Keep the same configured default for existing campaigns without a document. No `campaignSettings` seed or character settings conversion. Do not overwrite later edits on restart. |

### Ordered upgrade and interruption handling

1. **Preflight.** Under exclusive access inspect campaign-owned schema, constraints, source identifiers, active file mount and namespaces. Check IDs, same-campaign links, options deliberately excluded, template ownership, journal dates and parseable calendar rules. Distinguish invalid source encoding from an intentionally unresolved deadline. Detect incompatible existing target data before writing. Capture the source allocator's next value; the source stays inactive so it can be reread on recovery.
2. **Prepare.** Persist the started row. Prepare target DDL using the baseline above. Inspect each object before DDL: absent means apply; exact expected result means continue; any other shape stops startup. Include column types, nullability, keys, indexes and constraint targets. MySQL may commit DDL independently; do not rely on rolling back the whole conversion.
3. **Copy parents.** Transfer campaigns, preserve the allocator high-water mark, then memberships. Do not use the normal POST workflow: it would create additional members and template rows. Keep original IDs on all inserts.
4. **Transfer calendars.** Decode, validate and insert the optional document for each source calendar. Compare the resulting game date, weekday and month boundaries using the preserved rules. Do not create a calendar from a nonzero old counter.
5. **Transfer journal.** Copy SQL Metadata first, MongoDB descriptions next, then participant links. Decode enum values using the source representation. Preserve original participant keys, ordered duplicates, signed player IDs and historical text. Verify the distinction between absent, numeric and historical deadlines. Do not call normal deadline assignment or status removal logic on import.
6. **Rebind and isolate.** Apply the constraint matrix below. Confirm no live path requires an archived campaign or membership and no archived link can block a live write.
7. **Verify and commit completion.** Compare all mappings against source, not only counts. Check for unexpected target IDs as well as missing IDs. Confirm no changes to retained content or files. Record `AppliedAt` once, only after all comparisons pass. Re-read the history on a lost completion acknowledgement. Start HTTP only after the remaining packaged steps have succeeded.

On retry in steps 3–5, insert only missing target keys. For an existing key compare the mapped values; accept an exact match and stop on a mismatch. Do not overwrite divergent rows, generate replacement IDs or truncate collections. A failed MongoDB operation after a SQL commit leaves the step started; restart reconciles both stores. No cross-store rollback is assumed.

### Binding retained areas to the new owner

Keep the original development snapshot separate from mutable working copies. In the working database retain the six superseded tables `Campaigns`, `CampaignMembers`, `CampaignCalendars`, `JournalRecords`, `JournalParticipants` and `JournalStatuses` with all rows intact. Leave links wholly inside the archived set intact. Tables of domains not yet converted remain live; their storage is not a second copy of the active campaign. Preserve the baseline independently of this FK transition. The final image must run the same step without starting an intermediate server.

| Relationship | Required live or archived state |
|---|---|
| `CampaignTemplates`, `CharacterMetadata`, `BestiaryCreatures`, `FormulaMetadata`, `ViewMetadata`, `ItemDefinitions`, `SkillDefinitions`, `WorldMaterials` | Rebind `CampaignId` from `Campaigns.Id` to `Campaign.Id`. Preserve indexes, uniqueness and delete behavior. |
| `CharacterAssignments` | Rebind `(CampaignId, UserId)` to `CampaignMember`. Keep `(CampaignId, CharacterId)` linked to active `CharacterMetadata`. |
| `JournalRecord`, `JournalParticipant` | Record references active `Campaign`. Participants reference the active record and, for character links, `CharacterMetadata` in the same campaign. Do not cascade character deletion into journal entries. |
| Archived `JournalParticipants` | After verifying copied links, detach only the FK to live `CharacterMetadata`. Keep `CharacterId`, `Name`, positions and the FK to archived `JournalRecords`. The old `RESTRICT` link must not prevent live character deletion. |
| Historic `CharacterCatalogEntries` and `CatalogAdditionReceipts`, if present | Confirm they are inactive legacy tables, not `CharacterItems` or `CharacterSkills`. Isolate legacy-only references to live `CharacterMetadata` without deleting their rows. Leave other legacy-only links intact. |

For each retained child validate the target join first. Add and verify the replacement FK before dropping the old one; use a distinct name and preserve column order. Recognize old-only, both and new-only states on restart. A missing required link with neither constraint is not a successful migration. For an archive-only detachment accept an already absent constraint on a recognized retry. Inventory inbound and outbound constraints by table and column, not just generated names. Fail closed on an unexplained cross-boundary FK. Never globally disable FK checks or remove constraints between live tables to make a copy succeed.

* Change the membership check used by `EfResourceStore`, bestiary generation and catalog row locks, and campaign deletion locks. Remove the obsolete `CampaignCalendarRowLock`. Checking EF mappings alone misses literal SQL targeting `Campaigns`. No operational lock or query may depend on the inactive source.
* Retire the shared journal/calendar transaction and coordinator. Remove legacy journal revision updates from the character deletion path. Neither the journal nor the calendar may read inactive sources after the switch.
* Verify both directions on disposable data: a new campaign absent from `Campaigns` can own retained records; deleting a live character referenced by an archived participant succeeds, preserves the active participant's last known name and does not change the archived character ID.

### Required migration evidence

Do not treat matching table counts, EF history or a successful build as migration proof. Use the same input snapshot for direct and recovery comparisons. Record any missing evidence as outstanding.

At the stage boundary record the image, input state, applied and skipped migration IDs, comparison results and outstanding discrepancies:

* Start this image directly against a fresh, consistent development copy of the pre-refactor stores. Compare IDs, names, allocator position, every membership pair and role, template names, assignment links, retained foreign keys, calendar continuity and effective access. Do not settle for row counts.
* For Stage 1 the previous-stage starting point is the original baseline. Verify recovery after partial copy, constraint changes and verification before completion recording. Restart after a target rename and membership edit; neither may revert. Verify a separate empty installation.
* Verify journal authors, kinds, descriptions, ordered links and date values against the source, including historical dates. Compare `Closed` directly for open and closed records with and without a former status. Show that new campaigns work with retained assignment checks, bestiary generation and template reads. Record unverified paths explicitly. These are development checkpoints, not user acceptance or permission to operate on production data.

## 10. Gateway and consumer handoff

Deliver Gateway changes alongside each service iteration. Replace only campaign paths and methods in scope. Remove `GET C/creation/{requestId}` and `GET K/permissions`. Preserve character `/permissions`, current presentation paths and unrelated clients. Preserve verified identity, method, query, merge-patch content type, response status, `Location`, `X-Total-Count` and Problem Details.

**Campaign-scoped tokens:** the current Gateway response hook checks `metadataRevision` and filters an already returned array. A two-field Metadata response must not produce `502`. For `GET C`, carry the verified token's campaign restriction as optional integer `campaignId` in the Gateway-generated `X-Subject` alongside `type` and `id`. Do not replace the user identity with the campaign ID. Discard client-supplied identity headers. Reject malformed scope rather than falling back to unscoped access. Apply the intersection with user membership in SQL before filtering, counting and paginating. The Gateway must reject malformed or out-of-scope upstream results, not fix an unauthorized page by trimming it after pagination. Do not broaden the token route policy. For a token restricted to campaign 23 and a user belonging to 15 and 23, a page of size one sorted by ID must return 23 with total 1, never 15, an empty first page or total 2.

| Route family | Gateway method set after the switch |
|---|---|
| `C`, `K`, `K/settings` | `GET POST`; `GET PUT PATCH DELETE`; `GET PUT PATCH`, respectively |
| `K/members`, `K/members/{userId}` | `GET`; `PUT DELETE` |
| `K/calendar`, `K/calendar/month`, `K/calendar/commands` | `GET POST PUT PATCH DELETE`; `GET`; `POST` |
| `K/journal`, `K/journal/{recordId}` | `GET POST`; `GET PUT PATCH DELETE` |
| `K/journal/{recordId}/data`, `K/journal/{recordId}/participants/{side}` | `PUT PATCH`; `PUT` |

Preserve the current `Group` and `User` authentication paths and the existing trusted `Admin` service semantics. Do not invent a public administrator credential or upgrade a user's privileges to exercise the `Admin` scenario.

Coordinate consumer work against this contract without making the backend iteration dependent on a Web build:

* Campaign Web: update the workspace API and types, campaign creation, dashboard, navigation, shell, campaign settings and member callers. Remove administrator-ID input, creation replay/status lookup, separate campaign permissions and campaign/member revision fields. Keep full-read rights separate from list and rename shapes. Do not globally remove revision handling used by retained domains.
* Replace `/chronology/calendar`, `/chronology/day`, `/chronology/records` and their descendants. Retire `/chronology/statuses` without a replacement. Remove status requests, controls and filters. Update Gateway and calendar, journal and month-overlay clients to use `closed` and flat participants, without calendar revision checks. Do not introduce temporary aliases.
* The player-screen BFF requests **character** permissions; do not rewrite those as campaign permissions. The discovery client's `list_campaigns` still expects an array through the Gateway. Keep its token restrictions and verify the removal of revision assumptions.
* Update current campaign and Gateway documentation as implemented behavior becomes verified. Do not present this plan as evidence of delivered behavior.

## 11. Stage exit and review evidence

Compile the production Host from the service directory with `dotnet build Source/Campaign.Host/Campaign.Host.csproj` before any test changes. Review the existing campaign, deletion, permission, hosting, database-model, template, calendar and Gateway route/token scenarios. Preserve unaffected assertions and change only approved expectations, notably the old administrator input, assignment rejection, revision gates and startup purge. Select relevant unit checks under the project rules. Run the final `dotnet build CampaignService.sln` from the service directory and verify both image builds from the repository root with `docker build -f apps/backend/campaign-service/Dockerfile apps/backend` and `make build-api-gateway`.

Record actual commands, locations and outcomes. Do not substitute build success for conversion evidence or run unrequested live cross-service, integration or browser checks. Stage 1 is complete only when A–F, the combined migration evidence and the retained character boundary are accounted for. A working development build is not authorization for production cutover.

## 12. Implementation constraints for D and E

### D. One calendar state

Store one optional `campaignCalendars` MongoDB document per campaign, keyed by its integer ID. The document contains `rules` and `currentDate` at the root. Existence of a campaign authorizes neither a calendar read without access nor automatic calendar creation. No SQL calendar row, file, journal link or counter is needed. The calendar is a specialized singleton, not collection Metadata or campaign-wide settings. Keep its writes independent of journal availability.

Implement `GET`, `POST`, `PUT`, `PATCH` and `DELETE` on `K/calendar`, `GET K/calendar/month` and `POST K/calendar/commands`. The singleton read wraps the state as `calendar` or returns `calendar: null`; successful writes that return a body return state directly. The state contains rules, current date and a computed weekday. Validate the final configuration including its anchor. PUT permits changing rules and current date together; a rule edit cannot invalidate the unchanged current date. An empty store and a failed store read are distinct outcomes.

Retain the existing ordinal, leap-year, weekday and month arithmetic. Preserve wide intermediate arithmetic and year search rather than iterating over every day. Do not store calculated months or weekdays. Evaluate a date against the ordered months present in the requested year, not an index into every possible month.

For a relative shift, load the calendar, compute the result and conditionally update the single document only if the stored input date and rules are unchanged. On a competing change, recompute against the new state; never blindly repeat a shift after an unknown write outcome. Full replacement validates the entire new state. Partial edits must preserve unrelated changes and cannot commit rules inconsistent with the current date. These checks protect one calculation, not a public version contract. No operation holds a journal lock.

### E. One content type, distinct relationships

Use shared Metadata operations over `JournalRecord` in MySQL with `Id`, `CampaignId`, nullable `AuthorId`, `Kind`, `Title`, `Closed`, optional numeric deadline triple and optional imported historical text. Constrain the triple to all-present or all-absent, mutually exclusive with historical text. Set `AuthorId` once at creation from the campaign access decision: `NULL` for administrators, otherwise the verified user's ID. Return the stored value in Metadata without looking up the author's current role.

Use a unique `(CampaignId, Id)` on `JournalRecord` in addition to the `Id` primary key. Use `JournalParticipant` with primary key `(CampaignId, RecordId, Side, Position)` and exactly one of a same-campaign character link or a free name. Use the existing character relationship, not a copied character. Read each side in position order. Index by campaign and character for visibility and by campaign, deadline year and month for month selection. Keep the existing record identity on migration; participant order does not require public participant IDs.

Read record lists from SQL with scoped character joins. Include participant-free records for administrators. Apply visibility before filters, deduplication, totals and pagination. Avoid one access read per record. Use the shared Data store for `journalRecords` keyed by record UUID, with only `description`; absent means `""`. Copy non-empty source descriptions exactly, including whitespace. Do not write a Markdown file.

Implement `GET/POST K/journal`, `GET/PUT/PATCH/DELETE K/journal/{recordId}`, `PUT/PATCH` on its `/data` and `PUT` on `/participants/{side}`. Replace the former due route with the authorized collection filtered by `year` and `month`. Validate an explicitly supplied `characterId` before applying it as a filter, even when the caller can see the same record through another character.

Create Metadata and initial participant links in one SQL transaction. Data is saved separately. A failed description edit leaves the record intact; consumers must retry only the failed part. Preserve an unchanged inaccessible link during edits: never replace a list of participants from a redacted response. Replace only a complete, fully readable side. On losing visibility, return `204` instead of a stale projection. Character deletion must replace each linked participant with the last known name in the same SQL transaction, without touching unrelated participants or record Data. Deleting a record removes links, not characters; clean up its Data after commit.

Authorize administrators across the campaign. Ordinary readers need a readable linked character. Authors need a writable linked character to manage a record. Recompute rights on relationship changes. A new or changed numeric deadline must resolve against the active calendar; absent calendar, invalid date and storage failure are distinct. An unrelated edit, including closing a record, never validates or rewrites an existing deadline. Do not expose hidden character IDs or rely on client flags to grant access.

### Review evidence

* With a two-day leap-only month, the same source date, first weekday and adjacent month references survive migration. Two concurrent shifts of +5 and +3 produce a net +8 if both succeed. An invalid target leaves the current date unchanged.
* With a deadline on day 30 and today on day 10, shorten the month to 28 days. Calendar update succeeds, journal GET still returns day 30, the month grid has no marker for day 30, and editing just the title leaves the date intact. Deleting the calendar does not convert it to text. Imported historical text remains unchanged.
* An ordinary author can create through a writable character and edit a description without replacing links. An inaccessible participant's ID is not revealed; a partial change cannot convert that link to a free name. Removing the last readable link revokes access.
* Check the current leap-month, shift, linked-participant, character-deletion and deadline scenarios. Distinguish deliberately changed results (blocking rule changes, automatic date conversion, removal of configurable statuses) from arithmetic, visibility and historical-value constraints that must survive.

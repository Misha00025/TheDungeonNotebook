# Stage 1 tasks — Campaign, calendar and journal

**Status:** Implementation checklist for review. No implementation or verification is recorded by this list.

**Inputs:** `spec.md` (S1–S7), `0_plan.md` (common constraints), `1_plan.md` (stage decisions and migration), `1_calendar_journal_contract.md` (calendar and journal wire shapes).

**Path convention:** service paths are relative to `apps/backend/campaign-service/`. `Gateway/` denotes `apps/backend/api-gateway/`. New production project paths are the intended locations, not claims about the existing checkout.

## Execution order

Complete A → B → C → D → E → F. Each iteration delivers its API operations through the Gateway against real target storage. Use isolated development data. Only the complete stage may run the combined upgrade on a copy of the pre-refactor stores. The migration pieces below form **one** `001_CampaignCalendarJournal`, never one migration per task. No production deployment or user acceptance is part of an iteration.

Apply this sequence to every iteration:

1. Inspect affected implementation, callers, existing tests and schema. Decide which existing expectations change and whether an uncovered main domain outcome warrants a new unit scenario. Preserve existing constraints and denials.
2. Finish the production changes, including associated Gateway changes. From the service directory compile with `dotnet build Source/Campaign.Host/Campaign.Host.csproj` before changing tests. For affected Gateway code build with `make build-api-gateway` from the repository root. Fix production failures and repeat the check before test work.
3. Only after success, update the affected existing scenarios or the permitted main new scenario. For changed .NET tests compile `Tests/CampaignService.Tests.csproj` and run only the selected cases with the project test command and a precise filter. Keep Gateway test changes similarly scoped. If production changes again, repeat the production check first.
4. Finish with `dotnet build CampaignService.sln` from the service directory and the affected standard image builds from the repository root: `docker build -f apps/backend/campaign-service/Dockerfile apps/backend` and `make build-api-gateway`. Record actual commands, locations, results and any missing evidence separately. The evidence below describes outcomes, not a requirement for a new test per case.

## A — Campaign identity and access

**Acceptance:** S1. Five operations return the correct names, links, effective rights and authorized list totals. A failed dependent insert leaves no campaign.

- [ ] T001 [S1] Split `CampaignService.sln` and `CampaignService.csproj` into the five `Source/Campaign.*/` projects specified in §3. Transfer executable startup to `Source/Campaign.Host/`. Isolate retained handlers without duplicate route discovery. Update `Dockerfile`, configuration loading, design-time factory and project references. Keep one image and no permanent legacy executable.
- [ ] T002 [S1] Implement name rules and campaign identity in `Source/Campaign.Domain/Campaigns/`, access and creation in `Source/Campaign.Application/Campaigns/`, and active mappings and scoped selection in `Source/Campaign.Infrastructure/Persistence/MySql/`. Commit the template and subject-dependent membership together. Reuse the access decision in retained consumers.
- [ ] T003 [S6] Establish the active EF baseline and ordered startup runner under `Source/Campaign.Infrastructure/Migrations/` and `Source/Campaign.Host/`. Replace the legacy purge and uncoordinated migration startup. Implement the empty and upgrade classification, durable state, campaign and membership copy and allocator preservation. Never issue the stage completion record for a partial import.
- [ ] T004 [S1] Implement campaign list, detail, create, PUT and PATCH in `Source/Campaign.Api/Campaigns/`. Change `Gateway/configs/routes.yaml`, `Gateway/handlers/auth_strategy.py`, `Gateway/handlers/responses.py` and the campaign upstream hook. Remove campaign-only creation lookup and permissions routes. Preserve `Gateway/pat_policy.py` restrictions and scope before pagination.
- [ ] T005 [S1] Compile production and Gateway per the execution order. Confirm that no Domain or Application project references a driver or transport project.
- [ ] T006 [S1] After the gate, address changed creation, rename, permissions and token-list scenarios in `Tests/CampaignServiceTests.cs`, `Tests/ResourcePermissionsTests.cs`, `Gateway/tests/test_campaign_routes.py`, `Gateway/tests/test_campaign_hooks.py` and `Gateway/tests/test_personal_access_tokens.py` as applicable. Preserve user, group and administrator distinctions. Complete selected checks and final builds.

## B — Membership

**Acceptance:** S2. The same membership can be replaced without duplication. Removal clears only its assignments. Losing the final administrator is rejected without a partial change.

- [ ] T007 [S2] Implement the administrator invariant in `Source/Campaign.Domain/Campaigns/` and membership operations in `Source/Campaign.Application/Campaigns/`. In `Source/Campaign.Infrastructure/Persistence/MySql/` serialize membership edits on the active campaign row, recheck authority and delete scoped assignments before membership in one transaction.
- [ ] T008 [S2] Deliver member list, PUT and DELETE through `Source/Campaign.Api/Campaigns/` and `Gateway/configs/routes.yaml`. Switch the retained character membership check from the source table to the active relationship. Preserve signed IDs and cross-campaign isolation.
- [ ] T009 [S2] Compile production and Gateway before changing the membership scenarios.
- [ ] T010 [S2] After the gate, check the affected `Tests/CampaignServiceTests.cs` and `Tests/SheetServiceTests.cs` expectations. Preserve account, character, authorship and unrelated assignments. Complete selected checks and final builds.

## C — Campaign settings

**Acceptance:** S2. A campaign setting changes the next definition read in that campaign without changing another campaign or granting access to an unassigned character.

- [ ] T011 [S2] Implement scoped settings behavior in `Source/Campaign.Application/Common/Settings/` and MongoDB storage in `Source/Campaign.Infrastructure/Persistence/MongoDb/`. Preserve the configured fallback without a write. Change the retained definition authorization path currently in `Source/Sheets/SheetService.cs` to consume the effective decision.
- [ ] T012 [S2] Expose GET, PUT and PATCH settings in `Source/Campaign.Api/Campaigns/` and `Gateway/configs/routes.yaml`. Distinguish an explicit `false` from omission and a missing document from a failed read.
- [ ] T013 [S2] Compile production and Gateway before test work.
- [ ] T014 [S2] After the gate, review `Tests/SheetServiceTests.cs`, `Tests/ViewServiceTests.cs` and `Tests/PresentationServiceTests.cs` for relevant coverage. Check the main scoped-settings outcome if warranted. Complete selected checks and final builds.

## D — Game dates and calendar

**Acceptance:** S2a. Members can read calendar state and calculated months. Administrators can create, replace, patch, shift and remove the calendar without journal reads or writes.

- [ ] T015 [S2a] Move reusable arithmetic from `Source/Calendar/CalendarMath.cs` into `Source/Campaign.Domain/Campaigns/Calendar/` and define the shared game-date value in `Source/Campaign.Domain/`. Preserve leap-only months, anchors, range bounds and signed shifts without HTTP-aware exceptions.
- [ ] T016 [S2a] Implement state validation and shift coordination in `Source/Campaign.Application/Campaigns/Calendar/` and the optional calendar document in `Source/Campaign.Infrastructure/Persistence/MongoDb/`. Prevent lost relative shifts without a client revision. Add the calendar mapping to `Source/Campaign.Infrastructure/Migrations/`. Remove dependencies on the old calendar counter and journal coordinator.
- [ ] T017 [S2a] Deliver the seven operations through `Source/Campaign.Api/Campaigns/Calendar/` and `Gateway/configs/routes.yaml`. Replace the old calendar and day routes. No journal compatibility adapter or separate calendar conversion.
- [ ] T018 [S2a] Compile production and Gateway before changing calendar tests.
- [ ] T019 [S2a] After the gate, adapt affected scenarios in `Tests/CalendarServiceTests.cs` and `Tests/JournalCalendarTests.cs`. Preserve arithmetic checks and distinguish an invalid current date from a formerly valid journal deadline. Complete selected checks and final builds.

## E — Journal entries and character links

**Acceptance:** S2b, S3, S4. One model supports both kinds, optional sides, scoped visibility, independent Data edits, closing and reopening, and numeric or historical dates. No status workflow remains.

- [ ] T020 [S2b] Define record and participant invariants in `Source/Campaign.Domain/Journal/`. Implement scoped reads and management, flat participant projection, side replacement and deadline interpretation in `Source/Campaign.Application/Journal/`. Use narrow character rights, not the sheet management service.
- [ ] T021 [S2b] Map `JournalRecord` and `JournalParticipant` in `Source/Campaign.Infrastructure/Persistence/MySql/`. Reuse the Data store for `journalRecords` in `Source/Campaign.Infrastructure/Persistence/MongoDb/`. Adapt the retained character deletion path currently in `Source/Persistence/EfResourceStore.cs` to replace live links with last names, not increment an old journal revision.
- [ ] T022 [S6] Complete journal conversion in `Source/Campaign.Infrastructure/Migrations/`: map and verify nullable `AuthorId` per §9, retain identities, exact titles and descriptions, `Closed`, dates, historical text, participant positions and link types. Omit statuses and revisions without deleting their sources.
- [ ] T023 [S2b] Deliver the nine journal operations in `Source/Campaign.Api/Journal/` and `Gateway/configs/routes.yaml`. Include the read-only `authorId` in every Metadata and full record response. Replace old record and due paths, retire status paths and keep month selection subject to the same visibility predicate as the ordinary list.
- [ ] T024 [S2b] Compile production and Gateway before test work.
- [ ] T025 [S2b] After the gate, address changed `Tests/JournalServiceTests.cs`, `Tests/JournalCalendarTests.cs` and `Tests/CharacterDeletionServiceTests.cs` scenarios. Preserve hidden-link protection and historical values; replace obsolete status and calendar-blocking expectations only where behavior changed. Complete selected checks and final builds.

## F — Whole-campaign deletion and cumulative migration

**Acceptance:** S5, S6, S6a. A development image can start cleanly or upgrade the last source directly. SQL deletion removes the authorized campaign without harming other campaigns or archived sources.

- [ ] T026 [S5] Implement aggregate deletion in `Source/Campaign.Application/Campaigns/`, the retained-child adapter and SQL transaction in `Source/Campaign.Infrastructure/`, and campaign DELETE in `Source/Campaign.Api/Campaigns/` and `Gateway/configs/routes.yaml`. Capture cleanup keys first. Attempt external cleanup only after confirmed commit. Do not add a cleanup worker.
- [ ] T027 [S6] Complete the FK transition and archive isolation in `Source/Campaign.Infrastructure/Migrations/` per §9. Rebind live child links and hard-coded locks, detach inactive inbound references to live characters and make each DDL boundary resumable. Preserve archived values and live FK enforcement.
- [ ] T028 [S6] Complete comparison, recovery and final marking for `001_CampaignCalendarJournal` in `Source/Campaign.Infrastructure/Migrations/` and startup gating in `Source/Campaign.Host/`. Confirm both `apps/backend/docker-compose.yaml` and `deploy/backend/docker-compose.yaml` retain the required stores. No operation reads an inactive source after conversion.
- [ ] T029 [S6] Compile production and Gateway before changing test artifacts.
- [ ] T030 [S6] After the gate, address affected `Tests/HostingTests.cs`, `Tests/CampaignDbContextModelTests.cs`, `Tests/LegacyCatalogCleanupTests.cs`, `Tests/CampaignDeletionServiceTests.cs` and Gateway route scenarios. Preserve live constraints and isolation checks. Complete selected checks and final builds.
- [ ] T031 [S6a] Record the migration evidence required by `1_plan.md` §9 on isolated data: empty initialization, direct upgrade, interrupted upgrade, restart after edits and retained-domain continuity. Mark unavailable evidence as outstanding. No production data changes or unsanctioned live service checks.

## Consumer handoff and completion

**Acceptance:** S7. The public contract and its consumers agree. No broad legacy API surface is reintroduced.

- [ ] T032 [S7] Coordinate each iteration's client contract changes with `apps/web/apps/campaign/src/workspace/api.ts`, `types.ts`, the campaign, calendar and journal callers, `apps/bff/web/Source/PlayerScreens/PlayerScreenService.cs` and `apps/tdn-mcp/src/tdn_mcp/tools/discovery.py`. Track Web implementation separately. Retain character permissions, presentation paths and bot sheet behavior in Stage 1.
- [ ] T033 [S7] Update verified behavior in `docs/campaigns.md`, `docs/permissions.md`, `docs/calendar.md`, `docs/journal.md`, `docs/gateway.md`, `docs/README.md`, service `README.md` and `Gateway/README.md`. Distinguish the development checkpoint from production readiness.
- [ ] T034 [S6a] Reconcile the 28 operations and migration evidence with `1_plan.md` and `1_calendar_journal_contract.md`. Report pending evidence, dependencies on later domains and actual build results. Do not declare the entire refactor complete or initiate final user acceptance.

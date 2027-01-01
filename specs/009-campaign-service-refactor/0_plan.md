# Campaign Service refactor — overall technical specification

**Status:** Stages 1–3 specified · **Updated:** 2027-01-01 · **Review:** Stage 3 technical plan and contract

This document defines the target behavior, ownership, interfaces, storage and transition rules. Sections 1–9 apply to the whole change. Section 10 indexes the agreed domain stages. Each stage has its own numbered plan for implementation and verification. Section 11 defines how to extend the sequence. The end of the scheduled work is **not** a production cutover or completion of the refactor.

## 1. Constitution check and delivery boundary

| Concern | Binding requirement |
|---|---|
| Ownership | Keep campaign data, relationships, domain rules, calculations and resource authorization in Campaign Service. Account identity stays with the account service. Gateway authenticates, enforces token restrictions and forwards verified identity. Clients display decisions; they do not grant rights. |
| Trust | Derive the caller only from verified Gateway context. Reject an unverified caller. Scope every lookup, linked ID, update and deletion to the authorized campaign. Never treat knowledge of a UUID as access. Do not expose secrets or document bodies in diagnostics. |
| Compatibility | Replace the public API rather than maintaining parallel versions. Preserve the bot sheet endpoint specified in §8. Change Gateway routes and methods with each service change. Identify corresponding client changes in the same delivery increment, but implement Backend and Web as independently verifiable work. Coordinate their release before switching users. |
| Stored data | Preserve the last pre-refactor source structure and migrate automatically. A successful build, a fresh install or matching row counts alone cannot establish migration safety. Never run destructive legacy cleanup as part of this transition. |
| Simplicity and reuse | Keep one deployable service. Implement each shared behavior once at its owning level. Introduce a new mechanism only for a requirement that existing behavior cannot satisfy. |
| Verification | Verify observable results and denials against the contracts below. Record the actual commands, working directories and outcomes. Separate structural checks, compilation, behavior evidence, migration evidence and final acceptance. |

## 2. Internal architecture

Keep the existing `campaign-service` directory, `CampaignService.sln`, service-local .NET 10 SDK selection, one executable, one Dockerfile, one image and one Compose service. Use five production projects under `Source/`, each named after its directory. Keep tests outside them. No additional backend service, sibling deployment or separate migration image.

| Project | Permitted project dependencies | Owns |
|---|---|---|
| `Campaign.Domain` | None | Entities, values, rules, invariants, computation and domain failures |
| `Campaign.Application` | Domain | Use cases, access decisions, common operations and interfaces needed by consumers |
| `Campaign.Infrastructure` | Application, Domain | EF Core, MySQL, MongoDB, files, transactions, configuration binding for adapters and migrations |
| `Campaign.Api` | Application, Domain | Controllers, wire types, verified subject binding, JSON, Markdown, PATCH and HTTP error mapping |
| `Campaign.Host` | Api, Application, Infrastructure, Domain | Configuration, built-in dependency injection, startup migration and HTTP hosting |

These limits apply to direct and transitive references. All other projects may use Domain types without duplicating them in Application. Api still calls Application for authorization and use case coordination. Api and Infrastructure do not reference one another.

Only Host is executable. Update the solution, project references, published entry point, container build, SDK/run instructions and test references together. Keep the existing service address, persistent mounts and identity boundary.

Organize each layer by the responsibilities it actually implements: campaigns, characters and assignments, catalog, materials, world, game system, calendar, journal and computation. Do not create empty feature scaffolding. Keep shared mechanisms near their consumers' common owner:

1. **Domain:** keep transport and persistence dependencies, annotations, configuration, file access and HTTP status codes out. Model shared identity fields only where universal. Use specialization for genuine shared models; use composition for common capabilities. `WorldMaterial` and `SystemMaterial` share material behavior but have independent identities and lifecycles. A route hierarchy does not dictate inheritance.
2. **Application:** authorize, gather inputs, invoke domain rules, persist and return results. Separate reusable entity, collection, Data, document, settings and deletion operations. Use narrow access and read capabilities: a journal operation needing a character name and read rights must not depend on a sheet management service. A skill-specific formula dependency must not become an optional dependency of item operations.
3. **Infrastructure:** implement Application-owned interfaces. Use one `CampaignDbContext`, Fluent API mappings and shared implementations for equivalent SQL operations. Add persistence models only when structures differ. Keep queries, driver types, physical paths and transaction details outside Application. Do not duplicate EF Core with a generic repository and unit of work. Configure each type's table, collection and file directory in one place.
4. **Api:** reuse matching HTTP behavior, not just storage utilities. For example, typed material controllers can supply routes to one material contract and workflow. Compose unrelated actions instead of deep controller inheritance. Controllers do not authorize from request bodies, implement business rules or query stores.
5. **Host:** wire concrete dependencies, run startup conversion before serving requests and start the HTTP host. No business rules. Do not add a generic command bus, mandatory handler per method, global capability registry or resource-specific branches in an all-purpose CRUD service.

Extract the existing field compatibility, formula binding, evaluation, modifier, calendar and generation rules where their behavior remains applicable. Domain computation accepts prepared values, the template, formulas and applied modifiers and returns results and diagnostics without I/O. Stage 3 removes character-specific virtual fields and formula overrides. Share applicable rules between direct edits, generation, sheet reads and bots. Clients render layouts against sheets. Do not equate transport revisions with field compatibility: changing a template field from integer to text and back must not silently revive a stale explicit integer. Keep the compatibility marker internal to the new contract.

## 3. Entity and storage model

One entity has one identifier and one lifecycle. Metadata determines existence. Data and Content are optional parts, not independently deletable entities. Do not materialize empty parts at creation. Never read a leftover file or MongoDB document as proof that an entity exists.

| Part | Selection criterion | Persistence and behavior |
|---|---|---|
| Metadata | Identification, lists, search, sorting and filtering, including short descriptions | MySQL, one singular table per independent entity. Keep ownership and relationships here. Do not duplicate fields in MongoDB or Markdown. |
| Data | Domain values used when working with one entity | One MongoDB collection per supported entity type, at most one document per entity. For a globally unique ID use it as `_id`; resolve ownership in SQL. Store fields at the root, without a generic `resourceId`, `contentRevision` or `data` wrapper. Missing document means initial domain values, never `null` or a concealed storage failure. |
| Content | Independently edited text belonging to an entity | UTF-8 Markdown under a configurable persistent root: `{root}/{campaignId}/{entityType}/{entityId}.md`. Use stable directories, not names. Do not store paths in the database. |
| Settings | Configuration shared by a collection, domain or campaign | Separate MongoDB documents per owning scope within the campaign. Do not put every scope into campaign Data. Return defaults without writing when absent. |

Campaign and user IDs are integers. Retain signed user IDs. Other independent campaign entities use server-assigned UUIDs. Use `id` for an entity's identifier and meaningful names such as `itemId` for links. For options and embedded values that need only local identity, use a stable string `key` unique within the owning collection, separate from the editable label. Preserve independent identities during migration. Stage 3 replaces embedded template field UUIDs with the existing keys across the whole template, including all consumers of those references.

Use SQL foreign keys for ownership and relationships between independent entities. A simple assignment is identified by its participants: GET the assignment collection, PUT or DELETE the link at `assignments/{userId}`. A character item is an independent instance with its own ID, owner and values referencing a shared definition. Editing it does not edit the definition. An embedded field reference or a stable option key does not imply a separate resource or SQL table.

Use two material tables: `WorldMaterial` and `SystemMaterial`. Material types are configurable options, not tables or entities. Share selection, access, Metadata and document operations across both collections without a base `Material` row. For item and skill definitions share their common catalog behavior, keeping activation and modifiers specific to skills.

**Storage access:** lists use SQL only. Ordinary creation writes only SQL Metadata and required SQL relationships. Single reads add supported Data, not Markdown. Metadata edits write SQL. Data and document operations check owner existence and rights in SQL, then touch their respective store. Additional reads require a domain rule such as checking a field against the template. Do not refetch unrelated parts for a write response. No ordinary CRUD dependency on Redis, request replay, publication leases or cross-store creation batches. Stage 3 requires valid Data at formula creation. Generation is a separate command, not ordinary character creation.

## 4. Public resource contract

`E` below denotes a collection; `R` denotes `E/{id}`. Use only supported operations. Domain-specific resources may extend this baseline. Do not force formulas, saved views or computed sheets into a shape their behavior does not support.

| Method and path | Request | Success |
|---|---|---|
| `GET E` | Selection parameters | `200` JSON array of accessible Metadata |
| `GET R` | — | `200` Metadata fields at root plus supported `data` and applicable read-only permissions |
| `GET R/content` | — | `200` raw Markdown |
| `POST E` | Writable Metadata only | `201`, `Location` of new resource, same representation as immediate `GET R` |
| `PUT R` / `PATCH R` | Replace / merge writable Metadata | `200` Metadata only, same shape as list item |
| `PUT R/data` / `PATCH R/data` | Replace / merge the Data object directly | `200` resulting Data object without a wrapper |
| `PUT R/content` | Raw Markdown, including empty text | `204` |
| `DELETE R` | No revision or preliminary client cleanup | `204` after committed domain deletion |

Use JSON for ordinary requests and responses. Do not nest Metadata under `metadata`. Omit `data` when unsupported. Do not require `requestId`, revision counters, version preconditions, timestamps, ETags or universal distributed locks. Do not automatically replay an ambiguous ordinary POST: a second submission can create a second entity.

**Collections.** Represent collections of domain objects as lists (JSON arrays). Keep each item's ID or key on the item. Preserve list order across reads, writes, storage and migration without adding a public ordering field. Retain dictionaries only where the existing contract already uses them. Internal lookup indexes must not change the stored or public representation. Stage 3's `PATCH …/fields` addresses a keyed projection for edits only, not the array in entity Data. It does not change the representation of any list.

**PUT and PATCH.** PUT supplies the complete writable part; missing required values fail, omitted optional values return to defined initial values. PATCH uses `application/merge-patch+json` and RFC 7396. Omission preserves a property; scalars replace; objects merge recursively; arrays replace in full; `null` removes a property where allowed. Preserve `0`, `false`, `""` and `[]` as explicit values. Treat an array as one field for concurrent edits. Do not convert a list to a dictionary for per-item updates.

Api preserves merge semantics. Application checks writable properties. Domain validates the proposed state. Infrastructure writes only the intended changes, using targeted SQL or MongoDB updates where supported. Do not replace a stale full snapshot for a partial edit. Concurrent changes to distinct fields must survive; the last successful write to the same value wins. Use an atomic operation for domain increments, not read-modify-overwrite.

**Selection.** Use `search`, `sort`, `order=asc|desc`, `offset`, `limit` and domain names for filters such as `closed` or `characterId`. Apply access restrictions first, combine distinct filters with AND, search designated Metadata, sort with an ID tie-breaker, then paginate. Without pagination return the full accessible selection. For paginated requests send `X-Total-Count` for the authorized filtered selection before pagination. Never load documents for ordinary list search.

**Documents.** Use `text/markdown; charset=utf-8` for GET responses and PUT requests. An absent file for an accessible entity returns `200` and empty text; an absent or unreadable owner returns `404`. An empty write removes the file. Otherwise write a temporary file and atomically replace the destination. No document PATCH, DELETE, ID or version. Where supported, `/secrets` has the same operations with independent GM authorization and `{entityId}.gm.md` beside the public file. A failed write to a live document must not be reported as successful cleanup.

**Settings.** GET returns effective settings; PUT replaces; PATCH merges. Return the resulting settings, not a separate option resource. No POST or DELETE. Renaming an option preserves its key or existing ID and all selections. Reject removing a referenced option with `409 setting_option_in_use` and `usageCount` unless an approved domain-specific rule says otherwise.

**Commands and failures.** Use POST at the action owner's `/commands` for domain operations outside CRUD. Use a flat object such as `{"command":"shift","days":15}` with camelCase command names. Return `201` with entity and `Location` for creation, `200` with a result or `204` without one. Use Problem Details with a stable `code`, not text parsing: `400` invalid input, `401` missing authentication, `403` forbidden action on a readable resource, `404` absent or unreadable resource, `409` domain conflict, `500` unexpected failure, `503` unavailable required dependency.

## 5. Route ownership and authorization

The following branches are relative to `/api/campaigns/{campaignId}`. They define ownership, not a requirement to implement every generic operation under every branch.

| Branch | Agreed scope |
|---|---|
| Campaign root | `/settings`, `/members`, `/members/{userId}`. No campaign `/data` or `/content`. |
| `/characters` | Collection `/settings` for default importance and `/commands` for generation. Under `/{characterId}`: `/content`, `/fields`, `/sheet`, `/assignments`, `/items`, `/skills`, `/commands`. Full reads include Data; no `/data` route. |
| `/catalog` | `/items`, `/skills`, `/creatures`. Creature owners expose `/content`, `/fields`, `/sheet`, `/items` and `/skills`. Item and skill `/settings` are a later catalog change. |
| `/world` | `/materials` with its own `/settings` |
| `/system` | `/template`, `/formulas`, `/views`, `/presentation`, `/materials` with its own `/settings` |
| `/calendar` | Singleton calendar and `/commands` |
| `/journal` | One record collection. `kind` distinguishes quests and promises; `closed` is the only completion flag. Description is Data. No configurable statuses or journal settings resource. |

`GET /characters/{characterId}/sheet` defaults to `mode=raw` (effective base fields); `mode=computed` adds calculations, modifiers and diagnostics. Neither is persisted Data. For characters and creatures, use only `PATCH …/fields` by key to edit or reset individual values. Removing a field changes only the template. Do not scan or clean up owners on a template edit. See the [Stage 3 contract](3_characters_contract.md) for all operations and the formula creation exception.

Compute campaign and character rights with the same rules used to authorize actions. Full responses add `permissions: {canWrite, canManageAccess}`. Do not store these flags, accept them on writes, add `canRead` or expose separate `/permissions` endpoints. Explicit membership and assignment collections remain distinct from effective permissions. Restrict child access by parent scope. A user with write access need not have access-management rights.

## 6. First stage: campaign, membership, settings, calendar and journal

### Data and ownership

* `Campaign`: integer generated primary key `Id`, required non-blank string `Name`. No owner, creator, operation ID, revision or additional descriptive fields. The campaign scopes other domains without embedding them in its response.
* `CampaignMember`: composite primary key `(CampaignId, UserId)`, foreign key to `Campaign`, boolean `IsAdmin`, index on `UserId`. No independent ID, user profile copy or cross-service database foreign key.
* `campaignSettings`: MongoDB `_id` is the campaign ID. Store `access.membersCanReadDefinitions` as a boolean. The application setting `Access:MembersCanReadDefinitions` supplies the default before a saved value exists. Apply the effective value to ordinary members' definition reads, not just the settings response. `Characters:DefaultImportance` belongs to character collection settings.

### Campaign, membership and settings API

`C = /api/campaigns`, `K = /api/campaigns/{campaignId}`. The response shapes are:

```json
{
  "metadata": { "id": 15, "name": "Ashlands" },
  "full": {
    "id": 15,
    "name": "Ashlands",
    "permissions": { "canWrite": true, "canManageAccess": true }
  },
  "membership": { "userId": 27, "isAdmin": true },
  "settings": { "access": { "membersCanReadDefinitions": true } }
}
```

The four labels above identify separate examples; none is a response wrapper.

| Method and path | Input | Success |
|---|---|---|
| `GET C` | `search` on name, `sort=id` or `name`, `order`, `offset`, `limit` | `200` Metadata array |
| `POST C` | `{"name":"Ashlands"}` only | `201` full campaign, `Location: /api/campaigns/{id}` |
| `GET K` | — | `200` full campaign |
| `PUT K` | Required `name` | `200` Metadata |
| `PATCH K` | Metadata merge patch | `200` Metadata |
| `DELETE K` | — | `204` |
| `GET K/members` | — | `200` membership array |
| `PUT K/members/{userId}` | Required boolean `isAdmin` | `201` with membership `Location` for insert, `200` for replacement; membership in either case |
| `DELETE K/members/{userId}` | — | `204` |
| `GET K/settings` | — | `200` effective settings |
| `PUT K/settings` | Complete settings | `200` settings |
| `PATCH K/settings` | Settings merge patch | `200` settings |

| Subject | List and create | Existing campaign |
|---|---|---|
| `User` | List memberships' campaigns; create with self as first administrator | Non-member gets `404`. Member reads campaign and settings. Administrator member also edits, deletes and manages members and settings. |
| `Group` | Both forbidden (`403`) | Administrative access only where `Group.Id == campaignId`; otherwise `404` |
| `Admin` | List all; create **without members** | Administrative access without membership, including granting membership after creation |

Commit campaign, singleton template Metadata named after the campaign, and initial membership for `User` only in one SQL transaction. No `administratorUserId`, `requestId` or `/creation/{requestId}`. Renaming never renames the template. Never synthesize a user ID for `Admin` or trust a client-supplied subject.

Serialize conflicting membership changes for the campaign in SQL. Recheck administrator membership before commit. Removal or demotion of the last administrator member returns `409 last_campaign_admin` without partial effects. Global and group privileges do not count. This rule does not prevent creation by `Admin`, migration without administrators or deletion of the campaign. In the same transaction as member removal, remove only that user's assignments in the campaign. Do not return the former assignment conflict or remove accounts, characters, authored objects or history.

### Calendar within the campaign domain

Move the calendar with the campaign in Stage 1. Keep `K/calendar` separate from the campaign response and campaign settings. Current date, rules and calendar calculations belong to this resource. Setting the date is an edit; shifting it is a command at `K/calendar/commands`. The twelve operations above exclude calendar and journal operations.

Use `GameDate(year, month, day)` as a shared domain value. The calendar calculates and interprets dates. Its operations do not query journal records, reject edits because of deadlines or convert deadlines into text. No shared calendar/journal write transaction, temporary counter store or intermediate compatibility adapter is required. Store the optional calendar as one MongoDB `campaignCalendars` document keyed by campaign ID.

### Journal as campaign content

Replace journal management in Stage 1. Reuse shared entity, collection and Data behavior. Keep `JournalRecord` independent of catalog entries and materials. Store title, kind, completion, author and deadline in SQL Metadata, description in MongoDB Data and participant relationships in SQL. `quest` and `promise` are values of `kind`, not distinct classes, stores or workflows. Close and reopen with a Metadata PATCH of `closed`.

Expose one `participants` array. Each link or free name carries `side` (`first` or `second`). Preserve order within each side. Neither side has a minimum size. Administrators may omit participants entirely; players must include a writable character on creation. Clients label the sides by kind; side labels do not change permissions or behavior.

The journal owns its dates and consults calendar rules when assigning a new numeric deadline. Never require a calendar revision. Preserve dates that no longer resolve and do not lose historical text. Journal reads remain independent of calendar availability.

### Deletion for all domains

Define each relationship as owned deletion, link removal, retention of historical information or a domain-specific restriction. No general cascade or prohibition. Authorize and validate first. Collect cleanup IDs before deleting rows, especially when MongoDB documents omit campaign ID. Each area supplies its owned rows, links and cleanup targets. A single campaign deletion coordinates them without calling every child's public API.

Commit SQL relationship changes, dependent rows, memberships and owner deletion in dependency order in one transaction. Never delete external data before confirming commit. After commit attempt to remove owned MongoDB documents, settings and files, including the campaign's directory for whole-campaign deletion. Missing data is harmless. Return `204` even if cleanup fails after commit. Inaccessible remnants may persist indefinitely. Do not add pending-deletion records, retries or a cleanup worker. This policy does not permit destroying migration sources or ignoring a failed edit.

## 7. Automatic transition and data protection

Support only the last pre-refactor storage structure, not an arbitrary sequence of past application releases. Use the existing MySQL and MongoDB connections, permanent file mounts and normal Compose update. Require no operator scripts, additional database creation, connection switch, intermediate service versions or conversion container. Keep the existing `/app/world-content` mount accessible in both local and deployment Compose. Isolate the target root from retained source directories, including during campaign cleanup. Persist it across container recreation.

1. Obtain exclusive write access to affected data before conversion. Inspect structure and durable migration state before running schema operations that might hide the source. Never execute the existing destructive legacy catalog startup reset on these stores.
2. For empty storage, initialize the schema required by this build without sample entities and record only the migrations it covers. For the recognized source, prepare separate target tables, collections and files. Isolate collisions before writing. Unknown, inconsistent or inaccessible storage is not a clean installation.
3. Use EF Core for schema changes. Infrastructure owns legacy readers and the cross-store transformations. Copy and transform rather than moving or clearing sources. Use stable IDs so interrupted work, including a failure between verification and marking completion, can safely repeat.
4. Compare identities, high-water marks, field values, links, access, configuration selections and actual text. Compare copied files byte for byte. Report unmatched data and unresolved discrepancies; do not silently discard or fabricate missing values. Report the failed conversion and safe identifiers, not credentials or document text.
5. Record each migration's completion durably in MySQL only after its checks succeed. Do not accept HTTP traffic until all migrations shipped in the running build are verified. Container start is not readiness. On failure stop startup; after correction the next startup retries unfinished work. A completed installation never reimports retained sources over subsequent edits.
6. Preserve originals until a separate explicit cleanup decision. Ordinary restarts and later releases do not authorize removal. Retention does not replace backup or permit lossless rollback once new writes begin. Normal runtime reads only the target format.

### Cumulative execution contract

Development is incremental; a production upgrade is a single Compose update. The final image must take the last pre-refactor installation directly to the final state in one successful startup. Do not require a previous development build to have run, even once.

* Package each domain migration with its implementation. Keep every earlier migration in later builds, including the final image. Give each a stable ID and an explicit execution order. Each step declares its input, dependencies, transformation and verification result. A step may consume a predecessor's output, never a side effect of serving requests in an intermediate release.
* Keep readers for prior data shapes and any required intermediate transformations inside Infrastructure. Coordinate EF schema changes with data steps so no schema change removes input needed by a pending step. Earlier steps must remain executable after the current domain classes change.
* On startup, compare the ordered steps shipped in this build with the durable per-step history. Skip the verified prefix, run the first unfinished step, verify and record it, then continue in order. Never use a single “converted” flag that would suppress later additions. Stop on inconsistent history or failure; do not run dependent steps. Retry safely even after writes succeeded but the completion record was not committed.
* A development build can serve once its own chain is complete. It must not mark future domains migrated. In production the full chain is packaged together; there is no intermediate serving window between migrations.

### Required source mappings

| Source | Destination and invariant |
|---|---|
| `Campaigns.Id`, `Name` | `Campaign.Id`, `Name`. Preserve the next auto-increment value including gaps above the largest surviving ID. |
| `Campaigns.MetadataRevision`, `Campaigns.CalendarRevision` | Omit campaign counters. Do not create a transitional calendar counter. |
| `CampaignCalendars` | Transfer ownership, rules and current game date with campaigns and journals. Preserve absence and calculated results. Do not convert deadlines during calendar migration. |
| `Campaigns.CreationRequestId`, `CreatedByType`, `CreatedById` | Omit. Never infer ownership or membership from these fields. |
| `CampaignMembers.CampaignId`, `UserId`, `IsAdmin` | Preserve in `CampaignMember`, including signed IDs and campaigns without administrators. Omit `MetadataRevision`. |
| Existing application defaults | Preserve effective member definition access and character importance at transition in their respective scopes. |
| `CampaignTemplates`, `campaignTemplates` | Preserve the singleton, its name and field order. Never rerun new-campaign initialization over it. Map legacy UUID references to unique keys, retaining type compatibility. |
| `CharacterMetadata`, `CharacterAssignments`, `characterSheets` | Preserve owners, grants and base values. Move short descriptions to SQL and Markdown to files. Keep individual virtual fields and overrides only in preserved sources; remove them from live calculations. |
| `FormulaMetadata`, `formulaContents`, `skillContents`, `characterSkillContents` | Preserve formulas, live skill configuration and captured modifier snapshots. Convert both targets and bindings to keyed references. |
| `ViewMetadata`, `viewContents`, `campaignPresentationConfigs` | Preserve view identities, trees, assignments and parameters; convert Widgets and known field references to Layout and keys. |
| `WorldMaterials` and existing files | Use `Scope` to select the destination table and `Kind` to select a type within that collection. Preserve visibility, tags and the separate main and GM documents per the [Stage 2 mapping](2_plan.md#72-exact-source-mapping). |
| `BestiaryCreatures`, `bestiarySheets` | Preserve rules, ranges, choices and groups; extract short descriptions and Markdown; create no character rows. |
| `JournalRecords`, `JournalParticipants` | Preserve `Closed` verbatim, kind, sides, ordering, authorship, dates and historical text. Move description to Data. Leave `JournalStatuses` and `JournalRecords.StatusId` in the preserved source only; neither determines completion. |

`001_CampaignCalendarJournal` has one completion record for campaign, calendar and journal together. `002_WorldSystemMaterials` consumes its verified result and has one separate completion record for both material collections and their files. `003_CharactersAndGameSystem` consumes the live 002 result and covers the entire [Stage 3 conversion](3_migration.md), including skill references. Retain frozen predecessor schemas, readers and verification. Run all three steps in order on a direct upgrade. Each stage must specify every source field's destination, transformation or approved omission, including dependencies and recovery, before its transfer can be released.

## 8. Public transition and consumers

Update the Gateway method and path table, forwarding and token policy in the same backend iteration as each affected endpoint. Forward query, body, content type, status, `Location`, pagination headers and Problem Details. Preserve `application/merge-patch+json`, raw Markdown and empty bodies. Never broaden a token grant by merging multiple actions behind a route. Deny unregistered token operations; verify the caller through the existing authentication boundary.

* **Campaign Web:** remove the administrator ID input, creation request key, status polling and revision payloads from migrated flows. Read permissions from full entities and distinguish Metadata-only write responses from full reads. Adapt the campaign API client, member management and settings callers without unrelated screen redesign.
* **Web BFF:** replace separate permission reads in player-screen assembly, update presentation paths and adapt sheet consumption. Do not infer write rights from list membership.
* **MCP:** update its Gateway client, tool schemas, operation scopes and examples for changed paths, settings, document transport and write semantics. Do not continue requiring removed revision or request fields.
* **Bots:** keep `GET /api/campaigns/{campaignId}/characters/{characterId}/computed-sheet`, including Gateway authorization. Adapt the shared computed result at the API boundary. Before switching, pin observed parameters, types, errors, description, base and virtual fields, modifiers, diagnostics and the meaning of any consumed `contentRevision`, `templateContentRevision`, `formulaContentRevisions` and field type markers. Do not substitute invented constants or maintain a second evaluator. Unresolved bot dependencies block that switch.

No other legacy aliases are required. Inventory affected callers before removing an operation. Retire obsolete proxies and update the current service, Gateway and consumer documentation when behavior is verified.

## 9. Execution and verification requirements

Each scheduled increment must produce a usable public operation with real persistence, not just projects, interfaces or a migration skeleton. Keep code, checks and documentation traceable to the scenario. Compile production first; for the target host use `dotnet build Source/Campaign.Host/Campaign.Host.csproj` from the service directory. Run the final standard `dotnet build CampaignService.sln` there. Verify the service image with `docker build -f apps/backend/campaign-service/Dockerfile apps/backend` and affected Gateway with `make build-api-gateway` from the repository root. Update build inputs together with project relocation.

Inspect existing scenario coverage before changing tests. Update only expectations changed by approved behavior and keep unaffected domain assertions. Where a new domain outcome warrants an uncovered primary scenario, verify that outcome with real rules and replace only external dependencies. Compile before test work; run only selected permitted unit scenarios. Record what was actually checked, including any missing migration or compatibility evidence. Do not infer runtime results from compilation. Do not schedule live cross-service, integration or browser runs as part of this plan. Final user acceptance follows the entire agreed implementation and technical checks, not individual increments.

### Migration evidence at each domain boundary

Use isolated development copies, never the active production stores. Keep a consistent pre-refactor baseline covering MySQL, MongoDB and files. Record the build, source state, ordered migration IDs, applied and skipped steps, verification results and any unresolved differences. Check the following paths after every domain stage, including the last:

| Path | Required evidence |
|---|---|
| Direct | Start the current image alone on a fresh baseline copy. All accumulated steps execute in order. Verify the newest mapping separately as well as the full result. No intermediate image or manually prepared data is used. |
| Incremental | Continue from the previous development stage on a separate copy derived from the same baseline. Only newly required work runs. Compare identities, values, links, access, settings and file contents with the direct result for the same inputs. For the first stage, the starting point is the baseline. |
| Recovery | Interrupt an unfinished step, restart and confirm that completed steps are skipped, unfinished work is safe to repeat and no dependent step runs early. Restart again after an ordinary target edit and confirm it is not overwritten. |
| Readiness | Establish that the converted domain is available through the real API and retained domains still operate. Record any missing evidence separately from build results. This is a technical checkpoint, not user acceptance or production deployment. |

The final direct run is mandatory evidence of upgrade readiness. Success on a development database that has already passed through earlier images is not a substitute.

## 10. Initial delivery stages — intentionally incomplete

Each stage replaces one domain or a group of closely related domains and ends with a working Compose build for development, not a production release. Retain the existing implementation of unmigrated areas, adapting their dependencies at the outer boundary where needed. Keep one authoritative write path per domain: no dual writes, duplicate public aliases or dependencies from the new core on legacy code. Protect the original baseline separately from the mutable development copy.

| Stage | Plan | Result at the development boundary |
|---|---|---|
| 1 — Campaign, calendar and journal | [Stage 1 plan](1_plan.md) | The twelve campaign operations, calendar and journal use the new architecture. One migration transfers all three. Other areas use the new campaign access rules. |
| 2 — World and system materials | [Stage 2 plan](2_plan.md) · [HTTP contract](2_materials_contract.md) | Both collections support Metadata, independent main and GM documents, visibility, tags and configurable types through 26 operations. One migration transfers both without replaying Stage 1. |
| 3 — Characters and game system | [Stage 3 plan](3_plan.md) · [HTTP contract](3_characters_contract.md) · [Migration](3_migration.md) | A single keyed template, formulas, characters and grants, raw and computed sheets, skill modifiers, Bestiary and generation, Layout views and assignments. One migration updates every affected owner and reference. |

Keep cross-stage requirements here. Put iteration boundaries, affected consumers, transitional dependencies, source mappings and exit evidence in `<stage>_plan.md`. Stage numbers identify work packages, not application versions or per-endpoint migrations.

## 11. Boundary for extending this plan

Stage 1 owns campaign DELETE, including all currently retained child formats. Each later domain stage replaces its own cleanup mapping in the same increment that changes its storage. Never omit a child or delete a preserved migration source. Final production conversion and coordinated client cutover remain outside the initial schedule.

Before adding another stage, define its user result, exact contracts and permissions, shared implementation and necessary differences, field and relationship ownership, deletion, complete migration mapping, affected callers, dependencies, exclusions and observable exit evidence. Catalogs, attribute schemas, group ownership, inventory instances and the corresponding Bestiary choices still require their own migration plan. Start from the keyed skill references and live collections established by 003, not their archived predecessors. No later stage count or release date is assigned here.

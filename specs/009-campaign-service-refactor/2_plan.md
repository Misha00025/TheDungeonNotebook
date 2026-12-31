# Stage 2 — World and system materials

**Status:** Technical plan for review · **Date:** 2026-12-31 · **Delivery:** Backend development build

**Inputs:** [Specification](spec.md) · [Cross-stage requirements](0_plan.md) · [Stage 1 predecessor](1_plan.md) · [Material HTTP contract](2_materials_contract.md)

## 1. Outcome and boundaries

An API client can manage two flat collections within a campaign, classify materials using editable types and free-form tags, and read and write main and GM-only Markdown independently. Renaming a type does not rewrite materials. Making a material public makes its card and main text available to campaign members without disclosing its secrets. A GM-only material is a complete resource, not a draft.

Deliver the same 13 operations for each collection through Campaign Service and Gateway. Replace the [current world and system routes](../../apps/backend/campaign-service/docs/world-content.md) together. The [target contract](2_materials_contract.md) defines requests, responses, filters, default keys, grants and errors. This delivers S2c using the shared rules in S3–S7. The service remains one application with the five existing projects. Paths beginning with `Source/` or `Tests/` below are relative to `apps/backend/campaign-service/` unless another project is named.

Do not introduce a material hierarchy, link graph, tag dictionary, per-player visibility, editorial workflow, per-type endpoints, material Data document or cross-collection move. Do not migrate characters, creatures, catalogs, sheets or game mechanics. Keep their existing contracts, Redis dependencies and the bot `computed-sheet` operation intact. Web and MCP implementation are separate from this Backend stage.

### Constitution check

| Concern | Decision |
|---|---|
| Ownership | Campaign Service owns identity, visibility, classification, documents and deletion. The route chooses the collection; a user-defined type cannot change ownership. |
| Trust | Gateway authenticates, applies the exact method, route and token restrictions, and supplies verified identity. Campaign Service checks campaign access, visibility and management rights, including on direct document reads. |
| Compatibility | This is a breaking replacement, not a second version. Preserve existing identities, access, tag order and text. Coordinate consumers before release. Do not switch production users to an intermediate build. |
| Reuse | One material workflow, one SQL implementation for both mappings, one settings workflow and one Markdown implementation. The differences are addresses, storage owners, default types and PAT namespaces. |
| Verification | Distinguish builds, selected domain checks, migration comparisons and client readiness. Stage 1 evidence is not evidence that these new operations or permissions work. |

## 2. Iterations

Deliver A → B → C. Each iteration exposes a usable Backend result through real Gateway routes and real target storage. Use disposable development copies. Each iteration includes its own service and Gateway changes, affected checks and documentation as specified in §8. Never run old and new material writers on the same stores.

| Iteration | New operations per collection | Cumulative operations across both collections |
|---|---|---|
| A — Manage and discover materials | `GET` and `POST` collection; `GET`, `PUT`, `PATCH`, `DELETE` material; `GET` settings | 14 |
| B — Edit independent documents | `GET` and `PUT` on both `/content` and `/secrets` | 22 |
| C — Configure material types | `PUT` and `PATCH` settings | 26 |

### A. Manage and discover materials

**Dependency:** the Stage 1 host, membership decisions, SQL owner and migration history. **Result:** an administrator can create a material with or without a default type, change its visibility, search, classify and delete it. A member can find only public cards.

Switch both SQL owners, list and Metadata operations, visibility, effective settings reads, Gateway grants and campaign cleanup together. Provide the full `002` conversion from §7, including copying and verifying documents before marking the step applied. This prevents a material or campaign deletion in A from affecting original files. Remove old runtime routes rather than forwarding them to a mixture of stores. Document HTTP editing belongs to B; changing the type list belongs to C. No intermediate build is a client cutover candidate.

**Exit:** create a GM-only card, observe its absence from a member's search and count, make it public and find it by one tag and its type. Clear its type without changing tags. A system ID cannot be opened through the world collection. Deletion removes the card and leaves other owners and retained sources intact. Apply the migration checks in §9 before relying on converted data.

### B. Edit independent documents

**Dependency:** A's live owners, file layout, verified copies and deletion path. **Result:** an administrator can edit or clear either document on an imported or new material. A member can read only the main text of a public material.

Expose the shared document operations of §5, including raw transport through Gateway. Do not add a second file conversion, change settings or recreate Metadata when a text write fails.

**Exit:** changing Secrets leaves the main document and visibility unchanged. Clearing the main document leaves its owner and Secrets intact. Restricting visibility immediately hides the main text from members. Neither absent files nor storage failures reveal the existence of restricted documents.

### C. Configure material types

**Dependency:** A's selection and effective settings, B's complete material interface. **Result:** an administrator can add, rename, reorder and remove unused types in one collection without changing the others.

Complete settings writes and usage checks in §4. Use the same selection validation for default and user-defined keys. No per-option CRUD, extra migration or seeded settings documents.

**Exit:** assign a new type, rename and reorder it, then read the same selection and documents. Removing the in-use key fails with the correct count and saves none of the submitted changes. Clearing the last selection permits removal. An explicitly empty list survives restart. Complete the cumulative development checkpoint in §9 using the final image.

## 3. Shared implementation and persistence

### Layer boundaries

| Owner | Implementation decision |
|---|---|
| `Campaign.Domain` | Model `WorldMaterial` and `SystemMaterial` as distinct concrete entities sharing an unmapped material base for common fields, validation and changes. Model a type as a scoped `{key, name}` value. Keep permissions, drivers, JSON parsing and paths out of the model. |
| `Campaign.Application` | Use one material workflow for both collections. Supply the collection selected by the route, not a type switch for every operation. Use `ICampaignAccess`, `ListRange`, `WritableFields` and `PostCommitCleanup` from Stage 1. Define narrow operations for SQL selection and mutation, scoped type settings and owner-authorized Markdown. |
| `Campaign.Infrastructure` | Keep `Source/Persistence/CampaignDbContext.cs` as the sole runtime context. Map the two concrete types as independent EF roots with shared Fluent configuration and a common typed query/write implementation. Do not register the base as an EF entity. Implement MongoDB, file and migration operations here. |
| `Campaign.Api` | Put one `MaterialsController` in `Source/Campaign.Api/Http/`. Bind the area to one of two known owners. Use the Stage 1 subject reader, `WritableObjectReader` and `CampaignApiExceptionHandler`. Transport code does not decide access or select physical stores. |
| `Campaign.Host` | Update composition in `Source/CampaignApplication.cs` and startup registration. Remove old material registrations and controller discovery. `Campaign.Host.csproj` links `Source/Http/` and `Campaign.Infrastructure.csproj` links `Source/WorldContent/` and `Source/Persistence/`; moving files alone does not retire the old code. |

Use `api/campaigns/{campaignId:int}/{area:regex(^(world|system)$)}/materials` following the bounded alternative already used for bestiary catalog operations. Bind the item segment as `{materialId:guid}`. Generate `Location` from the matched collection and assigned UUID, never from a type name. Gateway uses literal paths, not this route constraint.

In A retire `Source/Http/WorldMaterialsController.cs`, `Source/Http/SystemMaterialsController.cs`, `EfWorldMaterialStore` and all old material registrations. The old `WorldMaterialService`, interface and DTOs must have no live callers. If combined document scenarios still refer to these types with their fake store, remove the types in B when those scenarios switch; do not disable the scenarios or retain an old SQL mapping. Keep the historical schema and `WorldContent:RootPath` binding required by `001`. Do not modify the migration's historical model to match the new CLR entities. Remove the material dependency on `RedisOperationExecutor`, not the executor required by other domains.

### Storage owners

| Property | World | System |
|---|---|---|
| Active MySQL table | `WorldMaterial` | `SystemMaterial` |
| MongoDB settings collection | `worldMaterialSettings` | `systemMaterialSettings` |
| Directory under the live campaign root | `world-materials` | `system-materials` |
| Initial type keys in order | `lore`, `organization`, `location` | `rule` |
| Gateway grant prefix | `world` | `system` |

Resolve these differences once at the relevant boundary. Do not build an open-ended resource registry or let request data supply table, collection or directory names.

**MySQL.** Both tables have the same columns. Use the service's UUID mapping (`char(36)`) for `Id`, a server-assigned primary key. `CampaignId` is a required integer FK to `Campaign.Id` with restricted deletion. Use required `longtext` for `Title` and `Description`, nullable `longtext` for `TypeKey`, a required JSON array of strings for `Tags`, and required boolean `IsPublic` defaulting to false. Index `(CampaignId, IsPublic)` for scoped selection and ownership. No discriminator, shared base row, duplicated type name, `Kind`, `Scope`, revision, settings table or per-tag entity. `TypeKey` is a local option reference, not a foreign key to an independent SQL entity.

**MongoDB.** At most one settings document per campaign in each collection. Its integer `_id` is the campaign ID. Its only domain field is the ordered `types` array at the root. Use the default arrays in the contract when absent. Never create settings while reading, creating a campaign or importing the initial types. Preserve saved `[]`. No per-material MongoDB document.

**Files.** Keep the configured `WorldContent:RootPath` as the existing persistent mount `M`. The live root is `M/content`, separate from the numeric source directories. Use `M/content/{campaignId}/{directory}/{id:N}.md` and `{id:N}.gm.md`, where `N` is the lowercase 32-digit UUID without hyphens. Public IDs remain hyphenated UUID strings. Neither a type change nor a title edit moves a file. Both `apps/backend/docker-compose.yaml` and `deploy/backend/docker-compose.yaml` already mount `/app/world-content`; keep the live and retained trees on durable storage without a new service or connection.

## 4. Access, selection and writes

### Access and selection

1. Use the Stage 1 campaign decision, including membership, matching group, trusted global administrator and campaign restriction. Do not reuse the system definition-read flag for system materials. Administrators manage all materials and both type lists. Ordinary members read the complete effective settings and only public Metadata and main text. Never include material counts in member settings.
2. Select the table by the route. Apply `CampaignId` and the administrator-or-`IsPublic` predicate in SQL before filters, count and pagination. Use that same scope for card and document ownership checks. Do not look up a UUID across tables as a fallback. Reject administrator-only actions without exposing GM file presence.
3. Keep the list SQL-only. Match `typeKey` exactly, without reading settings for every list. Compare `tag` against whole array elements. Search each decoded tag separately, not JSON punctuation or an escaped serialization. Use a correlated `EXISTS` over MySQL 8 `JSON_TABLE` for tag matching; never multiply the outer rows. Bind filter values, escape literal search metacharacters and use case-sensitive, exact comparisons for keys and exact tags. Preserve literal case-insensitive substring search for titles, descriptions and individual tags, including Cyrillic.
4. Reuse Stage 1 range validation and ordering conventions. Derive the filtered count and page from the same authorized query. Project only Metadata. Material reads and document edits must not depend on MongoDB merely to display the selected key.

### Metadata mutation

Use the common JSON reader to distinguish omitted properties, explicit `null`, `false`, `""` and `[]`. Validate the resulting state in Domain. POST writes only the SQL owner. PUT replaces writable Metadata. PATCH updates only addressed columns and treats `tags` as one list. Do not rewrite an old snapshot, recalculate a document version or refetch unrelated parts. Changing visibility is an ordinary Metadata change. Preserve `false` explicitly and serialize a cleared `typeKey` as `null` even if other responses omit nulls.

Validate a supplied non-null selection against the effective type list of the same campaign and collection. Clearing a selection and edits not supplying a type do not require a settings read. A failed validation writes nothing. Reject unavailable settings storage rather than treating an unknown key as a default. Do not normalize, deduplicate or reorder tags on save or migration.

### Shared settings and concurrent selections

Reuse the campaign settings pattern for access, effective defaults, PUT/PATCH and missing-versus-failed reads. Extract the common behavior used by `CampaignSettingsApplicationService` and both material scopes instead of copying the campaign service twice. Retain the campaign-specific boolean validator and wire shape. Use one material type-list validator and one MongoDB adapter parameterized by the two known collections. A client supplies the local key; display names and positions never generate or identify keys.

For selection changes and removal of configured types, serialize the **check and write**, not just the individual SQL statements:

1. Acquire the existing `CampaignRowLock` inside the SQL transaction before taking the access and selection snapshots. Follow the same campaign-first order as membership change and campaign deletion. Recheck authority under the lock. Creation, material mutations and settings writes that can affect usage must participate in this ordering.
2. A material write assigning a type reads the current effective list under the lock, validates the key and commits its SQL change before releasing the lock.
3. A settings write compares the proposed list with the current effective list. Count references to removed keys in the corresponding SQL table, scoped by campaign, including GM-only materials. Use the same exact key comparison for lookup, grouping and filtering; do not let the database's default case or accent folding merge distinct keys. Never consult another collection. On conflict extend the existing `CampaignApiExceptionHandler` mapping to return the contract's `key` and `usageCount` alongside `code`; do not write part of the list.
4. If allowed, write the entire array in one acknowledged MongoDB update while holding the campaign lock. An omitted list on PATCH is a no-op. No SQL copy of settings, rewrites of selected rows, client revisions or distributed transaction. Do not release the lock between validation and the write.

This orders normal competing requests across service instances: either the assignment wins and removal conflicts, or removal wins and the assignment fails validation. The SQL lock does not roll back an external write. On a lost acknowledgement report an unknown outcome rather than claiming rollback or replaying the request. Re-read effective state before resolving the outcome. Never silently clear a stored reference because its definition could not be read.

## 5. Markdown and deletion

Implement one document workflow for the main and GM documents of both owners. Application selects the permitted document after checking the campaign and owner. Infrastructure derives the path from trusted identifiers and the document kind. Do not pass an arbitrary path through an application interface. Do not conflate main text with public visibility: a GM-only material also has main text.

For writes, check access before staging any bytes. Prepare non-empty bytes in a unique temporary file in the destination directory. Before final replacement or clearing, take the same campaign row lock used by deletion, recheck campaign authority and the live material, then atomically replace or remove only the chosen file while holding the lock. Discard the temporary file on failure. Never recreate an owner deleted while preparing a write. Treat only a genuinely absent document as empty; inaccessible storage or invalid data is a failure. Do not trim, reformat or serialize Markdown as JSON. No material-wide file version, Redis lease or permanent lock file.

| Operation | Before confirmed SQL commit | After confirmed SQL commit |
|---|---|---|
| Delete one material | Check authority and scoped ownership. Capture the live document addresses. Remove only the matching SQL row. | Attempt both file removals independently. Keep the type list, other materials and retained sources. |
| Delete a campaign | In `EfCampaignDeletionStore`, replace deletion from the plural source table with scoped deletion from both live tables before deleting the campaign. Preserve the Stage 1 transaction and other child rules. | Extend `CampaignDeletionApplicationService` and its cleanup adapter to remove both settings documents and **only** `M/content/{campaignId}`. Preserve other cleanup operations and isolate their failures. |

Retire the call from `MongoCampaignDeletionCleanup` to `WorldMaterialService.DeleteCampaignBodiesAsync`: it recursively deletes `M/{campaignId}`, which becomes a retained source. Do not substitute deletion of the entire mount. On rollback or unknown commit do not remove files or settings. Once deletion commits, the owner is inaccessible and cleanup failures do not change `204`. This guarantee does not apply to a failed edit of a live document.

## 6. Gateway and consumer transition

Update `apps/backend/api-gateway/configs/routes.yaml`, `pat_policy.py` and affected hooks in the same iteration as the service. In A remove the full `/world/{kind}` and `/system/materials/rules` route families, including their `/body` and `/secrets` variants. Remove the corresponding old PAT entries and the fixed world-kind check. Do not leave a wildcard that captures `materials`. For each literal collection register `/settings` before `/{materialId}`. Register only the methods delivered in that iteration.

Keep required authentication, `campaign_upstream`, `campaign_response`, verified `X-Subject`, campaign restriction, `no-store` for PATs and deny-by-default behavior. Preserve the query, raw body including zero bytes, content type, status, `Location`, `X-Total-Count` and Problem Details. Never treat a JSON-looking Markdown string as JSON.

Use the contract's exact grants without new grant names or a general `/system` permission. A type list is collection configuration: reading uses the area's read grant and replacing it uses update, subject to campaign rights. An empty main document is an update.

For Secrets, a zero-byte PUT now removes the file rather than storing a versioned empty file. Preserve the delete grant for that action. `main.py` checks route registration and `handlers/auth_strategy.py` currently checks a fixed grant set before proxying. Keep the route registered, check the token and campaign normally, and for this exact PUT resolve `delete` versus `update` from the actual bytes before forwarding. Supply the empty-body decision at the asynchronous request boundary to the existing policy check; do not consume the stream twice, trust a length header, trim whitespace, require both grants or accept either grant unconditionally. A delete-only token cannot write text; an update-only token cannot invoke the former secret deletion through an empty PUT.

| Consumer | Required handoff before client cutover |
|---|---|
| Campaign Web, `apps/web/apps/campaign/src/workspace/` | Change `api.ts`, `types.ts`, `WorldMaterialRef.ts` and collection, navigation, editor and player-reference callers from fixed kinds to collection plus ID. Use settings for labels and order. Preserve references across type edits. Replace revision payloads, `isPublished`, document envelopes and secret DELETE. Keep confirmed Metadata if a separate document save fails. |
| Web BFF | The generic proxy transports campaign calls. Check `apps/bff/web/config/appsettings.json` and `Source/Upstream/GatewayHeaderTransforms.cs` under that project: the current response allowlist lacks `X-Total-Count`. Include that header in the separate BFF handoff for paginated browser reads. Preserve Markdown, empty writes, merge patch and `Location`. |
| MCP, `apps/tdn-mcp/src/tdn_mcp/` | Adapt `gateway.py`, `contracts.py`, `results.py`, `tools/common.py`, `tools/world.py` and `tools/rules.py`. Update the shared calls in `tools/materials.py` for both consumers. Replace fixed category paths and revision-based read/modify/write with scoped keys, direct patches and raw documents. Clear Secrets with a zero-byte PUT. Separate create from text writes and report partial success with the created ID. Do not retry an uncertain create. |
| Other domains and bots | No permission, sheet, presentation, calculation or route changes. Keep the existing bot response and authorization. |

Backend readiness requires the Gateway changes and a precise handoff, not implementing Web, BFF or MCP in this stage. Do not claim coordinated client readiness while old consumers still use the replaced contract.

## 7. Automatic migration `002_WorldSystemMaterials`

### 7.1. Extend the existing chain

Keep `CampaignMigrationHostedService` and the database-scoped MySQL named lock. Register the new step alongside `CampaignCalendarJournalStep` in `Source/Campaign.Infrastructure/Migrations/`. The same connection owns the lock across both steps. Stop the old writer before conversion. On lost ownership stop startup; do not reconnect midway. No HTTP between steps, intermediate image, operator script, new database, connection change or migration container.

| Order | `DataMigration.Id` | `__CampaignMigrationsHistory.MigrationId` |
|---|---|---|
| 1 | `001_CampaignCalendarJournal` | `20261229000100_CampaignCalendarJournal` |
| 2 | `002_WorldSystemMaterials` | `20261231000100_WorldSystemMaterials` |

`CampaignMigrationRunner` currently resolves step 001 directly, expects the entire EF history after any completed step and hard-codes 001 in `MarkAppliedAsync` and its recovery read. Replace those assumptions with ordered execution of the two explicit step pairs. Pass the current ID into recording, confirmation and diagnostics. Do not add a second runner or a global success flag.

- Validate both histories as ordered prefixes of the packaged pairs. If `n` data steps are applied, require exactly `n` EF rows, or `n + 1` only when the next step has a durable started row and recorded DDL. Permit at most one unfinished data row, at the end. Reject gaps, unknown IDs, an EF row ahead of its started step, or a completed data step without its EF row.
- Skip applied steps without comparing retained sources to live edits. A database with exactly 001 applied and its one EF row is a valid predecessor, not a failed installation. When migrations are disabled, require both complete pairs; perform no writes.
- Keep the frozen 001 `Up` operations, target model, source readers and verification intact. They must still build the predecessor, including `WorldMaterials`, on empty stores. Bind the runtime snapshot and design-time model to the new active schema; do not change the 001 model builder to produce it. The 002 EF migration must not turn a generated table rename or drop into loss of the source.
- A fresh install runs 001 in its existing empty mode, then 002 against that initialized predecessor. Step 002 always consumes the Stage 1 schema (`SourceKind = upgrade`), even with zero materials. Do not infer that a previous `empty` mode means there are still no materials. The empty predecessor table is inactive after conversion. No sample entities, prewritten settings or placeholder files.

### 7.2. Exact source mapping

Read the **live Stage 1** `WorldMaterials` rows, not a pre-001 campaign archive. Preserve material UUIDs even if the campaign or material was created after 001. Each source row produces exactly one target row.

| Source `Scope` | Source `Kind` | Target table | `TypeKey` |
|---|---|---|---|
| `world` | `lore` | `WorldMaterial` | `lore` |
| `world` | `organizations` | `WorldMaterial` | `organization` |
| `world` | `locations` | `WorldMaterial` | `location` |
| `system` | `rules` | `SystemMaterial` | `rule` |

| Source | Destination or reason for omission |
|---|---|
| `Id`, `CampaignId` | Same UUID and integer owner. Join the live `Campaign.Id`. Never allocate replacement IDs. |
| `Scope`, `Kind` | Select the table and default key as above. No active discriminator or enum. Freeze this mapping with 002; a change to future defaults must not invalidate existing selections. |
| `Title`, `Description` | Copy exact strings into SQL Metadata, including empty descriptions. |
| `Tags` | Decode the legacy JSON text to a string array. Preserve every value, order and multiplicity. Compare decoded arrays, not serialization whitespace. |
| `IsPublished` | Copy the boolean unchanged to `IsPublic`. False means GM-only; never discard these rows as unfinished. |
| `MetadataRevision` | Leave only in the retained source. No target counter. |
| `M/{campaignId}/{id:N}.md` | Copy exact bytes to the selected live main path in §3, including legacy zero-length files. |
| `M/{campaignId}/{id:N}.gm.md` | Copy independently to the corresponding GM path when present. Preserve absence. Never substitute one document for the other. |
| Old lock and temporary files, Redis operation snapshots, computed body versions | Not authored data. Do not import them or purge their stores. No replay or version lookup on the new routes. |

### 7.3. Ordered execution and recovery

1. **Preflight under the lock.** Confirm the predecessor histories, table shape, keys, owning FK, campaign joins and accessible MongoDB and file roots. Inventory source rows and both file kinds by campaign and ID. Check allowed scope/kind pairs, valid tags, readable UTF-8 and unambiguous ownership. A legacy main file was required, unlike new optional Content: do not convert a missing source body to successful empty text. Reject unknown pairs, missing owners, mismatched paths, unexplained material files or unavailable stores with safe identifiers, never document text. On an empty install with no source files, allow creation of the configured directory under an accessible parent.
2. **Claim the conversion.** Before first write reject unowned target tables, live material files and nonempty target settings collections. Record `002_WorldSystemMaterials` with null `AppliedAt` before target DDL or file writes. An existing unfinished row permits only the recognized partial states below. Do not infer success from table existence or counts.
3. **Prepare the two SQL tables.** Use the new EF migration's operations and the same provider as the active context. Create missing tables, keys, indexes and restricted FKs to `Campaign`. Inspect each existing object before continuing. MySQL may commit DDL independently; recognize exact completed operations and stop on conflicting shapes. Do not rely on one rollback for DDL, SQL rows and files.
4. **Copy Metadata.** Insert missing rows by original ID into the selected table. An existing target row must match all mapped values and not have a second copy in the other table. Reject extra or divergent rows. Do not call ordinary POST, regenerate types, overwrite target changes or truncate on retry.
5. **Copy documents.** Use a temporary file beside the target, finish the copy and publish without overwriting an existing destination. On retry compare an existing final file byte for byte; resume missing files only. Reconcile only known unfinished migration temporary files. Treat differing bytes, unexpected GM files or an incorrect directory as conflicts. Never rename or erase the originals.
6. **Isolate the source.** Verify copied ownership and document pairs before detaching the restrictive `WorldMaterials.CampaignId → Campaign.Id` FK (baseline name `FK_WorldMaterials_Campaign_CampaignId`). Identify it by its actual table, columns, target and delete rule, not solely by generated name. Preserve the source `CampaignId` values, rows and other source structures. Accept the absent FK only on a recognized retry after the copy checks. Verify the two live FKs remain enforced and no unexplained cross-boundary FK exists. Never disable FK checks or reattach an archive to a live owner.
7. **Record and verify.** Confirm the DDL and record the 002 EF row once. On restart after that write still run the unfinished data checks. Compare both directions of the full row mapping, type resolution, visibility, ordered tags, main and GM bytes and absence, including unchanged originals. Verify the default settings read path requires no seeded documents. Mark only 002 applied after all checks pass. Resolve lost acknowledgements from the matching durable row under the lock. Serve only after the full chain is confirmed.

After success, new writes and cleanup use only the live tables and `M/content`. A restart must not recreate a removed type, deleted material, cleared file or deleted campaign from retained sources. A failed conversion is not post-delete cleanup: it must stop startup and keep its inputs for recovery.

## 8. Affected checks and build order

Apply the project verification rules separately to A, B and C. Check the existing scenario and its observable assertions before deciding on test changes. These are coverage targets, not a request for a test per route.

| Iteration | Existing evidence and required adjustment |
|---|---|
| A | `Tests/WorldMaterialServiceTests.cs` covers member search and hidden cards; retain the result, isolation and exact tag assertions. Replace obsolete creation replay expectations with the approved creation semantics. `Tests/CampaignDeletionServiceTests.cs` currently operates on the old directory; retain other-campaign protection and distinguish retained from live files. `Tests/CampaignDbContextModelTests.cs` assumes one EF migration; check the two-step sequence without losing the frozen-001 and non-destructive checks. `Tests/HostingTests.cs` checks registration and configuration, not actual conversion. |
| B | Preserve the existing world and system scenarios for exact main text, independent secrets, member denials and owner isolation. Adapt writes to raw documents and empty clearing, not version conflicts. Do not drop combined card/document assertions while separating the old create workflow. |
| C | Check existing settings coverage against the selected material type lifecycle. If uncovered, the main new domain scenario is an administrator renaming a selected type and being denied its removal without changing the material or list. Use real selection and usage rules. |
| Each Gateway change | Adapt relevant cases in `tests/test_campaign_routes.py`, `tests/test_campaign_hooks.py` and `tests/test_personal_access_tokens.py` under Gateway. Extend the existing controller parity reader to expand the bounded world/system route into literal paths. Preserve exact method parity, scope and denial assertions; do not exempt the shared controller. |

1. Finish each iteration's production changes, including Gateway. From `apps/backend/campaign-service/` run `dotnet build Source/Campaign.Host/Campaign.Host.csproj`; from the repository root run `make build-api-gateway`. Resolve failures before test changes.
2. Only after the production gate, adapt affected scenarios and any permitted uncovered main domain scenario. Compile changed .NET tests with `dotnet build Tests/CampaignService.Tests.csproj`, then run only selected cases with `dotnet test Tests/CampaignService.Tests.csproj --no-build --filter "<selected cases>"`. Select affected Gateway cases by fully qualified `unittest` name from `apps/backend/api-gateway/tests/`. Repeat the production gate after any further production change.
3. Finish with `dotnet build CampaignService.sln` from the service directory, then `docker build -f apps/backend/campaign-service/Dockerfile apps/backend` and `make build-api-gateway` from the repository root. Record actual commands, locations and results. Keep each completed iteration in its own commit.
4. Update verified behavior in the service `README.md`, `docs/README.md`, `docs/world-content.md`, `docs/gateway.md` and Gateway `README.md` alongside the corresponding changes. Do not describe target behavior as deployed before verification.

## 9. Development exit evidence

Use independent disposable copies of a consistent SQL, MongoDB and file baseline, following [the common evidence requirements](0_plan.md#9-execution-and-verification-requirements). Keep the original snapshot separate. Do not infer conversion or authorization from a build, route count or the Stage 1 comparison.

| Path | Evidence required |
|---|---|
| Empty installation | One image initializes both histories, two active tables and effective defaults without samples or pre-created files. A campaign created afterward can own both kinds of materials. |
| Direct upgrade | Run the Stage 2 image alone against the supported pre-refactor copy. Confirm 001 then 002 before serving. Compare every source material and document, not only totals. Preserve Stage 1 results and unmigrated data. |
| Incremental upgrade | On a second copy with 001 already applied, skip it and run only 002. Compare identical inputs with the direct result. Separately account for any Stage 1 edits; do not replace them with pre-refactor values. |
| Recovery | Resume interrupted DDL, row/file copy, FK isolation and the interval between EF recording and data completion without duplicating or overwriting data. A conflict must leave HTTP unavailable. After success, restart after type edits, clearing text and deletion; verify the changes survive. |
| Access and isolation | Confirm a member's search, filtered totals and main reads exclude GM-only materials. Changing visibility never exposes Secrets. A campaign deletion leaves the other campaign and archived rows and files unchanged. Verify the collection, type and token boundaries independently of data equality. |
| Delivery | Account for all 26 method/path pairs and retired routes, persistent storage across Compose recreation, retained domain continuity, client dependencies and outstanding evidence. Distinguish this development checkpoint from production release and final acceptance. |

Record missing evidence as outstanding. This plan does not schedule integration, browser or live cross-service checks, production rollout or user acceptance.

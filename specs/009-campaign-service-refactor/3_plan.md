# Stage 3 — Characters and game system

**Technical plan for review · 2027-01-01 · Backend development build**

[Scenarios S8–S13](spec.md#stage-3--characters-and-game-system) · [Cross-stage rules](0_plan.md) · [Stage 2 predecessor](2_plan.md) · [HTTP contract](3_characters_contract.md) · [Migration 003](3_migration.md)

## 1. Outcome and boundaries

A GM defines the campaign's fields once. A writer edits a character's own values by key. A reader opens the same sheet with or without calculations. Skills can modify the result without changing saved values. A GM can author a creature, generate an independent character, and assign saved layouts to presentation contexts. All of these actions use the same campaign, template and access decisions.

The approved changes to game behavior are narrow:

1. The **key alone** identifies a template field. Base and virtual keys share one namespace. Deletion affects only the template. Reusing the key can make compatible data effective again.
2. There are **no character-specific virtual fields or expression overrides**. Removing them can change results. It does not remove any skill modifiers.
3. Only Layout nodes remain. Clients render them against a sheet. The service no longer projects Widget sources.

Keep the game's types, formulas, modifier arithmetic, generation probabilities, stacking, quantities, access and catalog relationships except for the specified contract changes. Do not redesign catalog definitions, groups, attribute schemas, inventory or the Layout parameter language. Adapt the catalog where it consumes a replaced owner, field reference, formula, permission or lock. Keep the existing contracts for other areas. Client implementation and the coordinated production switch are separate from this build.

### Constitution check

| Concern | Decision |
|---|---|
| Ownership | Campaign Service owns campaign-scoped definitions, grants, calculations, generation and saved layouts. The account service owns identity. A view is not a character or a computed sheet. |
| Trust | Gateway authenticates, restricts tokens and supplies verified identity. Campaign Service checks campaign, operation, owner and linked resources, including inside commands. Clients never supply permissions, a storage path or a compatibility marker. |
| Compatibility | One live representation per owner. Ship all of 003 at the first storage switch; retain 001 and 002. Keep the bot boundary in §9, not a second API version. |
| Verification | Match the public contract and actual callers; establish calculation, access, migration and restart evidence separately. A working development Compose build is not production acceptance. |

## 2. Shared operations and layer boundaries

Use the [five existing projects](0_plan.md#2-internal-architecture) and the [service contribution guide](../../apps/backend/campaign-service/CONTRIBUTING.md). Paths below are relative to `apps/backend/campaign-service/Source/` unless stated otherwise.

| Action and common result | Existing implementation to use or extract once | Consumers and necessary differences |
|---|---|---|
| List accessible Metadata, count and page the same selection | `Campaign.Application/Common/ListRange.cs`, selection in `Materials/MaterialApplicationService.cs` and `Persistence/EfMaterialStore.cs` | Characters add assignment scope and importance; characters and creatures search description as well as name. Formulas and views search name. Preserve earlier collections' fields and filters. |
| Check campaign and character rights | `ICampaignAccess`, `CampaignSettingsApplicationService`, character access in `Sheets/SheetService.cs` | A single character decision supplies read/write/manage rights to entity, sheet, document, assignments, inventory, journal and bot callers. Bestiary access is administrative; system reads use the effective definition policy. |
| Edit named resources and ordered Data | Existing writable-field reader, validation and targeted stores | Share Metadata handling for common properties and the Data replacement/merge operation. Template is a singleton. Formula creation requires valid Data. Character and creature values have one specialized write path. |
| Read or replace a Markdown page | Extract the document workflow of `MaterialApplicationService` and path, staging and file operations of `Campaign.Infrastructure/Materials/MaterialFiles.cs` | Materials, characters and creatures supply owner, access check and directory. Only materials have Secrets. Generation copies bytes through this same store. Preserve the file layout used by 002. |
| Read defaults or change settings | `Campaign.Application/Common/ScopedSettings.cs` | Characters use application default importance. Presentation adds definition-read access, validation of assigned views and merge of arbitrary context parameters. Do not copy campaign or material settings logic. |
| Resolve and edit fixed values | Extract `SheetService.ResolveEffectiveBaseValues`, typed validation and the shared editing operation used by `BestiaryService` | Character and creature reads, writes, calculations and generation use one compatibility rule. Only creatures add ranges, unavailable-rule clearing and randomness. |
| Validate and compute field references | `Computation/ExpressionAdapter.cs`, `VirtualFieldService`, `SheetCalculator`, `ComputedSheetService` | Template bindings and skill inputs share keyed references and expression rules; only targets disallow constants and require numeric fields. Both computed routes use one calculation. |
| Create a character | Extract creation policy and insertion from `SheetService` and `BestiaryGenerationService` | Same authority, name, importance, ID allocation and result. Only generation prepares initial Data, a page and inventory and supports identified replay. |
| Apply inventory rules | `Catalog/CharacterCatalogService.cs`, `BestiaryGenerationResolver`, existing catalog validation and stores | Share definition access, quantities, stacking and local content creation. Authored choices remain choices, not live skill instances. Never add skill-only dependencies to items. |

**Domain.** Move the surviving sheet values, field rules, formula validation, graph calculation and generation rules into `Campaign.Domain`. Supply prepared inputs and a random source to generation. Keep the current NCalc dependency and options with the expression adapter; keep database queries, HTTP models and serializer annotations out of the rules. Do not duplicate the graph for the case without modifiers.

**Application.** Replace the mixed duties of `SheetService` with operations for template, formula, character access and editing, sheet reads, Bestiary, generation, views and presentation. Reuse shared actions by composition. Define narrow ports for scoped formula reads, current template, applied modifiers, choices, inventory creation and deletion dependencies. Journal needs names and rights, not a sheet loader. Expose domain results, not EF rows or legacy content envelopes.

**Infrastructure.** Use the one `CampaignDbContext`, Fluent mappings, scoped SQL queries, existing MongoDB connection, live document root and migration runner. Adapt the remaining linked code in `Catalog/`, `Persistence/` and `Operations/` here. Invert legacy dependencies: catalog adapters call the new template, access and formula interfaces; the new core never references `IContentStore`, old controllers or catalog implementations. Keep old data readers self-contained in migrations.

**Api and Host.** Put converted actions, request decoding, raw Markdown, result projection and Problem Details in `Campaign.Api/Http`. Use the same HTTP handling for both sheet owners. Remove old `Http/` actions and registrations as they are replaced, including obsolete linked compile inputs. `Campaign.Host` composes services in `CampaignApplication.cs` and starts the cumulative runner. No new project, service, generic command bus or per-entity CRUD framework.

## 3. Live ownership and persistence

### MySQL

| Table | Columns and constraints |
|---|---|
| `CampaignTemplate` | `CampaignId` PK and restrictive FK to `Campaign`, `Name`, `Description`. Insert with the campaign and initial membership, named after the campaign, empty description. A campaign rename never renames it. |
| `Character` | `Id` PK, `CampaignId` FK, `Name`, `Description`, `Importance`. Unique `(CampaignId, Id)` for scoped links. |
| `CharacterAssignment` | PK `(CampaignId, CharacterId, UserId)`, required `CanWrite`. Restrictive composite FKs to `Character` and `CampaignMember`. Index by campaign and user for assigned selections. No independent link ID. |
| `BestiaryCreature` | `Id` PK, `CampaignId` FK, `Name`, `Description`. Unique `(CampaignId, Id)` for scoped choices. No corresponding character row. |
| `Formula`, `View` | Each has its own `Id` PK, `CampaignId` FK and `Name`. No derived key column. |

Use existing integer campaign and signed user types, UUID `char(36)` mappings, long text for names and descriptions and the current importance enum. Quote identifiers through the provider, including `Character` and `View` in explicit SQL. Keep foreign keys restrictive. No `MetadataRevision`, template selector, shared base row or field table. Scope every lookup by campaign even for unique IDs.

### MongoDB

| Collection | `_id` | Root fields |
|---|---|---|
| `templateData` | Campaign integer | `baseFields[]`, `virtualFields[]` and private type compatibility state (§4) |
| `characterData` | Character UUID | `baseValues[]` |
| `creatureData` | Creature UUID | `baseValues[]`, `baseRanges[]` |
| `formulaData` | Formula UUID | `expression`, `parameters[]` |
| `viewData` | View UUID | `roots[]` |
| `characterSettings` | Campaign integer | `defaultImportance` |
| `presentationSettings` | Campaign integer | `defaults`, `contextParams` |

Use canonical `D` strings for UUID `_id` as in journal Data. The table describes logical ordered arrays and maps; bindings, defaults and context parameters are genuine maps. No generic envelope or duplicate campaign field for UUID owners. The [two converted skill collections](3_migration.md#4-skill-definitions-and-applied-modifiers) keep the retained catalog's own envelope and concurrency contract.

No empty document or file on ordinary creation. Absent optional Data means empty lists, absent presentation means two empty maps, absent character settings use validated `Characters:DefaultImportance`. Read settings only to resolve an omitted importance. A stored setting affects later creates and generations, not existing rows. Required formula content is never optional. Treat a failed read differently from absence.

Extend `Campaign.Api/Http/WritableObjectReader.cs` and the shared writable value representation: the existing Int32 branch alone cannot carry these inputs. Preserve native types until domain validation; retain Int32 rules for existing integer consumers. Parse signed Int64 without passing through double, including integral JSON spellings. Accept only finite Number and constant values. Preserve arbitrary JSON in Layout and presentation, including nested nulls, numeric precision, object keys containing `.` or `$` and arrays. Store opaque JSON subtrees losslessly as JSON text where BSON conversion would reinterpret names or numbers; decode to native JSON at the boundary, never to a quoted JSON response. Do not interpolate user keys into Mongo paths or operators.

### Markdown

Under `WorldContent:RootPath/content/{campaignId}/`, use `characters/{id:N}.md` and `creatures/{id:N}.md` beside the two existing material directories. Keep the existing `/app/world-content` mount in both Compose configurations. Use the same safe, UTF-8 preserving file handling, same-directory temporary file and atomic replacement for all live owners. Check rights before staging and recheck under the owner lock before replacing or clearing. Remove abandoned staging files for the failed operation only. A failed edit or clear is not successful post-delete cleanup.

## 4. Template identity, compatibility and field writes

### Definitions

The template owns both ordered field lists. Validate the resulting namespace by ordinal case-sensitive comparison across **both** lists, including an omitted list on PATCH. Choose the field by `key`; `kind` indicates the expected type of reference, never a second namespace. A key change in a replacement list is removal plus insertion, not a rename operation. A title, order, option label or default change preserves identity. Formula UUIDs, skill entry UUIDs, `optionKey` and `nodeKey` keep their distinct purposes.

Keep the following **type compatibility** state inside the template, never in the new HTTP input or as a write precondition:

* A new base key starts at `typeRevision = 1`. Import existing markers without renumbering. Explicit values and ranges carry `{key, valueType, typeRevision}` plus `value` or `min, max`.
* A change of base `valueType` increments the key's marker. Nothing else increments it. While a base key is absent, retain just its last type and marker in a private template list, not its definition or values. On reinsertion compare against this pair, then return it to the active list. One template document update covers both lists and type state.
* Removing `strength` does **not** examine, count, validate, rewrite or detach characters, creatures, skills, views or assignments. No background cleanup, tombstone on each owner, new field identity or prohibition on key reuse. A saved compatible 15 can return when `strength` returns. An Integer → String → Integer transition cannot restore an obsolete 15, including across an intervening removal.
* Resolve only the requested owner's records at read, edit or generation time. Require a current base key, matching marker and type, and a valid value against current options. A missing option invalidates the entire saved selection. Keep the original record; restoration of the option can make it compatible. The generic in-use restriction for material types does not apply here.

Validate newly supplied or changed virtual definitions and bindings against the **proposed** template and current campaign formulas. Both lists may be supplied together. Unchanged references whose target disappears do not block removal, even when resubmitted unchanged in a replacement list. Do not revalidate consumers on removal. Unresolved references keep their original kind and produce local diagnostics when evaluated. A same-named field of another kind cannot satisfy them. New invalid bindings are rejected, not silently installed.

### Value writes

Use one typed `PATCH …/fields` operation, not a PATCH of the stored arrays. See [field changes](3_characters_contract.md#field-changes) for the wire contract.

1. Check scope and write authority. Parse one JSON object with duplicate detection before reducing it to a map. Resolve against the current template under the ordering in §7. Keys are values, not JSON paths. Omission is a no-op; `null` removes a setting. Validate **every** change before issuing a write.
2. For a creature only, allow a numeric range instead of a fixed value. Apply merge-patch semantics to an existing range; validate both resulting bounds. A fixed value replaces a range and vice versa. A top-level null clears both. Permit a reset of an unavailable rule only when it exists on this creature, using its returned `key` and null.
3. Apply one atomic MongoDB update for this owner. Transform the current arrays by exact key, retaining untouched entries (including incompatible ones), replacing in place, removing cleared or displaced entries and appending new entries in request order. Update both creature arrays in the same operation. Use a single-document update pipeline and literal input values; no per-key commands or unconditional replacement of an earlier document snapshot. Avoid creating a document for a no-op reset.
4. Return `204` only on confirmed success. A rejected batch changes nothing. Concurrent edits of distinct keys survive, even on first write. The last successful write to the same setting wins. No revision or read-back is required of clients.

`GET Character` includes only applicable explicit values in stored order and effective permissions. `GET Creature` includes authored values and ranges; its sheet explains incompatibility and unavailable rules. `raw` follows template order, exposes defaults as effective values where needed and never loads skills or formulas. Reads never normalize storage. The new entity and sheet representations are not edit payloads.

## 5. Formulas, skill modifiers and calculated sheets

### Formula lifecycle

A formula needs a valid expression to be usable. Validate name, expression and ordered parameter declarations on POST, insert `formulaData` under a fresh server ID and commit the SQL owner only after acknowledged content. A failed insert cannot expose a formula without content. On known rollback remove only data created by this attempt; on uncertain commit do not remove or recreate it. No intermediate draft, dummy expression, Redis reservation, publication route or ordinary request ID.

For Data PUT/PATCH, validate the resulting expression and parameter list before one atomic write. Keep case-sensitive parameter names, current NCalc syntax, optional single outer braces, standard math and no string/boolean numeric coercion. Unused declared parameters are allowed. Validate every supplied binding, including unused bindings; require inputs used by the expression. `Constant` is a finite numeric value without a field dependency. A formula edit does not rewrite existing bindings or snapshots. Subsequent calculations diagnose missing inputs.

### Two distinct owners of modifiers

| Configuration on a skill definition | Applied state on a character skill |
|---|---|
| `skillActivation.isSwitchable` and ordered `modifiers[]` with `target`, `operation`, `formulaId`, `bindings` | `isActive` and ordered `appliedModifiers[]` with their own existing IDs, `sourceKind`, `sourceId`, `target`, `operation`, captured `formulaContent` and `bindings` |
| Validate numeric Base/Virtual target, `Add` or `Multiply`, same-campaign formula, references and constants on skill writes, including inline creation. | `SetSkillActive` checks character write authority, instance ownership, switchability and the existing local revision. Activation snapshots the expression, parameter order, target, operation and bindings; deactivation clears effects. Repeating the current state does not resnapshot. |
| A live definition reference blocks formula deletion. | A snapshot is independent of the current formula and never blocks deletion by itself. Equipment and skills remain separate. |

Replace direct reads of `formulaContents` in `CatalogService`, `CharacterCatalogService` and computation with a common scoped formula reader. Update the definition validator, inline create path, activation path, local attribute edits, retained response serialization, `SkillAppliedModifierProvider` and formula usage check together. A local attribute edit preserves activation and snapshots. No new modifier resource or character-owned modifier list.

### Computation

1. Authorize the **character**, not definition browsing. Load its Metadata, saved values and template once and resolve the same base list as `raw`. Load distinct template formula inputs once per request. A missing referenced formula owner yields `missing_formula`; absent content for an existing required owner or unavailable storage fails the request. Do not consult individual virtual fields or overrides.
2. Obtain applied snapshots from the character's own skill entries in existing entry order and modifier order. Check skill source kind and entry ID. Use the snapshot with **current** field values, not the current skill formula. Do not include captured formulas as current template formula dependencies.
3. Use one graph for unmodified virtual expressions, final field values and individual modifier evaluations. Resolve by expected kind and exact key. Virtual dependencies use final results, including effects on their inputs. Track dependencies, detect cycles and memoize within the request. No second modifier pass over an already computed sheet.
4. For each numeric target compute `(original + sum(successful Add)) × product(successful Multiply)`. Keep the existing rounding point, Int64 nearest with midpoint away from zero, finite double results and error handling. A failed modifier contributes no numeric effect; retain its diagnostic. Preserve the original base on invalid combined arithmetic and the diagnostic for a failed virtual result. Independent nodes continue.
5. Return virtuals in template order and one `modifierResults` entry per applied effect, including failures. Do not persist calculated values, leak expressions in errors or update a skill on read. The new computed response and the bot projection consume the same result.

## 6. Bestiary and generation

Keep [Bestiary FR-001–010](../004-campaign-bestiary/spec.md) except for the replacement paths, keys, editing, document and deletion contracts. A creature owns authored rules and choices, not an assignment, personal skill state or computed character. The sheet shows the fixed value or range and its compatibility; it never rolls. Choices, group configurations and the retained definition-deletion behavior remain with the catalog. Move their parent path and owner lookup together.

`POST /characters/commands` with `createFromCreature` is distinct from ordinary create and the existing character skill command:

1. Require a GM, validate name, creature ID and optional importance. For an identified command use the existing `RedisOperationExecutor`, campaign, verified subject, generation scope and `requestId` within configured retention. Match accepted input, including creature and name, not a current roll or mutable source contents. Resolve an omitted default once for a fresh operation. Never use the request ID as the character ID.
2. Authorize before replay. Return the completed creation result and `Location` for a match without re-reading mutable generation inputs, rolling or writing again. A different payload conflicts. In-progress or unknown outcomes do not start a second creation. Keep old retained generation receipts recognizable across the switch: recover the original character ID from a completed predecessor result, not a new random outcome. Never misread an old Metadata-only result as a new full body. An unidentified submission is a new operation with no replay promise.
3. For a new operation obtain a consistent creature, template, page, direct choices and independent item/skill group configurations. Coordinate with creature edits, choice changes, definition deletion and campaign deletion. Resolve rules in template order. Copy compatible fixed values, draw once per compatible numeric range, skip missing/incompatible rules and never materialize defaults. Preserve inclusive uniform Int64 ranges, finite numeric intervals and equal bounds.
4. Preserve guaranteed entries, independent chance checks and one weighted draw per included group. No second chance per alternative. Lock selected definitions in stable order, recheck campaign ownership, availability and quantities. Reject invalid selections before publishing. Use ordinary stacking and quantity rules, new entry IDs, required local content for non-stackable items and skills, and initially inactive skills with no applied modifiers.
5. Create under a fresh character ID. Copy the short description and exact Markdown bytes to independent destinations; absence remains absence. Prepare only required MongoDB content and files. Commit character and selected inventory rows in one SQL transaction after confirming the external writes and any operation lease. Return `201` only after commit. Never publish an empty character and fill it via subsequent client requests.
6. On definite abort discard this attempt's staging and known unowned outputs. Do not destroy data on an unknown commit. Report the uncertainty with known identities; never roll again as automatic recovery. Later changes or deletion of either owner cannot propagate to the other.

## 7. Concurrency, authorization and deletion

Apply the [HTTP authority rules](3_characters_contract.md#authority) on lists, counts, single reads and nested operations. Use one scoped SQL query for assigned selection, never an in-memory filter after pagination. A member can read an assigned sheet even with definition browsing disabled. A positive write grant does not confer access management or deletion. Assignment PUT/DELETE and membership removal serialize with the same campaign and member locks; membership removal drops only this user's links in this campaign. No account-service FK.

Use existing InnoDB transactions and row locks for **specific conflicts**, not a universal campaign-wide exclusive lock. Acquire the campaign before dependent rows. Use a shared parent guard for ordinary scoped writes that must not race parent deletion, the existing exclusive campaign guard for membership/deletion and existing catalog workflows that require it. Take the template guard before sheet owners when both are needed. Recheck authority and ownership under the guard. Use a consistent order for owner and definition locks across retained and new stores.

| Race | Required order and result |
|---|---|
| Template PATCH vs another definition list or field write | Exclusive template row for edits; shared for edits dependent on its structure. Read current Data after acquiring it. Merge only addressed lists and update markers atomically. Different characters need no exclusive lock on the campaign or template. |
| Value or page edit vs owner deletion, grant loss or generation | Protect the live owner and relevant grant through the final external operation. Creature writes and generation share the creature guard. Independent page and value changes never rewrite one another. |
| Formula delete vs template or skill reference | Adapt `EfResourceStore.WithFormulaLocksAsync` to lock live `Formula` rows in UUID order. Writers of template virtuals or skill definitions, including inline creation, lock the affected old and new formula IDs before checking and saving references. Acquire the template guard first when needed. Delete takes the same locks through the reference check and SQL commit. A reference to a deleted formula cannot be saved. |
| View assignment vs delete | Use the existing campaign row lock for presentation changes and view deletion. Validate referenced views under the lock and save one complete merged settings result before releasing it. Delete either sees a committed assignment or prevents it. No permanent deletion fence. |
| Ordinary Metadata or Data PATCH vs another edit | Target only supplied SQL fields or MongoDB properties. For cross-property validation read the latest state under the appropriate owner lock. An array is a replacement unit except for the addressed field operation in §4. |

SQL locks order cooperating writers; they do not roll back MongoDB or file writes. An unconfirmed write is not a confirmed failure or success. Return a safe error, never compensate by blindly restoring an earlier snapshot.

### Deletion order

Authorize, check restrictions and collect cleanup identifiers before deleting. Commit relationships and owners in one SQL transaction. Reuse `PostCommitCleanup` for independent cleanup attempts **only after confirmed commit**. Missing external data is harmless then; failures do not change `204`. No retry queue, worker, guaranteed erasure or cleanup on rollback/unknown commit. No source collection, table or file is a cleanup target.

| Delete | In transaction | After commit |
|---|---|---|
| Character | Substitute the last SQL name and clear `CharacterId` in live journal participants without changing side or order. Delete assignments, item/skill instances, then owner. | Own Data, Markdown and local inventory content, including applied modifiers. Keep definitions and other characters. |
| Creature | Delete direct authored choices, then creature. Never follow generated characters. | Creature Data, page and both group configurations. |
| Formula | Check current template virtuals and **live** skill definitions, including hidden ones. Return `409 formula_in_use` on any reference; no query of individual characters. Otherwise delete owner. | Own formula Data. Keep already applied snapshots. |
| View | Reject while selected by any default (`409 view_in_use`). Parameters alone are not a selection. Otherwise delete owner. | Own view Data. Do not erase arbitrary context parameters. |
| Campaign | Extend `EfCampaignDeletionStore` to capture all affected IDs alongside journal IDs. Remove links, choices, inventory, participants and records before their principals; remove owned definitions, both material sets, template and memberships before campaign. Internal references do not prohibit deleting the whole owner. | Extend `MongoCampaignDeletionCleanup` to cover all live UUID Data by collected IDs, campaign-keyed Data/settings, still-owned catalog documents and only the live campaign directory. Retain the previous stages' cleanup. |

## 8. Layout and presentation

Persist `roots` and ordered `children` as the existing tree with `kind: "layout"`. Check node shape and `nodeKey` uniqueness across roots and descendants, not control-specific parameters. Store any native `params`, including null. Do not inspect references during normal layout writes. There is no `WidgetSource`, rendering, sources projection or server-side sheet fetch. Conversion of **known legacy** shapes is confined to [003](3_migration.md#5-layout-and-presentation).

Keep presentation as two independent maps per campaign. PUT preserves explicit null parameters. PATCH uses recursive merge, so a null entry removes that mapping; unassigning a default leaves its parameters intact. Validate every resulting default in the same campaign. `resolve` selects one full view and that context's parameters, not a character or a fallback chosen by the server. Never assign a layout on view save. Preserve existing context strings including `page_*`, `character_header`, `character_card` and `view_{viewKey}`; use the existing compact UUID spelling for that last client's key, not the new wire ID with hyphens.

## 9. Gateway, bots and consumer transition

### Gateway

In the **same iteration** as each service change update `apps/backend/api-gateway/configs/routes.yaml`, `pat_policy.py`, `main.py` and affected hooks. The [contract](3_characters_contract.md) lists **52 target operations** (13 template/formula, 16 character and settings, 11 Bestiary including generation, 12 view/presentation), **15 reparented choice operations**, the retained skill command and the bot GET. Do not count `mode` options twice or count untouched inventory routes as replacements.

Register literal `settings`, `commands`, `groups/configuration` and `resolve` before variable segments where applicable. Keep the campaign proxy hooks, trusted `X-Subject`, token campaign restriction, no-store handling and default deny. Forward actual bytes, query, media type, status, `Location`, `X-Total-Count` and Problem Details. Do not trust caller-supplied identity or reinterpret the data to fit old controllers.

Reuse the Stage 2 body-sensitive grant decision at the asynchronous request boundary. For a character page PUT use **actual zero bytes** for `characters.delete`, otherwise `characters.update`. For `PATCH …/fields`, inspect top-level JSON property values only: any null requires delete, any set requires update, mixed requires both. An empty object requires update. Reject ambiguous/duplicate or malformed input; do not collapse duplicate keys, coerce numbers or turn nested nulls into resets. Forward the same bytes. Do not give a PAT access to settings, grants, generation, creatures or presentation via broader route matching. A combined action must not broaden existing grants.

### Bot compatibility gate

Keep `GET /api/campaigns/{campaignId}/characters/{characterId}/computed-sheet` with its existing Gateway policy. The service's [current response](../../apps/backend/campaign-service/docs/formulas.md#computed-sheet) and `ComputationModels.cs` establish the producer's contract, not which fields external bots actually consume.

* Before replacing the producer, obtain the bot request/response expectations or representative consumer evidence. Pin field IDs, type markers, revisions, description, result and diagnostic shapes, errors and rights. Compare the same inputs through both projections, accounting only for the S10 removals.
* Use the common sheet operation. Isolate any necessary mapping of prior IDs from the migration correspondence at the old boundary. New fields have **no** domain UUID. Do not return old IDs on new routes, store two identities on a template field or use an alias for resolution. A legacy-only identity requirement for new fields must be established before choosing its projection.
* The old sheet revision included description and Markdown as well as values. Formula revision entries describe observed virtual inputs, not applied snapshots. A type marker, hash, timestamp, frozen migration value or constant is not a replacement for these observations. Do not silently drop fields, invent revision semantics or introduce CRUD counters. If real consumers require semantics unavailable from the new storage, resolve that specific compatibility conflict before switching. Until then bot equivalence and the dependent switch remain **unverified**, not an assumed pass.

### Client handoff, not part of Backend implementation

| Consumer | Required coordination |
|---|---|
| Campaign Web, `apps/web/apps/campaign/src/workspace/` | Adapt API types, template editor, imports, character and creature sheets, assignments, skill editor and bindings to exact keys. Remove personal formula flows, ID-based requests and technical revisions on replaced operations. Preserve local skill revisions. Use full reads for permissions, Metadata for cards, raw Markdown separately, and the new generation and choice addresses. Use the two sheet modes and keyed Layout references, not Widget projection. |
| Web BFF | `apps/bff/web/Source/PlayerScreens/PlayerScreenService.cs` reads permissions from the full character, calculated values from `sheet?mode=computed` and settings/resolve under `/system/presentation`. Adapt `GatewayHeaderTransforms.cs` and the configured allowlist for `X-Total-Count`. Preserve Markdown and empty bodies. |
| MCP | In `apps/tdn-mcp/src/tdn_mcp/` adapt Gateway calls, contracts, results, `tools/characters.py`, `definitions.py`, character/standalone catalog tools and discovery. Remove virtual overrides, custom definitions, Widget and `get_view_sources`. Use key maps for changes and avoid replay of unidentified POST. Preserve token limits. |

## 10. Delivery sequence

Deliver four **Backend** iterations in order. Each includes persistent behavior, Gateway, affected callers inside Backend, cleanup, verified current documentation and the checks below. Each must leave a usable API even if later iterations stop.

**One storage boundary.** A ships the entire verified [003 conversion](3_migration.md), not a schema skeleton. From that switch all internal readers, writers, locks and deletion paths use the new owners. For HTTP operations not yet replaced, adapt the remaining outer handlers to the same operations and stores until their iteration. Do not reread archived sources, dual-write, fake successful writes to removed fields, or create a second evaluator. Retire incompatible actions with their underlying feature: personal formulas and Widget projection cannot operate after 003. Where an old action cannot represent a keyed write or result faithfully, move that action and its Gateway replacement forward to the switch rather than introduce temporary revision storage. The following counts describe the final ownership of operations, not a requirement for temporary aliases.

| Iteration | Usable result and required changes | Exit evidence and remaining boundary |
|---|---|---|
| **A — System definitions** (S8, S10, S13) | Starting from Stage 2, a GM creates a valid formula and publishes both field lists in one request. A member with definition access reads them. Deliver template and formula contracts, shared decoding, reference conversion, catalog and computation integration, migration and cleanup for all owners. Establish the bot gate before switching computation. | Duplicate keys and invalid new bindings fail atomically. Removing a field touches only the template. Existing skill effects resolve and protect referenced formulas. The remaining outer handlers must work against the converted stores. No catalog redesign. |
| **B — Characters** (S9–S10) | Using A, a GM creates and assigns a character. A writer updates two keys, clears one and edits Markdown. Readers can distinguish own, raw and computed values. Deliver remaining card, settings, grant, document, field, sheet and deletion operations and matching token policies. | Independent updates survive, denied operations leave data intact, modifiers affect only computed results, membership removal revokes access and deletion preserves the journal name. Retain character inventory and its skill command. |
| **C — Bestiary** (S11) | Using A–B, a GM edits a creature, replaces a fixed rule with a range, configures item/skill choices and generates an independent character through the collection command. Complete creature routes, all reparented choices, copy, replay and deletion. | No roll on read. Matching identified retry returns the original creation without overwriting subsequent changes. Generated inventory, page and source remain independent. Catalog internals stay in their retained contract. |
| **D — Layout and presentation** (S12–S13) | A GM saves a tree, separately assigns it, resolves it, unassigns it and can then delete it. Deliver remaining view and presentation contracts. Remove remaining replaced controllers and Gateway entries. | Nested order, opaque parameters, unassigned contexts and read policy survive. No Widget or `/sources`. Reconcile all final operations and complete the development checkpoint. |

## 11. Verification and exit

Use the existing domain scenarios as evidence of what must survive, not a quota for new tests. Review `Tests/SheetServiceTests.cs` (including the old duplicate-key and new-ID expectations), `SingletonTemplateContractTests`, `FormulaBindingsTests`, `ComputationTests`, `SkillModifierFlowTests`, `ResourcePermissionsTests`, creation/deletion, journal, catalog, Bestiary, view, presentation, migration model and hosting cases. Preserve unaffected assertions. Change expectations only for agreed differences. In Gateway reconcile method parity, hooks and grants in the existing campaign route, hook and personal-token scenarios.

1. For each iteration complete production changes first. From `apps/backend/campaign-service/` run `dotnet build Source/Campaign.Host/Campaign.Host.csproj`; from the repository root run `make build-api-gateway`. Resolve failures before test changes.
2. Only after that gate adapt affected existing cases and any permitted uncovered primary domain scenario. Compile changed tests with `dotnet build Tests/CampaignService.Tests.csproj` and run only selected cases with `dotnet test Tests/CampaignService.Tests.csproj --no-build --filter "<selected cases>"` from the service. Select affected Gateway cases by fully qualified `unittest` name from `apps/backend/api-gateway/tests/`. Repeat production checks after production corrections.
3. Finish with `dotnet build CampaignService.sln` from the service, then `docker build -f apps/backend/campaign-service/Dockerfile apps/backend` and `make build-api-gateway` from the repository root. Update the service and Gateway READMEs, API index, affected current contracts and Gateway guide only for verified behavior. Record actual commands, working directories and outcomes. Keep one verified implementation commit per iteration.
4. At the stage boundary demonstrate a usable development Compose build, [conversion and recovery evidence](3_migration.md#8-development-evidence), S8–S13 outcomes, previous-domain continuity, denial behavior and the bot gate. Distinguish structural checks, build results, data comparison, behavioral evidence and missing checks. Do not infer access, arithmetic or replay correctness from data equality. Follow [the common verification limits](0_plan.md#9-execution-and-verification-requirements); no additional live cross-service, integration or browser runs are scheduled here.

Stage 3 does not ship a production release, authorize source removal or schedule partial user acceptance. The next catalog work starts from the actual live keyed skills and owner relationships left by 003.

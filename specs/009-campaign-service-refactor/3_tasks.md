# Stage 3 tasks — Characters and game system

Follow [S8–S13](spec.md#stage-3--characters-and-game-system), the [delivery sequence](3_plan.md#10-delivery-sequence), the [HTTP contract](3_characters_contract.md) and [migration 003](3_migration.md). Paths start at `apps/backend/campaign-service/`. `Gateway/` means `apps/backend/api-gateway/`.

Deliver **A → B → C → D**. Each iteration includes its Campaign Service and Gateway changes, affected callers, checks, current documentation and one verified commit. Apply [§11](3_plan.md#11-verification-and-exit) each time: compile the host and build Gateway before changing tests, compile and run only selected scenarios, then build the solution and both images. Repeat the production gate after a production correction.

**Switch once in A.** The current sheet, document, grant, creation and view handlers depend on field UUIDs, revisions or content envelopes that no longer exist after 003. Move those operations and their Gateway replacements forward together. Keep the remaining operations working on the same live owners. Never introduce temporary counters, parallel routes, dual writes or a second calculator. The operation totals below describe final ownership, not separate implementations.

## A — Publish system definitions and convert the live data

**Result:** A GM creates a formula and submits base and virtual fields together. An authorized member reads the resulting template. Existing values, skill effects, creatures, layouts and prior-stage resources remain usable on the converted stores.

### Definitions and shared rules

- [x] T053 [S7] Establish the [bot compatibility requirements](3_plan.md#bot-compatibility-gate) before replacing `Source/Computation/ComputedSheetService.cs`. Compare the existing producer and actual consumer expectations for requests, rights, field identities, revisions, type markers, values, modifiers and errors. Resolve any incompatible requirements before switching.
- [x] T054 [S8] Extend `Source/Campaign.Api/Http/WritableObjectReader.cs` and `Source/Campaign.Application/Common/WritableFields.cs` for native values and opaque JSON without changing existing Int32 consumers. Extract the typed value and option rules from `Source/Sheets/SheetService.cs` into `Campaign.Domain`. Use the same exact Int64 and finite Number rules for defaults, edits, bounds and calculation inputs.
- [x] T055 [S8] In `Source/Campaign.Domain/` implement the ordered template, keyed values, ranges and shared compatibility rules. Preserve one ordinal namespace across both lists and private type history across removal. Validate the proposed lists together. Deletion touches only the template; compatible reinsertion can restore a value, a type change and return cannot.
- [x] T056 [S8] Move expression and binding validation from `Source/Computation/` into Domain with the existing NCalc settings. Resolve changed references against the proposed template and scoped formulas. Preserve unchanged dangling references, exact parameter names and constants. Keep cycles as local calculation diagnostics.
- [x] T057 [S10] Replace the two paths in `SheetCalculator.cs` with one keyed graph for final base values, virtuals and ordered applied effects. Preserve conditional evaluation, rounding, fallback and isolated diagnostics. Remove personal definitions and overrides from live calculation and dependencies.

### Live owners and migration

- [x] T058 [S13] Map the [six independent SQL tables](3_plan.md#mysql) and scoped relationships in `Source/Persistence/CampaignDbContext.cs`. Update the design-time model and snapshot. Add `20270101000100_CharactersAndGameSystem` and its frozen target model in `Source/Campaign.Infrastructure/Migrations/`. Preserve the two predecessor models and operations.
- [x] T059 [S13] Implement the [root MongoDB documents](3_plan.md#mongodb) and scoped Application ports. Keep ordered typed values and private markers, lossless JSON parameters and complete keyed skill envelopes. Distinguish missing optional Data, missing required content and failed reads. Do not seed empty owners.
- [x] T060 [S3] Extract one Markdown operation and file store from `MaterialApplicationService` and `MaterialFiles`. Reuse them for characters, creatures and generation. Preserve both material paths and 002, restrict Secrets to materials, recheck rights before atomic publication or clearing and preserve exact UTF-8 bytes.
- [x] T061 [S13] In `Migrations/` inventory the live 002 SQL, BSON and files using frozen source shapes. Validate ownership, required content, remnants and target collisions before writing. Build [one deterministic correspondence per campaign](3_migration.md#3-replace-field-uuid-references-with-keys), including colliding virtual keys and unavailable targets. Count only the two approved personal-feature omissions separately.
- [x] T062 [S13] Convert all owners and assignments, short descriptions, pages, compatible and hidden values, ranges, formulas, configured skill references and applied snapshots. Preserve captured expressions, local revisions and instance identities. Convert known Layout references, Widget formats and presentation defaults per [§5](3_migration.md#5-layout-and-presentation); preserve opaque parameters and context keys.
- [x] T063 [S6] Register `003_CharactersAndGameSystem` in `CampaignMigrationRunner.cs` and `CampaignMigrationHostedService.cs`. Apply the [restartable phases](3_migration.md#7-restartable-execution) under the existing lock. Verify copies before rebinding the five dependent FKs and isolating archives. Check exact histories and both directions of the mapping before completion. Resume only matching partial work; never overwrite a conflict.

### Application, API and Gateway switch

- [x] T064 [S8] Implement template and formula operations in `Source/Campaign.Application/` with `ICampaignDefinitionReadAccess`, shared selection, targeted edits and ordered locks. Publish required formula Data before its SQL owner. Protect old and new formula references, including hidden skills. Delete only unreferenced formulas; snapshots do not block deletion.
- [x] T065 [S10] Switch `Source/Catalog/` and its stores to the same template, formula and character access ports and both keyed skill collections. Adapt inline creation, activation, attribute edits, replay and the applied modifier provider together. Never recapture an active effect or change item behavior.
- [x] T066 [S9] Replace character access in `SheetService` with one scoped decision for selection, grants, journal, inventory, pages and sheets. Update campaign creation, membership removal and the owner queries in `Source/Persistence/`. Use [ordered guards](3_plan.md#7-concurrency-authorization-and-deletion) and recheck access under them. Do not serialize unrelated characters exclusively on the campaign.
- [x] T067 [S9] Implement shared fixed-value and creature range editing as one validated, atomic keyed change per owner. Preserve ordering, independent edits and unaddressed incompatible records. Use the same resolver for own values, raw sheets, computed inputs and generation. Return saved creature rules without rolling.
- [x] T068 [S10] Compose sheet reads with the shared graph, scoped formula inputs and actual applied snapshots. Keep raw reads independent of computation. Serve the same `ComputedSheet` response on both calculated routes and retain the bot request, errors and authorization.
- [x] T069 [S11] Move creature reads, choices and existing identified generation onto the new owners. Share character creation, inventory validation and Markdown publication. Preserve one draw per eligible rule or choice, independent copies, lease checks, atomic SQL publication, known-abort cleanup and recognition of retained generation receipts.
- [x] T070 [S12] Switch views and presentation to Layout trees and two independent maps. Validate node keys across the tree and default ownership under the same lock as deletion. Preserve native parameters including nulls. Remove Widget projection and the deletion fence.
- [x] T071 [S5] Update character, creature, formula, view and campaign deletion per [deletion order](3_plan.md#deletion-order). Preserve journal names, order and sides. Collect cleanup IDs before SQL commit and use `PostCommitCleanup` afterward. Remove archived targets from `MongoContentStore` cleanup. Retain all previous-stage cleanup.
- [x] T072 [S8] Deliver the 13 template and formula operations in `Source/Campaign.Api/Http/`. Replace incompatible character, creature, generation, view and presentation actions in the same switch. Wire `Source/CampaignApplication.cs`, remove superseded `Source/Http/` actions and linked compile inputs, and preserve retained catalog commands and safe Problem Details.
- [x] T073 [S7] Switch matching methods and grants in `Gateway/configs/routes.yaml`, `pat_policy.py`, `main.py` and hooks. Reuse the raw-body transport. For character pages distinguish zero bytes from whitespace; for field patches inspect top-level sets and resets, require both grants for mixed changes and reject ambiguous input. Preserve verified identity, campaign scope, no-store, query, headers and errors.
- [x] T074 [S13] After the gate adapt affected template, binding, computation, skill, owner, permission, deletion, catalog, migration and Gateway scenarios with their shared fixtures. Replace duplicate-key acceptance and new-identity expectations in `Tests/SheetServiceTests.cs`. Retain precision, authorization, fallback and failure assertions. Cover the missing mixed set/reset scenario: only addressed values change and a rejected batch changes none. Check the corresponding token restriction. Finish builds and current API documentation.

## B — Configure and edit characters (16 operations)

**Result:** A GM sets campaign importance and grants a member write access. The writer edits a card, values and a page independently. Readers distinguish explicit values, raw defaults and computed results.

- [x] T075 [S9] Complete character Metadata PATCH, scoped settings and the character selection contract. Use `ScopedSettings` and validated `Characters:DefaultImportance` only for omitted importance on subsequent creation or generation. Preserve existing rows and explicit importance.
- [x] T076 [S9] Complete `CharactersController` and Gateway parity, including literal settings before IDs, explicit assignment links, body-sensitive grants and denial of PAT settings and assignment access. Reconcile all 16 operations plus the retained skill command and bot GET separately.
- [x] T077 [S9] After the gate adapt affected creation, access, value, document and Gateway cases. Verify the campaign default affects a later create, not an earlier character. Preserve the journal and membership outcomes and distinguish saved, raw and modified values. Finish builds and documentation.

## C — Author creatures and generate characters (11 operations plus 15 choices)

**Result:** A GM replaces a fixed value with a range, configures choices and generates an independent character. An identified retry preserves later edits; an unidentified submission creates a fresh character.

- [x] T078 [S11] Complete creature Metadata PATCH and move the 15 `BestiaryCatalogController` choice operations and Gateway routes to `/catalog/creatures/{creatureId}`. Preserve choice payloads, revisions, chance, quantity, group rules and new-parent `Location`. Remove the old parent without an alias.
- [x] T079 [S11] Complete `POST /characters/commands` with optional request identity. Reuse the same generation operation with or without a receipt. Authorize before replay, preserve the original creation result and never reroll on uncertain publication. Keep the character skill command distinct. Deny PAT access to creatures and generation.
- [x] T080 [S11] After the gate adapt affected `BestiaryAuthoringTests`, `BestiaryGenerationTests`, catalog and Gateway scenarios. Preserve fixed and ranged values, independent content and inventory, replay after edits and owner isolation. Finish builds and documentation.

## D — Maintain layouts and presentation (12 operations)

**Result:** A GM edits a tree, assigns it separately, resolves it and removes the assignment without losing context parameters. Only then can the selected view be deleted.

- [x] T081 [S12] Complete view Metadata and Data PATCH and recursive presentation PATCH. Preserve explicit nulls on PUT, remove only addressed entries on PATCH and keep context keys literal. Resolve a full view and its parameters without reading a character.
- [x] T082 [S12] Complete Gateway parity for `/system/views` and `/system/presentation`, including `resolve`, definition access and token exclusions. After the gate adapt affected `ViewServiceTests`, `PresentationServiceTests` and Gateway cases. Preserve order, opaque JSON, separate assignment and deletion restrictions. Finish builds and documentation.

## Stage checkpoint

- [x] T083 [S13] Use a separate read-only Stage 3 comparison on isolated copies of the pre-refactor and Stage 2 stores. Capture before upgrading, then compare each result and both paths for identical inputs. Include previous domains, exact pages, links, ordered data and available storage-only facts. Report representation changes, approved removals and unexplained differences separately. Keep writes, access, calculation and replay checks outside this script.
- [x] T084 [S6a] Record the image, histories, applied and skipped steps and results per [development evidence](3_migration.md#8-development-evidence). Separately verify restart after API edits against the edited snapshot. Distinguish clean installation, interruption recovery and container recreation from ordinary restart. Report any missing evidence explicitly.
- [x] T085 [S13] Reconcile calculation evidence separately from migration equality, including surviving skill snapshots and only the expected effects of removed personal inputs. Review the completed commits against S8–S13 and the bot gate.
- [x] T086 [S7] Reconcile 52 target method/path pairs, 15 reparented choices, both retained operations and retired routes. Record the [Web, BFF and MCP handoff](3_plan.md#client-handoff-not-part-of-backend-implementation). Leave client implementation, catalog redesign, production rollout and final acceptance outside this stage.

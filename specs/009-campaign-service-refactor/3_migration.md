# Stage 3 — Conversion and verification of characters and game system

**Target for review · 2027-01-01.** Part of the [technical plan](3_plan.md). Implements [S6, S6a and S13](spec.md) and the [cumulative execution contract](0_plan.md#cumulative-execution-contract). This is a specification for the image, not a manual upgrade procedure or a report of a completed run.

## 1. One new step

Register the following ordered pairs in `Source/Campaign.Infrastructure/Migrations/CampaignMigrationRunner.cs` and the existing composition root. Keep the existing hosted service, `DataMigration` table, `__CampaignMigrationsHistory` and database-scoped MySQL named lock on one connection.

| Data migration | EF migration | Input |
|---|---|---|
| `001_CampaignCalendarJournal` | `20261229000100_CampaignCalendarJournal` | Recognized last pre-refactor source or empty installation |
| `002_WorldSystemMaterials` | `20261231000100_WorldSystemMaterials` | Live 001 result |
| `003_CharactersAndGameSystem` | `20270101000100_CharactersAndGameSystem` | Live 002 result, including edits made while running a previous development stage |

Use `SourceKind = upgrade` for 003 even when 001 initialized empty storage. Fresh installs follow 001 empty → 002 → 003 without sample rows, seeded settings or files. The final image must also run the entire chain directly on the pre-refactor stores. No requests between steps, prior development image, extra container, manual import, new database, change of connection or additional volume.

Keep the frozen 001 and 002 schema operations, target models, source readers and checks executable. A path or type refactor must not change their inputs or output. Add a frozen 003 target model and update the live `CampaignDbContextModelSnapshot` and design-time model. Do not generate destructive renames, drops of source tables or a downgrade that pretends to restore intervening edits.

Only a verified prefix, optionally followed by **one** started step with null `AppliedAt`, is valid. An unfinished step may have its corresponding EF row only after the schema and relationship switch. Validate the packaged migrations, IDs, order, modes, EF versions and prefix before writing. With migrations disabled require all three complete pairs, otherwise stop. Never replay a completed step to compare old inputs with current live data.

## 2. Source inventory and ownership

Use the **current** `Campaign`, `CampaignMember`, `JournalParticipant`, catalog and inventory after 002, not the archives from 001. Capture the expected source-to-target mapping before the first target write with the old writer stopped. Read legacy SQL and BSON with frozen source shapes, not current entity deserializers. Fully consume and verify required fields before removing a property from a mapping.

`MongoContentStore` addresses legacy envelopes by `_id = "{campaignId}:{resourceId:N}"`, `campaignId`, `resourceId` as a `D` string, `contentRevision` and `data`. A singleton template or presentation uses the empty resource UUID. Check the envelope, SQL owner and campaign together. Decode actual persisted member names, enum representations, field-reference converter output and polymorphic node discriminators; they need not have the same casing or representation as public JSON. Never use a public GET as the sole source: it can omit incompatible records and captured formulas.

| SQL and MongoDB inputs | Live result | Required interpretation |
|---|---|---|
| `CampaignTemplates` and `campaignTemplates` | `CampaignTemplate`, `templateData` | One SQL row per campaign. Preserve `CampaignId`, independent `Name` and move `Description` to SQL. An absent optional document means empty description and both lists empty, not a new template. Transfer ordered definitions per §3. |
| `CharacterMetadata` and `characterSheets` | `Character`, `characterData`, optional page | Preserve `Id`, `CampaignId`, `Name`, `Importance`. Move `Description` to SQL. Map every `BaseValues` entry, including hidden/incompatible ones. Extract `Body`. Apply the two explicit omissions below. |
| `CharacterAssignments` | `CharacterAssignment` | Preserve `(CampaignId, CharacterId, UserId)` and `CanWrite` exactly, including signed IDs. Verify both same-campaign principals. Do not expand GM privileges into links. |
| `BestiaryCreatures` and `bestiarySheets` | `BestiaryCreature`, `creatureData`, optional page | Preserve `Id`, `CampaignId`, `Name`; move the sheet description to SQL. Convert fixed and ranged records, including unavailable rules. No character row, importance, assignment or generated instance. |
| `FormulaMetadata` and `formulaContents` | `Formula`, `formulaData` | Preserve `Id`, `CampaignId`, `Name`, exact expression and ordered parameter names. No parse/reformat, publication or recalculation on copy. Derived GUID key is not a second ID. |
| `ViewMetadata` and `viewContents` | `View`, `viewData` | Preserve `Id`, `CampaignId`, `Name`, ordered roots and all descendants. Apply §5; never drop Widget children or unknown parameters. |
| `campaignPresentationConfigs` | `presentationSettings` | Key by campaign. Convert selected view **values**, not context keys. Preserve both maps and absence. Reconcile any `DeletingViewIds` as in §5. |
| `skillContents`, `characterSkillContents` | `keyedSkillContents`, `keyedCharacterSkillContents` | Copy the entire two sets for live owners. Transform configured and applied modifier references per §4. Do not edit the sources in place. |
| `Characters:DefaultImportance` | Effective `characterSettings` fallback | Validate and preserve the configured default. Do not seed per-campaign documents, change existing importance or infer a default from the most common character. |
| Existing `JournalParticipant`, `CharacterItems`, `CharacterSkills`, `BestiaryItemChoices`, `BestiarySkillChoices` | Same live dependent rows | Rebind only the owner FKs in §6. Preserve IDs, order, sides, user-entered names, definition links, quantities, chances and remaining revisions. |
| `bestiaryItemGroups`, `bestiarySkillGroups`, item contents, attributes, definitions and catalog groups | Same live stores | Retain owners and contracts. Check creature/definition references, alternative order and weights. Do not roll choices, restack inventory, duplicate catalog definitions or rewrite unrelated data. |

**Explicit exclusions.** Leave `CharacterSheet.CustomVirtualFields` and `CharacterSheet.VirtualFormulaOverrides` (formerly exposed through `custom-virtual-fields` and `virtual-overrides`) in the retained sources **only**. Record counts by campaign and affected owner for comparison. Never promote personal fields to the template, keep expressions as active dependencies, convert them to skill modifiers or save old computed numbers. Preserve independent formulas even if previously referenced only by a removed feature. A character range or other unexpected domain state outside this mapping is a discrepancy, not an implicit third omission.

Omit converted Metadata counters and content envelopes from the new ordinary resources. Preserve real predecessor facts needed for the [bot compatibility decision](3_plan.md#bot-compatibility-gate) at that boundary, not as ordinary concurrency requirements. The retained catalog's own revision fields are **not** part of the removal. Do not clear existing operation storage or replay a creation to migrate a resource.

**Files.** For a nonempty `Body` write its exact UTF-8 bytes under `WorldContent:RootPath/content/{campaignId}/characters/{id:N}.md` or `…/creatures/{id:N}.md`. Preserve line endings, Unicode, whitespace and final newline without adding a BOM. An omitted/null body means no file; an empty string maps to the empty-page representation. Do not use the short description as a fallback. Verify bytes and absence separately. Do not touch the retained files outside `content` or either live material directory.

**Exceptions to absence.** A predecessor character, creature, formula, view, skill definition or skill instance that required content must have a matching readable envelope. Do not convert a missing required sheet to an empty character. A missing optional template or presentation document is allowed. Inventory prepared or leftover documents separately: no SQL owner means no live entity. Preserve and report proven unowned remnants without importing them. Stop on ambiguous ownership, a conflicting envelope, an unexplained association or an unreadable required value.

## 3. Replace field UUID references with keys

Perform the inventory and conversion **once at migration**, never on a later template deletion. Use one immutable correspondence per campaign for every conversion below. Old UUIDs are migration inputs, not new domain keys, additional field properties or route arguments.

1. Index the active template by `(campaignId, kind, oldFieldId)`. Preserve each non-blank key verbatim and compare ordinally. Validate IDs, field kinds and uniqueness within the two old lists. A same-campaign duplicate ID within a kind or a missing key is not resolvable by position.
2. The predecessor allowed a Base and a Virtual field to share a key. The target does not. Reserve **all** existing distinct keys first. Keep the original Base key. For a colliding Virtual key use `virtual:<oldKey>`; if occupied, use the first free `virtual:<oldKey>:2`, `:3`, etc., in original virtual list order. Record the exception and propagate the chosen key through the common correspondence. Do not alter titles, formula text, parameter names or option keys. This is a conversion rule for the old ambiguity, not a naming requirement on new fields.
3. Inventory references across the sheets, template, skills, snapshots and known layout shapes **before** assigning any missing-target keys. A deleted legacy field can leave a well-formed UUID but no surviving definition or original key. Never guess its key from a title, matching name, newly created field or another campaign. For each distinct such `(kind, oldFieldId)` assign one initially unbound key `unavailable:<n>` using the first free positive integer in stable kind then canonical UUID order, skipping all reserved keys. Report the mapping separately from active definitions. Do not create a template field. The key denotes the same missing target everywhere and follows ordinary key semantics if deliberately defined later. A known foreign owner, contradictory kind or malformed reference is not a deleted target: stop rather than rebind it.
4. Preserve source order while translating **every** occurrence using the campaign map. `kind` guards the expected source, not a lookup by name alone. Key selection is independent of Mongo traversal order, current time and generated IDs. Do not retain runtime lookups into migration sources. Verify the same mapping on resume and on an independent direct conversion.

| Old value | Transformation |
|---|---|
| `BaseFields[].Id, Key, Title, Description, ValueType, TypeRevision, Value, Options[]` | Replace ID plus key with the selected `key`. Keep all other values and the compatibility marker. Preserve `optionKey`, title, position, explicit native type and every selected option in order. |
| `VirtualFields[].Id, Key, Title, Description, ResultType, FormulaId, Bindings` | Use the selected key, preserve properties and formula UUID, translate every binding. No custom field lookup. |
| `BaseValues[].BaseFieldId, TypeRevision, ValueType, Value` | Store `{key, typeRevision, valueType, value}` with the **saved**, not current, type and marker. Preserve zero, false, empty strings, empty arrays and incompatible values. Never fill from a default or filter to only the public sheet. |
| `BaseRanges[].BaseFieldId, TypeRevision, ValueType, Min, Max` | Same key and saved compatibility mapping, retain both bounds exactly. Missing optional range list means empty. Do not create a fixed value. |
| `{kind: Base or Virtual, fieldId}` | `{kind, fieldKey}` in every typed target or binding. Keep constants `{kind: Constant, value}` unchanged. Do not replace UUID-shaped substrings in expressions, descriptions or arbitrary JSON. |

Reject duplicate fixed entries or fixed and range records for one key on the same owner. Preserve distinct old unavailable records as distinct keys. Character reads omit unavailable values. Creature reads expose them as unavailable and allow clearing exactly the chosen `key` through the same `/fields` PATCH. A previously incompatible save is not repaired by copying the current marker over it.

## 4. Skill definitions and applied modifiers

The catalog is still live. `SkillCatalog.ContentsCollection` and `CharacterContentsCollection` must point to the two new keyed collections together. Retain the old envelope `_id`, `campaignId`, `resourceId`, `contentRevision` and catalog serialization contract for each copy. Preserve absent optional values, descriptions, attributes, ordering, activation state and unrelated data. Do not change item collection names or use the new generic Data representation for a retained catalog.

* **Definition:** for each ordered `SkillActivation.Modifiers[]` in `skillContents`, convert `Target` and **every** `Bindings` entry. Preserve `IsSwitchable`, operation, formula UUID and constants. Match to the same-campaign `SkillDefinitions` row, including private definitions.
* **Instance:** match `characterSkillContents` to `CharacterSkills` by campaign and entry ID and from there to the actual character. Convert `AppliedModifiers[].Target` and **every** binding, preserving `Id`, `SourceKind`, `SourceId`, operation, captured `FormulaContent.Expression`, ordered `Parameters`, constants, `IsActive` and local attributes. Verify the instance association. Never substitute a catalog definition ID for an entry ID.
* **Do not reactivate skills.** A snapshot can legitimately differ from the current expression or exist without a live formula reference. Compare the captured text and all inputs separately from the definition. Do not rebuild it by reading `formulaData`. Preserve dormant skills without generating effects.
* Change the retained catalog create/update, inline create, reads, activation, applied-effect provider, reference checks, deletion and cleanup to use the same live collections. Include retained operation results that carry a field reference in the consumer inventory. Never return an old `fieldId` through a replay of a new keyed contract.

## 5. Layout and presentation

Freeze the known conversion rules from `apps/web/apps/campaign/src/workspace/presentationModel.ts` in the migration. Do not add a runtime Web dependency or a Widget interpreter to the service.

1. Walk roots and children in order. Preserve `nodeKey`, title, subtree structure and native parameters. Validate uniqueness across the whole tree. A Layout remains a Layout. Only recognized reference positions change; never search every object for a property named `fieldId`.
2. For version 1 Layout parameters translate composite `parts[].source` and `primary`, resource `current` and `maximum`, stat-list `entries[].source`, text-field and choice `source`, and previously normalized `legacyWidget.sources[]`. Preserve nulls, other properties, sizes, conditions, labels, expressions and arbitrary extensions. Keep unsupported shapes opaque.
3. For each Widget emit a Layout at the same position with the same key, title and recursively converted children. Preserve object parameters, or carry a non-object in `legacyParams`. Set `version: 1`, `type: "composite"`, `primary: null` and `parts` from the existing format rules. Keep `legacyWidget: {params, sources, format}` inside parameters with the original parameter value, ordered keyed sources and exact format, even when some sources are unused. This is client data, not a new node kind.
4. The format parser handles literal text, `$$`, one-based `$1` and signed `${1:s}`. Normalize source kinds to `Base`/`Virtual`. With an invalid dollar token or index keep `parts: []`, `legacyFormatError: true` and the retained inputs. In particular `{0} / {1}` is **literal text** under the existing parser, not a reason to discard two sources or invent zero-based substitution.
5. Convert view identifiers in `defaults` from accepted compact or hyphenated UUIDs to canonical `D` references to the same SQL view. Preserve **keys** in both maps literally, including `view_` followed by the old compact UUID. Preserve unassigned `contextParams`, explicit nulls, nested arrays, large numbers, strings and page order. Never derive new context keys from the newly formatted value.
6. `DeletingViewIds` is a predecessor deletion guard, not a user setting. Verify the outcomes against SQL, required content and defaults. An intact live view remains live; a confirmed absent, unassigned view is not recreated. Do not copy the guard into settings. An assignment to a missing owner, missing required content for a live owner or an ambiguous partial deletion blocks verification.

## 6. SQL references and source isolation

Create the [six target tables](3_plan.md#mysql) alongside their predecessors. Copy owners before assignments. Use explicit identifiers and verify composite principals and delete rules. Never allocate a replacement campaign, character, formula, view, creature or inventory ID. Do not touch the campaign auto-increment position.

| Live dependent | Columns | Old principal → new principal |
|---|---|---|
| `JournalParticipant`, `CharacterItems`, `CharacterSkills` | `(CampaignId, CharacterId)` | `CharacterMetadata(CampaignId, Id)` → `Character(CampaignId, Id)` |
| `BestiaryItemChoices`, `BestiarySkillChoices` | `(CampaignId, CreatureId)` | `BestiaryCreatures(CampaignId, Id)` → `BestiaryCreature(CampaignId, Id)` |
| New `CharacterAssignment` | `(CampaignId, CharacterId)` and `(CampaignId, UserId)` | New links to `Character` and `CampaignMember`; do not turn archived `CharacterAssignments` into the live table. |

Validate the old join, the target join and the exact source/target FK shapes. Add each new restrictive constraint before dropping its old counterpart so a restart can encounter old only, both, or new only, never an unexplained unprotected dependency. Use actual table, ordered columns, principal and delete behavior, not a guessed generated FK name. Preserve inventory and choice FKs to the existing catalog definitions and journal links to records.

After verifying copies, detach only the restrictive **archive-to-live** FKs from `CampaignTemplates`, `CharacterMetadata`, `BestiaryCreatures`, `FormulaMetadata`, `ViewMetadata` to `Campaign`, and from `CharacterAssignments` to `CampaignMember`. Keep the old assignment-to-old-character link and all source column values. Check that no remaining dependency on the archives blocks membership, character or campaign deletion. Do not disable FK checks, move old rows into the new tables, or modify earlier archived journal links.

Update the live context mappings, campaign creation, membership change, journal lookups, record and generation locks, deletion and all raw owner queries, including `EfResourceStore`, `EfCharacterCatalogStore`, `EfBestiaryCatalogStore`, `EfBestiaryGenerationStore` and `EfCatalogRecordOperations` callers. A lock query must not still select a removed `MetadataRevision` column. After 003 no live operation may query, lock, mutate or delete the source owners.

Remove `campaignTemplates`, `characterSheets`, `bestiarySheets`, `formulaContents`, `viewContents`, `campaignPresentationConfigs`, `skillContents` and `characterSkillContents` from `MongoContentStore.CampaignOwnedCollections` and any other runtime cleanup. Register the two live keyed catalog collections for campaign-based cleanup. Delete new root Data by collected owner IDs and scoped settings by campaign ID. Do not apply a legacy `campaignId` filter to ID-only Data.

## 7. Restartable execution

Run the existing phases in order under the named lock. Recheck lock ownership before each phase and before completion. Loss of connection or lock stops startup. Never accept traffic while a step is incomplete.

1. **Preflight.** Validate both predecessor records and schemas, expected source and target FKs, ownership, required stores, readable UTF-8 and usable live root. Build the correspondence and full expected inventory. Before the first claim reject existing unowned target tables, populated target collections or files in the new owner directories. Existing material files under the same root are not collisions. On retry validate only states reachable by the steps below.
2. **Claim and prepare.** Insert the unique 003 record with `AppliedAt = NULL` before creating targets. Use the new EF operations for missing tables, keys and indexes. Inspect the result of each DDL operation; MySQL DDL may commit independently. Compare existing shapes before continuing. Never drop a partial target to start over.
3. **Copy.** Insert missing rows by original key. Insert missing mapped documents by stable `_id`, including the two complete skill collections. Stage each page beside its destination and publish without overwriting existing bytes. Compare any existing row, document or file with the exact expected conversion before skipping it. Reconcile only recognized 003 staging files. Reject extras, conflicting content, wrong ownership and absent required inputs.
4. **Rebind.** Verify complete copies first. Apply §6 in a fixed order. Resume only verified partial constraint states; if an archive FK is already detached, require proof that the corresponding copy is complete. Compare dependents and principals again. No row rewriting to force a join.
5. **Record the EF baseline once.** Require the complete target schema, constraint switch and correct predecessor pair. On a retry with the 003 EF row present, require that final schema and rerun the pending data checks. This row alone does not mean data migration succeeded.
6. **Verify and mark applied.** Compare expected and actual in both directions for every owner, scoped link, ordered value, mapping, modifier, snapshot, layout, setting and page. Confirm source data remains intact, accounting for the intentional FK isolation. Check the unchanged prior-stage outputs. Only then set the 003 `AppliedAt`, confirm both exact histories and allow startup. Resolve a lost completion acknowledgement from durable history under the lock, not by guessing or reimporting.

A failure must identify step, phase, safe owner identifiers and discrepancy category, not raw content, personal data or credentials. Stop on a mismatch. Subsequent startup resumes the first unfinished step without overwriting conflicting outputs. After successful completion, ordinary restarts do not validate or import retained sources over later edits. No archive cleanup, repair worker or promise of lossless downgrade.

## 8. Development evidence

Use independent disposable copies from the same consistent pre-refactor MySQL, MongoDB and file snapshot. Keep the original untouched. Record actual image/source, step order, applied versus skipped IDs, both histories and verification outcomes. A matching predecessor comparison is not Stage 3 evidence.

| Path | Observable evidence |
|---|---|
| Clean | Run the image against empty stores. Verify the three complete pairs and live shape, no sample owners, documents or pages. A newly created campaign has exactly one template and no dependency on archived owners. |
| Direct | Run the Stage 3 image alone from the pre-refactor copy. Verify 001 → 002 → 003, no intermediate serving, previous domains and all 003 mappings. |
| Incremental | From a separate verified 002 copy confirm 001 and 002 skipped and only 003 applied. Compare with direct output for identical input. Separately account for any genuine edits made under 002; those take precedence over older archives. |
| Interruption | Resume through partial DDL, copied documents/pages, partial FK replacement, isolated sources and EF recorded but data not marked. Demonstrate that matching work survives, conflicting work blocks startup, no later step runs early and a completed prefix is never recopied. |
| Restart and recreation | After successful conversion and live edits, restart and recreate the service container with its existing mount. Verify edited values, settings and exact Markdown survive, cleared pages and deleted owners stay absent and no step reimports them. Check retained sources after live deletion. |

### Compare data separately from behavior

* Use a separate read-only Stage 3 comparison covering every domain, including previous-stage material documents. Preserve the earlier comparisons against their own contracts. Match by campaign and stable resource identity, never response order where the selection is unordered. For ordered collections compare positions. Compare available source and target reads plus storage-only facts, including hidden values, inactive rules, snapshots and retained sources. Report missing, extra, changed and unreadable values by safe path.
* Group reported differences into **representation changes** (IDs to keys, short descriptions, Markdown, Layout conversion), **approved removals** (personal virtual definitions and overrides and their demonstrable effects), and **unexplained discrepancies**. Reconcile the actual counts; do not hard-code a fixture count, ignore all virtual results or whitelist an entire character.
* For calculation evidence, compare the pre-change rules with only the removed inputs excluded, using the same actual saved values and captured modifiers. Check raw and computed values, dependent virtuals, diagnostics and individual modifier results. A changed virtual result is justified only by a removed input or its dependency, not merely by the presence of an override elsewhere. Compare current and snapshotted expressions independently.
* Example from the development baseline: `personalPower` disappears and `power` uses the template's `vitality * multiplier` instead of the personal `vitality * multiplier + 1`. For the active skill, the captured modifier still adds its `focus`-based result to `vitality` before `power` is calculated. Verify the input, target, rounding, result and absence of the personal field separately. Simply ignoring `power` would conceal a lost modifier.
* Verify key reuse separately from type changes: absence hides a value without owner writes; compatible reinsertion can restore it; Integer → String → Integer cannot. Establish that removal does not enumerate dependents. Include an unavailable creature rule, a mixed set/reset, an assigned member without definition access and the inverse case. Check the `15 → 17` modifier example in S10 independently of storage comparison.
* Compare generated characters already present as ordinary characters. For new generation verify eligible outcomes, separate identities, inventory and page independence, not equality of two fresh rolls. A matching retry must preserve later edits. Check journal name retention, formula and view deletion restrictions, and other-campaign isolation.
* Reconcile the actual Gateway and service methods, token denials for mixed patches and page clearing, and the separately pinned bot behavior. Report missing evidence as missing. Data comparison alone does not prove authorization, computation, retry, crash recovery or compatibility.

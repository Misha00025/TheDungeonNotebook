# Campaign Bestiary

**Created**: 2026-12-14

**Status**: Domain model revised (2026-12-17). Supersedes the previous shared character identity model.

**Web integration**: [Normative Web–Backend contract](web-api-contract.md)

## Domain Model

An ordinary character and a Bestiary creature are distinct domain entities. Each owns its identity, data, and lifecycle. A creature belongs to the campaign's Bestiary and can be maintained without ever creating an ordinary character. They share a base authoring model and the contracts and implementation of common operations for names, content, fields, items, and skills.

The creature extends the shared model with authored randomness: a field can specify a range instead of a fixed value, and an item or skill can have an inclusion chance or belong to a weighted choice. A creature does not track the live state of any character created from it. Changing a creature's health field changes the authored value; damage taken by a generated character changes only that character. This distinction does not remove content or ordinary editing capabilities from the creature.

Generating from a creature creates a new ordinary character with its own identity and independent data. The creature is an input to that action. The action does not convert the source or create a persistent link to keep the two in sync.

The [HTTP contract](web-api-contract.md) addresses a creature by its own ID. Store creature metadata in its own relational table. Creating or maintaining a creature must not create, reserve, mirror, or tag any record in `CharacterMetadata`. Shared model fields have the same meaning and behavior, not a shared owner or row.

## User Scenarios

### Maintain a creature

A campaign administrator creates, lists, opens, edits, or deletes a creature in the Bestiary. On an existing creature, the administrator can maintain its name and Markdown page, set its fields, and add or remove items and skills. Fixed values and guaranteed entries do not require configuring randomness. Where randomness is useful, the administrator configures it on the corresponding field or entry.

### Create an independent character from a creature

A campaign administrator selects a creature and supplies a name for the new character. The service resolves the creature's random rules once and creates a character with its own sheet, items, skills, and a copy of the creature's Markdown page. The administrator can reuse the same creature. Character creation and subsequent play do not modify it.

## Requirements

- **FR-001.** Provide a campaign-scoped Bestiary collection. Each creature has its own identity and lifecycle, independent of ordinary characters. Campaign administrators can list, read, create, edit, delete, and create ordinary characters from its creatures. Creatures are not included in ordinary character lists or assignments. A reference does not grant access to another campaign. Keep ordinary character permissions unchanged.
- **FR-002.** For actions shared with ordinary character authoring, preserve the [character](../../apps/backend/campaign-service/docs/characters.md) and [character inventory](../../apps/backend/campaign-service/docs/character-catalog.md) behavior and contracts, including the separation of metadata, sheet, and catalog operations. Use the same campaign field definitions, native value types, choice rules, catalog definitions, and applicable quantity rules. Support an explicit fixed value or an unset field and guaranteed item and skill entries without requiring randomness. Apply Bestiary-specific rules only to access, authored randomness, and generation; do not add live-play commands to the creature.
- **FR-003.** Allow ordered ranges on `Integer` and `Number` base fields. During generation, draw once per configured range, uniformly over the eligible integers (including both bounds) or over the numeric interval. Equal bounds produce that value. Do not materialize template defaults: an unset field produces no explicit character value. If a template change makes an authored value incompatible, apply ordinary field identity, type revision, and choice compatibility; the rule does not override the effective sheet or prevent generation.
- **FR-004.** An individual item or skill entry or a homogeneous “one of” group can be guaranteed or assigned an inclusion chance. Resolve inclusions independently. An included group selects one eligible alternative using positive relative weights, with no second inclusion roll. Guaranteed entries do not need a chance or a group.
- **FR-005.** Keep authored inventory and skill choices distinct from their resulting character instances. Use existing same-campaign catalog definitions and ordinary stacking rules and quantities. A new copy starts with newly attached skills, not skill activation or applied effects from play. Changes to items, skills, or field values during play affect only the character on which they occur.
- **FR-006.** Deleting a catalog definition removes the creature's references to that definition, including group alternatives, and follows the existing deletion contract for ordinary character instances. Remaining alternatives keep their relative weights; a group with none yields nothing. Editing or deleting a creature does not edit or delete characters created from it and does not delete shared catalog definitions.
- **FR-007.** Each generation command requires a non-blank character name supplied by the caller; importance follows ordinary character creation. If a selected item quantity is no longer valid, reject creation rather than publishing an invalid character. Report success only when the initialized character sheet, content, and selected entries are available as an ordinary character.
- **FR-008.** Within operation retention, a matching retry returns the original character without resolving rules again or overwriting its data. A fresh request can create another independent character. Ordinary creation without a creature remains unchanged.
- **FR-009.** Let administrators read, replace, and remove a creature's own Markdown page through the Gateway, using the [ordinary Markdown contract](../../apps/backend/campaign-service/docs/characters.md#character-markdown-content) for absent content, non-blank replacement, and stale-revision protection. Existing creatures without stored text have no page. Edits to fields, inventory, or skills preserve the page; page edits preserve other creature data. Deleting the creature removes its page.
- **FR-010.** Initialize a generated character's ordinary Markdown page with a copy of the creature's page at creation. If the creature has no page, the character starts without one. Later edits or deletions do not propagate between the pages.

## Acceptance Criteria

1. Without generating a character, an administrator creates a creature, saves Markdown, sets a fixed field, and adds a guaranteed item and skill. Reading the creature returns its own saved data. Editing one part does not discard the others, and a stale page write does not replace newer text. A non-admin or out-of-scope caller cannot read, change, delete, or generate from the creature.
2. The same creature can also contain an integer range, an individual inclusion chance, and a weighted group. A generated character has the supplied name, explicit fixed and rolled values, no overrides for unset fields, and only the eligible item and skill instances. A group with a 40% inclusion chance and weights 3 and 1 yields unconditional probabilities of 30%, 10%, and 60% for the first alternative, the second, and neither.
3. If a creature has authored health of `12` and a character created from it changes health to `9`, the creature still has `12`. If the administrator then changes the creature's health to `16`, an existing character keeps `9` and a newly generated character starts at `16`. The original Markdown page is copied at generation, and editing one copy does not change the other.
4. Repeating an accepted generation request within retention returns the same character without rerolling, adding duplicates, or overwriting edits. A new accepted request creates a distinct character.
5. After catalog deletion and an incompatible template field change, the creature can still generate a character. The deleted definition is never selected; surviving alternatives keep their relative weights; the incompatible value does not override the effective sheet. Deleting the creature leaves previously generated characters intact.
6. Creating a creature creates a metadata record only in the creature table. The same ID is not a row in `CharacterMetadata` and cannot be selected or assigned as an ordinary character. Both creature and ordinary character Markdown routes use the same content operation, with their own entity identity and access policy.

## Scope

Campaign Service and its public API through the API Gateway. Do not change ordinary character behavior or extend this work to Web implementation, cross-campaign creatures, or persistent links that synchronize a creature with generated characters. The Markdown page does not change the separate short-description contract. Authoring per-instance catalog attribute overrides is outside this revision.

# Feature Specification: Campaign Web Bestiary

**Created**: 2026-12-17  
**Status**: Approved on 2026-12-17  
**Scope**: Campaign Web. See the [Bestiary domain specification](../004-campaign-bestiary/spec.md) and its [Web–Backend contract](../004-campaign-bestiary/web-api-contract.md).

## Product behavior

A Bestiary creature is a character specialized for authoring starting values. The GM uses the same sheet and editing interactions as for an ordinary character wherever the action has the same meaning. The differences are that a creature can be a source for a new character, and the GM can author ranges and chances for values that are resolved at creation rather than during play. A creature is useful on its own and need not be used to create another character.

## User scenarios and requirements

### Find and maintain a creature

- **FR-001.** A campaign administrator (GM) finds named creatures in the left navigation tree, following the Characters navigation pattern. The Bestiary section uses a recognizable creature icon, such as a monster or dragon, not a generic list icon. Selecting a creature opens its sheet directly. There is no separate Bestiary list page or workspace tab for the directory.
- **FR-002.** The GM can create a named creature from the tree, reopen it, rename it, and delete it after confirmation. The tree reflects confirmed changes. The Bestiary and its actions are available only to campaign administrators in that campaign.
- **FR-003.** Use the same character-sheet composition, campaign-configured surfaces, and editing interactions for both creatures and ordinary characters. Keep shared actions in the same places and add Bestiary controls only where their purpose differs. Do not offer live-play actions on the creature. Keep ordinary character behavior and permissions unchanged.
- **FR-004.** In **«О персонаже»**, the GM can read, edit, and remove the creature's detailed Markdown description using the ordinary character editor. Saved text survives closing and reopening the sheet. No separate description tab or browser-only storage.

### Author starting values

- **FR-005.** In **«Все характеристики»**, show every current base field in template order. The GM can edit a fixed value in its row without first adding the field. For a numeric field, the GM can set a minimum and maximum in the same row. The sheet distinguishes an unset field, a fixed value (including zero or `false`), and a range. It does not show a random roll when the creature is opened. Show incompatible or unavailable rules as such and let the GM remove them rather than silently discarding them.
- **FR-006.** In **«Инвентарь»** and **«Навыки»**, the GM uses the ordinary sheet's catalog selection and entry interactions. An individual entry can be guaranteed or have an inclusion chance. In the same surface the GM can configure a guaranteed or chance-based group of alternatives of that kind. An included group selects one eligible alternative by positive relative weight; alternatives do not have their own inclusion chance. Apply ordinary quantity rules to items; skills have no quantity. Fixed values and guaranteed entries do not require configuring randomness.

### Create an ordinary character from a creature

- **FR-007.** The GM can start from the creature's sheet with that creature selected, or select a creature in the ordinary character creation form. The GM supplies the new character's name as usual. Creation without a creature remains unchanged.
- **FR-008.** On confirmed creation, open the new ordinary character's sheet. The character has its own identity, fixed and resolved starting values, selected items and skills, and an independent copy of the creature's Markdown description if one was present. An unset creature field does not add an explicit starting value. Creating a character does not change the source; later editing or deleting either does not change the other.
- **FR-009.** If the result of a write cannot be confirmed, do not report success or automatically repeat it. Keep unsaved input when a save conflicts with a newer version; reading that version must not silently overwrite the draft or make it eligible to overwrite newer data. An explicit retry of the same unconfirmed creation must not create another character or roll again when the service recognizes the original request.

## Acceptance criteria

1. A GM creates and renames a creature, finds it by name in the left tree, and opens it directly on the sheet. A user without campaign-admin access cannot open the Bestiary or select a creature for generation.
2. The GM saves a detailed description in **«О персонаже»**, closes and reopens the creature, and sees the saved text. Removing it and reopening the sheet shows no description.
3. Without adding fields first, the GM sets a fixed value and a numeric range in existing rows and leaves another field unset. The GM adds a guaranteed skill, a chance-based entry, and a weighted item group through the inventory and skill surfaces. Reopening retains the authored rules without rolling them.
4. Both creation entry points open the confirmed new character on the ordinary sheet. Its starting data reflect the creature's rules, and its description is an independent copy. Confirmed deletion removes the creature from the tree without removing previously generated characters. Ordinary creation still works without a creature.
5. Source review confirms that ordinary characters and creatures use one implementation for the shared sheet composition and interactions. Matching screenshots or use of the same low-level controls do not establish reuse.

The [Web–Backend contract](../004-campaign-bestiary/web-api-contract.md) is the normative integration baseline, including for Markdown and generation. Its backend implementation was not yet available at specification approval. Persisted creature descriptions and their independent copies at generation remain acceptance criteria against the implemented service. This specification does not change the backend or its contract.

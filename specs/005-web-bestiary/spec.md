# Campaign Web Bestiary

**Status:** Approved with authoring and creation clarifications

## Maintain a creature

A campaign administrator opens the Bestiary in the left navigation tree, marked by a creature icon such as a dragon. Selecting a creature by name opens its sheet directly. The administrator can create a creature, rename it, and delete it after confirmation. The tree reflects the saved changes.

A creature has its own identity and data, but uses the same sheet and editing interactions as an ordinary character. The administrator writes its detailed description in **«О персонаже»** and can read, edit, or remove that description after reopening the sheet.

## Set up starting values

In **«Все характеристики»**, all current base fields appear in template order. The administrator sets a fixed value directly in its row, leaves the field unset, or sets a minimum and maximum on a numeric field. Wherever a numeric field is editable, including the configured header and pages, the administrator can edit both bounds or switch back to a fixed value in place. An explicit zero or `false` is a fixed value. If the campaign template changes and a rule is no longer usable, the sheet identifies the rule and lets the administrator clear it.

In **«Инвентарь»** and **«Навыки»**, the administrator selects items and skills through the same catalog interactions as on the ordinary character sheet. An entry can be guaranteed or have a chance of inclusion. The administrator can also group alternatives of the same kind: the group is guaranteed or has an inclusion chance, and when included it contributes one alternative selected by relative weight. Item quantities follow the ordinary rules.

The sheet shows the authored settings. Ranges, chances, and weighted choices are resolved when creating a character, not when viewing the creature.

## Create a character

The administrator can start from an open creature or choose one in the usual character creation form. After entering the new character's name and confirming creation, the administrator opens the new character's ordinary sheet. It has its own starting values, items, skills, and a copy of the creature's description if one was present. Later edits and deletion affect only the creature or character being changed.

If the selected creature has unsaved changes, the administrator is prompted to save them before creation. Creation proceeds only after saving succeeds. If a newer save conflicts with an edit, the administrator keeps the draft and can review the latest saved data before deciding what to do. If creation cannot be confirmed, the form keeps the request available for explicit retry under the service's replay rules.

## Acceptance

- An administrator creates and opens a creature from the tree, edits its name, description, fields, items, and skills, and sees the saved changes after reopening. Confirmed deletion removes the creature from the tree.
- Editing a range in the header updates the same field on configured pages and in **«Все характеристики»**. If the administrator changes health from 12 to 16 and starts creation, a successful save gives both the creature and the new character 16. A cancelled, failed, or unconfirmed save prevents creation.
- Both creation entry points open the confirmed ordinary character. A generated character retains its own data and description after the source creature is edited or deleted.
- Only campaign administrators can access the Bestiary and create a character from a creature. Ordinary character editing and creation without a creature keep their existing behavior.
- Source review confirms that the creature and ordinary character use one implementation for the shared sheet and editing interactions.

**Scope:** Campaign Web, using the [Bestiary Web–Backend contract](../004-campaign-bestiary/web-api-contract.md).

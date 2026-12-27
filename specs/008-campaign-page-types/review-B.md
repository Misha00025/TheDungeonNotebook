# Phase B review: corrections before domain migration

**Reviewed:** `3fa9160..ad8f997`, 2026-12-27. **Scope:** Campaign Web, B1–B8.
**Basis:** [specification](spec.md), [plan](plan.md), [Phase B tasks](tasks-B.md)
and [inventory](inventory.md). B-R11 incorporates the agreed visual correction
after inspection of the supplied current catalog and earlier character trees.

**Verdict:** retain the implementation. Do not accept B yet. Resolve B-R01–06
and B-R09–12 before C. B-R07 belongs to C7 and B-R08 to C3. Do not move
the entire domain migration into the correction pass.

The shared card list, document, parameter rows, movement interaction,
activation child Page and calendar have live consumers. Both roles use
`OwnedCharacterCatalogCollection`. Material secrets are a child document,
not a separate editor. Keep these compositions and the agreed exclusions.
The main gap is that a common collection type does not yet guarantee that
the same producer works with either presentation.

Locations below refer to `apps/web/apps/campaign/src/workspace/` at
`ad8f997`; `SDK/` means `apps/web/packages/shared/src/ui/`. Findings are
based on source, test inspection and the two supplied screenshots. No
application build, test run or browser reproduction was performed for
this review. The checks below describe expected outcomes, not passed checks.

## B-R01. B3 — Initialize the rule entry producer before use (blocking)

`CampaignNavigator.tsx:795–809` immediately maps the GM System rules
through `materialCollectionEntry`. The `const` initializer at line 917
has not run. An empty result masks the error; the first nonempty result
invokes the callback during render and reads an uninitialized binding.

Initialize the shared producer before building any collection that uses
it. Check that expanding Rules or finding a rule through System search
renders the result and opens the intended GM tab.

## B-R02. B3 — Separate loading from tree expansion

`CampaignNavigator.tsx:340–355,822–826,1027–1030` uses expanded node IDs
to enable reads and implements `load()` by changing expansion. Static groups
in `SDK/List/CollectionCardList.tsx:26–29` request data on mount. Several
loads can replace one another's expansion updates from the same snapshot.
Simply showing cards can also change saved tree state.

Give each lazy source an idempotent load command independent of expansion.
Both expansion and static presentation request it. Search must include
collapsed groups. Present GM World as cards with all branches initially
collapsed: every authorized group must resolve without changing the saved
expansion. Return to the tree and verify the original expansion.

## B-R03. B3 — Make nested search usable independently

`Journal.tsx:184`, `Characters.tsx:220` and `catalogBrowsePresentation.ts:320`
bind a constant empty query to a parent change command. A standalone child
then edits the parent while its controlled input stays empty.

Bind a real query and its matching commands. In grouped use, propagate the
parent query without adding search rows. When the child is a root, its
query must update, filter and clear independently without changing siblings.
Use the same producer and recursive contract in both roles.

## B-R04. B3 — Key occurrences, not only definitions

`catalogBrowsePresentation.ts:194,290–316` uses `catalog:<entry.id>` in
every section. `SDK/NavigatorPanel/Tree.tsx:98–105` indexes all descendants
by ID. `NavigationTree.tsx:50–118` also uses that ID for focus and traversal.
The second occurrence of a definition can overwrite the first.

Give each occurrence a stable key including its group path. Keep the
definition ID as the domain target. Show the same definition in two groups
as cards and as a tree. Both occurrences must be independently focusable
and selectable and must open the correct definition.

## B-R05. B2–B3 — Reverse the card dependency

`SDK/List/CollectionViewModel.ts:1–22` derives `CollectionEntry` from
`CollectionCardProps` by omission. `CollectionCard.tsx:17–31,69–85`
defines another summary shape and converts it back to editable-field
read states. Card-specific changes can leak into the tree's input.

Define neutral entry, open intent and read-only summary contracts first.
Have cards and trees consume them directly. Keep compact layout and real
disclosure options in their Views. A card-only prop must not change the
collection contract or require adapting another producer.

## B-R06. B3 and cleanup — Remove superseded navigator paths

`Shell.tsx:244–259` mounts `PlayerWorkspace` for players and
`CampaignNavigator` for GMs. The old player character nodes, material
nodes, World tree and related status handling remain in
`CampaignNavigator.tsx:440–487,566–608,641–649,1704–1710`. Lines
1954–2017 repeat the searchable tree binding for five sections.

Remove unreachable player presentation and its unused dependencies after
checking callers. Select the active collection and bind `SearchableTree`
once. Preserve the System section's extra navigation, static destinations,
excluded branches and player tabs. Keep domain read and command extraction
in C. Check that no retired builder, import or style survives solely for
the removed branches.

## B-R07. C7 — Give owned interactions one scoped state owner

`OwnedCharacterCatalogCollection.tsx:35–165,193–211,312–320` mounts
`HeadlessOwnedEntry` per record, serializes projections, forwards commands
through refs and publishes state back through effects. The configured
`CharacterCatalogPanel.tsx:78–114` instantiates the same transaction logic
separately. Sharing hook code does not share a live draft.

In C7, use the planned keyed catalog interaction owner for both consumers.
Remove the projection relay and serialized comparisons. Preserve the
configured layout, captured revisions, dirty guards and recovery. Filtering
or changing the visible consumer must neither reset an active quantity
draft nor duplicate an activation write. Never share state across owners.

## B-R08. C3 — Return condition data and commands, not JSX

`CatalogConditionEditor.tsx:265–324` creates a choice dialog and two
variants of `HierarchicalParameters` inside `useConditionEditorViewModel`.
The binding only returns `model.view` and `model.choiceDialog`.

In C3, return prepared fields, nodes, expansion, movement, validation and
optional choice state with commands. Bind the existing hierarchy once and
the typed choice dialog when needed. Both `CatalogGroupConditionDialog`
and `PresentationCatalog` must use this binding without a second editor
or any change to their respective commit boundaries.

## B-R09. B5–B6 — Keep movement columns aligned

`SDK/Document/ParameterHeader.tsx` reserves a movement column for the
table. `HierarchicalParameters.tsx:62–95` supplies a handle only for
eligible sources. `ParameterRecord.tsx:46–50` omits the entire cell
otherwise. In `CatalogConditionEditor.tsx:227–231`, nodes without legal
destinations are not sources. Their values shift under the wrong headings.

Separate the presence of the column from the availability of a handle.
Reserve an empty cell for immovable rows in a movable table. Check a root,
a movable branch and an immovable leaf together. Tables without movement
must not acquire an extra column.

## B-R10. B6 — Distinguish non-drag condition destinations

`CatalogConditionEditor.tsx:227–229` labels targets by operator and
attribute. Logical groups have no attribute, so two eligible All groups
can have identical labels. The stable internal keys do not help a user
choose between the buttons beside the source.

Prepare distinct, human-readable destination labels using hierarchy
context and a position where needed. Do not expose internal keys. With
two same-operator destinations, choosing either without dragging must
identify the intended group and run the same guarded move as a drop.

## B-R11. B1–B3 — Restore compact tree tools

The supplied GM catalog screenshot shows inline edit and destructive
buttons competing with long titles. The earlier character tree shows
the intended single `⋯` menu. `SDK/NavigatorPanel/Tree.tsx:46–53,57–68`
binds `CollectionCardTools` directly to entries and groups.
`NavigatorEntryActions.tsx` demonstrates the earlier `DropdownMenu`
composition, but its edit/delete-only contract is not the replacement.

Use the [shared Tools contract](plan.md#3-exact-neutral-input-vocabulary).
`ToolBar` renders inline commands; `ToolMenu` renders the same ordered
commands in tree rows. Keep root search tools inline. Remove the
card-specific naming and migrate consumers in the same correction.

Check narrow rows with no tools, one tool and several tools. Reserve only
one trailing trigger for a nonempty set. Long names must truncate before
the trigger. Opening or dismissing it must not navigate or expand a group.
Verify keyboard focus return, correct command targets, disabled, busy and
toggle states, and existing destructive confirmation. Switching to cards
must require no change to the producer.

## B-R12. B1–B3 — Use the agreed public names and role-neutral text

At `ad8f997`, `packages/shared/src/index.ts:86–89,178–195,223–224`
(relative to `apps/web/`) exports a panel as `Card`, the object card as
`CollectionCard`, its list as `CollectionCardList`, and plain text as
`SummaryText`. The previous plan explicitly used the longer SDK names for
cards. This correction supersedes that naming, not the underlying behavior.

| Reviewed name | Required replacement |
|---|---|
| `CollectionCard`, `CollectionCardList` | `Card`, `CardList` |
| `CollectionCardTools`, `CollectionCardTool` | `ToolBar`, `Tool`; add `ToolMenu` as specified in B-R11 |
| `SummaryText` | `Text` |

Move the existing panel to `CardPanel` and distinguish the layout container
from `ToolBar` by more than capitalization. Update actual declarations,
public types, imports, SDK exports, sheet bindings and consumers together.
Do not retain aliases or rename unrelated components. The embedded tree
entry, tree group and hierarchical row are acceptable as implemented;
separate components are not required solely to match diagram labels.

`SDK/List/ObjectSummary.tsx` and `SDK/List/CollectionCard.tsx` currently
bind plain text directly. Use the same format-based choice of `Text` or
`FormattedText` for title and description. Keep the semantic role in the
composition. Verify that plain `**text**` stays literal in either role and
that explicitly formatted content retains its formatting in either role.
Do not change stored formats or add a user-facing format switch.

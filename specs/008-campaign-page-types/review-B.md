# Phase B review: corrections before domain migration

**Reviewed:** `3fa9160..ad8f997`, 2026-12-27. **Scope:** Campaign Web, B1–B8.
**Basis:** [specification](spec.md), [plan](plan.md), [Phase B tasks](tasks-B.md)
and [inventory](inventory.md). B-R11 incorporates the agreed visual correction
after inspection of the supplied current catalog and earlier character trees.

## Current correction plan — `5fa90bb..980f09a`, 2026-12-27

Keep the `DocumentPage` architecture. Source inspection confirms B-R14–17
and the shared page binding in B-R18. The journal-specific toolbar and
material-only heading are gone. The checked items in [Phase B tasks](tasks-B.md#phase-b-corrections-before-domain-migration)
cover that delivery, not the work below. Complete B-R19–22 before C.
Locations in this section refer to `apps/web/apps/campaign/src/workspace/`
at `980f09a`. The checks describe expected outcomes, not verification results.

### B-R19. Preserve the inspected character's journal on return

`CharacterSheet.tsx:1297` opens the inspected character's journal.
`WorkspaceDisplay.tsx:415–446,502–521` replaces its list request with the
record under the same key. `Journal.tsx:93–101,164,203–205` then unmounts
the list that owns the query. The saved card and fallback elements no
longer pass the connected-element check at `WorkspaceDisplay.tsx:238–249`.

1. In the linked host, retain the mounted journal list as the parent and
   open the selected record as a child, following the existing occurrence
   → definition stack behavior. Distinguish list and record in transient
   linked identity: `PlayerOwnedOccurrenceRequest.ts` delegates to
   `WorkspacePageRequest.ts:90`, whose journal key omits `recordId`.
   Keep saved workspace keys and external routes unchanged.
2. Keep the parent in its original host region while the child is active
   (`WorkspaceDisplay.tsx:985–1008`). Only the active task supplies visible
   commands. Do not mount a second list inside `JournalRecordPage`.
3. On successful Back or Close, pop the child and return to the same list
   instance. Use the existing focus and scroll snapshot. If the record
   disappeared, focus a surviving list target. Remove the superseded
   same-key replacement and return branches for this transition. A direct
   calendar opening must return to the calendar, not create a list parent.

**Check:** open a character's journal, search, scroll, open a matching
record and return. The character, query, matching order, scroll position
and focus on the opening card survive. The next Back returns to the
character. Check desktop Close, mobile Back and a width change while the
record is open. A declined exit must leave the child active.

### B-R20. Do not report empty character groups before membership is known

`CharacterCollection.ts:224–245,260–294` derives group states before
accounting for source failure and unresolved access. SDK `List/CardList.tsx:51–79`
also renders supplied groups while the root is loading or failed.

1. In `useStandardCharacterCollection`, return no child groups during an
   initial load or source failure without usable data. Keep the root status
   and retry. Preserve usable same-context records during refresh.
2. Derive each group's membership state from the same scope as B-R15.
   Keep confirmed entries visible. For a group with no confirmed matches,
   report pending checks as loading and failed checks as unresolved, not
   `empty` or `noMatches`. GM importance is known before permission checks;
   player write access is not. Do not guess which player group owns a failure.
3. Keep one retry per failed check using B-R16's identity-based handling.
   When several groups share an unresolved check, expose its recovery once
   at their common owner. A confirmed denial is not a retryable failure.

**Check:** initial loading and initial failure show no empty groups. With
one visible key character and a failed check for a secondary character,
the key entry stays available and the secondary group does not claim
absence. Retry only the failed check. After resolution, distinguish a
confirmed empty group from a query with no matches; clearing the query
preserves source order. Keep the single-failure retry from B-R16.

### B-R21. Use one format-aware display title

`DocumentPage.tsx:25–28,53–56` accepts `titleFormat` independently of
`document.summary.title`. No current caller supplies the separate format.

Use the read field itself when available. For an editable title or absent
document, supply the confirmed name, creation label or safe task label
as one value using the same read-field contract. Remove the parallel
`titleFormat` input. Bind the existing text renderer by format, not by
field role. Keep the host's accessible name derived from the same display
value, never from an unsaved draft. Update every B-R18 caller, including
loading and denied paths. Do not change stored formats.

**Check:** the same plain `**text**` remains literal in an embedded
document and an opened page; the formatted value renders emphasis in
both. Editing, clearing the draft and a rejected save retain the confirmed
heading. A confirmed rename updates the heading and task name together.

### B-R22. Honor the selected field focus style

`DocumentPage.tsx:68` forces `sheetFocusStyle` after spreading the caller's
props, overriding `CatalogDefinitionEditor.tsx:883`. Unless a uniform
sheet style is explicitly agreed, remove the override and let
`CampaignSheetUI.tsx:89–93` apply its default. Request the sheet style
explicitly at sheet consumers that need it. If a uniform style is agreed,
remove the ineffective choice from the page binding instead.

**Check:** explicit `false` and the default retain standard field focus;
explicit `true` applies the sheet treatment. Check keyboard focus and
invalid fields in the sheet dialog and a standalone editor.

### Reconciliation and deferred work

- **B documentation:** point `plan.md` to `tasks-B.md#phase-b-corrections-before-domain-migration`
  and name `Card`, not `CollectionCard`, in the current ownership table
  (`tasks-B.md:306`). Preserve historical checklist names as history.
- **Non-blocking naming:** when updating the shared host callers, rename
  `PlayerMaterialDetailFrame` to `PlayerDocumentFrame` and `renderMaterialHost`
  to `renderDocumentHost` consistently, without compatibility wrappers.
- **C2 and C7:** move supported characteristics, quantity and other document
  fields from `fields.after` in `CatalogDefinitionEditor.tsx:825–888` and
  `CharacterCatalogEntryDialog.tsx:968–1093` into the existing parameter
  models. Keep notifications, confirmations, child tasks and focus handling
  outside the model. Remove unused insertion points after migrating their
  callers. Do not move JSX into ViewModels or redesign `DocumentPage`.
- Keep B-R03 producer composition, B-R07 and B-R08 in their assigned C
  iterations. Follow the [verification plan](plan.md#constitution-check-and-verification)
  for corrections; record actual results separately from prior checks.
  Final visual and user acceptance remain in D.

## Earlier reviews

**Review through `f7fef20`, 2026-12-27.**
See the [technical correction plan](plan.md#b-corrections-before-domain-migration)
for ownership, affected callers and acceptance criteria. These are planned
corrections, not verified fixes.

| Before accepting B | Target |
|---|---|
| B-R14 | An unloaded tree root requests its data without expansion. |
| B-R15 | Standard character entries and description requests use the same search result. |
| B-R16 | A failed character access check retains its retry command. |
| B-R17 | Both accessible name references resolve for a formatted tree entry's menu. |
| B-R18 | B4 design addition: one `DocumentPage` for independently opened documents, `DocumentView` alone for embedded content. |

B-R18 clarifies a gap in the original plan, not a failure to implement
an explicit `DocumentPage` requirement. The original B4 named the content
owner but did not assign the surrounding page composition. The journal
portal is one symptom; the correction applies to all mapped document pages.

B-R06 and B-R13 are resolved by source inspection. B-R17 tracks the
remaining B-R12 issue. B-R03 now separates search scopes; the proposed
Phase C work is producer composition rather than another search control.
B-R07 and B-R08 remain assigned to C7 and C3. Visual acceptance is pending.

**Earlier review:** `ad8f997..a5d0e6e`, 2026-12-27. Four findings remained:

| Status at `a5d0e6e` | Findings |
|---|---|
| Partially resolved | B-R03 (search ownership), B-R06 (navigator cleanup), B-R12 (text format) |
| New | B-R13 (empty groups without a query) |
| Resolved by source inspection | B-R01, B-R02, B-R04, B-R05, B-R09, B-R10, B-R11 |
| Scheduled for domain migration | B-R07 in C7, B-R08 in C3 |

For partially resolved findings, only the follow-up paragraphs describe
remaining work. B-R11 still needs visual confirmation during final acceptance.

The shared card list, document, parameter rows, movement interaction,
activation child Page and calendar have live consumers. Both roles use
`OwnedCharacterCatalogCollection`. Material secrets are a child document,
not a separate editor. Keep these compositions and the agreed exclusions.
The main gap is that a common collection type does not yet guarantee that
the same producer works with either presentation.

Locations refer to `apps/web/apps/campaign/src/workspace/` at `ad8f997`
for the initial review and `a5d0e6e` for follow-ups and B-R13.
`SDK/` means `apps/web/packages/shared/src/ui/`. Findings are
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

**Follow-up — partially resolved.** `useCollectionGroupSearch.ts` now
tracks editable queries by key. However, GM World still gives its root
and children the same `search` object (`CampaignNavigator.tsx:884–895,
937–945,1010–1027`). Presenting Locations alone would still change the
World query. Conversely, `Journal.tsx:148–157,186–192`, `Characters.tsx:222–225`
and `catalogBrowsePresentation.ts:293–299,327–332` apply local filters to
results already scoped by a parent. A hidden child query can suppress
matches even after the visible root query is cleared.

Use one effective query per source. A grouped child uses the root query;
a standalone child uses its own query over its authorized source, not a
parent-filtered subset. Check that searching Locations independently leaves
World and its siblings unchanged. In grouped World, search all four groups,
including collapsed ones, then clear the query. No hidden child filter may
remain active. Repeat with the same producer under cards and tree.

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

**Follow-up — partially resolved.** The player-only builders are gone and
`CampaignNavigator.tsx:1824–1838` binds `SearchableTree` once. Lines
1563–1588 still compute loading for World, Characters and System only to
pass it to a search bar excluded for those sections. Lines 1589–1595
prepare a journal access denial that line 1852 suppresses. When access
is denied, lines 1038–1041 also prevent the journal collection from
being created.

Remove unused loading branches from the fallback search bar. Show the
journal denial once at the task boundary when permissions have resolved
and neither read nor write is available. Check that pending permissions
do not show a denial, authorized users see one searchable tree, and the
bestiary retains its own loading and retry behavior.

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

**Follow-up — partially resolved.** The public names are correct, including
`CardPanel` and `ToolbarLayout`. `SDK/List/SummaryField.tsx` now selects
the renderer by format. However, `SDK/List/ObjectSummaryModel.ts:5–21`
declares `format` only on the read-only card field. The document summary
uses `EditableFieldState<string>` without that property.
`SDK/NavigatorPanel/Tree.tsx:39–50` takes the raw title value for both the
node and its menu label, discarding the format.

Share one format-aware read value across summary fields in cards and
documents. Honor that format in tree titles and derive a readable accessible
name for the menu. Check the same title as a card, document and tree entry:
plain `**text**` retains its literal characters; formatted `**text**`
renders emphasis without exposing the delimiters as the menu target.
Apply the same distinction to descriptions wherever shown.

## B-R13. B3 — Distinguish empty groups from unsuccessful searches

`Journal.tsx:186–200` assigns `noMatches` to every group without records
when at least one sibling has records. With one open quest, no promises,
no closed records and a blank search, both empty groups report that a
query found nothing. `Characters.tsx:222–235` also falls back to `noMatches`
for zero rows outside its special empty-group case.

Use `empty` for confirmed absence without a filter. Use `noMatches` only
when an effective query or filter excludes results. Preserve pending,
failed and denied states; do not infer absence from incomplete data.
Check the journal example before searching, after a query matches only
the quest, and after clearing. Clearing must restore the original empty
states and record order. Check the same distinction in character groups.

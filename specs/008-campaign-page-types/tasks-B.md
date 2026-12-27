# Phase B tasks: Campaign Views and presentation cleanup

**Baseline at `f7fef20`:** Original B1–B8 delivered. The corrections and
their verification are recorded separately below. Final user acceptance
remains in Phase D.

**Inputs:** [Phase B delivery order](plan.md#b-extract-the-agreed-views-and-remove-obsolete-ui),
[binding and component contracts](plan.md#binding-and-component-contracts),
[specification](spec.md), and [source inventory](inventory.md).

## Phase B corrections before domain migration

Follow the [correction plan](plan.md#b-corrections-before-domain-migration)
in order. Use the existing A lifecycle and delivered B owners. Do not
repeat the historical B1–B8 checklist or treat its checks as new evidence.

- [x] B-R14 and B-R17: load an unloaded tree root independently of group
  expansion and resolve both accessible menu references for formatted titles.
- [x] B-R15 and B-R16: derive standard character entries and description
  targets from the same search scope; keep each failed access check retryable.
- [x] B-R18: deliver the [DocumentPage specialization](plan.md#3-documentpage-specialization-b-r18)
  as one change across all mapped callers. Bind the existing `PageHeader`
  and SDK `DocumentView` from one document model. Keep inline and nested
  content embedded. Preserve host navigation, task results and drafts.
  Remove replaced material-only and journal-only header mechanisms.
- [x] Reconcile the caller table, inventory and cleanup against the resulting
  source. Record the actual technical checks for these changes separately.
  Leave domain producer migration to C and final user acceptance to D.

### Follow-up review corrections

- [x] B-R19: keep the inspected journal list mounted below its record in the
  linked stack. Pop back to the same list and restore its scroll and focus;
  a record opened directly from the calendar does not create a list parent.
- [x] B-R20: withhold groups until the source is available. Preserve known
  entries during refresh, and report unconfirmed group membership rather
  than absence. Keep the retry for each failed access check at the root.
- [x] B-R21 and B-R22: render the read title and confirmed fallback through
  the same format-aware SDK field; honor the caller's focus style. Use
  `PlayerDocumentFrame` and `renderDocumentHost` for the shared host.

Verification from `apps/web`: `npm run typecheck --workspaces --if-present`,
`npm run build:campaign`, `npm run build:hub`, `npm run build:profile`, and
`npm run build:login` passed.
The existing partial-save scenario in `WorldMaterialSave.test.tsx` passed
after updating its host prop name; its assertions were unchanged.
`git diff --check` passed from the repository root.
No new unit tests were added because no new domain capability was introduced.
Browser checks for width changes, focus, scroll and formatting remain
unverified; final acceptance is in Phase D.

## Rules for each iteration

- Keep the A hosts, Page instances, stored keys, permissions, API contracts,
  draft and write tracking, and return behavior. Bind read-only prepared state
  and typed commands at the Campaign task boundary. In B, change orchestration
  only as needed for a binding or an explicit Phase B behavior change. Leave
  the broader producer and domain MVVM migration to C and final acceptance to D.
- Put neutral reusable components in `apps/web/packages/shared/src` and
  export public components and types through its `index.ts`. Use
  `CampaignSheetUI` and `CharacterSheetControls` for sheet consumers.
  Keep DTOs, permissions, API clients, and host commands outside SDK Views.
  No arbitrary markup slots in the new contracts or layout switches by domain.
- Trace original, nested, alternate-host and indirect callers. Replace the
  old presentation and remove unused imports, branches, styles and exports
  in the same iteration. Keep distinct live behavior, and preserve unrelated
  public SDK consumers. A necessary scope or contract change is a blocker,
  not permission to keep a fallback or introduce a workaround.
- Do not migrate character/bestiary internals, configured sheets, templates,
  formulas, legacy imports, campaign administration, or the presentation
  designer, renderer and assignment flows. Scope exceptions are the ordinary
  character directory, agreed inventory and skills paths, and the designer's
  condition binding at `PresentationCatalog.tsx:184`.

## B1 — Tools, summary fields, formatted text and quantity

- [x] Extract the ordered `CollectionCardTools` strip from the catalog
  actions (`CatalogSections.tsx:68–104`) using SDK `ActionRow` and `IconButton`.
  Implement `CollectionCardTool`, `ToggleTool` and Save/Cancel/Edit/Delete
  presets from plan §§3 and 7. Bind catalog edit/delete/retry/select and
  `CharacterSkillActivation` to the strip; preserve labels, ordering and busy
  guards. Expose pressed state only for a confirmed, available toggle.
  Keep definition configuration separate from live activation.
- [x] Put compact/full text and tag rendering under shared `SummaryText` and
  `Tags` owners using the existing `DisclosureListItem` and material heading
  and tag placement as references. Bind existing consumers directly. Compact
  tags sit below the text, preserve order, show `+N` for overflow, and leave
  no row when absent. Bind authored tags to draft commands; keep derived tags
  read-only. Keep existing card shells until B2.
- [x] Bind `WorldManagement`, `WorldMaterialSecrets` and `Journal` to one
  `FormattedText` owner using SDK Markdown viewer/editor. Accept read text
  or edit text with label, change command, disabled and validation state.
  Preserve the fields' current placement and draft/permission boundaries;
  leave excluded character and creature content alone.
- [x] Bind the card path of `CharacterCatalogQuantity.tsx:293–351` to the
  SDK `NumericStepper` from plan §§3 and 6. Keep minus/input/plus together.
  Bind prepared text, step availability, rollback/recovery and edit commands
  outside the View; preserve existing table consumer behavior. Enter and
  valid changed blur commit; Escape cancels. Internal focus moves must not
  submit twice. Reuse existing decimal arithmetic, revisions, dirty guards
  and write paths; do not make B2 responsible for a second quantity widget.
- [x] Check the live material/journal text, catalog commands and player
  inventory/skills controls use the shared owners. Verify by source that
  disabled, unavailable and pending controls issue no new commands.

## B2 — One summary and card surface

- [x] Build SDK `ObjectSummary` and `CollectionCard` on B1. The first
  standard card binding is `PlayerDiary`; use the plan §3 inputs:
  summary, one native primary command/link, and optional feedback, selected
  state and value. `ObjectSummary` owns text, tags and the single tool strip;
  `CollectionCard` places the prepared read value or B1 stepper beside the
  text, outside the activation area and tool strip. Add the compact portion
  of `ParameterValue` here; B5 extends it.
- [x] Switch standard cards in `PlayerDiary`, `PlayerReference`, `Journal`
  and `PlayerCharacterCatalog` to that owner. Replace the fake disclosure
  activation path in `CatalogSections` with standard primary activation
  where applicable. Keep actual preview expansion and selection distinct:
  specialize the same card surface in `DisclosureListItem`, retain its
  public contract and keep `aria-expanded` only on real disclosure.
  Preserve legitimate consumers of disclosure without retaining a second
  summary body. Replace equivalent material heading fields with the same
  summary parts, leaving host chrome and existing Page ownership intact.
- [x] Remove superseded card bodies and card styles. Keep list iteration
  until B3. For each binding, primary activation opens the original target;
  a separate tool or value interaction must not open it.

## B3 — Searchable collections and GM navigation

- [x] Extract the SDK `SearchToolbar` from `CampaignSearchToolbar` over
  `SearchBar` and B1 tools. Bind one query and, where present, the same submit
  command for Enter and the first icon. Clear once. Migrate local toolbar
  copies and bind shared controls through existing sheet wrappers without
  changing the purpose of record or candidate searches. Keep
  `MaterialSearchLayout` for outer spacing and scroll only.
- [x] Use **Reference → Rules** as the first binding and sole full card-list
  composition reference. Add `SearchableCardList` and `CollectionCardList`
  over SDK `List`; the latter alone iterates and renders prepared entries
  and static child groups. Implement the recursive `CollectionViewModel`
  contract once in SDK (plan §§3–5); share it with `SearchableTree` and
  `Tree` over SDK `NavigationTree`. Tree owns expansion, indentation and
  keyboard navigation. Use **GM → World** as its reference. Show root search
  once even with one or zero results; keep group tools beside the heading
  once. Keep loading, no matches, empty and failed distinct; preserve
  readable siblings, scoped retries and lazy branches. Send the root query
  to each source once, including collapsed groups; clearing restores the
  original tree expansion and does not change independent tabs.
- [x] Bind all [collection paths](plan.md#5-b3-collection-replacement-and-c-producer-map):
  standalone World, Rules, player World materials and characters, Reference
  item/skill branches, ordinary character directory, active and inspected
  journals, player Inventory/Skills, GM dedicated Inventory/Skills tabs,
  and character catalog Add. In `CampaignNavigator`, migrate World and the
  in-scope character, catalog, rule and journal branches; retain static
  navigation and excluded branches. Keep GM tab versus player linked
  placement and the active/open character distinction. Replace the dedicated
  `CharacterSheet` tab binding, not `PresentationCatalog`'s configured
  `CharacterCatalogPanel`. Keep working chooser and bestiary paths.
- [x] In `CatalogBrowser`/`CatalogSections`, replace group expansion with
  static parent-first browse sections, retain real entry disclosure where
  supported, remove `presentationOnly` and preserve branch keys, order,
  membership diagnostics and unaffected picker behavior. Only show
  ungrouped entries when membership is known. In both `Journal` contexts,
  replace kind and state filters with one title query and ordered groups
  `Задания`, `Обещания`, `Закрыто`. Check the record's `closed` flag first:
  closed records go into `Закрыто` regardless of kind or assigned status;
  otherwise use kind. Preserve
  source order, scoped identity, one permitted Create tool and calendar return.
- [x] Add case-insensitive name search to `Campaigns` with `SearchToolbar`
  above the existing permission-aware directory panels, preserving API order
  and inline creation. Keep `Dashboard` recent campaigns as shortcuts;
  no directory search or layout on Home.
- [x] Check every listed path uses its canonical collection or toolbar owner.
  No local card loops on mapped collection pages, no fake disclosure, no
  parallel GM list and no second search on a collection. Preserve available
  inline quantity and activation in both roles.

## B4 — Shared document and catalog addition

- [x] Build SDK `DocumentView` from B1/B2 owners. Use the `DocumentModel`
  of plan §7: full summary, ordered keyed named/service groups, optional
  formatted body and recursive keyed documents. Bind an ordered tool strip
  once. Keep the existing host chrome and parameter child boundaries;
  B5 completes the parameter internals. No arbitrary content slots or
  entity, role or modal flags.
- [x] Bind material create/read/edit in `WorldManagement` and linked
  material hosts, keeping `PlayerMaterialDetailFrame` as host chrome.
  Bind the permitted private text as a keyed nested document with no tools.
  Remove `WorldMaterialSecrets`' standalone presentation, private edit entry,
  delete action/confirmation and dedicated delete recovery. Keep existing
  protected read authorization. Parent Save writes changed metadata, public
  body, then private body with each scope's revision. Only when publishing a
  previously unpublished material with a changed public body, confirm the
  public write before publishing through the metadata update. Send `""` when cleared;
  untouched private text does not write. Stop on failure, advance confirmed
  baselines, keep unconfirmed drafts, and preserve whole-material deletion.
- [x] Bind definition read, edit, create and previews, owned occurrence
  read/edit, and journal read/create/edit to `DocumentView`. Switch the
  definition/dialog/read/detail, occurrence dialog and journal bindings,
  removing replaced layouts. Occurrence open targets the captured owner,
  kind and record ID, not the definition. GM uses the existing modal;
  player uses a transient target in the existing linked stack, desktop and
  mobile. Do not persist it or expose a resource link. Bind Open definition,
  Edit and Delete independently; return to the same occurrence/list and
  refresh only affected data after confirmed changes. Keep actual small
  disclosure previews on shared summary/parameter parts.
- [x] Finish `CharacterCatalogAddDialog` on B3 list → B4 definition preview
  or create. Primary open previews without writing. Card Add and preview Add
  share a guarded `addCharacterEntry` command; Create and add uses one
  `createOwnCharacterEntry` request with definition fields. Use item quantity
  `1`, skill quantity `null` and occurrence `attributes: []`; keep base
  characteristics in the definition. Do not offer activation configuration
  here, open a post-add editor, or apply these defaults to bestiary.
  Preserve permission/recovery/confirmation boundaries, once-only update
  and close, and Back to the same query, group and focus.
- [x] Check material, definition, occurrence and journal consumers reach the
  shared document (or its same parts for short disclosure previews), that
  host titles are not duplicated, and that no separate secret or second
  read/edit layout remains.

## B5 — Named parameters, shared editors and flat row movement

- [x] Extend the B4 group/value owners using SDK `DataTable` as specified in
  plan §§7 and C3. `NamedParameters` owns fields, headings and keyed records
  with values keyed by field; `ServiceParameters` composes it for labeled
  settings. Extend B2 `ParameterValue` for ordered repeated values and
  `EditableField` for the stipulated controls. Bind presentation-ready
  value/edit modes and commands; keep validation, schema and permissions
  outside. Preserve repeated occurrences, precision, units, zero, false
  and absent values.
- [x] Replace `CatalogAttributesDialog` schema and option tables with the
  same flat View. Options are a child Page with stable option keys and
  Add/Delete/Apply/Cancel. Apply changes only the original schema draft
  row, even after rename or reordering. Preserve pending removal and undo.
  Add one `TypedValueChoiceDialog` for selection, not schema edit; return
  typed keys, validate the original live target and preserve Cancel.
- [x] Migrate equivalent parameter compositions in `CatalogAttributeReadout`,
  `CatalogEntryTable`, `CatalogAttributeValuesEditor`, `CharacterCatalogAttributes`,
  and definition/occurrence fields. Retain the specialized comparison,
  selection and quantity interactions where distinct. Use the existing
  compatible SDK inputs rather than rebuilding `ValueInput` controls;
  retire `afterName` markup and whole-draft setters from the new contracts.
- [x] Bind journal participant sides, deadline and status directory to the
  same value and row owners. Add/Replace/Remove addresses one keyed value;
  text and character reference modes return text and a selected key,
  respectively. Reuse `CalendarDatePicker` for the date with choose/change/
  clear as allowed. Preserve textual deadlines and no-calendar cases.
  Apply only patches the parent draft. Preserve directory Save, Delete
  and Undo; assigning a status never edits the directory.
- [x] For `Calendar` weekday and month rows, extract one flat keyed drag
  interaction over `DragHandle`: source key, prepared legal targets,
  drop command, highlight, Escape and focus return. Pressing the handle
  without dragging offers the same move by target activation. Keep lists
  independent and never send array indices to domain commands. B8 reuses
  this owner inside the completed settings document.

## B6 — Group hierarchy and condition movement

- [x] Build SDK `HierarchicalParameters` as a specialization of B5 table,
  records, values, tools and drag interaction. Add hierarchy traversal,
  expansion and parent/root targets only here. Flat records stay flat.
- [x] Bind `CatalogGroupsDialog` to Group, Condition and Tools. Root actions:
  Add root, Save and Cancel. Row actions: Add child and permitted Delete.
  Reuse `applyMove` for draft-only reparenting, not sibling sorting. Recheck
  live keys, rights and ancestry, change only `parentKey`, expand the
  destination path, and keep descendants intact. Remove the manual
  membership and move dialogs and their launchers/results. Keep existing
  `entryIds` untouched (including unavailable IDs), new IDs empty, and
  retain `planGroupSaveStage`, revisions, recovery and browse membership.
- [x] Replace recursive condition markup in `CatalogConditionEditor` with
  the same hierarchy for both `CatalogGroupConditionDialog` and
  `PresentationCatalog`. Bind Operator/Attribute/Value/Tools, prepared
  choices and compatibility, root-only No condition and no value for
  Exists. Keep stale nodes and explicit refresh semantics. Give draft nodes
  stable keys independent of paths. Move an intact branch to the end of
  the destination's children in one update; re-resolve both keys and
  reject stale, disabled, cyclic, leaf and invalid cardinality targets or
  an invalid source parent. Never persist UI keys. Apply returns only to
  the original group draft; the designer retains its current commit
  behavior. Neither child writes configuration.

## B7 — Skill activation settings child Page

- [x] Replace the inline checkbox and modifier editor in
  `CatalogDefinitionFields` with Configure activation in the shared
  document tool strip for permitted standalone skills only. Open
  `SkillActivationPage` through `CampaignModalPage` from both definition
  hosts. Compose B1 tools (Apply/Cancel), B5 service parameters for
  switchability, and the existing modifier group and
  `FormulaParameterBindingControl`. Do not change their formula/template
  contracts. Keep live skill activation separate.
- [x] Start with the latest parent draft copy. Turning switchability off
  clears modifiers only in the child draft. Invalid Apply keeps the child
  open; valid Apply returns typed settings once to the live parent draft.
  Dismissal discards the copy; restore focus to the opener. Only parent Save
  writes. Remove the superseded inline path. Items and character addition
  do not offer the tool.

## B8 — Shared calendar View and settings

- [x] Extract Campaign `CalendarView`, `CalendarNavigation`, `CalendarGrid`,
  `CalendarDay` and `CalendarEvent` using `Calendar.tsx` and `JournalCalendar`
  as composition references. Bind GM and player to the same owners. Prepare
  headings, padding, keyed day cells, current/past labels and per-day events
  before rendering. Replace `renderDayContent` with prepared keyed labels,
  optional supporting text and bound open intent. Never show events from
  another month, character or calendar revision; due-query failure does
  not hide the grid. Preserve scroll, viewed month, focus and journal
  return. Viewing another month or Today never changes campaign time.
- [x] Use B4 `DocumentView` for setup/settings with independently keyed
  weekday and month tables and B5 drag. Bind leap cycle, anchor and
  creation-only initial date as service groups. Share the numeric editor
  for signed shifts and the campaign date control for the exact date,
  draft anchor/initial date and journal deadlines. Keep inline shift and
  modal exact date. Reuse existing save, revision, conflict and deadline
  guards; preserve separate confirmed Delete and its conversion warning.
  Retire the separate settings layout, not its draft or date rules.
- [x] Reconcile the entire inventory before declaring B complete. Track each
  replaced responsibility to its live owner and all callers, with no old
  branches, unused exports, CSS or dependencies retained for C. Check routes,
  stored identities, dynamic registrations, alternate hosts and other Web
  workspaces before removing code. Keep only live hosts, distinct supported
  behavior and explicit exclusions.

### Phase B exit reconciliation

| Responsibility | Live ownership after Phase B |
|---|---|
| Standard cards, list sections, search and GM navigation | SDK `ObjectSummary`, `Card`, `SearchableCardList`, `SearchToolbar` and `SearchableTree`. The current root requests its unloaded collection in both list and tree; only expanded child groups trigger lazy tree loads. The standard character producer supplies entries, matching description targets and access recovery. `CatalogSections` keeps real expandable previews outside Reference; `OwnedCharacterCatalogCollection` serves both player and dedicated GM tabs. |
| Material, catalog and journal documents | Campaign `DocumentPage` uses SDK `PageHeader` and the page-body `DocumentView`. `WorldManagement`, `CatalogDefinitionEditor`, `CharacterCatalogEntryDialog` and `Journal` supply the document and its commands to the same page in the workspace, dialogs and linked details. The player frame places the page heading outside the scroll body and supplies Back or Close. Protected text, direct catalog Add, inline journal creation and calendar settings keep the embedded `DocumentView`. |
| Parameter and hierarchy editing | SDK `NamedParameters`, `HierarchicalParameters`, `ParameterValue` and `useRecordMove`. Catalog groups and both condition-editor consumers share hierarchy; the old group membership and move dialogs no longer have destinations. |
| Skill configuration and date tasks | `SkillActivationPage` is the definition editor's child. `WorkspacePage` routes both calendar roles through `JournalCalendarPage` and `CalendarView`; calendar settings use `DocumentView`, and the date picker prepares validated choices for exact dates and journal deadlines. |
| Identity and deliberate exclusions | Workspace calendar identity remains restorable; player owned occurrences remain transient in `WorkspaceDisplay`, with no stored tab or resource link. Configured and bestiary catalog panels stay distinct; templates, formulas and the surrounding designer are not migrated. |
| Retired paths | Removed the material-only header, journal-only toolbar and its modal extension, the old catalog group tree, and unregistered World and Catalog route helpers. The existing document bindings, linked detail stack, navigator and supported embedded paths replace them. The public SDK `DocumentView.readTitle` prop remains compatible; Campaign no longer passes it. |

### Correction checks

- B-R14 and B-R17: `npm run typecheck --workspaces --if-present` and
  `npm run build:campaign` passed from `apps/web`.
- B-R15 and B-R16: `npm run typecheck --workspace @tdn/campaign` and
  `npm run build:campaign` passed from `apps/web`.
- B-R18: the Campaign production type check passed before the existing
  `WorldMaterialSave.test.tsx` host fixture was adapted. Afterward,
  `npm run typecheck --workspaces --if-present`,
  `npm run test:run --workspace @tdn/campaign -- src/workspace/WorldMaterialSave.test.tsx -t 'keeps confirmed public writes and the private draft after a rejected secret, then saves only the corrected secret'`
  (one test), `npm run build:campaign`, `npm run build:hub`,
  `npm run build:profile` and `npm run build:login` passed from `apps/web`.
- After removing the unused Campaign paths, `npm run typecheck --workspace
  @tdn/campaign` and `npm run build:campaign` passed again from `apps/web`.
  `git diff --check` passed from the repository root.
- No new unit tests were added: these corrections fix existing behavior
  and presentation. No browser or user acceptance checks were run.

## Technical verification

- After each cohesive production iteration, run `npm run typecheck
  --workspace @tdn/campaign` from `apps/web`, plus `npm run typecheck
  --workspaces --if-present` for changes to SDK. Do not run unit tests in
  the production gate. Report the exact commands and actual results.
- Do not add unit tests for presentation, extraction, or a changed entry
  point to an existing operation. After a successful production gate,
  update and run only affected existing domain scenarios whose agreed
  steps/results changed. In B4, `WorldMaterialSave.test.tsx` keeps its
  confirmed-public/private-retry assertions but edits private text through
  parent Edit. `PlayerCharacterCatalog.test.tsx` keeps the captured-owner,
  confirmed Add and exactly-once checks, now using direct Add with default
  quantity `1` and no occurrence overrides.
- B6 adds a domain operation distinct from the existing group move:
  moving an existing predicate branch between logical groups. The
  `CatalogEditors.test.tsx` condition tests create/change/delete nodes but
  do not cover a move. After the B6 production gate, add only the main
  scenario: an authorized editor moves a typed branch to another legal
  group, preserving the branch and valid source/destination cardinality;
  Apply returns the resulting expression to the original draft with no
  direct write. Assert the resulting expression, not DOM or drag markup.
- After applicable test work, finish each iteration with `npm run
  build:campaign` from `apps/web` and the affected SDK consumer builds
  (`build:hub`, `build:profile`, `build:login` for shared contracts used by
  those workspaces). Do not start the next iteration on a failed check.
  No default broad unit, browser, integration or live acceptance run.

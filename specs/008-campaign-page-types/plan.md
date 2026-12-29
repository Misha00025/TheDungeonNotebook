# Migration plan: Page lifecycle → View extraction and cleanup → domain MVVM → verification

**Scope:** Campaign Web · **Continuation baseline:** `f7fef20` · **Updated:** 2026-12-28

**Inputs:** [Specification](spec.md) · [Source inventory](inventory.md) at `5b1ec76`.
The inventory and original extraction references describe earlier revisions.
Preserve the current recent-campaign links, not an earlier version of Home.

## Sequence and scope

**Phase C: architecture under design.** Preserve A and B, including the
[Phase B corrections](tasks-B.md#phase-b-corrections-before-domain-migration).
Earlier C iteration numbers in historical records and B references do not
define the new design or delivery order. Source status is distinct from
final user acceptance.

| Area | Evidence at the continuation baseline | Remaining work |
|---|---|---|
| A1–A4 | [Phase A record](tasks-A.md), through `3fa9160`: task identity, binding, exit and result delivery | Use the existing lifecycle; no second composer. |
| B1–B8 | [Phase B record](tasks-B.md), `a4c05d8`–`ad8f997`: shared controls, cards, collections, document content, parameters, hierarchy, activation and calendar | Retain live owners. Apply the corrections below, including the B4 page specialization. |
| B follow-ups | `a5d0e6e`, `00e71a2`, `f7fef20`: [review history](review-B.md). Material and definition headers share a frame; journal actions still use a separate path. | Complete B-R14–17 and the B-R18 design addition. Reconcile replaced consumers before C. |
| C and D | Not accepted as delivered by the above commits | Migrate remaining orchestration against the corrected B owners, then verify the complete scope. |

The [binding and component contracts](#binding-and-component-contracts)
apply from the first consumer. Do not refactor legacy import internals.

All independently opened tasks retain the A contract. Complete B before migrating domain
orchestration in C. D verifies the result. Preserve the scope exclusions
in the specification, including formulas, character templates and campaign
administration.
References explicitly prefixed “specification” refer to requirements, not
iteration numbers.

The domain defines the scope of responsibility to separate, not a visual
template. Preserve each screen's working arrangement, interaction sequence
and host. Limit visible changes to local alignment of equivalent controls,
mandatory search on object collection Pages, static catalog browse groups
and the material, skill configuration, GM tab, owned-card navigation and
direct addition, group, condition, journal and calendar changes in specification B5–B12.
Exclude character and bestiary internals from B cleanup and C migration.
In C, include characters and creatures only at the external MVVM boundary
described below. The agreed inventory and skills workflows remain separate.
Preserve live configured cards, the automatic
sheet renderer, creation, editing, chooser and bestiary behavior. Keep
phase A limited to external Page integration for these tasks.
Exclude saved views, presentation design, preview, rendering and page,
header and card assignment from B cleanup and C migration. The only
exception beyond A is the shared condition editor binding in B6 at
`PresentationCatalog.tsx:184`. Preserve the surrounding designer unchanged.
Do not treat every list as a collection.

## A. Page lifecycle, not domain migration

Use the existing TypeScript/React Campaign remote. Paths refer to
`apps/web/apps/campaign/src/workspace/`. Keep existing routing, workspace
providers and storage. No new framework, navigation store or layout schema.

### Page protocol

Keep `CampaignPage.ts` as the common TypeScript contract and
`CampaignPageBinding.tsx` as the single React composer. A Page is a typed
task instance, not a component superclass or a description of a layout.
The binding takes the following inputs; keep concrete types per task.

| Input | Meaning and owner |
|---|---|
| `descriptor {key, title}` | Stable logical target and current accessible name. Route, section, tab or child caller supplies identity; a title update never changes it. |
| `instance` | Lifetime of this opening in the existing host. Reuse a live tab instance on focus. A reopened dialog or replacement draft is a new instance even for the same key. Keep this identity local, not in saved layouts. |
| `state`, `commands` | Task-specific read-only presentation snapshot and bound intents. No mandatory fields, form, toolbar, loading template or domain union on Page. During A, pass the existing body inputs through a task adapter. |
| `requestExit(reason)` | Delegate to the active task guard and existing host close operation. Resolve to stayed or left. A blocked or declined request leaves the same instance and drafts mounted. |
| `reportResult(value)` | Deliver the task's typed payload to its caller's continuation. Required continuation for a result-producing opening; no payload channel for a resultless Page. Never interpret a result as implicit dismissal. |
| `body` | One task-specific React binding to the View. Only this composition boundary binds content, never a ViewModel or a card slot. |

Implement the opening sequence in the existing host entry points, not a
second navigation API. The caller chooses the host by invoking its route,
section, tab, linked or modal entry. `WorkspacePage` resolves request bodies;
direct and modal callers bind their bodies directly. All pass through the
same composer exactly once. Keep the existing host's stack, persisted
keys, scroll container, focus origin and close primitive. A width change
only changes the presentation of the current linked instance.

1. Resolve the target in its current session and campaign. Focus or mount
   under the existing host's identity rules. Capture the caller instance,
   target row/node if any, and return location when opening a child.
2. The task prepares commands. A child selection returns the selected key;
   Apply returns a typed draft change; a confirmed write returns the
   existing saved result; a decision returns acceptance or decline. Keep
   each payload typed at its caller, not a global result union.
3. Before applying a result, check the live caller, target and outstanding
   operation. Consume each completion once. Ignore a stale continuation;
   do not undo a confirmed server write. The parent ViewModel applies a
   draft result or refreshes the affected source, not both by default.
4. Route Back, close, Cancel, Escape and backdrop through `requestExit`
   where supported. Busy blocks dismissal under the existing rule; dirty
   prompts once. Settings that already apply on valid close validate and
   apply before dismissal. Other cancellations never synthesize success.
   On exit restore the originating surface, its scroll and invoking focus
   (nearest surviving task control if the invoker disappeared).

### A1 — Workspace destinations

Introduce the Page base and composer through a real material request, then
cover the [21 request cases](inventory.md#destination-register). Keep
`WorkspacePageRequest.ts` as the external navigation vocabulary. The caller
supplies typed destination and placement separately. A Page binding exposes
identity, accessible name, command state, exit guards and result. The host
never needs domain fields or a generic description of the body.

Reuse `WorkspacePage`, `WorkspaceDisplay`, `WorkTabs`, `WorkspaceShowContext.ts`
and `WorkspaceLayoutStorage.ts`. Preserve restored layouts, tab identity,
permissions, resource links, title resolution and edit intents. Temporary
bindings may mount existing bodies with their existing state until B.
Users can reopen or focus the same GM target without creating duplicate tabs.

| Action and current path | A1 contract and owner |
|---|---|
| Open a material from [`CampaignNavigator`](../../apps/web/apps/campaign/src/workspace/CampaignNavigator.tsx#L1022) or [`ResourceLinkHandoff`](../../apps/web/apps/campaign/src/workspace/WorkspaceDisplay.tsx#L542) | Keep the typed request as the destination and resolve identity and name through `WorkspacePageRequest`. `WorkspaceDisplay` selects the host; both GM intents enter the same tab opening command. Linked player details retain their distinct host. |
| Open or restore a tab through [`WorkspaceDisplay`](../../apps/web/apps/campaign/src/workspace/WorkspaceDisplay.tsx#L157), [`WorkTabs`](../../apps/web/apps/campaign/src/workspace/WorkTabs.tsx#L603) and [`WorkspaceLayoutStorage`](../../apps/web/apps/campaign/src/workspace/WorkspaceLayoutStorage.ts#L119) | Derive the same key and initial title for restored and fresh tabs. Reuse tab state, placement, persistence and existing title/edit-intent callbacks. The Page binding composes the existing body; no layout, storage or domain change. |
| Leave a tab, cancel creation or open its successfully created target through [`WorkspacePage`](../../apps/web/apps/campaign/src/workspace/WorkspacePage.tsx#L148) and [`WorkspaceDisplay`](../../apps/web/apps/campaign/src/workspace/WorkspaceDisplay.tsx#L408) | The binding exposes the host's guarded exit and reports the confirmed destination as a typed result. Preserve open-before-close, the scope's draft checks, close-all confirmation and body-owned writes. Do not route a cancellation through a success result. |

### A2 — Direct entry and linked work

Connect both `../Home.tsx` and `../App.tsx`, direct sections in `PlayerWorkspace`
and the linked stack in `WorkspaceDisplay`. Keep ownership of focus, scroll,
responsive placement, accessible chrome and return with the host. A user can
enter from Home or a link, inspect a detail and return without losing the
original section, active character, filters, date or position.

| Action and current path | A2 contract and owner |
|---|---|
| Open recent campaigns from [`Home`](../../apps/web/apps/campaign/src/Home.tsx#L8) or the full directory from [`App`](../../apps/web/apps/campaign/src/App.tsx#L40) | Both direct Pages bind through the same Page base as tabs without requiring a campaign context. Router hosts keep entry, history and redirects. [`Dashboard`](../../apps/web/apps/campaign/src/pages/Dashboard.tsx#L29) keeps links and visit history; [`Campaigns`](../../apps/web/apps/campaign/src/workspace/Campaigns.tsx#L156) keeps its inline create task and query consumption. |
| Select a section in [`Shell`](../../apps/web/apps/campaign/src/workspace/Shell.tsx#L190), open a GM target in [`CampaignNavigator`](../../apps/web/apps/campaign/src/workspace/CampaignNavigator.tsx#L1004), or open a player detail from [`PlayerWorkspace`](../../apps/web/apps/campaign/src/workspace/PlayerWorkspace.tsx#L27) | Shell retains section selection, persistence and responsive placement. GM tree stays navigation, not a second Page. Player main character and calendar reuse the existing binding; the other five direct sections use the same base with their existing linked-open command. A linked character request never invokes active character selection. |
| Close details through [`WorkspaceDisplay`](../../apps/web/apps/campaign/src/workspace/WorkspaceDisplay.tsx#L692) or [`PlayerDocumentFrame`](../../apps/web/apps/campaign/src/workspace/PlayerDocumentFrame.tsx#L30) | Present the same bound task and exit command in both widths. The linked host owns dismissal and return, including journal back-to-list versus closing the stack, focus restoration and busy checks. Keep background content mounted and preserve the existing material-specific title and tools. |

### A3 — Modal tasks and nested results

Cover the [modal register](inventory.md#modal-and-decision-register):
32 task sites plus the two linked host sites handled in A2. Use the existing
SDK modal host. A child returns a decision, selection, parent-draft change,
confirmed write or cancellation to the correct caller. Preserve the existing
commit boundary, including settings applied on close. A task opened in a
different host keeps the same View and ViewModel contract. Inline controls
do not become destinations.

| Action and current path | A3 contract and owner |
|---|---|
| Open an editor or picker (for example [`CatalogDefinitionDialog`](../../apps/web/apps/campaign/src/workspace/CatalogDefinitionDialog.tsx#L12) or [`BestiaryGroups`](../../apps/web/apps/campaign/src/workspace/BestiaryGroups.tsx#L267)) | A Campaign modal Page adapter binds the existing task to the existing SDK portal. The host owns the accessible title, dismissal and focus. Reuse the same host adapter for the two linked mobile surfaces without binding their already bound Pages again. |
| Apply changes to one parent draft (for example [`CatalogGroupConditionDialog`](../../apps/web/apps/campaign/src/workspace/CatalogGroupConditionDialog.tsx#L29) or [`TemplateFieldDialogs`](../../apps/web/apps/campaign/src/workspace/TemplateFieldDialogs.tsx#L36)) | Pass the typed selection or draft result to the original parent callback, which keeps target checks and owns persistence. Cancel is an exit request, not a result or save. Retain the existing dirty scope. |
| Complete or close specialized work in its existing modal host | Preserve the caller's existing commit boundary, step state, busy checks and close handling. The host neither writes nor auto-closes when a task reports a result. Decision and exit reconciliation remains in A4. |

### A4 — Guarded exit and reconciliation

Route supported dismissal paths through existing dirty scopes and the common
decision lifecycle. Check direct confirmations and `useConfirmation` callers;
guard the topmost scope once. Only the originating command performs a write.
Keep the existing secret decision on the common path until B4 retires it.

| Action and current path | A4 contract and owner |
|---|---|
| Leave a route through [`DirtyProvider`](../../apps/web/apps/campaign/src/workspace/Workspace.tsx#L233), or request a single or bulk close through [`WorkspaceDisplay`](../../apps/web/apps/campaign/src/workspace/WorkspaceDisplay.tsx#L382) | Use the same confirmation-backed exit command. Each host supplies its current target and checks the relevant dirty scope; the command never applies to a replacement target. Preserve route rollback, bulk snapshots, and focus return. |
| Accept or decline through [`useConfirmation`](../../apps/web/apps/campaign/src/workspace/useConfirmation.tsx) or an explicitly rendered confirmation | One bound decision View uses the existing SDK dialog. Report acceptance to the caller; dismissal declines. Consume a pending decision before invoking its action. Direct controlled decisions retain their original target and busy checks. Do not retry or write in the View. |

**Exit:** account for every registered and direct destination, nested task,
decision and compatibility path. A user can decline an exit and continue
editing. No artificial tabs, competing host state or rebuilt task bodies.
Phase A proves Page integration only; it does not certify domain MVVM.

## B. Extract the agreed Views and remove obsolete UI

### Replacement rule for every B iteration

References below are at `f126642`. Paths are relative to the Campaign
workspace; SDK means `apps/web/packages/shared/src`. A reference specifies
**composition only**: what is grouped, how it fits, how controls relate to
content and what remains accessible at each width. It is not approval of
the current DOM, CSS, data flow, algorithms or every interaction.

1. Trace the reference and all consumers, including indirect imports,
   re-exports, alternate hosts, nested tasks and responsive branches.
   Classify each part: reuse a sound owner directly; keep only the
   composition if the implementation is unsuitable; discard obsolete
   behavior and layouts. Do not copy a screen or reproduce its defects.
2. Build the target View against its final neutral input contract. Reuse
   existing SDK capabilities and proven styles where suitable. Replace
   unsuitable internals without changing the agreed composition. No new
   visual design, domain switches, renderer slots or second implementation.
3. As soon as the replacement exists, remove the superseded source of
   presentation, including its original call path. Let unresolved references
   expose callers. Migrate the original surface and **all** other consumers
   of that responsibility in the same iteration, before the build gate.
   Do not leave a broken iteration, compatibility facade, fallback, alias
   for a retired View or a migration task for C. Deleting a reference means
   deleting the replaced implementation, not deleting a user task or its
   still-needed domain logic, host or distinct interaction.
4. Bind existing task state and commands to the final props at the task
   boundary. Keep domain work outside the extracted View. Move only what
   is necessary for that boundary in B; C relocates the remaining task
   orchestration without replacing the View. Do not build throwaway models.
5. Remove dead branches, obsolete components, styles, helpers, hooks, types,
   exports and unused dependencies within scope. Check actual usage across
   Web before removal. Preserve unrelated public SDK contracts and excluded
   tasks; never use their existence to keep a second in-scope layout.
   Follow the project rules for affected tests, not blanket test deletion.

### Composition map and delivery order

Each row names the first live binding, not the only consumer. Deliver the
rows of each numbered iteration together. The original source locations
remain reference coordinates after their implementations have been removed.

| Step and target | Composition reference → first use | Reuse, replacement and limits |
|---|---|---|
| B1 Tools and ToggleTool | `CatalogSections.tsx:68–104`, `CharacterSkillActivation.tsx:80–95`, `NavigatorEntryActions.tsx` → inline and tree commands | Share one ordered command contract and presets. Bind `ToolBar` over SDK `ActionRow` and `IconButton`, and `ToolMenu` over SDK `DropdownMenu`. Remove local copies, not the underlying commands. |
| B1 Text, Tags | SDK `ui/List/DisclosureListItem.tsx:56–173`, `MaterialDetailPage.tsx:18–24`, `WorldManagement.tsx:42–56` → compact summary and material fields | Keep compact and full plain text, constrained tag overflow and authored editing. The old measurement strategy is not required. Retire duplicated preview and tag layouts. |
| B1 FormattedText | `WorldManagement.tsx:809,854` → material read/edit | Use SDK Markdown viewer/editor, not a new text engine. Replace equivalent pairs, including authorized private text and journal content. |
| B1 NumericStepper | `CharacterCatalogQuantity.tsx:293–351` → inventory quantity | Keep minus/value/plus together, separate from tools. Reuse the control in the B2 card and B5 value presenter. Preserve transaction guards outside it. |
| B2 ObjectSummary and Card | SDK `ui/List/DisclosureListItem.tsx:132–164` and `MaterialDetailHeading` → `PlayerDiary.tsx:24–49` | Extract one compact/full summary and card surface. `PlayerCharacterCatalog.tsx:18–31` supplies value placement. `CatalogSections.tsx:106–133` supplies true disclosure only: specialize the same card with expansion. Remove fake disclosure activation and standalone card bodies. |
| B3 SearchBar and SearchToolbar | SDK `ui/Search/SearchBar.tsx`, `CampaignSearchToolbar.tsx:17–30`, `PlayerCharacterCatalog.tsx:56–65` → Reference Rules | Reuse the search input. Extract one compact search/tools arrangement. Keep `MaterialSearchLayout` for outer spacing and scroll. Remove page-local toolbar copies. |
| B3 CardList and SearchableCardList | **Reference → Rules**, `PlayerReference.tsx:48–64` → Rules, then every card collection in section 5 | Use the Rules composition for search, states and list, not its domain reads. `CatalogSections.tsx:151–200` supplies grouped spacing and headings only; remove group expansion. Replace every local loop, including World characters, both journal contexts and dedicated GM tabs. Journal is never a reference for composition or behavior. |
| B3 Tree, TreeEntry, TreeGroup and SearchableTree | **GM → World**, `CampaignNavigator.tsx:630–664,779–810,1055–1074,1343–1355`, SDK `NavigationTree` → GM collection branches | Reuse the SDK tree, compact titles, expansion and keyboard navigation. Keep the root search toolbar; use `ToolMenu` for entry and group tools. Replace navigator-specific collection assembly, not static navigation or the workspace host. Deliver both presentations against the same contract in B3. |
| B4 DocumentPage and DocumentView | `MaterialDetailPage.tsx:18–39`, `WorldManagement.tsx:786–868,297–329` → material read/edit/create | Retain the shared SDK document content and nested secret. Add the Campaign `DocumentPage` specialization for independently opened documents as specified in B-R18. Preserve heading, actions, section order, editing density and host navigation. |
| B5 NamedParameters, ParameterHeader, ParameterRecord | `CatalogAttributesDialog.tsx:426–457` → schema and option editing | Use SDK `DataTable`. Take two-column reading from `CatalogAttributeReadout.tsx:13–30`, comparison from `CatalogEntryTable.tsx:39–66`, editable rows from `CatalogAttributeValuesEditor.tsx:117–152`. Replace repeated tables and option editors, not specialized unrelated tables. |
| B5 ParameterValue, EditableField, choices, ServiceParameters | `ValueInput.tsx:49–106`, `EditableValue.tsx:32–63`, `CatalogAttributeValuesEditor.tsx:178–193`, `CatalogDefinitionFields.tsx:63–89` → definition and occurrence fields | Extract the value controls, read/edit transition, choice task and settings grouping. Keep parsing, schema validation and permissions outside. Connect the B1 stepper to the same value owner. |
| B5 reusable value editors and status rows | `CalendarDatePicker` and `Journal.tsx:638–681,768–799` → date, text, reference and repeated values; `JournalStatuses.tsx:297–365` → status directory | Reuse the calendar picker and B5 parameter rows. Retire journal-local participant, deadline and status table compositions. Journal code identifies consumers and data constraints, not a composition reference. |
| B5 flat drag interaction | `Calendar.tsx:569,629–651` and SDK `ui/Buttons/DragHandle.tsx` → weekday and month rows | Reuse the handle and proven interaction, not index-based domain payloads. Migrate both lists. Do not use the excluded template editor as a donor. |
| B6 HierarchicalParameters | `CatalogGroupsDialog.tsx:440–520` → group hierarchy; `CatalogConditionEditor.tsx:281–322` → variable condition rows | Add hierarchy to B5 records and drag interaction. Replace both recursive tables, including the designer's condition consumer. Retire manual membership and move dialogs. Keep only the group/condition differences in the C3 contracts. |
| B7 SkillActivationPage | `CatalogDefinitionFields.tsx:90–106`, `SkillActivationEditor.tsx:95–122`, `FormulaParameterBindingControl.tsx` → skill definition tool | Move the existing switchability and modifier composition into the A3 modal host. `CatalogGroupConditionDialog.tsx:34–47` supplies the Apply/Cancel interaction only. Remove the inline editor path; preserve the binding control and settings semantics. |
| B8 CalendarView, CalendarNavigation, CalendarGrid, CalendarDay and CalendarEvent | `Calendar.tsx:449–547`, `JournalCalendar.tsx:63–78` → GM and player calendar | Keep the current toolbar, grid geometry, day states, event links and scroll behavior. Replace injected day markup with prepared events. |
| B8 calendar settings and date actions | `Calendar.tsx:491–504,548–685`, `CalendarDateFields.tsx:23–92` → creation, settings, shift and exact date | Bind B4 document and B5 parameter groups. Retire the separate settings layout. Keep the existing date control as the common editor for calendar and journal. |

Build each composition from the owners already extracted. Where a larger
View needs a later child, keep the current working child at its existing
boundary until its numbered replacement, not a second version or public
JSX slot. For example, extract the compact read-only part of `ParameterValue`
with the B2 card and extend it in B5. When a reference supplies multiple
parts, remove each replaced part immediately, not the still-live remainder.

### B corrections before domain migration

Source locations below refer to `f7fef20`. Paths are relative to the Campaign
`src/workspace` directory or the shared SDK `src/ui` directory. Complete
these three changes in order. They do not change the Page lifecycle.

#### 1. Bind collection roots and tree actions (B-R14, B-R17)

- **Open a collection** — `NavigatorPanel/Tree.tsx:22–26,96–104,123–128`
  and `List/CardList.tsx`. Both Views request `state.load()` when the
  displayed root is `unloaded`, including when the root changes in place.
  Bind to the current state, not just the first mount. Keep request
  coalescing in the producer. Do not insert the root into `expandedIds`
  or show an expand instruction for it. Only expanded child groups trigger
  lazy loading in the tree. Opening Locations as the root must reach data,
  empty or recoverable failure without a click or a change to World expansion.
- **Identify an entry's actions** — `NavigatorPanel/Tree.tsx:45–55` and
  `NavigationTree.tsx:144`. Derive the hidden action prefix ID and both
  `aria-labelledby` references from the same rendered label ID. For a
  formatted `**Бдительность**`, the menu name is “Действия: Бдительность”.
  Both references resolve within that row, including repeated occurrences.
  Plain titles retain literal punctuation.

#### 2. Derive character data and recovery from the displayed scope (B-R15–16)

`Characters.tsx:129–183,195–207,235–242,294–321` → `CharacterCollection.ts`
and `CharacterDirectory.tsx`. The standard collection producer owns the
following derivation; the Views do not filter records or check access.

1. Select the active source (directory or standalone group) and normalize
   `effectiveSearch.query` once for trimmed, case-insensitive name matching.
   Derive the displayed entries and eligible description targets from the
   same matched, authorized records. Preserve access keys, description
   enablement and the separate dirty/busy retention rule for configurable
   cards. Do not use that retention list as the standard search result.
2. Keep the failed access check and its retry command together. If the
   collection presents a failure as its primary state, bind that failure's
   retry there and omit only that same feedback item by identity. Otherwise
   keep it in feedback. Do not drop a command by array position or treat
   an access denial as a failed check.

With descriptions enabled, ` Роберт ` returns «Роберт» and requests his
description. In a standalone group only matching members are eligible.
A single failed permission check with no
visible records exposes one retry for that check. Successful retry makes
the authorized entry available without reopening the page. Other failures
retain their own recovery commands.

#### 3. DocumentPage specialization (B-R18)

This adds a missing B4 design decision. The original B4 delivered shared
document **content**. At `f7fef20`, `MaterialDetailPage.tsx:20–44` still
assembles the surrounding page for only some callers. Generalize that
composition into `DocumentPage` in Campaign. Do not wrap it in another
page, add a second `CampaignPageBinding`, or change base `Page`.

```text
CampaignPage (existing identity, instance, exit guard and result)
└─ DocumentPage (shared binding for an independently opened document)
   ├─ PageHeader
   │  ├─ display title, optional subtitle and existing title-side content
   │  └─ actions: ToolBar(summary.tools) + applicable host controls
   └─ DocumentView (page body)
      ├─ editable title if supplied, description and tags
      ├─ ordered parameter groups and formatted body
      └─ embedded DocumentView[] with their own summaries
```

**Binding.** The domain binding supplies the confirmed title or creation
task title, optional subtitle, current `DocumentModel` and existing
task-specific state and commands. The Page descriptor keeps the accessible
name and stable key. Derive the displayed and accessible titles from the
same confirmed source, preserving the displayed field's text format.
Do not make the draft the descriptor or infer mode from tool IDs.
`DocumentPage` is the shared presentation of that same task, not a second
owner of reads, drafts, saves or permission checks. Keep current data
owners in B; C replaces those owners without rebuilding these Views.

| State | `PageHeader` | `DocumentView` |
|---|---|---|
| Read | Confirmed name and permitted commands | No duplicate name or document tools |
| Edit | Last confirmed name and current editor commands | One editable name if allowed; read-only names stay in the header |
| Create | Existing task label, e.g. «Новое задание», and creation commands | Editable name may be empty |
| No document yet | Safe task label and available navigation; no stale tools | Existing loading, denied, unavailable or retry state in place of content |

Use SDK `PageLayout/PageHeader.tsx` directly (`headingLevel=2`, `inset=none`,
`title`, `subtitle`, `titleAside`, `actions`). Keep publication badges,
sharing and navigation where currently applicable. The View combines them
with one ordered `ToolBar`; the model contains no JSX or placement flags.
Use `summary.tools` as the sole source of document commands. Never copy a
model to clear its tools, pass a second tool array or relocate parameter
and row commands. The editable title retains its label, validation and
focus. Clearing it or failing to save leaves the header and draft intact.
Confirmed rename updates the heading and task name without a new instance.

**SDK boundary.** Give `DocumentView` two explicit compositions, selected
by the containing View, not by the model. The default is embedded:
`ObjectSummary` shows its own title or field, description, tags and local
tools. The page-body composition omits the root read title and tool strip
together; reuse the same summary field, description and tag implementations.
Only `DocumentPage` selects page-body composition. Replace Campaign's
`readTitle="host"` calls; check public SDK compatibility before removing
the old prop. Never propagate page-body placement to descendants.
No `PageHeader`, Page instance or host reference enters the SDK document.

**Host placement.** Adapt the existing material host boundary to place
the same page heading and body. `DocumentPage` owns their construction;
the host supplies navigation controls and places the two regions. The
default workspace renders them in order. The player frame keeps the
heading outside its scrolling body, desktop Close beside tools and mobile
Back in the upper command row. The modal retains its accessible name,
dismissal, focus and exit guard without a second visible title for the
same object. Keep existing host-level attachment where required to retain
mounted content across widths. No subject-specific DOM target or action
portal, second title renderer, or new registration protocol.

**Migrate all callers in one B4 correction.** The following locations
identify current sources, not new components to copy.

| User action and source | Binding and intentional difference |
|---|---|
| Open, create or edit World or Rules (`WorldManagement.tsx:320–328,948–972,1012–1029,1080–1093`) | Bind `DocumentPage` instead of a titled creation panel or material-only frame. Put permitted commands in the root summary. Keep protected text as an embedded document with its own heading and no independent Save. |
| Open or create a definition (`CatalogDefinitionEditor.tsx:808–839,886–894`, `CatalogDefinitionDialog.tsx:24–27`) | Use the same page in tabs, linked detail and dialogs. Remove `definitionTools`/`embeddedDocument` splitting. Keep the activation child task, editor feedback and result delivery. |
| Inspect or edit a character occurrence (`CharacterCatalogEntryDialog.tsx:915–968,1084–1097`) | Bind the same page for GM modal and player detail. Retain the captured owner and record, local controls and Open definition → return. Do not migrate unrelated resource editors. |
| Open a quest or promise, or create one from the GM tree (`CampaignNavigator.tsx:1097–1102`, `WorkspacePage.tsx:210–231,274–289`, `Journal.tsx:95–112,292–295,345–397,909–936`) | Use `DocumentPage` for the record in both roles and for the independent creation task. Keep the creation continuation. The directory remains a collection; a linked record does not need a hidden copy of that collection to supply its header. Preserve character selection, inspected identity and calendar/list return. |
| Open linked detail (`WorkspaceDisplay.tsx:854–870,895–906,957–1009`, `WorkspacePage.tsx:298`, `PlayerMaterialDetailFrame.tsx:56–88`) | Apply the same frame selection to each document destination, including `journal` with `recordId`, not the directory. Keep exit reachable before content loads. Retain active instance, scroll, draft, focus and return target on width changes. Inactive tasks cannot supply visible commands. |
| Preview or create inside Add (`CharacterDirectCatalogAdd.tsx:406–439`), create inline in the journal (`Journal.tsx:273–279`), edit calendar settings (`Calendar.tsx:448–465,976`) | Keep `DocumentView` embedded in the existing task with its own summary and tools. These are not new destinations. Keep distinct task headings, existing footer, calendar controls and results. |

**Exit checks.** Trace all rows above through the live binding. Exercise
read → edit → cancel, failed and successful save, empty creation title,
read-only access, narrow layout and close/back at final acceptance. Each
open document has one visible page heading even with no tools. The tab
label is not that heading. Embedded titles and local tools remain visible
once, with no overlapping controls. Remove superseded `MaterialDetailPage`,
`MaterialDetailHeading`, `JournalHeaderTools`, `journalToolTarget`,
`headerToolTarget`, journal action refs and dead header branches, imports
and styles. Check remaining `ModalPortal.headerActions` consumers and
remove additions used only by the workaround. Preserve unrelated modal
behavior, existing journal kind normalization and host focus management.

**B exit gate:** reconcile the entire [inventory](inventory.md), including
obsolete or unused solutions not reached by the extraction list. For each
replaced owner verify the live replacement, migrated call sites and absence
of old code, imports, styles and exports. Check routes, stored identities,
dynamic registrations and other workspaces before declaring a path unused.
Keep only required hosts, supported behavior and explicit exclusions.
Complete cleanup in B; do not defer it to C or D. No new shared View may
exist solely as an unused export, example or alternative to the original.

## C. Migrate domain orchestration to MVVM

The following target contracts govern C. Source references identify
responsibilities at `5b2fcaa` under `apps/web/apps/campaign/src/workspace`
unless otherwise noted. They are not instructions to restore old code.
Preserve A and B as delivered. For final acceptance apply the
[current scope decisions](spec.md#c-preservation-and-explicit-product-decisions)
before tracing the historical A/B inventories. In particular, verify removal
of journal paths rather than requiring a surviving journal implementation.

### First change in C — remove the journal from Campaign Web

Remove the journal rather than migrating it to MVVM. This changes Web
behavior and supersedes the earlier journal retention requirement for C.
Do not use journal records as a reference for shared domain contracts.
Leave Backend endpoints, stored records, statuses and deadlines intact.

- Remove GM and player journal navigation, character-sheet entry points,
  record and status tasks, journal-specific requests, reads, writes and
  event subscriptions. Retire only journal-specific code. Restore saved
  workspace layouts without reopening journal destinations or discarding
  unrelated tabs.
- Keep the calendar, date controls and shared event presentation. Remove
  journal deadline loading, event links and journal return paths.
- If existing deadlines block a calendar rules update
  (`journal_deadline_conflict`), report the rejection without linking to
  a record or suggesting an action no longer available in Web. Do not
  change deadlines or report the update as saved. Removing the server-side
  dependency is outside this Web change.

| Responsibility | Remove or replace | Required result |
|---|---|---|
| Entry points | `CampaignNavigator.tsx:394–412,1055–1150,1811–1817,1903–1907`, `PlayerWorkspace.tsx:26–49,68–99`, `CharacterSheet.tsx:1297` | Remove the section, tree reads, search, tools, status dialog, player section and sheet shortcut. Preserve the World calendar link and the player calendar section. |
| Destinations | `WorkspacePageRequest.ts:34–37`, `WorkspacePage.tsx:205–230,273–302`, `WorkspaceDisplay.tsx:61–63,168–175,403–443`, `PlayerOwnedOccurrenceRequest.ts` | Remove `journal`, `journal-create`, `journal-record` and `journal-statuses` from live requests, keys, titles, placement, return and result handling. Preserve unrelated linked details and their stack order. |
| Restoration | `CampaignNavigationStorage.ts:5,21–30`, `WorkspaceLayoutStorage.ts:32–58,134–165,192–210` | Discard obsolete section state. On reading an otherwise valid layout, prune retired destinations and their tree keys together, repair selection using the existing tab-close behavior and collapse empty groups. Preserve surviving tabs and splits. With no survivors use the existing empty-layout fallback. Do not weaken validation of other entries or serialize retired destinations again. |
| Calendar | `JournalCalendar.tsx:22–126`, `Calendar.tsx:18–27,106–109` | Bind the calendar directly. Remove due reads, journal-only month callbacks, blocker links, due retries and the journal event listener. Keep calendar access, settings, time controls, confirmation of calendar deletion and neutral SDK event support. Surface a rejected rule change even if the response contains no blocker list. |
| Feature code | `Journal.tsx`, `JournalStatuses.tsx`, `journalChanges.ts`, `journalEvents.ts`, `api.ts:280–301`, `types.ts:110–160` | Remove journal-only modules, wire normalization, client methods and unused types after their consumers move. Preserve calendar methods and error handling. Reconcile the obsolete `journalChanges.test.ts`, showcase navigation and Campaign README; preserve unrelated checks and examples. |

Acceptance: restore a mixed layout with a journal tab selected, then save
and reopen it. The surviving tasks remain accessible, no journal request
is issued and both roles can browse the calendar. A rejected calendar
edit leaves the confirmed rules intact and the input available to correct.

### Design sequence for C

Design each layer across the agreed Campaign Web scope before deciding how
to deliver the migration. These are design steps, not implementation
iterations. Review each step and record the agreed decisions here before
moving to the next. Plan implementation only after the complete design
has been reviewed and accepted.

1. **Map the domain.** Trace world materials and rules, catalog definitions
   and structure, character-owned items and skills, the calendar and the
   campaign directory. Include character and creature metadata, directory
   consumers and sheet entry points, not sheet internals. Record
   entity identities, relationships, lifecycles, user-supported operations,
   data sources, current state owners and consumers with source references.
   Include unresolved responsibilities from the [B review](review-B.md).
   Do not infer Model boundaries from files, screens or API endpoints.
2. **Design the Models and repositories.** Define the domain objects,
   their identities, values and rules separately from the repository
   operations that load and persist them. Specify how these operations
   handle access, partial confirmation and
   uncertain outcomes. Identify existing owners to reuse and compare the
   actual rules before sharing operations across domains.
3. **Identify shared interaction behavior.** Compare loading, search,
   collection operations, editing, saving, recovery, deletion, nested tasks
   and command availability across consumers. For each match, name the
   common function, hook or task implementation, its inputs, callers and
   justified differences. Return domain rules to the Model where appropriate.
4. **Design the domain ViewModels.** For each domain, specify dependencies,
   shared state, commands and outcomes. Identify each task's state, identity,
   lifetime and derived ViewData within that domain.
5. **Map Workspace compositions.** For each navigation, open or embedded
   context, identify the composition owner, target, domain ViewModel, ViewData
   contract, View and host continuations. Account for the transfer of
   destination selection from `WorkspacePage` to Workspace.
6. **Check the design with vertical slices.** Trace concrete scenarios from
   user intent through composition, ViewModel and Model and back to every
   affected consumer. Include partial material saves and recovery, and
   catalog search, preview, addition and quantity changes reflected in a
   configured character card. Resolve gaps, duplicate logic and competing
   state owners in the design before approving it.

### Domain inventory and ownership

Read each row as an ownership transfer, not a new service. World and
Reference are compositions of existing domains. Neither has a separate
store of materials, characters or definitions.

| User action and current owners | Identity and data boundary | Target owner and consumers |
|---|---|---|
| Enter a campaign: `../pages/Dashboard.tsx:14–30`, `Campaigns.tsx:19–30,158–182`, `VisitHistory.tsx` | Campaign ID within the signed-in session. Recent IDs and the complete list have distinct sources and order. | `CampaignRepository` supplies campaigns and permissions. `CampaignViewModel` uses one entry decision for recent links and directory cards. Keep `VisitHistory` as the recent-ID owner. Do not migrate the creation form or administration. |
| Browse, create, edit or remove lore, locations, organizations and rules: `World.tsx:35–61,245–366`, `WorldManagement.tsx:48–337,341–1105`, `WorldMaterialDeletion.tsx:151–249` | Kind and material ID. Public metadata, main text and protected text have distinct availability and write outcomes. | `MaterialsViewModel` owns result sets, metadata and new drafts. `MaterialViewModel` owns a live material's full reads and interactions. One `MaterialRepository` serves World, Reference, direct routes and GM navigation. |
| Browse and author definitions: `CatalogDirectory.tsx:56–159`, `CatalogBrowser.tsx:78–100`, `CatalogDefinitionEditor.tsx:294–304,433–599`, `CatalogDeletion.tsx:99–147` | Item or skill and definition ID. A group occurrence is not a new definition. Definition ownership, publication and character write access are distinct. | `CatalogViewModel` supplies grouped and independent results to navigation, Reference, browsing and selection. `CatalogDefinitionViewModel` serves a full definition or preview. `CatalogRepository` coordinates persistence. |
| Edit characteristics, groups and conditions: `CatalogAttributesDialog.tsx:156,260–279`, `CatalogGroupsDialog.tsx:237–239,368–398`, `CatalogGroupConditionDialog.tsx:57`, `PresentationCatalog.tsx:184` | Schema and group configuration are separate per catalog kind. Options belong to attributes. Conditions belong to their parent configuration, including a designer draft. | `CatalogViewModel` owns the catalog workflows. Share condition operations and binding with the designer, not the surrounding task or save. Only the owner commits the result. |
| Inspect a character or creature: `CharacterDirectory.tsx:44–110`, `CharacterCollection.ts:18–105`, `BestiaryDirectory.tsx:24–47`, `WorkspacePage.tsx:115–143` | Character or creature ID in the campaign. Directory access, inspection and active playable selection are distinct. | `CharactersViewModel` and `BestiaryViewModel` expose directory data and commands. The sheet adapters preserve the existing editors. Keep `usePlayableCharacter.ts` responsible for resolving the eligible stored selection or sole playable character. |
| Add, open, adjust or remove an owned item or skill: `CharacterCatalogContext.tsx:94–106,155–211`, `CharacterDirectCatalogAdd.tsx:165–233`, `CharacterCatalogEntryDialog.tsx:425–497,749–751` | Character, kind and **record ID**, not definition ID. A definition, its effective values and this owner's explicit values are not interchangeable. | Retain the existing character catalog contracts, access guard and confirmed `upsert`/`remove` owner. Share the live interaction across dedicated lists and configured controls. No new character persistence layer. |
| Browse or change campaign time: `Calendar.tsx:106–243,333–427`, `CalendarDateFields.tsx:81–131` | One calendar per campaign. Calendar rules, current date and a requested month are distinct. | `CalendarViewModel` owns the viewed month and editing tasks. `CalendarRepository` supplies calendar and month data and persists commands. Keep date entry independent of the calendar page. |

### MVVM foundation for C

Create one long-lived, React-independent **root** ViewModel per domain in
the owning context. The campaign workspace owns `MaterialsViewModel`,
`CatalogViewModel`, `CharactersViewModel`, `BestiaryViewModel` and
`CalendarViewModel`. The campaign directory uses `CampaignViewModel`
outside any open campaign. Do not share instances across sessions or
workspace access contexts. Release roots, active children and subscriptions
when their context ends.

Use the collection/child split below for domains with independently opened
entities. Do not impose it on the calendar. Do not create a ViewModel per
View, card, tree node, picker or tab. Key independent drafts, searches,
pending operations and errors by task, not just by entity ID. Switching
Views does not end a task.

**SDK naming in C.** Use `ViewData` for the prepared values and bound
commands consumed by a View. Rename `DocumentModel` to `DocumentViewData`
and `CollectionViewModel` to `CollectionViewData`. Keep `CollectionViewState`
for the collection's `state` field (loading, ready, empty, etc.). A domain
ViewModel exposes ViewData directly or as part of its public contract;
ViewData owns neither task state nor behavior.

Rename the recursive references, `ui/List/CollectionViewModel.ts` module,
SDK exports and all Web imports and usages together. Keep the existing
`document` and `collection` props, structure and behavior. Do not retain
aliases or introduce a conversion layer. Earlier A/B references use the
names in effect at those stages.

| Owner | Responsibility and dependencies |
|---|---|
| Model | Represent a concrete domain object or value with data already available under its contract. Express domain rules on those values, including through pure functions. Reading a property never triggers I/O. A Model has no repository, API client or persistence methods, including convenience `save()` methods. |
| Repository | Load and persist Models through the existing API and scoped data owners. Own request mapping, write sequencing and reporting of confirmed and unconfirmed results. Keep authoritative checks with their existing owners. |
| Domain ViewModel | Use Models for domain decisions and call repositories to load, create, save or delete. Own the task state, draft, available actions, outcomes and recovery. Expose prepared state and commands to the View, not the repository. Depend on typed navigation continuations, not a concrete View or host. |
| Application composition | Select the existing domain instance, bind the task's ViewData and commands to the chosen View. The nearest context that knows both the user task and its presentation owns this choice. It need not be a Page. |
| View | Read the bound state and invoke the bound commands. Keep visual interaction local. Neither construct a domain ViewModel nor look up its concrete implementation. The ViewModel never calls the View. |

**Mutable Models, private persistence state.** The ViewModel edits a
mutable instance and calls `repository.save(model)` once. Where cancellation
or concurrent consumers require isolation, the ViewModel owns an independent
working instance, including nested mutable values. A field edit must not
change another consumer's confirmed data. Cancel discards local edits; it
does not undo confirmed writes. Do not require immutable copies per edit,
`with...` methods or parallel Values and Changes types.

**Save policy: last successful write wins.** For updates through
`repository.save(model)`, read the current revision or version from the
Backend at save time for each part being written and supply it with that
write. Submit the user's values even if the stored version changed since
editing began. This may overwrite intervening edits. Do not compare against
an edit-time revision, track instances in a `WeakMap` or require a merge
decision. Keep version tokens out of Models, ViewModels and ViewData.

The repository maps payloads and sequences requests. A version read is
not a merge or permission to write untouched parts. Preserve confirmed
partial results and outstanding edits. The Backend can still reject a
write between the read and update. Report failed reads and rejected or
unconfirmed writes without automatic replay. This policy changes neither
access rules nor the contracts for creation and deletion.

Keep the Backend API and its checks unchanged.

**Binding example — browse rules.** At `5b2fcaa`, `PlayerWorkspace.tsx:41`
mounts the reference section and `PlayerReference.tsx:27–78` both runs the
query and constructs the list input. In C the reference section uses the
`rules` kind and linked opening continuation with the same material
collection implementation used for lore, locations and organizations.
Its public state and commands satisfy the SDK
`CollectionViewData` contract. Bind them directly to `SearchableCardList`
through `collection`. `SearchableTree` can consume that same contract.
Neither View needs a second ViewModel to translate the first one.
`CampaignPageBinding.tsx` retains its existing exit and result duties;
`MaterialsViewModel` uses its scoped repository and access context.

**Reuse the behavior at the level where it matches.** Responsibility for
an outcome does not require implementing every algorithm inside the
ViewModel. Use the smallest mechanism that owns the shared behavior:

- Share a pure function for an identical calculation, such as matching a
  name or title against a query. Keep the choice of searchable fields and
  local filtering versus a server query with the subject-specific owner.
- Share interaction logic in framework-independent functions or modules.
  Hooks may bind React to the domain owner but must not implement it.
- Share domain functions for identical rules and repository operations
  for identical data access.
  Share a parameterized domain ViewModel when the user task and its
  coordination match. Specialize only the additional responsibility, not
  the entire workflow. Do not introduce a base class just because two
  ViewModels implement the same SDK contract.

For each domain, specify the concrete inputs, state owner, commands,
results and failure paths for each task. Name the shared functions or hooks,
their callers and the differences each caller supplies. A common return
type alone is not evidence that the underlying behavior is shared.

### Domain Models: Entity and Metadata

`Campaign` is the aggregate that provides the working context, not a peer
of the objects it contains. Keep `campaignId` in the repository and
workspace context, not in the common Model contracts. Preserve campaign
identity in API requests, access checks and cross-context references.

| Contract | Fields | Meaning |
|---|---|---|
| `Entity` | `id: string`, `name: string` | A named entity. Use this contract directly when identity and name suffice. No separate `NamedEntity` or ID-only base is needed. |
| `Metadata<TKind>` extends `Entity` | Inherited `id` and `name`, required `description: string`, optional `isVisible?: boolean` and `kind?: TKind` | The descriptive part of a content-bearing domain object. An empty description is valid; an unavailable description is not an empty string. |

Named supporting entities such as `CatalogGroup` and `AttributeDefinition`
extend `Entity` directly. They do not contain a separate metadata object.
Share the `kind` property, not a global enumeration. Each specialization
retains its own set of valid kinds and adds only its own fields:

| Specialization | `kind` | `isVisible` | Additional fields |
|---|---|---|---|
| `MaterialMetadata` | Required `MaterialKind` (`lore`, `locations`, `organizations`, `rules`) | Required | `tags` |
| `CatalogMetadata` | Required `CatalogKind` (`Item`, `Skill`) | Required | `creatorUserId`, nullable |
| `CharacterMetadata` | Required `Importance` (`Key`, `Secondary`, `Background`) | Absent | None |
| `CreatureMetadata` | Absent | Absent | None |

Omission means the concept does not apply, not that data is pending or
access is denied. Map character `importance` to `kind` without duplicating
it. Changing importance does not change character identity. Do not invent
a creature classification or derive visibility from access permissions.

Repositories map material `title` to `name` and `isPublished` to
`isVisible`. Catalog definitions use `name` and invert `isHidden` to obtain
`isVisible`. Reverse these mappings on writes without changing API contracts.
Visibility describes the object, not the current user's permission to read,
edit or publish it. A creator may read a hidden definition without making
it visible. Never infer authorization from `isVisible` alone.

A repository may return `Entity` for an ID-and-name lookup. To return
`Metadata<TKind>`, it must obtain the description from the authorized
source, even when the API stores it separately. Do not fetch it implicitly
on property access.

### Concrete Model contracts: materials and catalog definitions

These are mutable Web domain types, not new wire formats. Names refer to
the domain layer even where an existing API type has the same name. The
only shared requirement for a content-bearing object is that it **contains**
its metadata. Do not require a document collection, a generic data property
or empty placeholders. Reuse `MaterialKind`, `CatalogKind`, `QuantityUnit`,
`CatalogAttributeOccurrence` and `SkillActivation` from the existing types.

```typescript
interface Entity {
    id: string;
    name: string;
}

interface Metadata<TKind> extends Entity {
    description: string;
    isVisible?: boolean;
    kind?: TKind;
}

interface DomainObject<TMetadata extends Metadata<unknown>> {
    metadata: TMetadata;
}

interface MaterialMetadata extends Metadata<MaterialKind> {
    kind: MaterialKind;
    isVisible: boolean;
    tags: string[];
}

interface Material extends DomainObject<MaterialMetadata> {
    body: string;
    secret?: string | null;
}

interface CatalogMetadata<K extends CatalogKind = CatalogKind> extends Metadata<K> {
    kind: K;
    isVisible: boolean;
    creatorUserId: number | null;
}

interface Definition<K extends CatalogKind> extends DomainObject<CatalogMetadata<K>> {
    attributes: CatalogAttributeOccurrence[];
}

interface ItemDefinition extends Definition<'Item'> {
    quantityUnit: QuantityUnit;
    allowNegative: boolean;
}

interface SkillDefinition extends Definition<'Skill'> {
    skillActivation: SkillActivation;
}

type CatalogDefinition = ItemDefinition | SkillDefinition;
```

**Identity and creation.** These contracts describe identified objects.
Editing does not reassign the ID, material or catalog kind, or creator.
For creation, use the same editable fields without a server-issued ID or
creator. Do not invent sentinel IDs. Request IDs belong to the repository.
Creation produces an identified object only after confirmation.

**Materials.** Lore, locations, organizations and rules share `Material`.
The list can use `MaterialMetadata` without loading text. A full material
requires `body`. An omitted `secret` means no secret data was supplied;
`null` means a confirmed absence; a string is the known text. Loading,
denial and failure are not secret values. Never infer a blank secret from
an unavailable read. Exclude secrets from creation and unauthorized reads.
An untouched secret causes no write. Clearing an existing description,
body or secret writes `""` through the corresponding update, never DELETE.
When both text and publication change, hide before updating the text or
update the text before publishing. Write a changed secret last.

**Catalog definitions.** The repository joins the authorized metadata and
content of the same definition. Map content description to `metadata.description`
only; map item quantity policy to the item itself even though the API stores
it in metadata. Retain `Whole`, `Fractional` and `Single`. Skill definitions
have no quantity settings; map the wire defaults `null` and `false` at the
repository boundary. An omitted activation configuration in successfully
loaded skill content means `{ isSwitchable: false, modifiers: [] }`, not a
failed content read. Activation settings belong to the skill definition;
they are neither independently persisted nor the active state of an owned
skill. Keep the existing create-and-add input restrictions.

**Limits of unification.** Preserve attribute definitions, ordered and
repeated occurrences, occurrence IDs, edit levels, option keys and exact
values. Share their existing validation independently of `ValueInput`;
do not redesign the schema. Keep groups and conditions within their
catalog-specific contracts and calendar rules in their own domain.
Character-owned records retain their existing contracts and identity;
do not fold them into `CatalogDefinition` or redesign character internals.

Mapping references at `5b2fcaa`: `types.ts:6–15`, `catalogTypes.ts:3–54`,
`WorldManagement.tsx:366–385,791–855` and
`CatalogDefinitionEditor.tsx:63–89,452–456,494–585`.

### Repository boundaries

Define a repository for a domain with a shared data context, not for each
entity, table, endpoint or group of methods. Split only when a responsibility
has an independent data context. Use asynchronous operations on domain
objects without a mandatory CRUD base or a second store of shared data.

| Repository | Scope and responsibility |
|---|---|
| `MaterialRepository` | Materials and rules in the current campaign, parameterized by `MaterialKind`. |
| `CatalogRepository` | Item and skill definitions, attribute schemas, groups and membership in the current campaign, parameterized by `CatalogKind`. |
| `CalendarRepository` | The current campaign's calendar, rules, months and date operations. |
| `CampaignRepository` | Available campaigns and entry permissions, independent of any currently open campaign. |

**Construction and dependencies.** Resolve the authenticated client from
`WorkspaceProvider` (`Workspace.tsx:15–31`). Supply `CampaignRepository`
with session access only. Supply the other three repositories with the
client and the current campaign context, including
access to current permissions, not a permission snapshot captured when the
editor opened. Supply the repository to the domain root. A child uses its
root's repository. Neither root nor child imports React context hooks.
Changing session, campaign or access scope invalidates results for the
previous context. No global locator, provider per repository or duplicate
API client. Repositories do not retain UI state or a second observable
catalog of Models.

The tables give asynchronous input → result contracts. Results name domain
values, not HTTP payloads. Write results include the outcome described
below. The existing Model contracts define the fields of each value;
creation inputs are the editable subset, not an identified Model with a
dummy key. Preserve existing wire names and exact numeric data in transit.

#### MaterialRepository

| Operation | Return and effect |
|---|---|
| `list(kind, query?)` | Ordered `MaterialMetadata[]` for the supplied category and applied query. Use `api.listMaterials` once per requested source. No body or private read. A player receives published rows only. |
| `get(kind, id)` | `Material` from the matching metadata and public body. Resolve the authorized secret separately; an unavailable secret must not prevent use of readable public data. Report a private read failure separately, not as `null`. |
| `create(material)` | Accept kind, name, description, ordered tags, visibility and body. Confirm the new ID and text before any requested publication. Return the confirmed material; if publication fails, retain that created target for recovery, never create a second object. |
| `save(material)` | Return the confirmed material and any outstanding failure. Map changes to public metadata, body and secret using the order below. |
| `delete(metadata)` | Confirm removal of the identified material only. Resolve the existing deletion prerequisite without reading the full document. A rejected or uncertain delete does not report success. |

Use the existing material routes in `api.ts:96–99,120–129` for all four
kinds. `World.tsx:35–61` supplies the list behavior. Preserve the access
gates in `WorldManagement.tsx:366–385`: do not request an unpublished
player body or request a secret without confirmed GM write access and
matching metadata. A private read may settle later. Accept it only for the
same live target, without replacing an edited field. Revoke protected
data, commands and pending targets on access loss.

Move the create/publication sequence from `WorldManagement.tsx:97–203,
227–256` and the update sequence from `:641–855` behind these operations.
Share one publication mapping across initial creation and explicit recovery.
For updates skip unchanged parts. Ordinarily write metadata before text;
when publishing changed text write text before making it visible. When
hiding a material hide it before writing changed text. Only after all
requested public writes succeed may a changed secret be written. The
repository, not the editor, selects the next request.

#### CatalogRepository

Both catalog kinds use the same implementation. Keep the distinction
between a lightweight list read and the completed `CatalogMetadata` that
includes the authorized description.

| Operation | Return and effect |
|---|---|
| `list(kind)` | Ordered `Entity[]` at collection depth. Supply identity and name as soon as available. Complete `CatalogMetadata` from authorized content; do not construct children to enrich rows. |
| `get(kind, id)` | Matching `CatalogDefinition` with ordered occurrences and kind-specific values. Reuse the same content read used to complete the collection entry. Keep the schema a separate source. |
| `create(definition)` | Accept kind, name, description, visibility, occurrences and only the applicable quantity policy or activation settings. Return the confirmed, identified `CatalogDefinition`. This does not add an owned occurrence. |
| `save(definition)` | Return the confirmed definition and any outstanding failure. Preserve separate confirmations for settings and content, including the intervening read described below. |
| `delete(metadata)` | Confirm deletion of that definition, not an owned record. Keep the existing confirmation, permission and recovery requirements. |
| `getAttributes(kind)` / `saveAttributes(kind, attributes)` | Read or replace the ordered schema. Return accepted definitions, IDs and option keys. Applying a local option edit is not a schema write. |
| `getGroups(kind)` | Return ordered group summaries for browsing. Do not fetch administrative configuration to browse. |
| `getGroupConfiguration(kind)` | Return the authorized hierarchy, explicit membership, conditions and diagnostics through the existing configuration read, not by reconstructing them from browse results. |
| `getGroupEntries(kind, groupId)` | Return membership and diagnostics for the requested group. Unknown membership is not empty membership. |
| `saveGroups(kind, groups)` | Accept the ordered configuration. Return confirmed groups, assigned IDs and diagnostics, including confirmed stages if a later stage fails. |

Use `api.ts:225–255` and the following existing owners:

- `CatalogDefinitionEditor.tsx:494–599`: save changed name, visibility
  and item policy first. After that write, reread content and schema.
  If content is untouched, accept the refreshed content. Otherwise validate
  the pending attributes against the current schema before submitting
  description, occurrences and skill settings. A failed prerequisite read
  or invalid pending value stops the sequence without losing the confirmed
  settings. Apply the C save policy, not the old edit-time version comparison.
- `CatalogAttributesDialog.tsx:260–279`: commit the outer schema, not
  individual option dialogs. `CatalogGroupsDialog.tsx:291–301,368–398`:
  reject removal of a parent with children. Reuse `planGroupSaveStage`,
  `assignConfirmedIds` and `rowsFromAcceptedGroups` in `catalogGroupDraft.ts`
  to confirm new parents before resolving child references. Keep existing
  `entryIds`, untouched conditions and unsaved descendants. Never repeat a
  confirmed stage or infer a new group's ID from its name.
- `CatalogDirectory.tsx:56–159`: share authorized reads by kind and target
  across occurrences. Do not retain a failed content request as a successful
  cache entry. Invalidate affected content on schema changes and refresh
  affected membership after confirmed changes. A failed branch must not
  erase its readable siblings or populate a false ungrouped section.

Keep the existing distinction between public group summaries and authorized
configuration reads. Sharing the repository does not grant configuration
access or combine independent saves. Persist conditions with their groups
and activation settings with their skill definition. Keep validation,
hierarchy operations and condition evaluation in the domain modules.

**Retire `CatalogDirectory`.** Move its consumers in `Catalog.tsx`,
`CatalogBrowser.tsx` and `CampaignNavigator.tsx` to the same `CatalogViewModel`
backed by `CatalogRepository`. Preserve scoped read reuse, lazy activation,
independent picker state and refresh after confirmed changes. Remove the
old hook, providers and activation wiring in
`Shell.tsx` with the migration. Do not retain a forwarding wrapper or a
second data owner.

#### CalendarRepository and CampaignRepository

| Operation | Return and effect |
|---|---|
| `CalendarRepository.get()` | The configured calendar (rules, current date, weekday) or confirmed absence. Do not equate absence with a failed read. |
| `getMonth(year, month)` | Month coordinates, names, day count, first weekday and adjacent month references. Keep consistency checks with the current calendar inside the repository. No time mutation. |
| `create(rules, currentDate)` / `save(calendar)` | Return the confirmed calendar. Creation supplies the initial date. A rules edit writes rules only and never resets the date. |
| `setDate(date)` / `shift(days)` | Return confirmed campaign time after an exact date or signed day shift. Never replay a shift on an uncertain outcome. |
| `delete()` | Confirm removal of the calendar after the existing explicit decision. Only a confirmed delete clears the displayed calendar. |
| `CampaignRepository.list()` / `get(id)` | Campaigns in server order or one campaign for a recent ID. Do not load the full directory for Home. |
| `CampaignRepository.getPermissions(id)` | Access for that campaign in the active session. Pending, failed or denied access cannot offer entry. |

Keep `Calendar.tsx:161–243,333–427` and `CalendarDateFields.tsx:81–131`
on the same calendar source. The viewed month belongs to the task, not
the persisted calendar. Reject stale month and date-picker responses.
Keep the existing server calendar calculations; no client recreation of
the calendar engine. `CampaignViewModel` resolves `canWrite → gm`, otherwise
`canRead → player`, otherwise no entry. Bind that result to the existing
Home link or directory command; search names locally in the directory only.

#### Confirmation and recovery contract

The following are observable outcomes, not a mandatory repository superclass.
The ViewModel issues one command. The repository owns the sequence and
returns the confirmed domain data, affected part and failure category where
applicable. A compound operation must also deliver each confirmation to
the calling owner when it occurs, before starting the next dependent write.
Final completion must not apply a confirmation twice.

| Write | Confirmed result | Parts that can remain outstanding |
|---|---|---|
| Material creation | Identified material and submitted public body on confirmed creation | Requested publication, never a second creation |
| Material edit | Confirmed metadata, body or secret for the same target | Changed parts not yet confirmed, in publication-safe order |
| Definition edit | Name, visibility and applicable item settings first; description, occurrences and skill activation on content confirmation | Content or its prerequisite read, without undoing a confirmed rename |
| Group configuration | Accepted groups, assigned IDs and diagnostics for each stage | Remaining hierarchy mapped to confirmed parent IDs |
| Schema or calendar command | Accepted schema or calendar; absence on confirmed calendar deletion | The original correction or verification task if not confirmed |

| Outcome | State transition and next permitted action |
|---|---|
| Confirmed | Accept the server's actual values, including normalization. Complete the task according to its existing save/return contract. |
| Partial | Advance the confirmed parts only. Identify the failed and not-yet-attempted parts. Keep the editor open with outstanding input. A later explicit save skips confirmed work unless the user changed it again. |
| Rejected | Keep the unsaved input available for correction. Do not infer success or perform a follow-up write. |
| Unconfirmed | Preserve the target and any confirmed parts. Use the existing explicit verification path for that operation. Do not automatically replay, merge or create a fresh request identity. |
| Access lost or task replaced | Stop subsequent requests. Discard results for a different owner. Revoke protected values and commands; invoke existing permission recovery on denial. Do not deliver a result to a replacement task. |

Keep the user's starting **values** separate from the mutable draft where
needed for comparison. Determine the user's changes against those values,
not against another consumer's latest read. Use the same domain comparison
for dirty state and selecting changes. This does not require the user or
ViewModel to supply a version, or a repository to track object references.
The repository's save-time read supplies transport prerequisites only.

Creation verification in `WorldManagement.tsx:97–203` and
`CatalogDefinitionEditor.tsx:421–445` retains the exact original request
where the current protocol requires it. Distinguish an uncertain creation
from an already created material awaiting publication. Deletion uses one
target-bound decision for list and document commands. Cancel sends no
delete. Preserve `WorldMaterialDeletion.tsx:151–249` and
`CatalogDeletion.tsx:99–147` verification as reads, never as a second delete.
On confirmed removal, update the matching collections and existing workspace
close path without affecting another target.

### Reactivity with MobX

Use `mobx` for observable state in the domain ViewModels and
`mobx-react-lite` for React bindings. Declare both as runtime dependencies
of `@tdn/campaign`. Keep them out of the shared SDK, Hub, domain Models
and repositories. Do not pass observable objects across remote boundaries.

- Observe the state owned by each ViewModel. Use actions for changes,
  including applying asynchronous results after checking the live scope.
  Keep repository references and external services out of observation.
- Derive ViewData from observable state instead of maintaining a second
  synchronized copy. Read the fields needed by each presentation inside
  its `observer` binding and pass plain values and bound commands to the
  existing View. Passing an observable object through a binding without
  reading its fields does not subscribe the binding to those fields.
- Bind at the consuming surface, not the entire workspace. A draft edit
  updates its editor; navigation and tab titles observe confirmed names.
  Use the existing domain instance across bindings. Dispose any explicit
  reactions with the task or workspace that owns them.

| Change | Observable source | Derived result and affected consumers |
|---|---|---|
| Type a new title | The editing task's draft | Only the bound editor shows the proposed value. The tab, tree and other consumers retain the confirmed name. |
| Confirm the title | The root's metadata entry for that target | The active child's computed metadata, Workspace title and matching list/tree occurrences reflect the confirmation. The editing task retains any outstanding text or settings. |
| Change the query | The browsing task's applied query and result keys | Refresh that task's results. Do not discard another query, a selected target outside the filter or the child's edit state. |
| Close or replace the task | The workspace task instance and consumer registration | Detach the binding and dispose task-specific reactions after accepted exit. A late result cannot write into a replacement task. |

`hooks.ts:3–50` documents existing read behavior, not a second store to
mirror into MobX. Keep that behavior when ownership transfers: a new target
has no previous result, same-target refresh retains valid data, a newer read
or accepted write supersedes an older read, and disabling access hides data.
Do not call `useResource` in a ViewModel class or load the same resource in
both its binding and the ViewModel.

### Collection and entity ViewModels

Implement the shared lookup and lifetime behavior once in Campaign.
`CollectionViewModel` here denotes the domain owner, not the former SDK
type renamed to `CollectionViewData`. Specializations supply the target
identity, repository operations and child construction.

| Collection owner | Target within the current context | Child created on demand |
|---|---|---|
| `MaterialsViewModel` | Material kind and ID | `MaterialViewModel` |
| `CatalogViewModel` | Catalog kind and definition ID | `CatalogDefinitionViewModel` |
| `CharactersViewModel` | Character ID, independent of importance | `CharacterViewModel` at the sheet adapter boundary |
| `BestiaryViewModel` | Creature ID | `CreatureViewModel` at the sheet adapter boundary |

**Collection state.** Keep three separate structures:

- `metadataById`: the observable source of confirmed metadata, keyed by
  the target above. Replace an entry in a MobX action; do not require
  stable object references.
- `resultsByTask`: query, load state, ordered target keys and grouping
  for each browsing task. Multiple occurrences may reference one target.
  Filtering changes membership, not the existence of the entity.
- `activeEntities`: only children with live consumers, keyed by target.
  Track the consuming tasks independently of result membership.

**Operations and ownership.**

```text
getMetadata(target: Target) → Metadata | undefined
getEntity(target: Target, task: Task) → EntityViewModel
acceptMetadata(target: Target, metadata: Metadata) → void
releaseEntity(target: Target, task: Task) → void
```

`Metadata` and `EntityViewModel` in these signatures are the concrete
types for the selected domain. Acquisition returns the child, not a
promise of a complete Model. Loading and failure belong to the child.

| Operation | Required behavior |
|---|---|
| `getMetadata(target)` | Read the current entry without I/O or child creation. Return absence if not loaded. Build list, tree and picker entries from collection data. Never call `getEntity` to produce `CollectionViewData`. |
| `getEntity(target, task)` | On opening a task that needs the entity, reuse the active child or create it once. Register the task once, even on repeated acquisition. The child loads the full Model through the repository; direct entry must not require listing the collection. Sheet adapters retain their existing read owners. |
| `acceptMetadata(target, metadata)` | Accept only confirmed data for the matching live context and target. Use this same collection action for list reads, direct opens and confirmed writes. A stale list response must not undo a later confirmation. |
| `releaseEntity(target, task)` | Release the task after its guarded exit succeeds. Preserve the child for other consumers. After the last release, dispose its reactions and drop the child. Keep metadata needed by live results; never evict it merely because a search hides an open entity. |

Acquire and release at task boundaries, not during React rendering. A
cancelled exit, collapsed branch or change of presentation is not a release.
Independent editors of one target reuse the child, not each other's drafts.

**Inputs and outputs.** `Target` is the domain key in the table, not a
row index, label or tree path. `Task` is the existing live Page instance
for an opened task, or the owning interaction for embedded work. Two
occurrences of one definition can have different navigation paths and
return targets without acquiring two domain objects.

| Consumer intent | Owner and input | Output and boundary |
|---|---|---|
| Browse, search, reload or clear | Root, browsing task, source kind/path, query and opening continuation | `CollectionViewData` containing ordered entries, groups, feedback and commands. Reading a projection never starts an acquisition or a write. |
| Resolve a row | `getMetadata(target)` on the root | Confirmed metadata or absence. An authorized name-only result can supply an `Entity` while description or tags load. A failed secondary read leaves the entry usable with scoped retry. Do not manufacture an empty description or a full child to fill the gap. |
| Inspect or edit an existing document | `getEntity(target, task)` returns the domain child; bind the consumer's task to its read/edit commands | The child exposes `DocumentViewData` for that task once readable, plus confirmed title, load and recovery state and exit availability. Before then expose the applicable pending, denied or failure state. |
| Start a new object | Root, kind, creation task and completion continuation | One independent creation draft and the same document presentation. Do not index it as a persisted entity. On confirmation, accept the real identity, update affected results and deliver the existing typed result once. |
| Remove a target | Root entry command or open document command, same identified target | Use the same confirmation and deletion owner. A metadata-only command must not instantiate a child or load the body just to delete. |
| Apply a confirmation | `acceptMetadata(target, metadata)` on the root | Replace the matching confirmed metadata; never select a task, close an editor or replay a write as a side effect of reading it. |
| Finish a task | `releaseEntity(target, task)` on the root | Drop only that registration and task state. Release the child at zero registrations. |

**Collection query contract (B-R03).** One browsing task owns the input
text, applied query and change/apply/clear commands. Expose the input text
as `search.query`. Apply the committed query to the data source and pass it
to the tree's `appliedQuery`, not the still-uncommitted input. Use these
existing consumer differences:

| Source at `5b2fcaa` | Activation and query | Result or command destination |
|---|---|---|
| `CampaignNavigator.tsx:258–314,359–392,894–1053` | GM World shares one applied query across Lore, Locations and Organizations only. Preserve 250 ms deferred application, immediate submit and clear. Without a query, load authorized branches on demand. A query includes collapsed branches. Rules participate in the System section's query. | Open a workspace tab. Keep Calendar as a direct entry matched by its label. Restore expansion on clear. |
| `PlayerDiary.tsx:39–92`, `PlayerReference.tsx:27–78` | Independent live queries per World tab; Rules has its own live search. Preserve tab queries and activate only the requested source. | Open the player's linked detail with the selected identity. Preserve the existing seed and access checks. |
| `World.tsx:264–335` | Separate input from applied text. Enter or Search applies the trimmed draft. Clear resets both. | Preserve native links, active target, create-return query and the notice when a created item does not match that query. |
| `CatalogBrowser.tsx:78–100`, `catalogBrowseModel.ts:64`, `catalogBrowsePresentation.ts:297–342` | Keep local catalog search, ordered hierarchy, matching ancestors, deepest membership per branch and distinct occurrences across branches. | The caller supplies definition opening, preview or selection. Do not conflate selection with saving an edited definition. |

A group consumes its parent's applied query directly. When independently
bound as a root, use the same source with an independent browsing task.
Never keep a hidden child filter, re-filter server results in the tree or
mount a second toolbar. Replace the `collectionRoot` and
`worldCollectionRoot` page switches with direct source bindings. Do not
add demonstration routes. Preserve partial results until all requested
branches settle; unknown membership cannot establish `noMatches`.

**One-way dependency.** Implement the child's confirmed `metadata` as a
MobX `computed` read of `collection.getMetadata(target)`. A derived copy
is valid; a second writable source is not. Combine this projection with
the child's confirmed content for full-object reads. Never synchronize
two writable copies with reciprocal reactions. Keep edits in the task's
isolated draft. On repository confirmation, invoke `acceptMetadata`
explicitly. This command is the write path, not a reaction to the computed
value. A confirmed refresh must not overwrite unfinished input.

**Acceptance trace.** Browse a collection without creating children. Open
one target from two tasks and verify both use one child. Filter it out,
rename it and confirm the new title reaches all bound consumers, even if
a later content write fails. Clear the query and verify the updated name.
Close one task and continue using the other. Close the last task and verify
the child is released. Open the same target directly without a list read.

### Material document: end-to-end contract

`MaterialsViewModel` supplies `MaterialViewModel` with its target, the
shared repository and access to confirmed metadata. The binding supplies
the task instance, applicable edit intent, navigation and result commands.
The child owns the loaded content, task-local edit state, validation
issues, pending operation and recovery. Keep repository responses, raw
errors and the mutable draft out of `DocumentPage` props.

| Intent or result | State transition | Bound presentation |
|---|---|---|
| Open | Resolve matching metadata and public body; independently obtain the secret only when permitted. A direct edit intent is consumed once when the matching target is ready or the intent becomes inapplicable. | Confirmed title, readable summary and body. A protected read failure is local to that part. Never show a player's secret or an editor for a missing read. |
| Edit | Require the current writable target and readable public data. Start an isolated working Model, including its own tags. Do not create a writable secret from an unresolved read. | Bind name, description, tags, publication, body and any authorized secret to field changes. Root tools own Save and Cancel. |
| Change a field | Update the draft and derive dirty state and applicable issues. A blank required name or empty tag prevents submission. | Supply field feedback and command availability. The View handles focus. A draft title never replaces a confirmed header. |
| Save | Check access, current task, changed values and pending operations. Issue one `save(material)`; repeated activation while busy cannot start another write. | Keep the editor busy and honor the existing exit guard. Do not render separate save actions for public and private parts. |
| Confirm all requested changes | Accept confirmed data, clear the matching draft and dirty registration, return to reading. | Show the confirmed document without closing the existing-material task. Creation follows its own result continuation. |
| Reject or fail to confirm | Accept confirmed parts, retain permissible outstanding input, expose the applicable correction or verification commands. | Report which parts remain unsaved. Do not expose transport details, discard the draft or report completion. |
| Cancel or leave | Apply the existing dirty/busy guard once. Declining preserves the task. After accepted cancellation discard the outstanding draft, not confirmed work. | Return to reading for an existing object or exit creation without reporting a new object. |

Bind the protected body through a keyed child `DocumentViewData` with a
read-only heading and no tools. The root owns all changes, including that
body. Do not allocate a child entity, independent draft session or separate
save command for the secret. Use the same `DocumentPage` for GM tabs,
player linked details and direct material routes. Host callbacks and
visual parameters in `WorldManagement.tsx:1092–1105` remain binding inputs.

**Partial-save trace** (`WorldMaterialSave.test.tsx:81`): edit the name,
public body and secret. Confirm the first two, then reject the secret.
The navigation title and public content now reflect the server, while the
editor still contains the private draft. Correct only the secret and invoke
the same Save command. Only the secret is written. On confirmation, return
to reading. A failed check is not confirmation. A revoked private read
removes protected state instead of exposing it as correctable input.

### Shared confirmed state

Remove `MaterialMetadataChanges.tsx`, its provider in `Shell.tsx` and all
publication and consumption paths. Bind consumers to current state rather
than forwarding notifications through another channel. At `5b2fcaa`:

- Move confirmations from `WorldManagement.tsx:664` and
  `CatalogDefinitionEditor.tsx:512` to their domain owners. Accept a
  confirmed rename even if a subsequent part fails. Never expose draft
  names to other consumers or overwrite another editor's input.
- Preserve the creation refresh from `WorkspacePage.tsx:267` and
  `CampaignNavigator.tsx:451–458`. `MaterialsViewModel` updates affected
  collections after confirmed creation, respecting their active queries.
  Keep opening the created document in the Page result continuation.
- Route confirmed character changes from `CharacterSheet.tsx:611` through
  the external adapter to `CharacterViewModel`. Replace only the old
  notification dependency, not sheet editing or persistence.
- Bind titles in `WorkspaceDisplay.tsx`, navigation, character directory
  and catalog consumers to the matching domain's confirmed data. Preserve
  other metadata changes as well as names. Newly opened consumers see
  current state without replaying past changes.

### Character and creature sheets: external MVVM boundary

Include identity, metadata, directory reads, search, grouping, available
directory commands, opening and Workspace integration in C. Reuse
`CharacterDirectory` and `BestiaryDirectory` and preserve their access and
selection rules. Map existing records to the domain contracts above without
changing wire types or requiring sheet data for an ID-and-name lookup.

At `5b2fcaa`, `WorkspacePage.tsx:115–143` supplies the existing sheet props.
Move that knowledge to two View adapters selected by Workspace composition:

- `CharacterSheetViewAdapter` binds `CharacterSheet`, preserving main and
  linked placement, selection, navigation, exit, edit intent consumption
  and confirmed title updates.
- `CreatureSheetViewAdapter` binds `BestiaryCreatureSheet`, preserving the
  existing access gate, target identity and confirmed title updates.

| Adapter boundary | Inputs | Outputs and lifetime |
|---|---|---|
| Character directory → `CharacterSheetViewAdapter` | Character ID, task, workspace mode, main versus linked placement, back visibility and optional edit-intent token. The binding supplies campaign context and the existing share control. | Forward open, choose, back, intent-consumed and confirmed-title callbacks to the matching live owner. Only explicit choice updates the stored playable character. Inspection does not. A card's state callback remains with its existing configured-card owner. |
| Bestiary directory → `CreatureSheetViewAdapter` | Creature ID and task in the current campaign. While permission is pending show the existing pending state; require the GM write gate before mounting. | Bind `campaignId`, `creatureId` and `onTitleResolved` to the existing sheet. Retain the current editor registration and exit handling. Never deliver a late title to another creature. |

Use the existing permission checks and description reader in
`CharacterDirectory.tsx:9–45` and `CharacterCollection.ts:18–105`. Pending
or denied character access must not start a sheet description read.
Distinguish no description from a failed read. A permitted character can
still be inspected after a description failure. The adapters accept the
outer task's data and commands; they do not supply a second representation
of the entire sheet. `Characters.tsx:188` remains the configured card path.

The outer ViewModel owns only the transferred task state and commands.
Adapters translate prepared inputs and callbacks, not domain operations.
Keep existing sheet reads, drafts, validation, writes, recovery, configured
cards and rendering with their current owners. Do not fetch a second sheet
or description to populate an adapter, mirror a draft or register competing
save and exit handlers. The separate inventory, skills and journal-removal
decisions still apply.

Full sheet MVVM migration is a separate project. Preserve the external
contract so that a native View can replace each adapter and its legacy
sheet without changing Workspace, Page, navigation or other consumers.
Remove the adapter when its replacement takes over; do not keep parallel
implementations of migrated behavior.

### Shared interactions retained from the B review

**Owned entries (B-R07).** Use one live interaction state per character,
catalog kind and owned record in the existing authorized catalog scope.
`PlayerCharacterCatalog.tsx:14–52` supplies the active playable character;
`CharacterSheet.tsx:73` supplies the GM's open character. Neither scope
may fall back to the other. The catalog definition ID is not a record key.

- Replace `OwnedCharacterCatalogCollection.tsx:35–165,193–211,312–320`
  (`HeadlessOwnedEntry`, serialized signatures, effect relay and mirrored
  projections). Bind both the collection and `CharacterCatalogPanel.tsx:78–114`
  to the same live quantity and activation state, not two instances of
  identical hooks. Filtering a row must not discard a draft or trigger a
  second write. Preserve existing sheet controls and layouts.
- Keep quantity validation in `characterCatalogModel.ts`. Share the
  character quantity write used at `CharacterCatalogQuantityViewModel.ts:152`
  and `CharacterCatalogEntryDialog.tsx:446`. Respect whole, fractional,
  fixed and negative-value rules. Keep `runWrite` and accept only the
  matching confirmed record via `upsert`. An occurrence edit changes local
  values, never the source definition. Removal targets only this record.
- Keep activation configuration separate from live activation.
  `CharacterSkillActivation.tsx:42–63` checks switchability and the
  response target. Do not fetch a hidden player's source definition or
  issue activation from a preview. Notify the sheet only on confirmation.
- Bind Add on the card and in the preview to the same command for the
  original character. Preview alone writes nothing. Use quantity `1` for
  items, `null` for skills and `[]` for individual attributes. Create and
  add uses the existing combined operation, not a standalone creation
  followed by a second write. Verify request, owner and definition identity
  before accepting a result (`CharacterDirectCatalogAdd.tsx:142–233`).

**Conditions (B-R08).** Replace the JSX returned from
`CatalogConditionEditor.tsx:275–336` with prepared keyed nodes, fields,
expansion, legal moves, validation, optional choice state and bound
commands. The binding alone renders `HierarchicalParameters` and, when
requested, `TypedValueChoiceDialog`. Use `catalogConditionDraft.ts` for
tree edits and the existing typed value rules for leaf validation. Preserve
the identity of the edited branch through movement and child Apply.
`CatalogGroupConditionDialog.tsx:57` returns to the original group draft;
`PresentationCatalog.tsx:184` edits the current component settings draft.
Neither writes the enclosing object. Cancel discards the child edit.
No designer migration or second condition implementation.

**Verification references.** Use the actual assertions in
`catalogBrowseModel.test.ts:23–95` for branch membership and incomplete
reads, `Characters.test.tsx:53–78` for access-gated descriptions and
`PlayerCharacterCatalog.test.tsx:121–175` for the selected owner, quantity
and Add payload. `Catalog.test.tsx:583–632` distinguishes confirmed
metadata from rejected content; retain that distinction under the C save
policy. These references do not establish that the new ownership graph,
child lifetime or MobX subscriptions already exist or are tested.

### Decentralized composition

The domain provides the implementation; the application chooses where and
how to present it. A composition point is ordinary React code in the owning
parent. Use an existing component where possible. A separate component is
appropriate when a selected task needs its own hook lifetime. Do not call
hooks conditionally inside a destination switch or a `bindBody` callback.

**Workspace chooses the task; Page displays it.** Only the Workspace
composition layer interprets a `WorkspacePageRequest` to select the domain
composition. Share that selection across GM tabs, player main content and
linked details. Navigation requests a destination; it does not construct
the destination. Keep the selection code separate from tab and panel layout.

Move the existing destination switch out of `WorkspacePage.tsx` into the
Workspace layer, not into each host. Pass the selected body binding and
neutral lifecycle inputs to the page surface. `WorkspacePage` must not
import domain compositions, inspect request kinds, or choose content based
on GM/player mode. The selected binding can mount inside the Page and use
its scoped exit and result controls without the Page knowing what it runs.
Preserve the A lifecycle, task identity and typed continuations. Adding a
destination must not require changing the page surface.

1. **Obtain the task.** Bind collection consumers to the domain root.
   For an entity task, acquire its child from that root using the target
   and task identity. Never construct a competing instance in the host.
2. **Bind the presentation.** The composition point supplies the task
   inputs and passes the resulting state and commands to the selected View.
   It does not interpret permissions, load records, map DTOs, coordinate
   writes or keep a second copy of the task state. The ViewModel neither
   selects nor imports the View.
3. **Own nested work by task.** Keep child task state with its domain
   owner. Return results to the matching live parent. Open independent
   tasks through the supplied navigation continuation.

| Action and source at `5b2fcaa` | Composition owner and binding |
|---|---|
| Browse GM World in `CampaignNavigator.tsx:894` | `GMWorldViewModel` supplies `SearchableTree` with a direct Calendar link first, followed by Lore, Locations and Organizations in that order. Characters have their own section. |
| Browse player World in `PlayerWorkspace.tsx:42` → `PlayerDiary.tsx:58` | `PlayerWorldViewModel` supplies four independent tabs (Lore, Locations, Organizations, Characters) and the active collection for `TabBar` and `SearchableCardList`. Preserve character inspection without changing the active character. Calendar remains a separate section. |
| Open a material from `CampaignNavigator.tsx:723` or `PlayerReference.tsx:72` | Replace the selection in `WorkspacePage.tsx:145` with one Workspace-owned choice of the material document composition. It binds the target's domain ViewModel to `DocumentPage` for both hosts. `WorkspaceDisplay.tsx:742,907` places the selected content in the GM tab or player linked detail. |
| Create a material from `WorkspacePage.tsx:255–272` or `World.tsx:190–210` | Bind the kind and creation task to `MaterialsViewModel` and `DocumentPage`. On success accept the target once; the workspace continuation opens the confirmed material and exits creation. Direct routes preserve the original list query. Cancel reports no creation. |
| Browse Reference in `PlayerWorkspace.tsx:41` and `PlayerReference.tsx:27–86` | Select `MaterialsViewModel` for rules and `CatalogViewModel` for items and skills. Bind the active source to one `SearchableCardList`. Changing tab does not construct another domain root. |
| Open a definition via `Catalog.tsx:54–82` or a preview via `CharacterDirectCatalogAdd.tsx:101–102` | Resolve kind and ID through `CatalogViewModel`. Bind the same child to `DocumentPage` when opened and `DocumentView` when embedded. Keep caller-specific Add and Back distinct from editing the definition. |
| Open a sheet via `WorkspacePage.tsx:115–143` | Bind the selected `CharactersViewModel` or `BestiaryViewModel` child to the matching sheet adapter. Preserve the existing player main and linked hosts and GM tab. |
| Open calendar via `WorkspacePage.tsx:205` | Bind `CalendarViewModel` directly to the existing calendar presentation and use the shared date control. Do not mount a journal owner or require a playable character for a journal read. |
| Enter from Home or Campaigns | Bind `CampaignViewModel` to the existing recent links and full directory separately. Use the same permission-to-entry decision and preserve each surface's navigation behavior. |

**Host contract.** At `WorkspaceDisplay.tsx:742,792,907`, pass the chosen
body binding, descriptor, live instance, bound exit and applicable result
continuation to the neutral surface. Keep `isCurrent`, edit-intent
consumption, confirmed titles and focus return attached to that instance.
Use `CampaignPageBinding.tsx` for result validity and once-only delivery.
An embedded binding without a Page needs neither a synthetic request nor a
fake tab. Existing out-of-scope destinations retain their bodies when the
selection switch moves.

Keep the task state above interchangeable Views. Switching from cards to a
tree must not reset the query; opening a linked document must not replace
the underlying collection. Independent editors do not share drafts merely
because they use the same Model. Ending a task releases its own state, not
the resources of longer-lived providers.

Do not introduce a composer hierarchy, a registry or a generic binding
factory. Reuse an existing task composition across hosts. Consider further
abstraction only when actual composition points repeat the same wiring.

## Binding and component contracts

These are the Page and View contracts to preserve in C. Names below
identify the canonical owners. `SDK` denotes `apps/web/packages/shared/src`;
other paths refer to the Campaign workspace. Contracts describe required
data and responsibilities, not a second store or a runtime schema engine.

### 1. Dependency direction and Page integration

```text
Caller: destination + placement + result continuation
  → existing host and CampaignPageBinding
    → task binding: existing domain ViewModel + task identity
      → task View: existing surrounding composition
        → CollectionViewData bound to either presentation
          ├─ SearchableCardList → SearchToolbar + CardList
          │  └─ Card → ObjectSummary + ParameterValue?
          └─ SearchableTree → SearchToolbar + Tree
             └─ NavigationTree → TreeGroup / TreeEntry
```

Commands travel back to the originating ViewModel. Only the ViewModel uses
domain models, repositories, operation providers and host navigation commands.
The host can resolve destinations but never constructs the list or decides
which domain operations are available. The SDK has no Campaign imports.

| Boundary | Required contract |
|---|---|
| Caller → host | Preserve existing `WorkspacePageRequest` and direct-section identities. Select tab, main, panel or modal at the calling boundary. Never derive the body from placement. |
| Host → task binding | Introduce `CampaignPageBinding` in A1. In A3 add `CampaignModalTaskBinding` for the common lifecycle of child tasks and `CampaignModalPage` to compose it with the existing portal. A linked Page already bound in A2 needs just portal chrome on mobile. |
| Binding → ViewModel | Pass target, task identity, initial state and result/navigation commands to the existing domain owner. |
| ViewModel → View | A named read-only presentation contract plus typed intents. Do not expose the domain instance, repositories, raw drafts, permissions or DTOs as View props. |
| View → ViewModel | Forward a single command and its input. Do not sequence refresh, close and navigation in JSX callbacks. Do not pass React events, DOM refs or setters for domain records across this boundary. |
| Result → caller | Return the existing typed result only to the matching live caller. A cancel is an exit request, not success. Parent draft application, confirmed writes, decision acceptance and return navigation remain distinct. |

### 2. Canonical component owners

| Owner | Implementation decision | Permitted consumers |
|---|---|---|
| `SDK/ui/List/SearchableCardList.tsx` | B3: use `PlayerReference:48–64` (Rules) as the sole full composition reference. Own toolbar, feedback and results. | All mapped collection branches; no local substitute. |
| `SDK/ui/Search/SearchToolbar.tsx` | B3: replace the layout in `CampaignSearchToolbar:17–30`. Bind SDK `SearchBar` and `ToolBar`. Keep only necessary sheet input integration through existing wrappers. | Searchable list and independent search surfaces. Remove the superseded toolbar, not the sheet capabilities. |
| `SDK/ui/List/Card.tsx` | B2: bind one compact `ObjectSummary`, primary activation and optional value. B3: `CardList` over SDK `List` alone iterates results. | Flat and grouped card lists and standalone cards. No parallel card list. |
| `SDK/ui/List/ObjectSummary.tsx` | B2: own title, description, tags and the single action area. Use the independently exported B1 `ToolBar`. | Cards and documents. The search toolbar consumes the strip alone. |
| `SDK/ui/List/DisclosureListItem.tsx` | B2: replace the original body with a disclosure specialization of the shared card surface. Keep expansion and `aria-expanded` only on real disclosure. Card uses a native primary button or link, never a fake expansion callback. | Preserve public disclosure behavior without retaining a duplicate implementation. |
| `ParameterValue` and `NumericStepper` in SDK | Bind B1 numeric editing through the B2 value presenter. The card places the optional value outside the summary tool strip. | Reuse in B5 named parameters and cards. No new card-only editor or renderer changes. |
| `MaterialSearchLayout.tsx` | Retain existing outer spacing and scroll integration. No fetching, toolbar construction or result branching. | Surrounding Campaign task Views only. |

Use `Card`, `CardList`, `Text`, `ToolBar` and `ToolMenu` as the actual
component names, not aliases. Reserve `Card` for the object card; distinguish
the existing panel as `CardPanel`. Keep the generic `Toolbar` layout distinct
from the command strip `ToolBar`; do not rely on case alone to distinguish
public components. Migrate affected exports, props, styles and callers
together, preserving unrelated behavior. `TreeEntry`, `TreeGroup` and
`HierarchicalParameterRecord` may remain inline in their owners.

Export each public component and its input types through `SDK/index.ts`.
Re-export sheet consumers through `CampaignSheetUI` and the existing sheet
control wrappers. Keep unrelated SDK callers compatible. New collection contracts
contain no `children`, `ReactNode`, custom renderers, JSX slots, CSS props,
API objects or domain-specific switches. Component-internal composition
through existing SDK APIs is not a consumer extension point.

### 3. Exact neutral input vocabulary

Use the following read-only presentation shapes. `?` means optional; arrays
are ordered and keys are opaque strings. Commands are pre-bound callbacks
with no input unless an input is named. Reuse existing public names where
shown and keep old optional SDK properties compatible. No backing domain
object is part of these shapes.

| Contract | Fields and meaning |
|---|---|
| `Tool` | `id`, SDK `icon`, `label`, `onClick`, optional `variant`, `disabled`, `busy`. One label supplies button name, tooltip and menu text. No special create/search properties. |
| `Tools` | Ordered read-only sequence of `Tool` or `ToggleTool`. Export `ToolBar` and `ToolMenu` as independent SDK Views over this sequence. The containing View supplies the menu's accessible target name. No menu flag, role or second command list in the producer. |
| `SearchModel` | `label`, `placeholder?`, `query`, `change(text)`, optional `submit` tool. Clearing calls `change('')` once. When present, bind the same submission command to SDK `SearchBar.onSubmit` and the first toolbar icon, never to a second input. |
| `FeedbackModel` | `id`, `tone` (info, warning or error), safe `message`, optional `retry` tool. Never expose raw transport errors or select an error component by domain. |
| `ObjectSummaryModel` | `title`, `description?` (both `EditableField` states from section 7), `tags?` (`TagSet`), `tools: Tools` (empty means no controls). A card takes the read-only field subset; a document may mix read and edit fields. Compact versus full presentation is chosen by the containing View, not the producer. |
| `TagSet` | `read` with ordered `DisclosureListItemTag` values (`key`, `label`), or `edit` with ordered `{key, field, remove}` rows and `add`. Each `field` is an editable text field. Derived tags are read-only. |
| `CollectionEntry` | `id`, `summary` (`ObjectSummaryModel` with read fields, read tags and bound tools), one `open` intent (command or prepared link), `selected?`, `ariaBusy?`, `feedback?`, `value?` (one `ParameterValue`). Both card and tree consume this same entry. |
| `CollectionViewData` | `id`, `title`, required `search: SearchModel`, ordered `tools`, `state: CollectionViewState`, ordered `feedback`, `entries: readonly CollectionEntry[]`, `groups: readonly CollectionViewData[]`. Both arrays may coexist. Stable occurrence keys distinguish paths. No separate group type, view flags, depth, role, renderer, or card-only result model. |
| Card `value` | One prepared display value or one value with a `NumericStepper` editor. Supply an accessible `label` and optional local feedback. Omit the field when absent. |
| `display` | Prepared `text`; no write command. |
| `stepper` | `text`, `editing`, `disabled`, `busy`, `validation?`, `begin`, `change(rawText)`, `commit`, `cancel`, `decrement` and `increment` tools with individual disabled states. Optional recovery has a safe message and guarded labeled actions. Display prepared text verbatim. |
| `ToggleTool` | A `Tool` with a required boolean `pressed` state. Expose it through `aria-pressed` on the inline button or the corresponding checked menu state. The producer supplies the label for the next action. Unknown state is not `false`; omit the tool and report pending/unavailable state. |

The card places the value beside its text, outside the primary activation
target and separate from tools. The stepper owns the minus/value/plus
layout; never insert it into the tool strip. A tool,
control, keyboard event or retry must not activate its enclosing card.
Preserve native keyboard interaction and avoid nested interactive elements.

### 4. State transitions, identity and request ownership

The producer emits one collection state, not independent contradictory
booleans. A missing identity or unresolved authorization is a prerequisite
of the **task**, before the collection exists. Never show an empty collection
to explain missing character selection or denied access.

| State | Required representation and transition |
|---|---|
| `unloaded` | An authorized lazy branch exposes `load()`; the producer coalesces repeated intents and transitions to loading. This is not an empty result. |
| `loading` | Initial request with no usable result. Show the prepared status and toolbar for an authorized collection. Do not flash empty. |
| `ready` | Ordered entries and child collections with a `refreshing` flag. Keep valid same-context data during refresh. Show partial errors at the affected group or entry; do not wait for all descriptions before rendering accessible entries. |
| `empty` | Successful unfiltered absence, with prepared message. Search and permitted tools stay present, including Add exactly once. |
| `noMatches` | Successful scoped query/filter with no visible matches, with prepared message. Clearing the query keeps other filters and source order. Never infer absence from incomplete membership. |
| `failed` | No usable result and a safe failure with an eligible retry. With valid prior data use its existing state and feedback instead. A retry rereads only the affected scope. |

`denied` is a task-level prerequisite failure. Revoke protected rows,
controls and pending targets. Do not request forbidden data. Retain empty
and no-match states during same-query refresh with a `refreshing` flag.
Use SDK state panels for absent content, existing busy controls and
notifications for refresh failures, and field tooltips for validation.
Place recovery in the affected action area without shifting loaded content.

Use the authoritative data owner's existing scope. Include session, campaign,
relevant access/character context, source kind and active query in request
identity as applicable. Separate **occurrence identity** from **read cache
identity**. Owned controls key by owner and record ID, never by definition
ID. Grouped cards key by branch and entry; definition content reads reuse
the directory's scoped entry/version identity across branches. Never key
drafts by array position, translated text or a filter. Preserve header order,
group diagnostics and the unknown-membership state.

### 5. B3 collection replacement

**One input, four Views.** Define the recursive contract once in SDK.
`CardList` and `Tree` render
the supplied collection without search. Their searchable parents bind
the same `SearchToolbar` to root search and tools. Render group tools once
beside each group title; do not recursively mount searchable wrappers.
Use `ToolBar` for static group headings and parameter rows. In `Tree`,
bind entry and group commands, including scoped retries, to `ToolMenu`
once per row. Use `NavigatorEntryActions` as the composition reference,
not its edit/delete-only interface. Reserve a nonshrinking trailing `⋯`
trigger only for nonempty tools. Let the title shrink and ellipsize without
overlapping it. Name the trigger `Действия: <full title>`. Keep menu
interaction separate from opening, selection and expansion. Escape returns
focus to the trigger. Keep the root `SearchToolbar` unchanged.

Reuse SDK `DropdownMenu` for placement and dismissal. Preserve order,
icons, labels, destructive emphasis, toggle state and bound commands.
Disable busy or disabled items; extend the SDK menu compatibly where it
lacks state semantics. Do not fork it in Campaign. Replace the card-specific
`CollectionCardTools` and `CollectionCardTool` names across SDK exports,
sheet wrappers and consumers together, without compatibility aliases.

TreeEntry uses compact title, bound tools and any required value without
requiring descriptions or tags. Derive indentation from traversal, never
from domain state. The tree alone maps to SDK `NavigationTreeNode` props;
no JSX, tree node types or expansion keys in the shared contract.

**Composition.** Both World section ViewModels use the same three material
sources. Only player World includes Characters. In `CampaignNavigator.tsx`
remove the GM World character branch and standalone character-root case
(`966–1016,1025–1037`), World-only character query keys and the directory
activation on World search (`154–155,258–268,895–896,1577–1579`). Keep
the Calendar entry (`1017–1024`) and the separate GM Characters section.
Opening, searching or clearing GM World must not initiate character reads
or depend on their permissions, loading, failures or matches. Pass the caller's
opening continuation to each producer: GM tab versus player linked detail.
The host binds a View; swapping it does not repartition collections.
No new tabbed collection type, group subclass or role-specific list API.

**Query flow.** Each standalone root owns its query. A committed query
covers all nested groups, including collapsed groups. Each source applies it
once, locally or through its existing read owner. Do not filter the
assembled tree a second time. Clearing propagates the empty query.
An independent tab never receives a sibling's query. A child used as a
root binds its own search directly. Preserve lazy reads without a query:
expose a bound load command in the unloaded state; expanding a tree group
or presenting a static group requests it. Never report no matches while
requested branches are unresolved. Keep readable siblings on failure.
Overlay matching paths on the tree's saved expansion during search;
restore the prior expansion on clear. Card headings stay static.

**CampaignNavigator boundary.** Use the B3 `SearchableTree` for GM World
and the in-scope character, catalog and rule branches. Preserve static
links and host navigation. Do not reimplement excluded branches. Preserve
one search row per active collection.

`PlayerWorkspace.tsx` retains section mounting through the A2 binding.
Bind the tab and group structure supplied by the domain ViewModel. Do not
decide collection boundaries in the binding or presentation JSX.
Each active list or tree binds one `CollectionViewData`.
Keep existing navigation and filters outside that View. Changing a producer
must not introduce a branch that renders another list implementation.

| Original path at `f126642` | Required View replacement in B3 |
|---|---|
| `Characters.tsx:150–261` — ordinary directory | Replace ordinary search and card loops with the Rules `SearchableCardList`. Leave compact navigation and configured live cards with their current owners. |
| `PlayerReference.tsx:40–64` — rules | First consumer. Remove the original search, state and list body. Keep section navigation outside. |
| `World.tsx:281` — standalone material list | Use the same searchable list for browsing. Keep compact navigation and link semantics. |
| `PlayerDiary.tsx:40–111` — lore, locations, organizations | Keep tabs. Remove local material cards and list assembly. |
| `PlayerDiary.tsx:24–39,73–111` — characters | Remove per-card reads and local list loop. No character-versus-material rendering branch. |
| `PlayerReference.tsx:65–74`, `CatalogBrowser.tsx:38–181`, `CatalogSections.tsx:42–163` — definitions | Both tabs use the same View as Rules. Retire the `presentationOnly` fork. Preserve real entry disclosure and management outside Reference. |
| `PlayerCharacterCatalog.tsx:21–66` — inventory and skills | Delete `EntryCard`, count-gated toolbar and local list states. Bind quantity to `value`, activation to `summary.tools`. |
| `CharacterSheet.tsx:1291` — GM inventory and skills | Replace only the dedicated tab panel binding. No role branch or table here. Preserve configured rendering elsewhere. |
| `CharacterCatalogAddDialog.tsx:491–512` — character addition | Reuse the grouped searchable list. B4 binds the definition preview and Create document. |

### 6. Collection presentation boundaries

**Grouped browsing.** In B3 remove group expansion state, saved expansion
keys and search-driven expansion from `CatalogBrowser`. Walk the existing
browse model parent before children, keeping its order and matched ancestors.
Emit each group's own entries once for that branch. Append ungrouped entries
only when membership is known. A failed membership supplies its own notice
and read retry, not a false empty group. Extract the static section heading
and feedback owner for both card browsing and `CatalogSections` previews.
Keep entry disclosure separate from group expansion: preview opens content;
Select returns the entry to the picker caller, never to the definition save
command. The GM navigation tree and hierarchy editor keep their own expansion.

### 7. Document and field composition

Keep the existing SDK composition below. Use the
[B4 DocumentPage binding](#3-documentpage-specialization-b-r18) for
independently opened documents. This diagram shows the embedded form;
only the page root delegates the read title and tool strip to `PageHeader`.

```text
DocumentView
├─ ObjectSummary
│  ├─ title and optional description → Text or FormattedText by content format
│  ├─ Tags?
│  └─ ToolBar? → one ordered strip
├─ parameterGroups[] → NamedParameters or ServiceParameters
├─ FormattedText?
└─ DocumentView[] → same composition recursively
```

`DocumentViewData` contains `summary: ObjectSummaryModel`, ordered
`parameterGroups`, optional `body` and
ordered `documents` of the same type with stable keys. Bind each child
recursively, not through JSX slots, a secret flag or another Page.
Each parameter group has a stable `key`, optional `heading`, `kind`
(`named` or `service`) and the corresponding prepared parameter model.
Render in supplied order. Scope record identity and move targets to the
group key. Use an empty array when absent. Repeat either kind without
inventing additional properties, layout descriptors or arbitrary blocks.
`ObjectSummary` accepts the same prepared fields in compact cards and
full documents. Both title and description use the same text contract.
Bind plain content to `Text` and formatted content to `FormattedText`
according to the prepared content format, never the field's role. Keep
compactness, typography, heading semantics and placement in the containing
View. Do not introduce title or description renderers, infer Markdown or
change existing field formats. For plain editing, retain `EditableField`
with the appropriate single-line or multiline control. Use `Tags` for
display or authored tag editing with bound add/change/remove intents. `FormattedText`
wraps SDK `MarkdownViewer` and `MarkdownEditor` with read text or draft
text, `change(text)`, disabled state and validation. Introduce the settings
and field owners below with the B4 document; extend them in B5.

`ObjectSummary` binds `tools` to `ToolBar` for cards and embedded documents.
`DocumentPage` binds the same collection in `PageHeader` for a page root.
Save and Cancel are ordinary entries alongside other permitted commands.
The strip never branches on command ID, entity or editing mode. No separate
submission renderer or second toolbar. For materials supply publication
settings where permitted, formatted body and no parameter table. The
protected child has a read-only title, body and `tools: []` even while
its body is editable. Cancel returns to reading or exits
creation according to the caller. A failed Save keeps the draft and
submission controls available under the current recovery rules.

**Definition composition.** Use `DocumentPage` for either opened kind and `DocumentView` for embedded
previews. Supply title, plain description,
read-only derived tags, permitted service settings and the characteristics
table. Omit body and children. Short previews use the same summary and
parameter owners. Never activate an owned skill from this document.

| Definition mode | Ordered summary tools, subject to existing rights |
|---|---|
| Read | Edit, Delete where supported; keep destructive confirmation separate |
| Item create/edit | Save, Cancel |
| Standalone catalog skill create/edit | Configure activation, Save, Cancel |
| Character addition: definition preview | Add, Back |
| Character addition: new item or skill definition | Create and add, Cancel |

| Independent owner | Input, behavior and reuse |
|---|---|
| `NamedParameters` | Ordered `fields[{key,label,description?}]` and `records[{key,values}]`; values keyed by field key, not title. Use SDK `DataTable` with fields as headings. For the existing two-column characteristic readout project the fields Attribute and Value and one record per occurrence. For a comparison project one field per displayed attribute and one record per entry. Preserve occurrence order and keys even for repeated attributes. |
| `ParameterValue` | A cell contains ordered keyed values, each with prepared `text`, optional note and optional editor. Missing data has its own prepared representation. Do not truth-test numeric or boolean values. Reuse the same cell in `CatalogEntryTable` alongside its specific selection and quantity columns. |
| `ServiceParameters` | Specialize named parameters in a labeled settings group using the same value controls. The producer excludes unauthorized settings entirely. Publication, quantity unit and negative-value rules are prepared fields, not flags for the View to interpret. |
| `EditableField` | Read state has display text and optional `begin`; edit state has label, raw value, `change(value)`, disabled state, optional validation and applicable commit/cancel commands. Bind text, multiline, numeric text, checkbox or keyed choice to the corresponding existing SDK control. A field without a commit command updates only its parent draft. Do not generate the enclosing form from this vocabulary. |
| Tool presets | B1: `SaveTool`, `CancelTool`, `EditTool` and `DeleteTool` supply standard icons and default labels. Bind target-specific labels, commands, busy and disabled state to produce ordinary `Tool` values, not separate Views. Do not add Save to live or valid-on-close tasks. |
| Option records | B5: supply keyed `NamedParameters` records with label field, permitted remove command and Add. The schema producer owns uniqueness and order. |
| `TypedValueChoiceDialog` | B5: one child Page over ordered `{key,label,selected,disabled}` choices and bound selection, Apply and Cancel. The producer validates type, cardinality and live target; Apply returns keys, not labels or edited definitions. |

Place the neutral value, field, option and action Views in SDK. Keep the
dialog binding and draft adapters in Campaign. Replace `afterName` markup
and whole-draft setters with prepared fields and individual commands.

**B7 activation configuration.** Move both the checkbox and modifier editor
from `CatalogDefinitionFields.tsx:100–104` into `SkillActivationPage`,
opened through `CampaignModalPage` even from a modal definition editor.
The parent tool opens the child; the document never sees a skill flag.

```text
SkillActivationPage
├─ ToolBar → Apply, Cancel
├─ ServiceParameters → switchability
└─ Modifiers? → Add tool and ordered Modifier rows
   └─ Modifier → target, operation, formula, parameter bindings, row tools
```

The child edits a copy of the current draft settings.
Reuse `SkillActivationEditor` for the modifier group
and `FormulaParameterBindingControl` for bindings. Turning switchability
off clears modifiers in the child draft only. Invalid Apply keeps the child
open. Valid Apply returns the typed settings once to the matching live
parent draft. Cancel or dismissal discards the copy. Restore focus to the
tool. Reopening copies the latest parent draft, not the server snapshot.
Only parent Save persists settings; parent Cancel discards applied edits.
Do not call the live activation command or save on child dismissal.

**Narrow surfaces.** Keep the same search and compact adjacent tools at
zero results. Let the input shrink and wrap intact action groups when
needed. A card's minus/value/plus group stays together, moving below text
if necessary. Preserve table comparison and existing scroll owners. Returning
from a detail restores the same occurrence even if another group contains
the same definition. Do not replace inline operations with a detail trip.

## D. Final reconciliation and acceptance evidence

Verify the phase B replacement map against the final source. For each
row identify the surviving implementation and its real consumers. Reject
duplicate compositions, dormant legacy paths and a second layout introduced
while moving orchestration in C. D checks cleanup; it is not the cleanup phase.

For each binding-map row record the actual producer, the line that supplies
the prepared model, the shared View owner, the return command and any
remaining specialized behavior. Inspect normal, empty, retry and denied paths.
Do not accept a demo, unused export or matching class names as evidence.

- Trace the B-R18 caller table. All independently opened documents share
  `DocumentPage`; embedded documents own their local summaries without
  acquiring Page lifecycles. Confirm one heading and command set per
  document, including the empty-tools case and nested private text.
- There is exactly one implementation of the player searchable card-list
  composition. World and Reference tab changes never switch list renderers.
  No mapped path combines its own toolbar, list loop and card states.
- Inspect nested callbacks, effects and controls, not only file imports.
  Neither `Item | Skill` nor equivalent flags, `entry.definition`, transport
  error codes or API hooks reach a presentation View.
  Source routing and domain decisions remain legal inside Model/ViewModel
  and task bindings where specified. A repository-wide string ban is not
  a valid check.
- Follow `PlayerCharacterCatalog.test.tsx:121,148`, `PlayerWorld.test.tsx`,
  `Catalog.test.tsx:410,471,512,582` and `CharacterCatalog.test.tsx` for their actual
  domain assertions. Do not equate them with coverage of every branch or
  with architectural verification. Follow the project gate for test work.
- Demonstrate by source tracing that a new producer using existing
  capabilities requires only its own binding, data projection and commands;
  no new shared View branch, control renderer, slot or screen flag.
- Conduct a single user acceptance after all technical work. Compare
  each section to itself across relevant widths. Document verified
  ownership only after acceptance. Keep original import workflows excluded.

## Constitution check and verification

Preserve [the constitution](../../.specify/memory/constitution.md), existing
authority checks, API contracts, stored identities and the
compatibility decisions in the specification. Keep Hub and backend outside
the migration. Escalate a required public breaking change rather than
introducing a local bypass.

For each implementation iteration, trace the live consumers and run
`npm run typecheck --workspace @tdn/campaign` from `apps/web`. For SDK
changes also run `npm run typecheck --workspaces --if-present`. Resolve
production diagnostics before any applicable test work. Follow project
rules for affected domain tests; do not add presentation tests. Finish
with `npm run build:campaign` and the affected SDK consumer builds.
After A–C and all applicable checks, conduct a single
user acceptance against the [specified scenarios](spec.md#user-scenarios-and-acceptance)
in applicable roles and widths. Verify visual continuity against each
original screen, including modal contexts. Update implementation
documentation only from verified behavior.

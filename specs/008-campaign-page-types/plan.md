# Migration plan: Page lifecycle → View extraction and cleanup → domain MVVM → verification

**Scope:** Campaign Web · **Continuation baseline:** `f7fef20` · **Updated:** 2026-12-27

**Inputs:** [Specification](spec.md) · [Source inventory](inventory.md) at `5b1ec76`.
The inventory and original extraction references describe earlier revisions.
Preserve the current recent-campaign links, not an earlier version of Home.

## Sequence and scope

**Resume at [B corrections](#b-corrections-before-domain-migration).**
Use the [Phase B correction checklist](tasks-B.md#phase-b-corrections-before-domain-migration). A and the
original B iterations below describe contracts to preserve, not work to
repeat. Source status is distinct from final user acceptance.

| Area | Evidence at the continuation baseline | Remaining work |
|---|---|---|
| A1–A4 | [Phase A record](tasks-A.md), through `3fa9160`: task identity, binding, exit and result delivery | Use the existing lifecycle; no second composer. |
| B1–B8 | [Phase B record](tasks-B.md), `a4c05d8`–`ad8f997`: shared controls, cards, collections, document content, parameters, hierarchy, activation and calendar | Retain live owners. Apply the corrections below, including the B4 page specialization. |
| B follow-ups | `a5d0e6e`, `00e71a2`, `f7fef20`: [review history](review-B.md). Material and definition headers share a frame; journal actions still use a separate path. | Complete B-R14–17 and the B-R18 design addition. Reconcile replaced consumers before C. |
| C and D | Not accepted as delivered by the above commits | Migrate remaining orchestration against the corrected B owners, then verify the complete scope. |

The [binding and component contracts](#binding-and-component-contracts)
apply from the first consumer. Do not refactor legacy import internals.

All independently opened tasks retain the A contract. Complete B before migrating domain
orchestration in C1–C3 and C5–C8. C4 is excluded. D verifies the result.
References explicitly prefixed “specification” refer to requirements, not
iteration numbers.

The domain defines the scope of responsibility to separate, not a visual
template. Preserve each screen's working arrangement, interaction sequence
and host. Limit visible changes to local alignment of equivalent controls,
mandatory search on object collection Pages, static catalog browse groups
and the material, skill configuration, GM tab, owned-card navigation and
direct addition, group, condition, journal and calendar changes in specification B5–B12.
Exclude character and bestiary internals from B cleanup and C migration.
Only the ordinary character directory and independently agreed inventory
and skills workflows change. Preserve live configured cards, the automatic
sheet renderer, creation, editing, chooser and bestiary behavior. Keep
phase A limited to external Page integration for these tasks.
Exclude saved views, presentation design, preview, rendering and page,
header and card assignment from B cleanup and C migration. The only
exception beyond A is the shared condition editor binding in B6/C3 at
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
| Close details through [`WorkspaceDisplay`](../../apps/web/apps/campaign/src/workspace/WorkspaceDisplay.tsx#L692) or [`PlayerMaterialDetailFrame`](../../apps/web/apps/campaign/src/workspace/PlayerMaterialDetailFrame.tsx#L25) | Present the same bound task and exit command in both widths. The linked host owns dismissal and return, including journal back-to-list versus closing the stack, focus restoration and busy checks. Keep background content mounted and preserve the existing material-specific title and tools. |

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

The following source paths identify the original responsibilities, not
files to restore. All View replacements and removals named below belong
to B. C moves reads, permissions, projections, drafts, commands and recovery
to the specified owners. Do not recreate or redesign the B compositions.

### Required inside each iteration

1. Trace the reachable actions, alternate hosts, nested work and independent
   consumers using the [responsibility inventory](inventory.md#reuse-by-responsibility).
   Compare the screen to its own baseline. Identify the existing Model
   contracts, data source, permissions, draft and save boundaries.
2. Reuse domain models, rules and API adapters. Give the task ViewModel
   responsibility for loading, query semantics, joining data, preparing
   display values, availability, commands, validation, feedback and recovery.
   Reuse hooks or providers where they own this behavior. Do not mirror
   state in a second store.
3. Keep the Page binding responsible for connecting the ViewModel to the
   View. A View can render with prepared state and commands without an API
   client. Moving calls to a helper while the View still chooses when to
   fetch, assembles domain results or coordinates writes is not sufficient.
4. Bind the largest matching B composition directly. Keep domain bindings
   in Campaign and use existing sheet wrappers. If a missing or duplicate
   presentation owner is discovered, correct the affected B boundary for
   all consumers before continuing; do not create a C-specific substitute.
5. Preserve public contracts for unrelated consumers and stop for approval
   if a necessary change falls outside scope.
6. Trace an action from View through ViewModel to Model or navigation and
   back, including cancellation or failure. Verify that the task survives a
   change of host without rewriting domain behavior. Retire only superseded
   paths whose last caller has moved.

### Delivery order

Each iteration uses A and the completed B owners.
Build only the capabilities consumed in that iteration. The responsibility
tables and sections 1–8 below define the implementation together.

| Iteration | Independently usable outcome | Reuse or contribution |
|---|---|---|
| C1 — World and rules | Find, inspect and author permitted materials | Material projections, public and private write coordination |
| C2 — Items and skills | Browse, inspect, create and edit definitions | Group projections, definition drafts and activation settings |
| C3 — Catalog schemas and groups | Edit attributes, hierarchy and conditions | Schema, group and condition draft owners |
| C5 — Journal | Search and manage scoped records | B3 list, B4 DocumentPage and embedded DocumentView, B5 choices and existing date controls |
| C6 — Calendar | Navigate dates, configure rules and inspect linked deadlines | Month context and date behavior shared with C5 |
| C7 — Character directory and owned catalog | Browse characters; manage inventory and skills | Directory projection, scoped occurrence and direct addition commands |
| C8 — Campaign directory only | Find and enter a campaign | Directory search; no administration, roster or access migration |

Carry the remaining [B review](review-B.md) decisions into the matching
iterations. For B-R03 in C1, C2, C5 and C7, bind group producers directly
in grouped and standalone scopes. Replace unused page-level `collectionRoot`
and `worldCollectionRoot` switches as each producer takes ownership; do
not add destinations just to demonstrate reuse. C3 owns B-R08 (condition
editor state without JSX); C7 owns B-R07 (inventory state ownership).

### C1 ownership and boundaries

| Action and current path | C1 contract and owner |
|---|---|
| Search rules and locations in [`PlayerReference`](../../apps/web/apps/campaign/src/workspace/PlayerReference.tsx#L29), [`PlayerDiary`](../../apps/web/apps/campaign/src/workspace/PlayerDiary.tsx#L66), the [`World` collection](../../apps/web/apps/campaign/src/workspace/World.tsx#L264) or the [`CampaignNavigator` tree](../../apps/web/apps/campaign/src/workspace/CampaignNavigator.tsx#L307) | Keep the current resource keys, permission recovery, lazy tree reads and query semantics in reusable ViewModel hooks. Collection Views receive prepared keyed entries, filter status and commands; the tree and compatibility links keep their distinct navigation. |
| Activate a material card or its tools | Reuse the SDK [`DisclosureListItem`](../../apps/web/packages/shared/src/ui/List/DisclosureListItem.tsx) text/tag surface without representing activation as disclosure. A typed card list and searchable collection share presentation between rules and world; placement, filters and contextual labels remain inputs. |
| Create, read and edit via [`WorldManagement`](../../apps/web/apps/campaign/src/workspace/WorldManagement.tsx#L297) | Bind the B4 `DocumentPage`. Move protected reads, drafts, revision checks and updates into the parent material ViewModel. Keep the existing embedded secret `DocumentView` and preserve deletion of the whole material. |

### C2 ownership and boundaries

| Action and current path | C2 contract and owner |
|---|---|
| Browse, search and retry a group through [`CatalogBrowser`](../../apps/web/apps/campaign/src/workspace/CatalogBrowser.tsx#L38), [`CatalogSections`](../../apps/web/apps/campaign/src/workspace/CatalogSections.tsx#L151) and [`CatalogDirectory`](../../apps/web/apps/campaign/src/workspace/CatalogDirectory.tsx#L44) | Prepare group state and search results in a browsing ViewModel over the same directory and browse model. Browse groups are static headings; configuration and the GM tree retain their existing navigation. Keep branch identity, unknown membership, independent errors and cached content reads. |
| Activate a definition or inspect a preview from [`PlayerReference`](../../apps/web/apps/campaign/src/workspace/PlayerReference.tsx) and [`CatalogSections`](../../apps/web/apps/campaign/src/workspace/CatalogSections.tsx#L42) | Reference definitions always use `SearchableCardList`, including grouped results. Real expandable previews and selection results outside Reference retain their distinct behavior. Reuse typed tools; do not move selection into definition persistence. |
| Create, edit or recover a definition through [`CatalogDefinitionEditor`](../../apps/web/apps/campaign/src/workspace/CatalogDefinitionEditor.tsx#L100) and [`CatalogDefinitionDialog`](../../apps/web/apps/campaign/src/workspace/CatalogDefinitionDialog.tsx) | A single definition ViewModel supports both hosts and retains public metadata/content revisions, permissions, activation settings and write order. Reuse typed named-value and settings components; the dialog only selects the host and reports the existing result. |

### C3 ownership and boundaries

| Action and current path | C3 contract and owner |
|---|---|
| Edit a schema or group configuration through [`CatalogAttributesDialog`](../../apps/web/apps/campaign/src/workspace/CatalogAttributesDialog.tsx#L83) or [`CatalogGroupsDialog`](../../apps/web/apps/campaign/src/workspace/CatalogGroupsDialog.tsx#L76) | Extract the existing task logic into separate ViewModels over the same Model. Keep row order, hierarchy navigation, revision and recovery behavior. Only the respective parent Save writes its configuration. |
| Change group structure or a predicate in `CatalogGroupsDialog.tsx:399–560` | Replace the move dialog with direct reparenting. Remove manual membership editing. The condition dialog remains a child Page returning a draft result to the matching group key. |
| Edit named options or choose existing values in [`CatalogAttributesDialog`](../../apps/web/apps/campaign/src/workspace/CatalogAttributesDialog.tsx#L449), [`CatalogAttributeValuesEditor`](../../apps/web/apps/campaign/src/workspace/CatalogAttributeValuesEditor.tsx#L175) and [`CatalogConditionEditor`](../../apps/web/apps/campaign/src/workspace/CatalogConditionEditor.tsx#L314) | Share keyed option rows and the typed value selection composition separately. The value picker has no authority to edit the schema or replace a target. Each binding keeps its own stale-target and type validation. |

**B5–B6 component contracts (specification B9).** Extend the shared SDK owners,
not the domain dialogs. Keep the existing modal hosts and separate draft
ViewModels. Use these compositions:

```text
NamedParameters                         HierarchicalParameters
├─ Tools                                ├─ Tools
├─ ParameterHeader                      ├─ ParameterHeader
└─ ParameterRecord[]                    └─ HierarchicalParameterRecord[]
   ├─ DragHandle?                          ├─ ExpandControl?
   ├─ ParameterValue[]                     ├─ ParameterRecord
   └─ Tools?                               └─ HierarchicalParameterRecord[]
```

- `NamedParameters` owns the table frame, column headings, keyed row
  rendering and optional drag interaction. Give records ordered tools and
  allow a value to be a labeled command, e.g. Options (5). Use the same
  `ParameterRecord`, `ParameterValue`, tool strip and table frame in both
  compositions. The base has no tree fields or hierarchy mode.
- `CatalogAttributesDialog:426–457` binds Name, Type, Options and row Delete
  to the flat View; retain pending removal and undo. Open a second flat
  `NamedParameters` Page with Name and Delete per option, Add, Apply and
  Cancel. Keep option keys stable across renames. Apply targets the original
  schema draft key, never the current row index. Do not add a separate
  options table View or migrate template options.
- The base drag interaction takes a source key, prepared target keys and
  labels, and a bound drop command. It owns the handle, target highlight,
  cancellation and focus return. Flat ordering may supply before/after
  targets. The hierarchy specialization adds parent and root targets,
  indentation, expansion and recursive traversal. Pressing the handle
  without dragging enters target selection; activate a permitted target
  to move or Escape to cancel. Both paths use the same command.
- `CatalogGroupsDialog` binds the hierarchy to Group, Condition and Tools.
  Bind Add root, Save and Cancel above the table; Add child and Delete on
  each row. Reuse the current `applyMove` rules in the group ViewModel.
  Offer reparenting only, not sibling sorting. Recheck source and target
  keys, permissions and ancestry on drop. Change only the source's
  `parentKey`, expand the destination path and keep descendants intact.
  Preserve the existing restriction on deleting a group with children.
- Retire `CatalogGroupMoveDialog` and `CatalogGroupMembersDialog` and their
  launchers and result handlers in B6. These inventory sites cease to be
  destinations. Keep `entryIds` private to the Model and draft owner:
  copy existing IDs unchanged, including unavailable entries, and initialize
  new groups with `[]`. Never substitute calculated members. Preserve
  `planGroupSaveStage`, confirmed IDs, revision progression and recovery
  across multiple writes under one Save. Do not alter browse membership reads.

**C3 condition editing (specification B10).** Extract
`useConditionEditorViewModel` from `CatalogConditionEditor.tsx:331–429`
and its recursive node editor. Bind both `CatalogGroupConditionDialog.tsx:35`
and `PresentationCatalog.tsx:184` to the same producer and B6 View.
No `ConditionEditorView`, second drag
implementation or changes to the automatic sheet renderer.

```text
ConditionEditorViewModel → HierarchicalParameters
├─ Tools (group dialog: Apply, Cancel; embedded: parent owns commitment)
└─ HierarchicalParameterRecord[]
   ├─ ParameterRecord → Operator | Attribute | Value | Tools
   └─ HierarchicalParameterRecord[]
```

- Input: scoped attribute definitions, current expression or null, edit
  availability and caller draft commands. Keep `CatalogGroupCondition`
  and typed value rules in the Model. Project keyed rows, prepared choices,
  validation notes, row tools and permitted move targets. The shared View
  never interprets operator codes, schema types or expression paths.
- Offer No condition at the root only. For All, Any and Not bind child
  rows and permitted Add/Remove tools. For `exists` omit the value editor.
  Bind comparisons to compatible attribute and value controls, reusing
  `ParameterValue` and `TypedValueChoiceDialog`. Keep stale-node diagnostics
  and explicit refresh; preserve unedited stale payloads verbatim.
- Assign stable draft keys independent of array paths. Resolve both keys
  against the live draft on drop. Reject stale, disabled, cyclic, leaf or
  cardinality-invalid targets and moves that invalidate the source parent.
  Move the intact branch to the end of the destination's children in one
  draft update. Preserve input and validation by key. Never persist UI keys.
- The group binding edits a copy and returns a valid expression or null
  to the original group key on Apply. The designer binding forwards draft
  changes and validity to its existing settings owner. Neither writes the
  configuration directly. Do not migrate the surrounding settings editor.

### C4 — Excluded from this sprint

Phase A wraps `Formulas`, `Templates` and `TemplateFieldDialogs` without
changing their bodies. Do not migrate their internals, row editors, options
or binding workflows to MVVM or require them to adopt B components.
Keep existing data and control contracts available to consumers such as
skill configuration. No later iteration depends on C4.

### C5 ownership and boundaries

| Action and current path | C5 contract and owner |
|---|---|
| Search and open a record through [`JournalList`](../../apps/web/apps/campaign/src/workspace/Journal.tsx#L125) | Bind both contexts to the B3 Rules composition. The producer owns scoped reads, query, grouping, summaries, activation and recovery. The GM navigator remains a tree. |
| Create, edit or return from a record through [`JournalEditor`](../../apps/web/apps/campaign/src/workspace/Journal.tsx#L306), [`JournalRecordPageContent`](../../apps/web/apps/campaign/src/workspace/Journal.tsx#L219) | The record ViewModel owns participant, status and deadline drafts; validation, permissions, busy state, revisions and write recovery. Reuse B1 formatted content and B5 typed choices where contracts match; preserve participant sides and current character identity. Return is a host command. |
| Manage statuses and exact deadlines | Keep status reference/row rules and existing calendar date controls. Reuse status and calendar owners rather than starting duplicate reads or write paths in the journal view. |

In B3 remove the journal kind tabs, open/closed buttons and their state.
Use one query across all visible titles. In C5 `useJournalCollectionViewModel`
projects the matches into ordered child collections: first test `closed`
for placement in «Закрыто» regardless of kind or status; otherwise map
`quest` to «Задания» and `promise` to «Обещания». Preserve source order
within each section. Recompute on confirmed close or reopen. Use visible
participants for the card summary and status and deadline for tags without
per-card detail reads.

Keep B4 `DocumentPage` for opened records and `DocumentView` for inline
creation. In C5 bind both kinds through `useJournalRecordViewModel`:
summary title and tools, service fields for kind, state, status and deadline,
two named participant rows with role labels, and formatted description.
Do not introduce a journal-specific View or change field eligibility.

**B5 parameter capabilities, C5 bindings:**

| Shared owner | Prepared inputs and commands | Journal binding |
|---|---|---|
| Multi-value `ParameterValue` | Ordered keyed values, Add, per-value Replace and Remove. Bind the target row and value key before opening an editor. | One row per side, labeled by record kind. Preserve existing participant identities and change semantics. Reject stale returns rather than updating a replacement row. |
| Text and reference editors | Prepared choice of input mode, text draft or keyed candidates and selected key. Apply returns text or the selected key, never a label in place of a key. | The record ViewModel supplies eligible characters and maps results to `{name}` or `{characterId}`. An editor dialog uses the A3 host. Cancel changes neither side. |
| Date editor | Display text and optional choose, change and clear commands. Bind the existing Campaign `CalendarDatePicker` to a local value draft. | Keep calendar reads, date validity and revision checks in the existing date owner. Apply updates only the deadline draft. Preserve text-only deadlines without parsing them into dates. No configured calendar means no date picker, not a blocked record. |
| `NamedParameters` status directory | Name field, Add, Delete, Undo and existing submission tools. | Retain `JournalStatuses` as the task binding with its own draft, validation, revision and persistence. Record assignment consumes prepared choices only. |

Keep dialog placement and value interaction with the shared editor. The
SDK receives no journal DTOs or Campaign imports. The Campaign date binding
uses the existing picker directly; do not build a parallel calendar in SDK.

### C6 ownership and boundaries

| Action and current path | C6 contract and owner |
|---|---|
| Load, navigate, configure, shift and update dates in [`CalendarPage`](../../apps/web/apps/campaign/src/workspace/Calendar.tsx#L477) | The calendar ViewModel owns scoped month queries, revision consistency, rule and date drafts, validation, writes, busy state and recovery over the existing Model/API. The View retains the existing grid and setup composition and sends user intent through named commands. |
| Show journal deadlines and open a linked record in [`JournalCalendarPage`](../../apps/web/apps/campaign/src/workspace/JournalCalendar.tsx#L18) | Its ViewModel owns the character-scoped due query, revision matching, event refresh and deadline blockers. Reuse the Calendar Page's month context and existing date interaction; host navigation preserves player identity and month return without selecting another active character. |

**B8 presentation, C6 producers (specification B12).** Preserve current
host placement, including the inline shift and modal exact date. Use the
following independently usable Campaign Views for both roles:

```text
CalendarView
├─ Current date summary + Tools
├─ CalendarNavigation → previous, month, year, next, today
└─ CalendarGrid
   ├─ ordered weekday headings
   └─ empty cells or CalendarDay → CalendarEvent[]
```

- `useCalendarViewModel` keeps the confirmed campaign date separate from
  the viewed year/month. Prepare display text, permitted tools, busy state,
  month choices and bound navigation intents. Only explicit time commands
  write. Reuse the numeric `ParameterValue` for signed shifts and the date
  editor for exact date. Keep the existing revision and recovery guards.
- Project the month response and rules into ordered headings and complete
  keyed cells including padding. A day receives number, accessible label,
  current/past indicators and events. `CalendarGrid` only arranges cells
  and manages scrolling and focus. Do not assume seven weekdays.
- The journal producer filters by access, character, viewed year/month and
  matching calendar revision. Group events by day before rendering. Each
  supplies `key`, `title`, optional supporting text, accessible name and
  `open` bound to the correct caller. Replace `renderDayContent` and raw
  journal records with this data. Do not show stale events on another
  month or hide a usable grid on deadline failure.
- `useCalendarSettingsViewModel` owns one rules draft. Project two named
  groups (weekday names; month names, leap-only flag and ordinary/leap
  lengths), then service groups for leap cycle, anchor and creation-only
  initial date. Keep stable row keys, separate reorder targets and existing
  keyboard moves. Root tools bind Save, Cancel and confirmed Delete where
  allowed. Reuse current date validation against draft rules for anchor
  and initial date; exact date and journal choices use the saved calendar.
  Keep dependent validation, revision checks and deadline conflict recovery
  in the producer. No `CalendarSettingsView` or per-group persistence.

### C7 ownership and boundaries

| Action and current path | C7 contract and owner |
|---|---|
| Browse the ordinary directory in [`Characters`](../../apps/web/apps/campaign/src/workspace/Characters.tsx#L150) | Bind the B3 list to the existing directory. Keep opening distinct from active-character selection. Do not migrate sheet or creature editors, the chooser or configured working surfaces. |
| Add to a character via [`CharacterCatalogAddDialog`](../../apps/web/apps/campaign/src/workspace/CharacterCatalogAddDialog.tsx#L265) | Bind specification B8 to the B3 and B4 Views as detailed in section 7. Preserve the separate bestiary selection and write path; do not apply character defaults to it. |
| Browse inventory or skills in [`PlayerCharacterCatalog`](../../apps/web/apps/campaign/src/workspace/PlayerCharacterCatalog.tsx) and the [dedicated GM tabs](../../apps/web/apps/campaign/src/workspace/CharacterSheet.tsx#L1291) | Bind all four paths to `useCharacterCatalogCollectionViewModel` and `SearchableCardList`. Replace the GM tab call site, not every `CharacterCatalogPanel` consumer. Preserve the [configured sheet path](../../apps/web/apps/campaign/src/workspace/PresentationCatalog.tsx#L105). |

### C8 ownership and boundaries

| Action and current path | C8 contract and owner |
|---|---|
| Enter a campaign from [`Dashboard`](../../apps/web/apps/campaign/src/pages/Dashboard.tsx) or [`Campaigns`](../../apps/web/apps/campaign/src/workspace/Campaigns.tsx) | Reuse one permission-to-entry resolver for the common rule: write access enters GM workspace; otherwise read access enters player workspace; no access offers no entry. Recent history and the full directory keep their own data source and presentation. `VisitHistory` remains the recent-ID owner. |
| Find a campaign in the full directory | The directory ViewModel owns the query and local, case-insensitive name filtering. Keep the search toolbar between the page header and the existing permission-aware campaign panels; preserve API order, create action and access wording. A query with no match leaves the toolbar available; clearing it restores the original list. The Home recent block remains a compact shortcut, not a second directory. |

Exclude campaign administration, creation, settings, overview, roster,
membership and permission management from B replacement and C migration.
Keep existing entry and access rules. Static navigation to these tasks
is not a collection producer.

**Exit:** every migrated workflow has identifiable Model, ViewModel and View
owners. No legacy Page binding still owns domain orchestration. Reusable
behavior is consumed independently of its original host. Preserve distinct
object definitions, occurrences, grants, drafts and writes. The number of
Page types and the number of extracted files are not success measures.

## Binding and component contracts

These are normative design decisions for A1 through C8. Names below
identify the canonical owners. `SDK` denotes `apps/web/packages/shared/src`;
other paths refer to the Campaign workspace. Contracts describe required
data and responsibilities, not a second store or a runtime schema engine.

### 1. Dependency direction and Page integration

```text
Caller: destination + placement + result continuation
  → existing host and CampaignPageBinding
    → task binding: scoped providers + task ViewModel
      → task View: existing surrounding composition
        → CollectionViewModel bound to either presentation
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
| Binding → ViewModel | Pass scoped dependencies, target, initial state and result/navigation commands. Only bindings select a producer or install a provider. Child ViewModels use the same domain owners, not parallel requests. |
| ViewModel → View | A named read-only presentation contract plus typed intents. Do not export the unrestricted return value of a hook containing repositories, raw drafts, permissions or DTOs as View props. A binding may keep these privately. |
| View → ViewModel | Forward a single command and its input. Do not sequence refresh, close and navigation in JSX callbacks. Do not pass React events, DOM refs or setters for domain records across this boundary. |
| Result → caller | Return the existing typed result only to the matching live caller. A cancel is an exit request, not success. Parent draft application, confirmed writes, decision acceptance and return navigation remain distinct. |

Keep React hooks for task ViewModels. Put new orchestration in adjacent
`*ViewModel.ts` modules. Existing co-located hooks may remain when the
presentation boundary is explicit. Never call hooks conditionally or per
element in a variable-length array. Use the existing provider scope and
keyed state for per-entry resources; no component factory, global registry
or new library. A `.tsx` filename alone neither proves nor disproves MVVM.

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
| `CollectionViewModel` | `id`, `title`, required `search: SearchModel`, ordered `tools`, `state`, ordered `feedback`, `entries: readonly CollectionEntry[]`, `groups: readonly CollectionViewModel[]`. Both arrays may coexist. Stable occurrence keys distinguish paths. No separate group type, view flags, depth, role, renderer, or card-only result model. |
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

Resolve additional data in the ViewModel layer. Reuse `CatalogDirectory`
and its content reader; move entry reads from `CatalogSections.tsx` to
the catalog browse ViewModel.
Use scoped keyed projections for character descriptions, definition previews
and switchability. Deduplicate identical reads within the live scope, update
individual projections as they settle, and ignore late responses after
scope or revision replacement. Keep query changes from destroying pending
edits; do not create an unbounded global cache or a second API client.

### 5. B3 collection replacement and C producer map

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

**Composition.** The player World ViewModel supplies four independent
tab collections. The GM World ViewModel supplies one root containing
those four sources as groups. Share material and character producers,
not mutable state across hosts or access contexts. Pass the caller's
opening continuation to each producer: GM tab versus player linked detail.
The host binds a View; swapping it does not repartition collections.
No new tabbed collection type, group subclass or role-specific list API.

**Query flow.** Each standalone root owns its query. A parent applies
its committed query to its children through their existing search commands,
recursively, including collapsed groups. Each source applies the query
once, locally or through its existing read owner. Do not filter the
assembled tree a second time. Clearing propagates the empty query.
An independent tab never receives a sibling's query. A child used as a
root binds its own search directly. Preserve lazy reads without a query:
expose a bound load command in the unloaded state; expanding a tree group
or presenting a static group requests it. Never report no matches while
requested branches are unresolved. Keep readable siblings on failure.
Overlay matching paths on the tree's saved expansion during search;
restore the prior expansion on clear. Card headings stay static.

**CampaignNavigator boundary.** In B3 replace the GM World collection
body with `SearchableTree`. Bind in-scope character, catalog, rule and
journal branches to the same tree owner. In C1, C2, C5 and C7 move their
reads, filtering, availability and bound commands to the corresponding
shared producers. Keep only section composition, host navigation and
static links in the navigator for these paths. Do not reimplement
excluded branches. Preserve one search row per active collection.

`PlayerWorkspace.tsx` retains section mounting through the A2 binding.
Bind the tab and group structure supplied by the task ViewModel. Do not
decide collection boundaries in the binding or presentation JSX.
Each active list or tree binds one `CollectionViewModel`.
Keep existing navigation and filters outside that View. Changing a producer
must not introduce a branch that renders another list implementation.

| MVVM step and original path at `f126642` | Producer and commands in C | Required View replacement in B3 |
|---|---|---|
| C7 `Characters.tsx:150–261` — ordinary directory | `useCharacterDirectoryViewModel` projects the existing directory, name query, permitted actions and existing groups by importance or access. | Replace ordinary search and card loops with the Rules `SearchableCardList`. Leave compact navigation and configured live cards with their current owners. |
| C1 `PlayerReference.tsx:40–64` — rules | `usePlayerReferenceViewModel` shares the World material projection and binds the rule target. | First consumer. Remove the original search, state and list body. Keep section navigation outside. |
| C1 `World.tsx:281` — standalone material list | `WorldMaterialViewModel.ts` keeps draft and applied queries. Enter and Search apply the trimmed draft, clearing resets both. Bind existing routes, active target, edit and create intents. | Use the same searchable list for browsing. Keep compact navigation and link semantics. |
| C1 `PlayerDiary.tsx:40–111` — lore, locations, organizations | `usePlayerWorldCollectionViewModel` binds active material source, query and linked intents. Capture any material seed in the command. | Keep tabs. Remove local material cards and list assembly. |
| C1 `PlayerDiary.tsx:24–39,73–111` — characters | Same producer over `CharacterDirectory`; resolve eligibility, sheet description, busy/error, importance tag and inspect intent. | Remove per-card reads and local list loop. No character-versus-material rendering branch. |
| C2 `PlayerReference.tsx:65–74`, `CatalogBrowser.tsx:38–181`, `CatalogSections.tsx:42–163` — definitions | `useCatalogBrowserViewModel` over `buildCatalogBrowseModel` and `CatalogDirectory`. Prepare static sections, tags, partial failures and retry commands. | Both tabs use the same View as Rules. Retire the `presentationOnly` fork. Preserve real entry disclosure and management outside Reference. |
| C5 `Journal.tsx:125–202` — active and inspected journal | `useJournalCollectionViewModel` supplies grouped title matches, summaries, recovery and record commands. | Use the Rules composition with three static groups, one eligible Create tool and no filters. Preserve inspected identity and calendar return. |
| C7 `PlayerCharacterCatalog.tsx:21–66` — inventory and skills | `usePlayableCharacter` supplies the active owner. Bind `useCharacterCatalogCollectionViewModel` over `CharacterCatalogProvider`. Keep name filtering, sort, effective tags, Add and owned record identity. | Delete `EntryCard`, count-gated toolbar and local list states. Bind quantity to `value`, activation to `summary.tools`. |
| C7 `CharacterSheet.tsx:1291` — GM inventory and skills | Same producer with the open sheet scope, access checks and permission recovery. Never resolve player selection. | Replace only the dedicated tab panel binding. No role branch or table here. Preserve configured rendering elsewhere. |
| C7 `CharacterCatalogAddDialog.tsx:491–512` — character addition | Bind the catalog producer and the selected definition's Add command, not the bestiary picker. | Reuse the grouped searchable list. B4 binds the definition preview and Create document. |

Use one shared material projection for rules and World, one grouped
catalog projection for both definition kinds and one owned-entry projection
for both character sections. Keep presentation-only inputs separate from
source records used internally by other consumers of those projections.
Hooks with alternative sources must have stable call order and enable only
the relevant reads. Preserve existing per-tab query lifetime and scoped
permission recovery. Do not use a new key to remount the whole Page on
every query, result or keystroke.

### 6. Inline actions and domain participation

**Quantity.** Extract the current transaction state from
`CharacterCatalogQuantity.tsx` into `CharacterQuantityViewModel.ts`. Reuse
`characterCatalogModel.ts` for parsing, validation and exact numeric rules;
retain decimal arithmetic, metadata revision, captured baseline, registration
with dirty/bestiary guards and the correct character versus creature write.
Project a fixed value as `display` and an adjustable one as `stepper`.
The numeric View forwards focus, draft input, Enter, Escape, blur and step
intent. Leaving the whole control commits a valid changed draft under the
existing policy; moving between its own controls must not double-submit.
The ViewModel alone computes limits and next values. Recheck permission,
busy state and target immediately before writing. Publish confirmed results
through the current catalog owner. Retain a correctable draft and report
non-confirmation without replay or silent revision substitution.

**Activation.** Extract capability loading and mutation from
`CharacterSkillActivation.tsx` into `SkillActivationViewModel.ts`. Do not
read a hidden player definition or a preview's activation capability.
Do not expose an action for a non-switchable definition. Pending or failed
reads cannot yield a writable toggle. Bind a confirmed active state to a
toggle with the current access and busy constraints. Use `runWrite`,
`setSkillActive`, the owned record ID and local content revision. Validate
the response target, update through `upsert` and notify the sheet via the
existing callback only after confirmation.

**Shared state, not widgets.** `CharacterCatalogContext.tsx` retains the
scoped source and write guard. One keyed interaction owner per live catalog
scope supplies the projections to the collection and `CharacterCatalogPanel`.
Preserve sheet wrappers, disabled/preview states and existing dirty-row
retention. Keep `CharacterCatalogPanel.tsx:78–114` as a live
consumer of the extracted transaction logic where the configured renderer
still uses it. Do not rebuild its layout or migrate the renderer. Inactive rows
cannot silently cancel pending operations. Never install hooks in a card
loop or use DOM mounting as authorization to read a source.

### 7. Detail, creation and editing contracts

**C7 direct addition (specification B8).** Keep `CharacterCatalogAddDialog`
as the modal host adapter. Extract `useCharacterCatalogAddViewModel` for
the captured character, kind, access, request identity, submission and
recovery. Reuse the C2 browse and definition producers. One modal hosts
the following Page transitions; no specialized add View or nested draft
document is needed.

```text
SearchableCardList
├─ SearchToolbar → Create → DocumentView (definition draft: Create and add, Cancel)
└─ CardList → Card
   ├─ primary action → DocumentView (read-only preview: Add, Back)
   └─ Add → same command as preview Add
```

Back restores query, group position and focus. Both Add tools bind the
same definition ID to `addCharacterEntry`. Create and add binds the
permitted definition fields to `createOwnCharacterEntry` in one request,
never `createCatalogEntry` followed by Add. Keep publication permissions.
`CharacterCatalogDefinitionInput` lacks `skillActivation`; do not expose
the configuration tool or discard user input silently.

Use quantity `1` for items, `null` for skills and occurrence `attributes: []`
for both paths. Preserve base characteristics in `definition.attributes`
on creation. Remove character-only quantity and personal attribute drafts,
validation and post-selection setup from this workflow, not from subsequent
editing. Guard both entry points with the same busy state and permission
checks. Preserve uncertain-write recovery without replay. On confirmation
use the existing `upsert`, `onAdded` and close sequence once.

**C7 owned detail.** Extract `useCharacterCatalogEntryViewModel` from
`CharacterCatalogEntryDialog.tsx:53–879`. Keep its scoped reads, draft
baselines, validation, write guards, partial recovery and confirmed removal.
Both roles bind this producer to the same B4 `DocumentPage` as C2. The
dialog remains a GM host adapter, not an alternative occurrence View.

```text
Inventory / Skills → openOccurrence(characterId, kind, recordId)
  → useCharacterCatalogEntryViewModel → DocumentPage
      → Open definition(kind, definitionId)
          → useCatalogDefinitionViewModel → DocumentPage
```

For the player, retain the transient owned-entry target in the linked detail
stack in `WorkspaceDisplay.tsx` (admission, identity, body resolution and
return). Keep its desktop panel and mobile modal. Do not overload
`catalog-entry`, publish a new resource link or persist an owned entry as
a workspace tab. For the GM use the existing sheet modal and nested
definition dialog. Bind each host to the captured campaign, character,
kind and record ID. Reject a stale target after scope or access changes.

| Document input | Occurrence producer |
|---|---|
| `summary` | Definition name and description remain read-only in both modes. Use the card's effective-tag projection. Bind Open definition to definition read access independently of definition edit permission. Bind Edit and confirmed Delete to occurrence rights. In edit mode supply Save and Cancel. |
| Service group | Project applicable quantity or confirmed activation state. Preserve the existing write boundaries: displaying activity does not add a second activation write to Save. |
| Named group | Project effective values including overrides; enable changes only where local editing is allowed. Omit body and nested documents. |

Open definition as a separate task, not a document child field. On return
refresh affected projections after a confirmed change without losing local
overrides. Restore the same occurrence, query, scroll and focus. Confirmed
occurrence deletion returns to the list and removes only the matching record.
Neither opening the card nor using its tools may trigger the other action.

**C1 materials and rules.** In `WorldMaterialViewModel.ts` implement
`useMaterialCollectionViewModel` once for lore, locations, organizations
and rules. Bind the source, labels, query policy and navigation commands
from section 5. World and Reference retain their tab state and delegate
the active material branch to this producer. Do not create per-kind Views.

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

`DocumentModel` contains `summary: ObjectSummaryModel`, ordered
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

`useMaterialDocumentViewModel` owns one draft session and the root
Edit, Save and Cancel commands. Creation uses the existing `createMaterial`
and publication sequence; do not invent a secret field in the create request.
For an existing material, fetch protected content only when permitted.
Project it as a keyed child with the prepared heading and body, no tools.
Never equate a failed or pending read with an empty draft. On access loss
remove the child and prevent further protected writes.

Save validates the draft and submits changed scopes in order: metadata
(`updateMaterial`, including description), public body (`updateMaterialBody`),
then private body (`updateMaterialSecrets`). The only exception is publishing
a previously unpublished material while also changing its public body: save
the public body first, publish through the metadata update only after that
write is confirmed, then save any private body change. This prevents
publication of the previous body if the new body cannot be saved. Compare
to the respective baseline, not truthiness. A cleared string is sent as `""`; never call
`deleteMaterialSecrets` or any field DELETE. Use each scope's own revision.
Advance each confirmed baseline immediately. Stop on failure, retain
unconfirmed edits and report which changes remain. Cancel discards only
unconfirmed edits. Do not replay confirmed writes or offer child Save.

**C2 definition composition.** Bind `useCatalogDefinitionViewModel` to
`DocumentPage` for either opened kind and `DocumentView` for embedded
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

**B7 activation configuration, C2 producer.** Move both the checkbox and modifier editor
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

`useSkillActivationSettingsViewModel` takes a copy of the current draft
settings and owns template/formula reads, keyed row changes, validation
and prepared choices. Reuse `SkillActivationEditor` for the modifier group
and `FormulaParameterBindingControl` for bindings. Turning switchability
off clears modifiers in the child draft only. Invalid Apply keeps the child
open. Valid Apply returns the typed settings once to the matching live
parent draft. Cancel or dismissal discards the copy. Restore focus to the
tool. Reopening copies the latest parent draft, not the server snapshot.
Only parent Save persists settings; parent Cancel discards applied edits.
Do not call the live activation command or save on child dismissal.

**Example: create a skill.** The tree supplies the creation intent, the
definition ViewModel initializes the draft and reads the permitted schema.
The author enters “Tracking”, edits description and characteristics and,
where applicable, configures switchability. No quantity fields are supplied.
Save validates the whole draft and uses `createCatalogEntry` with the
captured request identity. Publish the confirmed snapshot to the directory
and return the saved target once. Do not add it to a character. For an
item the producer supplies quantity settings instead of modifier editing;
the basics, characteristics, toolbar, save orchestration and hosts are the
same. Own-definition editing reuses fields but retains its own write target.

For existing definitions keep the sequence in `CatalogDefinitionEditor`
at lines 403–486: save changed metadata before changed content, preserve
the existing intermediate reads and separate revision guards. Record each
confirmation immediately. If content fails, keep the confirmed name and
the unsaved content, not a second metadata write. For an uncertain create
retain the original request and explicit recovery path. Never silently
substitute a revision, replay an operation or close on unconfirmed success.

### 8. Specialized task boundaries

The same rules apply outside collections. Complete these boundaries without
replacing specialized layouts. The following ownership decisions supplement
the C1–C8 table; they are not new generic Page types.

| Existing consumers | Required projection and owner | Preserve |
|---|---|---|
| `CatalogDefinitionEditor`, `CatalogDefinitionFields`, `OwnCatalogDefinitionFields`, `CatalogDefinitionReadView`, `CatalogEntryDetails` | `useCatalogDefinitionViewModel` prepares `DocumentModel` and binds the configuration tool. Reuse `DocumentView` and its parts; no `draft.kind`, `entryKind`, raw `setDraft` or assembly of partial DTOs in JSX. | Own-definition rights, metadata/content write boundaries. |
| `SkillActivationEditor`, `CharacterCatalogQuantity`, `CatalogBrowser` | Separate activation **configuration** from live activation. Prepare allowed field state, group labels and commands in their respective parent ViewModels. | No kind checks to hide a control, synthesize labels, clear modifiers or choose payloads inside a control. |
| `CatalogAttributeReadout`, `CatalogEntryTable`, `CharacterCatalogAttributes`, `CatalogDefinitionFields` | Use one named-value projection for in-scope catalog consumers. Domain adapters resolve definitions, occurrence overrides and service-only visibility. | Comparable columns, field precision, unavailable values, multiple occurrences and original write scope. No generic form renderer. |
| `WorldManagement`, `Journal` | Reuse B1 `FormattedText` for each formatted field, including the nested document body. Task ViewModels select mode and own changes. | Existing placement, content format, private access and task-specific commit boundaries. |
| `CatalogAttributesDialog`, `CatalogConditionEditor` | Bind common tool presets, `NamedParameters` option records and `TypedValueChoiceDialog` to prepared commands and keyed changes; keep definition editing separate from choosing values. | Existing table arrangements, order, validation, predicate typing and child Apply. |
| `Calendar`, `JournalCalendar` | Keep specialized task ViewModels. Supply prepared dated entries, editable states and target-bound commands. | Existing grid and navigation. |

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
  Neither `Item | Skill` nor equivalent flags, `entry.definition`, raw
  revisions, transport error codes or API hooks reach a presentation View.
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
authority checks, API contracts, revisions, stored identities and the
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

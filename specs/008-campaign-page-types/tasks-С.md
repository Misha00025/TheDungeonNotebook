# Phase C tasks: Campaign domain ViewModels

**Inputs:** [Phase C delivery order](plan.md#c-migrate-domain-orchestration-to-mvvm),
[binding and component contracts](plan.md#binding-and-component-contracts),
[specification](spec.md), [Phase B corrections](tasks-B.md#phase-b-corrections-before-domain-migration),
and [deferred work from the Phase B review](review-B.md#reconciliation-and-deferred-work).

## Scope and completion rules

Deliver C1 → C2 → C3 → C5 → C6 → C7 → C8 in Campaign Web. Each iteration
leaves its reachable workflows usable. C4 is excluded; do not repeat A or B
or perform D. Keep formula and template internals, legacy import, bestiary,
the character sheet renderer and design tools, campaign administration and
other remotes out of scope. The shared condition binding in the designer
and the shared owned-interaction binding in configured cards are the
specific exceptions described below. Keep API, access rules, stored keys and
business outcomes unchanged.

- Use the existing Page binding and hosts. A binding supplies scoped
  dependencies and typed continuations. A ViewModel prepares read-only state
  and typed commands; a View renders those inputs and forwards user intent.
  Keep DTOs, revisions, permission decisions, fetch effects, and write
  sequences out of the View. Keep focus and scrolling with their current
  presentation owner. Reuse existing Models, providers and B Views.
- For grouped and standalone scopes (B-R03), bind the source producer
  directly. A grouped source uses its parent's committed query, even when
  collapsed. A source opened alone uses only its own query and authorized
  records. Clear the parent query without leaving hidden filters. Remove
  unused `collectionRoot` / `worldCollectionRoot` page props after checking
  their callers. Do not introduce routes to demonstrate reuse.
- Retain scoped request and draft identity, distinguish denied, pending,
  failed and successfully empty results, and preserve readable siblings and
  scoped retry commands. Only the matching live caller consumes a typed
  result; Cancel never emits success. Retain confirmed writes and pending
  input on partial failure. Do not add automatic write retries, silent
  revision changes, a second store, alternative Views or generic renderers.
- Source paths below are relative to `apps/web/apps/campaign/src/workspace`
  unless stated otherwise. Trace each affected action through the live
  binding to Model or navigation and back after implementation. Remove only
  the old orchestration whose last consumer has moved.
- Review shared behavior by action, not by imports: for the same action
  under equivalent conditions, trace each live consumer to one owner and
  confirm the same outcome, including failure, recovery and return. A pair
  of hooks with separate live drafts or two render paths hidden behind a
  common interface does not pass. Fix unexplained divergence at the shared
  owner before completing the iteration. Preserve only differences required
  by scope, rights, commit boundary or host. If an existing contract cannot
  express a required behavior, identify the gap and stop for a decision
  rather than adding a local slot, adapter that duplicates the behavior,
  or parallel state.

The Phase B review leaves B-R03 producer composition to C1, C2, C5 and C7;
B-R08 to C3; B-R07 to C7; and document field migration to C2 and C7. These
are completion criteria for those iterations, not a follow-up cleanup phase.

## C1 — World materials and rules

**Outcome:** A player can find and open permitted materials; a GM can find,
create, edit and delete materials from the existing entries and hosts.

- [ ] **C1.1 — Material collections.** Move `World.tsx:35`'s scoped list
  reader and collection derivation into `WorldMaterialViewModel.ts`. Use one
  `useMaterialCollectionViewModel` for `World.tsx:245`, `PlayerReference.tsx:28`,
  `PlayerDiary.tsx:58`, and the World material and rules branches in
  `CampaignNavigator.tsx` (World group at `:894`). Reuse `worldMaterialEntry`
  for shared summary fields. Supply labels, scoped identity, effective query
  policy, lazy loading, safe feedback and bound commands as producer inputs
  or outputs. Keep explicit Apply/Enter and clear for standalone World, the
  existing player live queries, and GM committed tree search. Keep native
  compatibility links, selected target and create-return query. GM admission
  and actions remain distinct from player published-only results and linked
  openings with their material seed. Bind existing `SearchableCardList` and
  `SearchableTree`; do not change navigation composition.
- [ ] **C1.2 — World character branch.** Share the scoped `CharacterDirectory`
  projection between `PlayerDiary.tsx:63` and `CampaignNavigator.tsx:966`.
  Reuse `CharacterCollection.ts` for prepared character summaries,
  name matching and authorized description reads where enabled. Keep
  character inspection separate from active-character selection and retain
  GM lazy admission, permission recovery, and the calendar navigation link.
  Keep tab query lifetimes. An independent Locations root must not edit the
  World query; grouped search and clear must include all four World sources.
- [ ] **C1.3 — Material document.** Move create and detail orchestration from
  `WorldManagement.tsx:48,341` into `useMaterialDocumentViewModel`, with
  distinct create and existing-record inputs. Bind `DocumentPage` in the
  route and `WorkspacePage.tsx:154`, including the linked player host.
  Preserve confirmed titles, edit intent, create continuation, permissions,
  whole-material deletion and one parent draft session. Keep authorized
  private text as an embedded `DocumentView` with no independent Save.
  Submit changed metadata → public text → private text with separate
  baselines and revisions; when publishing a previously private material
  with changed public text, confirm the new text before publishing. Clearing
  text sends `""`, not DELETE. Stop on failure, keep confirmed baselines and
  unsaved fields, and drop private data and write eligibility on access loss.
  Keep validation focus in the binding and the existing verification and
  guarded-exit paths; no replay of confirmed writes.

## C2 — Item and skill definitions

**Outcome:** Users can browse, inspect and, when permitted, author item and
skill definitions in their existing hosts.

- [ ] Bind `CatalogBrowser.tsx:53`, `CatalogSections`, Reference and the GM
  tree to `useCatalogBrowserViewModel` over `CatalogDirectory` and
  `buildCatalogBrowseModel`. Prepare grouped entries and reuse scoped content
  reads across occurrences. Preserve branch keys, order, unknown membership
  and independent read retries. Reference uses `SearchableCardList`; real
  disclosure and typed selection elsewhere (including the existing bestiary
  picker) retain their behavior. The C7 Add task reuses this producer.
- [ ] Move `CatalogDefinitionEditor.tsx:96` and its dialog's reads, validation,
  drafts and writes into one `useCatalogDefinitionViewModel`. Bind
  `DocumentPage` for opened definitions and `DocumentView` for previews.
  Share named-value projection with the in-scope readout and comparison
  consumers; keep owner-specific settings and writes distinct. Confirm
  metadata before content, advance each confirmed baseline immediately and
  retain unconfirmed content or create recovery without replay.
- [ ] Move editable characteristics from
  `CatalogDefinitionEditor.tsx:828–842,888` (`fields.after`) into the
  existing named parameter model. Use the same parameter composition in
  read and edit; retain typed choices, field validation and the draft
  write boundary. Keep notifications, confirmations, child tasks and focus
  handling outside the model. Remove this caller's field insertion; C7
  removes the shared insertion point after migrating its last caller.
- [ ] Give `SkillActivationPage.tsx:32` a
  `useSkillActivationSettingsViewModel` for the child copy and prepared
  modifier inputs. Reuse the formula binding control. Apply a valid result
  once to the live parent draft; Cancel discards the copy; only the parent
  Save persists it. Do not conflate configuration with live activation.

## C3 — Catalog schemas, groups and conditions

**Outcome:** An authorized author can edit schema options, move groups and
apply typed predicates without writing from a child editor.

- [ ] Move `CatalogAttributesDialog` and `CatalogGroupsDialog` orchestration
  into separate schema and group ViewModels over the existing Model. Bind
  `NamedParameters` and `HierarchicalParameters`; retain stable keys,
  pending removals, undo, limits on deleting groups with children, and
  reparenting without sibling sorting. Keep existing `entryIds` untouched
  and new groups empty. Preserve `planGroupSaveStage`, revision progression,
  partial-write recovery and the respective parent-only Save.
- [ ] Resolve B-R08 at `CatalogConditionEditor.tsx:49,334`. Return typed
  keyed nodes, fields, moves, validation and choice state with commands,
  not `model.view` or `model.choiceDialog`. Bind the hierarchy and typed
  choice once for `CatalogGroupConditionDialog` and `PresentationCatalog.tsx:184`.
  Preserve typed and stale expression values, live-key and tree validity
  checks, and intact branch moves. Group Apply targets the original group
  draft; the designer forwards draft and validity to its existing parent.

## C5 — Journal

**Outcome:** Users can search, inspect and manage the journal of the correct
character and return to the original list or calendar.

- [ ] Move `Journal.tsx:156` and the GM navigator journal branch to
  `useJournalCollectionViewModel`. Use one title query and preserve source
  order within the quest, promise and closed groups. Closed wins over kind
  or status. Keep one eligible Create command, prepared participant
  summaries and status/deadline tags without per-card reads. Preserve
  inspected versus active-character identity and scoped access recovery.
- [ ] Move `Journal.tsx:325,434,1025` record orchestration into
  `useJournalRecordViewModel`. Bind existing opened and inline document
  hosts, prepared participant sides, status choices and deadline fields.
  Keep revision and partial recovery rules. Reuse `JournalStatuses` as the
  separate status directory draft/write owner and `CalendarDatePicker` for
  exact deadlines. A child applies only to the matching pending field;
  cancelling changes neither participant side nor the deadline. Keep
  text-only deadlines and records without a configured calendar usable.

## C6 — Calendar

**Outcome:** Users can navigate the calendar and open the correct deadline;
authorized GMs can update time and calendar rules from the existing controls.

- [ ] Move `Calendar.tsx:106` month, date and time orchestration into
  `useCalendarViewModel`. Keep confirmed date separate from viewed month.
  Prepare labels, headings, padding, keyed days and navigation commands for
  the existing grid. Only explicit time commands write; keep signed shift,
  exact date, revision checks and recovery.
- [ ] Move `Calendar.tsx:737` rule draft work to
  `useCalendarSettingsViewModel`. Keep keyed weekday/month lists and their
  separate reorder targets, rule-dependent validation, anchor and creation
  date, delete confirmation and deadline blockers. Only the root task saves.
- [ ] Bind `JournalCalendar.tsx:33` to the same month context and its own
  character-scoped deadline producer. Project events by day only for the
  live character, visible month and matching revision. A deadline read
  failure does not hide a usable grid. Opening and returning from a record
  retains the month and does not change the active character.

## C7 — Character directory and owned catalog

**Outcome:** Users can find permitted characters and manage inventory and
skills on the intended owner through the existing GM and player tasks.

- [ ] Bind `Characters.tsx:111` to `useCharacterDirectoryViewModel` over the
  existing directory and C1 character projection. Keep grouped/standalone
  queries, confirmed membership, description eligibility, and each
  permission retry. Do not migrate configured cards or character editors.
- [ ] Resolve B-R07. Give `CharacterCatalogContext` one keyed interaction
  owner per live catalog scope and record. Consolidate the existing quantity
  and activation ViewModels; replace `OwnedCharacterCatalogCollection.tsx:58,312`
  headless entry relays and serialized state. Consume that owner from the
  player and dedicated GM lists and `CharacterCatalogPanel`. Keep configured
  and bestiary presentation and bestiary writes unchanged. Do not key by
  definition or remount state on filtering. Preserve exact quantity rules,
  operation revisions, dirty drafts, guarded skill activation, busy state
  and confirmed updates to the existing catalog source.
- [ ] Bind `CharacterCatalogEntryDialog` and the linked player detail to
  `useCharacterCatalogEntryViewModel` and the same `DocumentPage`. Capture
  owner, kind and record; definition read is independent of occurrence edit.
  Keep scoped reads, local overrides, removal and partial save recovery.
  Opening the definition reuses C2 and returns to the same occurrence.
  Restore list query, scroll and focus on return without persisting an owned
  target as a tab or publishing a new link.
- [ ] Move quantity and editable characteristics out of
  `CharacterCatalogEntryDialog.tsx:974–1002,1094` (`fields.after`) into
  the existing service and named parameter models. Preserve local-only
  edits, locked occurrences, unit and validation rules, and the original
  write boundaries. Keep notifications, confirmations, child tasks and
  focus handling outside the model; leave bestiary fields untouched.
  Remove `DocumentPage.fields.after` and its render branch when the
  last caller has moved; retain the field region's ref and styling.
- [ ] Move `CharacterDirectCatalogAdd.tsx:50` orchestration to
  `useCharacterCatalogAddViewModel`; leave `CharacterCatalogAddDialog` as
  host and keep its bestiary path separate. Reuse C2 browse/definition state
  with the existing list, preview and create document. Card Add and preview
  Add bind the same write; Create and add uses `createOwnCharacterEntry`
  once. Keep item quantity `1`, skill quantity `null` and occurrence
  `attributes: []`; keep definition attributes distinct. Do not expose
  unsupported skill configuration. Confirm before upsert, notifying and
  closing; keep uncertainty recovery and restore search/focus on Back.

## C8 — Campaign directory

**Outcome:** A user can filter all campaigns and enter the permitted
workspace from the directory or a recent shortcut.

- [ ] Move the existing local query/filter and entry preparation out of
  `Campaigns.tsx:156` into the directory ViewModel. Keep API order, the
  always-available search, inline creation and its URL intent, and existing
  permission wording. Share one permission-to-entry resolver with
  `../pages/Dashboard.tsx:12`: write → GM; otherwise read → player;
  pending/denied → no link. Keep `VisitHistory`, recent reads and Home's
  compact shortcut independent. No administration migration.

## Verification for each iteration

- [ ] After the production changes, run `npm run typecheck --workspace
  @tdn/campaign` from `apps/web` as the production gate, without tests.
  If a shared SDK boundary is affected, also run
  `npm run typecheck --workspaces --if-present`.
- [ ] No new unit tests: the Phase C changes do not add a domain capability
  (decision stops at question 2). Existing tests are behavioral references,
  not a default suite to run: `WorldMaterialSave.test.tsx:81` checks retained
  confirmed writes and retry of only the corrected secret;
  `Catalog.test.tsx:473,513` checks scoped read recovery and confirmed
  definition changes; `CatalogEditors.test.tsx:175` checks branch Apply to
  the original draft; `PlayerCharacterCatalog.test.tsx:121,148` checks the
  selected owner and direct addition; `Campaigns.test.tsx:36` checks
  pending/denied entry. If an existing scenario genuinely needs an update,
  handle only that scenario separately after a passing production gate.
  Do not weaken existing assertions to accommodate the refactor.
- [ ] Finish with `npm run build:campaign` from `apps/web` and the affected
  consumer builds if the SDK changed. Record actual commands and results.
  Phase D, browser acceptance and live cross-service checks are not part of
  this task list.

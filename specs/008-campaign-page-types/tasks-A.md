# Phase A tasks: Campaign Page lifecycle

**Status:** Implemented; type checking and the Campaign build passed.
**Inputs:** [Phase A and binding
contracts](plan.md#a-page-lifecycle-not-domain-migration), [specification](spec.md),
and [source inventory](inventory.md).

Implement A1 → A2 → A3 → A4 in order. Complete and compile each numbered
iteration before the next. Use the existing Campaign remote, bodies, data
owners, access checks, navigation, layout storage and SDK controls. Do not
restore the rolled-back implementation or start B, C or D. Do not redesign
screens, migrate domain orchestration, turn inline controls into Pages, or
change backend, API, saved layout format or legacy import internals.
Create one commit after the complete Phase A implementation and its final
verification, not after individual iterations.

## A1 — Workspace destinations

- [ ] Introduce the Campaign-local `CampaignPage.ts` and `CampaignPageBinding.tsx`
  with a live GM `material` request as the first consumer. Make the contract
  generic over each task's read-only `state`, bound `commands` and optional
  typed result: a result-producing opening requires its continuation; a
  resultless opening has no result channel. Keep `descriptor {key, title}`,
  the opaque opening `instance`, `requestExit(reason)` (`stayed` or `left`),
  and the task body distinct. Only the composer binds the body; it does not
  invent chrome or acquire routing, dirty state or write authority.
- [ ] Wire `CampaignNavigator` and `ResourceLinkHandoff` through the existing
  `WorkspaceDisplay` GM open path. Derive the logical descriptor from
  `WorkspacePageRequest` and current resolved title, not from placement.
  Keep the live instance with the existing host: issue it for each fresh or
  restored opening, preserve it across focus, dock placement, title and
  edit-intent updates, and invalidate it on close or scope replacement.
  Do not persist the token or add a second tab registry. Keep the existing
  `WorkTabs`, `WorkspaceShowContext` and `WorkspaceLayoutStorage` contracts.
- [ ] Bind all [21 request cases](inventory.md#destination-register) once
  in `WorkspacePage`. Keep the dispatcher, existing bodies, permission
  checks, scoped providers, accessible names and mode-specific host chrome.
  Keep the `journal-statuses` fallback without introducing a tab launcher.
  Material, view and journal creation report their existing confirmed
  payloads through typed continuations; preserve the existing notification
  and open-before-close order. Route body Back and Cancel through the
  existing guarded host exit with an explicit outcome, not a success
  result. Tie results and pending close callbacks to the live opening,
  not just the request key; consume a completion before invoking its
  continuation and ignore stale or repeated deliveries.
- [ ] Reconcile the register against the dispatcher and its three live
  mounts in `WorkspaceDisplay`. Review fresh open, focus of the same
  material from either GM entry, restore under the same saved key, title
  and edit-intent updates, and confirmed creation versus cancellation.

## A2 — Direct routes, player sections and linked work

- [ ] Bind `Home` → `Dashboard` and `App` → `Campaigns` at their route
  boundaries without requiring a campaign provider. Keep accepted-location
  history, recent campaign links and visit history, mode entry, redirects,
  the directory query handoff and its inline create task.
- [ ] Bind the five direct `PlayerWorkspace` sections (Reference, World,
  Inventory, Skills, Journal) through the same composer. Reuse the A1
  binding for Characters and Calendar through `WorkspacePlayerSurface`;
  do not bind them twice. Preserve Shell's section selection and persistence.
  Leave the GM tree as navigation. Opening a linked character must not
  update the active selection.
- [ ] Bind each linked stack item once at `WorkspaceDisplay`, keeping the
  stack and its background tasks mounted. Move only host presentation
  between desktop panel and mobile fullscreen; retain the same React task
  mount, scroll and live instance on resize, not just the same key on two
  independently mounted branches. Keep `PlayerMaterialDetailFrame`'s
  material-specific title and tools. Use the SDK portal for mobile chrome;
  keep the task subtree above the width switch and, if its DOM needs to
  move, use a stable Campaign-owned portal target attached via host refs
  in the desktop and SDK modal bodies. Do not depend on SDK internals.
- [ ] Give supported Back and close paths one instance-bound exit for the
  active detail. Keep the busy blocker, journal record-to-list versus
  stack-pop/calendar return and return focus. Restore the opening control
  or a surviving control in the same surface when it disappears. Preserve
  section, selected character, query, date, and scroll when returning.

## A3 — Modal tasks and typed child results

- [ ] Add `CampaignModalTaskBinding` for the child task lifecycle and
  `CampaignModalPage` to compose it with SDK `ModalPortal`. Preserve portal
  title, placement, footer, busy/dismiss policy and opener focus. Use its
  chrome only, without rebinding the two linked mobile host sites from A2.
  Create one identity per opening; invalidate on replacement or unmount.
  At the launching boundary capture the live caller, stable target (row,
  node, occurrence or other existing key) and outstanding operation.
  Before delivering a typed result, verify they still match and consume
  the operation once. Do not couple `reportResult` to dismissal or allow
  the host to save, refresh, or patch a draft. Forward explicit exit
  commands to the existing guard and close operation.
- [ ] Migrate the modal register's catalog tasks: `CatalogDefinitionDialog`,
  both `CatalogAttributesDialog` sites, `CatalogAttributeValuesEditor`,
  `CatalogGroupsDialog`, `CatalogGroupMembersDialog`, `CatalogGroupMoveDialog`,
  `CatalogGroupConditionDialog`, and `CatalogConditionEditor`. Keep definition
  behavior across hosts, parent schema/group saves, native typed values,
  and exact draft targets. Cancel changes nothing; Apply does not save
  the parent. Do not remove the membership or move tasks in this phase.
- [ ] Migrate `Members`, `Formulas`, all four `TemplateFieldDialogs` sites,
  `CreateCharacter`, `CharacterSheet`, `CreateBestiaryCreature`, both
  `BestiaryCreatureSheet` sites, `BestiaryGroups`, `CharacterCatalogAddDialog`,
  `CharacterCatalogEntryDialog`, and `CharacterCatalogAttributes`. Keep
  grant, character, creature, occurrence and definition results distinct;
  do not change formula, template, sheet or bestiary internals.
- [ ] Migrate `Calendar`, `Journal`, `JournalStatuses`, `Views`,
  `PresentationEditor`, `HeroImportWizard`, `LegacyTemplateFieldImportWizard`,
  and `LegacyCatalogImportWizard`. Preserve date and participant rules,
  status and creation commitments, staged import recovery, and validation
  before applying the existing component settings draft on close. Do not
  treat component settings as publication or a confirmed server write.
- [ ] Reconcile [32 task sites and two chrome-only sites](inventory.md#modal-and-decision-register).
  Check one binding per task, same body across hosts where applicable,
  stale target and duplicate completion rejection, explicit Cancel, and
  preservation of busy and partial-write recovery behavior.

## A4 — Guarded exit and reconciliation

- [ ] Connect `useConfirmation` and the Campaign `ConfirmationDialog`
  boundary to one bound decision View backed by the SDK confirmation
  dialog. Preserve the hook's pending decision ownership and controlled
  callers' separate targets and busy checks. Consume a pending decision
  before forwarding acceptance; dismissal declines. The View never
  retries or writes. Reconcile all direct sites and hook consumers in the
  [decision register](inventory.md#modal-and-decision-register), including
  the material secret decision retained for this phase.
- [ ] Converge `DirtyProvider` route exit and `WorkspaceDisplay` single,
  linked and bulk close on one confirmation-backed exit procedure over
  their existing dirty scopes and close primitives. Preserve Hub
  navigation handoff, POP rollback and native `beforeunload`, plus the
  bulk snapshot and focus return. Capture the route transition or live
  Page instance(s) before requesting a decision, then recheck before
  action. A stale target, busy blocker or decline must not replace the
  current task or claim that it left. Guard the topmost affected scope
  once; preserve apply-on-valid-close rather than routing it through
  ordinary cancellation. Check each supported Back, close, Cancel, Escape
  and backdrop path.
- [ ] Trace the registered and direct destinations, nested tasks, controlled
  decisions and compatibility paths against current source. Confirm there
  is no extra destination, competing host state, duplicated Page binding,
  write on cancellation, or new API/storage contract. This is Phase A
  reconciliation, not the broader Phase D acceptance.

## Technical verification

- After each complete A iteration, use `npm run typecheck --workspace
  @tdn/campaign` from `apps/web` as the production compile gate, without
  running tests. Use `npm run build:campaign` from `apps/web` for the
  relevant build, including the final Phase A build. Report actual commands
  and results, including any pre-existing diagnostics.
- No new unit tests: decision-tree question 2 stops the test phase. This
  change unifies the lifecycle of existing tasks; it adds no new domain
  capability. Existing navigation, draft, typed-choice and save expectations
  remain in force. Do not edit or run tests by default, add browser or
  integration checks, or claim runtime parity from the compile gate.

The production type check passed for A1–A4. The final `npm run build:campaign`
completed TypeScript compilation, the production bundle and its asset check.
Unit tests and browser acceptance were not run.

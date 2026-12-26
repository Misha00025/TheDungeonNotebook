# Phase A review: corrections before View extraction

**Reviewed:** `8cb62f8` against `703161e`, 2026-12-26. **Scope:** Campaign Web, A1–A4.
**Basis:** [Page protocol](plan.md#page-protocol), [specification](spec.md),
[Phase A tasks](tasks-A.md) and [inventory](inventory.md).

This is a correction plan, not a change to the specification. Source locations
refer to `apps/web/apps/campaign/src/workspace/` at the reviewed commit unless
otherwise stated. The findings come from source and test inspection. The
earlier build report in `tasks-A.md` does not verify these corrections.
The desktop layout and browser navigation risks have not been reproduced
in a running browser.

**Disposition:** retain the implementation and correct the following paths
before B. Keep the existing request vocabulary, host-owned tab and detail
identities, layout storage, typed continuations, SDK hosts and stable portal
targets. Preserve the distinction between reporting a result and closing.
Do not redesign task bodies, start domain MVVM or change Hub, SDK, API or
storage contracts to resolve these findings.

## R1. A4 — Keep pending navigation alive until the decision settles

**Problem.** `useConfirmation.tsx:55` returns a new `hasPending` function
on every render. `Workspace.tsx:235–296` uses it as a dependency of `request`,
which changes `hostGuard`. The registration effect then calls `callback(null)`
before registering again. In `apps/web/apps/hub/src/App.tsx:26–29,64–87`,
unregistration clears the pending POP token. Showing the confirmation itself
causes a render. Both acceptance and rollback can consequently lose the
transition they are supposed to complete.

- [ ] Make `hasPending` a stable callback reading `pendingRef.current`.
  Keep the registered guard stable across ordinary renders, including opening
  and closing a confirmation. Unregister only on actual teardown or a change
  of registration owner. Do not remove Hub's token checks.
- [ ] Keep `requestGuardedPageExit` as the shared decision procedure.
  `useConfirmation.tsx:39–41` currently drops a pending decision on unmount.
  Give a waiting exit an explicit invalidation path that settles it once
  as `stayed`, without calling a stale navigation, write or rollback callback.
  Normal decline still invokes the live caller's cancellation path.
- [ ] Preserve the existing transition token, origin check, local POP rollback,
  native `beforeunload`, and single, linked and bulk close snapshots. Recheck
  the current target and applicable busy blocker before leaving, including
  after confirmation. Never report `left` merely because a prompt was accepted.

**Done when:** with a dirty Campaign draft, browser Back followed by decline
restores the accepted address and draft once; acceptance reaches the requested
address once. A render during the prompt does not invalidate it. Replacing
the transition or closing its owner cannot apply the old decision to the new
target. A stale bulk snapshot closes no replacement tabs.

## R2. A3–A4 — Separate dismissal from permission to apply

**Problem.** `CampaignModalPage.tsx:45–72` uses the same predicate for exit
and result delivery. Several callers include editability or a matching data
snapshot in that predicate. A visible dialog can therefore refuse both Apply
and Cancel. In addition, `CharacterCatalogAttributes.tsx:213–232` introduced
a discard prompt for a choice that previously cancelled directly.

- [ ] Define **live opening** as the mounted instance still owned by the
  caller. Use this check for dismissal. Keep actual busy and existing exit
  guards. A stale callback must not dismiss a replacement opening.
- [ ] Define **applicable result** separately: live opening plus the current
  row, occurrence or node, compatible schema, permissions, valid input and
  outstanding operation. Check those conditions before consuming a result.
  Failing them must not trap the user in the current dialog.
- [ ] Correct `CharacterCatalogAttributes.tsx:201–270`,
  `CatalogAttributeValuesEditor.tsx:191–266` and
  `CatalogConditionEditor.tsx:330–408`. Apply the same distinction to the
  option editor in `CatalogAttributesDialog.tsx:449–516` and any other
  migrated caller that gates closing on result validity.
- [ ] Restore immediate explicit Cancel and supported host dismissal for the
  character multi-choice draft as in `703161e`. Discard only that child
  draft. Preserve the parent's existing dirty protection and any other
  task's established confirmation policy. Do not add a confirmation step
  to the existing test to accommodate the regression.

**Done when:** change a choice, cancel, then reopen immediately. The parent
has not changed and there is no extra prompt. A temporary disable preserves
the draft if the user waits. A removed row, changed schema or loss of write
access prevents Apply but not dismissal of the live child. A late Apply
cannot change another row.

## R3. A1–A4 — Make the composer bind the task and own shared lifecycle rules

**Problem.** `CampaignPageBinding.tsx:5–30` returns preassembled content or
calls a function with only `reportResult`. It does not bind the declared
state, commands or exit. `WorkspacePage.tsx:239–295`, `../App.tsx:16–30`,
`../Home.tsx:12–27` and `PlayerWorkspace.tsx:25–45` illustrate parallel
inputs or empty records. A modal's body can call a raw exit while its chrome
uses the guarded one. The completion refs are tied to the React mount, not
explicitly to `page.instance`.

### Single binding contract

| Owner | Required correction |
|---|---|
| Caller and host | Supply logical descriptor, opening instance, task inputs, commands, real exit primitive and any required typed continuation. Keep placement, focus origin and persistence with the existing host. |
| `CampaignPage.ts` | Give both page variants a body binding receiving descriptor, read-only state, commands and the bound `requestExit(reason)`. Only the result-producing variant receives `reportResult(value)` and requires a continuation. Do not introduce a domain union or layout schema. |
| `CampaignPageBinding.tsx` | Invoke the body with those inputs. Share the same guarded exit and result channel with host chrome and footer. Scope liveness and completion consumption to the supplied opening, not the logical key, object identity of the props or title. |
| Task adapter | Map the bound inputs to the existing component props. Keep domain target checks, validation, writes, recovery and interpretation of results here until C. Do not assemble a second body outside the composer. |

- [ ] Convert the three workspace creation paths and resultless dispatcher,
  direct routes, five direct player sections, linked tasks, modals and
  decisions to the same binding. Pass actual task inputs through it, not
  both through a closure and unused `state`/`commands` records. A genuinely
  input-free route needs no invented state or Back button. For routes
  owned by the router, preserve `DirtyProvider` as the navigation authority.
  Do not treat constant `stayed` or unconditional `left` fallbacks as proof
  that a supported exit used the real host.
- [ ] Use the current host instance throughout one opening. Preserve it on
  tab focus, placement, title changes, edit intent and responsive changes.
  On replacement or unmount invalidate old callbacks and start fresh
  completion tracking for a new instance, even at the same logical key.
  Do not introduce a second registry or persist opening identities.
- [ ] Keep one completion check in the binding. For a one-shot task consume
  once per opening; for a multi-operation task consume once per confirmed
  operation. Recheck the latest live eligibility before consumption. Mark
  consumed before forwarding, but never consume a rejected result. Preserve
  partial confirmations, including multiple status updates or staged saves.
- [ ] Remove redundant opening UUIDs, mounted refs, generation counters,
  callback bridges and duplicate consumption checks **only where** the
  shared binding now provides the same guarantee. Inspect
  `CampaignModalPage.tsx`, `ConfirmationDialog.tsx:18–83`,
  `TemplateFieldDialogs.tsx`, `CatalogDefinitionDialog.tsx`,
  `CatalogAttributesDialog.tsx` and `CatalogGroupsDialog.tsx` first.
  Retain request IDs for API recovery, stable draft targets, domain revisions
  and independent async-operation guards. A request ID is not a Page instance.
- [ ] Keep `useConfirmation` responsible for pending decision ownership.
  The controlled dialog and hook must use the same bound decision body.
  Dismissal declines, acceptance invokes the originating command at most
  once. A disabled or stale acceptance cannot write. Preserve valid-on-close
  component settings in `PresentationEditor.tsx:329–347,491–501`: apply only
  to the original node; invalid settings stay open. Do not convert this
  established special case into a general save-on-dismiss rule.

**Done when:** tracing any supported body, footer or chrome command reaches
the same opening-bound exit or result path. All 21 request cases, direct
sections and modal sites retain their real task bodies. The old opening
cannot close, complete or suppress the first valid result of a reopened task.
Changing a displayed title alone never resets the draft or completion state.

## R4. A1/A3 — Bind saved-view creation exactly once

**Problem.** The GM path from `CampaignNavigator.tsx:929` binds `view-create`
in `WorkspacePage.tsx:260–273`. `Views.tsx:25–143` then mounts
`CampaignModalPage`, which binds the same creation again. One creation has
two instance lifetimes and two completion paths.

- [ ] Keep the existing workspace opening as the owner. Extract the existing
  creation body and reuse it under `CampaignModalChrome` on this already
  bound path. Do not mount another `CampaignModalTaskBinding` there.
  The independent route in `Views.tsx:208` still needs its own single binding.
  Share the body, creation operation and confirmed-result handling across
  both entry points. Do not change routing or the saved layout format.
- [ ] Preserve creation request identity and explicit uncertain-result
  recovery. On confirmation, clear the matching draft, update the directory
  once, open the created view with its selected surface, then close the
  originating workspace task. Cancel must neither publish a result nor open
  an editor. Keep the actual close result tied to the host.
- [ ] Trace other registered modal bodies reached from a bound Page. Use
  chrome only for another placement of the **same** task. Keep independent
  child tasks, such as selecting options for a schema row, separately bound.

**Done when:** one GM creation crosses one binding and one continuation.
Cancel, duplicate delivery, uncertain creation recovery and a subsequent
opening all target the correct instance. The standalone route still works.

## R5. A2 — Restore detail placement, scroll and return

**Desktop risk.** `WorkspaceDisplay.tsx:837–897` returns `pages` directly
for materials and catalog definitions. That skips the desktop `playerDetail`
and `playerDetailContent` owners of half-width placement and scrolling
(`WorkspaceDisplay.module.css:15–38,55–62`). `PlayerMaterialDetailFrame.module.css:35–37`
sets only minimum width on desktop content. The enclosing player main area
clips overflow. Preserving the React mount alone does not preserve layout.

- [ ] Restore the desktop panel boundary and one constrained scrolling
  content region for both material and definition details. Reuse the
  existing host styles. Keep the material-specific title, tools and close
  control once. Do not add another header, nested scroll area or Page.
- [ ] Preserve stable portal targets for body and actions through width
  changes. Keep the task subtree above the host switch. Consolidate the
  duplicated focus tracking in `WorkspaceDisplay.tsx:793–831` and
  `PlayerMaterialDetailFrame.tsx:29–76` with the existing Campaign portal
  helper. Scope tracking to the active host, not every mobile document
  focus event. Use host refs, not translated button labels, to identify
  Back/Close. Preserve scroll position and restore the invoker or a surviving
  control in the same surface.

**Calendar return gap.** `JournalCalendar.tsx:62–75` opens a player journal
record with `returnToCalendar`. `WorkspaceDisplay.tsx:409–414` accepts the
detail, but `PlayerWorkspace.tsx:64,104` omits `calendar` from the sections
allowed to mount it. This predates Phase A; it still prevents the required
A2 calendar-return scenario. Do not classify it as a new regression.

- [ ] Allow the calendar's linked record to reach the existing detail host.
  Preserve the mounted calendar and viewed month. Closing this record pops
  back to the calendar, not the journal list. Preserve the separate inspected
  character → journal list → record return path and active character.

**Done when:** long material and definition details retain the desktop
panel and reachable content. Switching widths does not remount the task,
lose the draft, duplicate controls or reset the user's place. Detail return
restores the correct caller for calendar, journal and nested inspection.
Record browser-dependent outcomes as unverified until actual acceptance.

## Completion and verification

Apply R1–R5 in order. Keep the R2 distinction intact through R3. Close the
review only after the following checks, without starting Phase B:

- [ ] Reconcile the destination, modal and decision registers against live
  call paths. Trace a result, rejection, cancellation and repeated opening
  through the relevant owner. Verify that only an independent task starts
  another binding. Record any remaining exceptions with source locations.
- [ ] Use `Workspace.test.tsx:68–106`, `CharacterCatalogAttributes.test.tsx:16–53`,
  `Views.test.tsx:26–41` and `Catalog.test.tsx:855,930` as existing behavior
  evidence for navigation, isolated choice drafts, request reuse and staged
  recovery. They do not prove Hub registration stability, single binding,
  responsive scroll or focus. Preserve their unchanged expectations.
- [ ] Follow the [Phase A verification rules](tasks-A.md#technical-verification).
  From `apps/web`, run `npm run typecheck --workspace @tdn/campaign` after
  each cohesive production correction, then `npm run build:campaign` for
  the final corrected scope. Record actual commands, working directory,
  outcomes and any checks not performed. Previous build results do not count.
- [ ] These corrections restore already specified behavior; they add no new
  domain capability. Do not add or run tests by default, weaken existing
  assertions or schedule browser/integration checks. Retain one user
  acceptance after the full agreed migration. Separate static evidence,
  build results and unverified runtime behavior in the handoff.

## Follow-up review — `d1a9118`, 2026-12-26

The correction removed the duplicate creation binding, separated choice
dismissal from Apply, and restored the desktop detail container and calendar
entry path. Keep those changes. The five remaining corrections below use
line numbers from `d1a9118`. This was a static review, not a runtime check.

### R6. Complete saved-view creation despite a pending busy-state render

`Views.tsx:68–70,102,139–143` checks `mutation.busy` before `completed.current`.
`hooks.ts:52–70` schedules the busy reset before resolving the mutation,
but React may not have committed that reset when `WorkspacePage.tsx:240–243`
opens the created view and requests exit. The result is already consumed;
the original modal can remain open with no second close attempt.

- [ ] Check the live opening and campaign first. For a confirmed completion,
  delegate to `hostExit` before the ordinary busy check. Keep busy protection
  for user dismissal and prevent resubmission after confirmation.

**Done when:** even if the last committed render is busy, confirmed creation
updates the directory once, opens the selected surface and closes the
originating task. A stale completion cannot close a replacement.

### R7. Restore focus only on an explicit return

`WorkspaceDisplay.tsx:219–230` falls back to the main surface even when
there is no pending restore request. Opening a detail or resolving its
title can therefore move focus away from the active control.

- [ ] Return immediately when `focusRestoreRef.current` is empty. Consume
  a real request once, restore scroll and focus the original control or a
  usable fallback in the same surface.

**Done when:** opening or updating a detail never triggers return focus.
Closing it restores focus even when the opener has disappeared.

### R8. Use the bound exit for every dismissal

`CreateCharacter.tsx:140–175`, `CreateBestiaryCreature.tsx:61–68`,
`Members.tsx:241–256` and `Formulas.tsx:118` take `requestExit` from
`commands`. Their Cancel buttons bypass the opening check used by the
modal chrome.

- [ ] Remove the duplicate exit from task commands. Bind Cancel and Back
  to the top-level `requestExit` supplied by `bindBody` or the bound footer.
  Keep the local exit implementation on the Page itself. Check all migrated
  callers for the same bypass.

**Done when:** body, footer, Escape and chrome use the same opening guard
and preserve their exit reasons. A stale callback cannot close a new task.

### R9. Settle every pending exit when its owner disappears

`useConfirmation.tsx` invalidates pending decisions on teardown. Local
promises that handle only acceptance and decline can remain pending.
Examples include `Views.tsx:77–92`, `CreateCharacter.tsx:114–136`,
`Calendar.tsx:368–376`, `JournalStatuses.tsx`, `CharacterCatalogAddDialog.tsx`
and `CharacterCatalogEntryDialog.tsx`.

- [ ] Reuse `requestGuardedPageExit` for matching flows. Where the task
  needs different decision semantics, share the settlement logic rather
  than repeating promise wrappers. Handle invalidation and refusal to
  enqueue a second decision. Preserve existing prompts and task-specific
  guards; do not turn invalidation into ordinary cancellation.

**Done when:** every pending exit settles exactly once. Teardown or
replacement resolves `stayed` without a stale write, close or rollback.

### R10. Keep React hook order stable

`WorkspacePage.tsx:84` calls `useState` only when `suppliedInstance` is
absent. Changing the source of the instance on a mounted component would
change its hook order.

- [ ] Initialize the fallback unconditionally, then select the supplied
  instance when present. Do not generate a new identity on each render.

**Done when:** hook order is identical for every host, a supplied instance
retains precedence and the fallback remains stable for the opening.

Apply the verification rules above to R6–R10. `Workspace.test.tsx:68–93`
spies on `window.confirm`; those assertions do not establish that the
bound confirmation dialog or Hub handoff works.

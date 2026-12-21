# Implementation Plan: Campaign Calendar — Web

**Status:** Approved · **Date:** 2026-12-18 · [Approved specification](spec.md) · [Backend plan](plan-backend.md)

## Outcome and boundaries

Players and the GM browse the same fictional calendar. Only the GM can change it.
Build in `apps/web/apps/campaign/src/workspace` using the existing Campaign client,
workspace hosts and shared SDK. No Hub, service or Gateway changes belong to this plan.
Use the [shared calendar HTTP contract](web-api-contract.md); the API parent is not a Web route requirement.

## Existing patterns to reuse

Paths below are relative to the Campaign workspace unless noted otherwise.

| Action | Existing example | Reuse and calendar-specific difference |
|---|---|---|
| Open campaign content | `CampaignNavigator.tsx`, `WorkspacePage.tsx`, `PlayerWorkspace.tsx` | Open **Календарь** under GM **Мир** or **Приключение**, and after player **Мир**. Both GM entries use the same calendar request and tab key. Hosts own placement, scrolling, focus and dismissal. |
| Edit ordered settings | `Templates.tsx:114–156` | Use top `ActionRow`, section actions, `DataTable` editable rows, and accessible drag handles like campaign characteristics. Calendar-specific cycle and game date fields follow in one full-width flow. |
| Read and save campaign data | `api.ts:113–119`, `CampaignSettings.tsx:189–198` | Reuse typed transport, permission-aware actions, reread and conflict recovery. Calendar revision and unsaved rules belong to the calendar, not campaign settings. |
| Enter numeric values | `apps/web/packages/shared/src/ui/Form/NumberInput.tsx:7` | Use SDK fields and controlled numeric drafts for years, lengths and shifts. Use ordered choices for named months and weekdays, not a Gregorian date picker. |
| Confirm removal | `WorldMaterialDeletion.tsx:4`, `CampaignSheetUI.tsx:75` | Use the existing confirmation dialog. Describe removal of the rules and current date. |

## Calendar-specific presentation

Use the [Web interface and sketches](spec.md#web-interface) as the visual target.
Keep `PageHeader`, `Toolbar`, `ActionRow`, `Field`, `NumberInput`, `Select`,
`DragHandle`, `StatePanel` and confirmation controls from the SDK. No shared calendar
grid or Gregorian date picker fits the variable week. Use the following workspace
components rather than recreating the screen per role:

- **CalendarGrid** — build weekday headers and rows from the matching `State` and
  `MonthView`. Offset day 1 by `firstWeekday - 1` cells and leave unused cells blank.
  Keep the headings and body in one horizontally scrollable region. Use the available
  width with readable minimum column widths. Keep controls outside that region.
- **CalendarDay** — display the number, a full accessible date and the today marker.
  Compare the complete numeric date with saved today for past/current styling.
  Do not make a day a write action.
- **CalendarDatePicker** — share year, month and day fields across exact date entry,
  setup and anchor editing. Use saved month choices from `MonthView` for exact date
  entry. For unsaved rules use numeric month coordinates with explanatory text;
  never infer draft month choices from the saved calendar.
- **CalendarEditor** — replace the month view while creating or editing. Arrange
  ordered lists and rule/date fields in one full-width flow. Keep Save and Cancel
  reachable at the top while scrolling and omit a visible heading that repeats the
  workspace tab title. Use purpose-matched SDK icons, adding missing icons to the SDK.
  Use the same reorder action for drag handles and move buttons. Keep deletion
  separate from save. No preview requests or local calculations for draft years.

Use calendar-scoped styles for the grid, day cells, today outline, past dates and
responsive editor layout. Keep the existing theme, focus treatment and SDK control
contracts. Do not change global styles or override private SDK selectors.

## W1 — Set up the calendar and browse the campaign date

**Users:** GM and players. **Depends on:** live B1 operations. **Covers:** CAL-01–18
except the shift command, which follows in W2.

1. Put the calendar under **Мир** and **Приключение** for the GM and keep it after **Мир** for players. Connect the GM page
   request and player section to one shared page. Use campaign permissions to expose
   GM actions only in GM mode with confirmed campaign write permission. Keep an
   authorized empty state separate from loading, failure and denial.
   In the empty state only the GM can start setup.
2. Provide one create/edit form for ordered weekday and month names, month lengths,
   optional cycle start and interval, leap lengths and leap-only months. Allow adding,
   removing and reordering rows. Use the same date fields for the anchor, initial
   date and exact day changes. The anchor weekday is independently selectable.
   Preserve numeric coordinates when rules change; do not silently select a replacement
   month or day. Keep rejected drafts editable and identify the blocking date.
   Protect dirty drafts on cancellation or navigation. Cancel restores the prior
   view. Submit initial date only on creation; never treat an edit as setting today.
3. Show the saved current date and weekday separately from the viewed month. Render
   weekday columns in configured order and position day 1 from the returned first
   weekday. Use returned month lengths and adjacent coordinates, not browser date
   arithmetic. Offer month and year navigation, direct month selection and return
   to today. For a year change, load its first month to obtain valid choices;
   never request a missing month or navigate before year 1.
4. Let the GM set an exact date, edit the rules or confirm deletion. Explain what
   will be removed. On confirmed creation, rule save or exact date change, open
   the month of the returned current date. Do not show an old grid under new
   weekday headings. After deletion return to the empty state. Discard outdated responses
   after a campaign or month change. If the month and rules revisions differ,
   reload matching state before rendering. On conflict or uncertain completion reread
   before another write; do not discard an unsaved draft or replay it automatically.

**Final acceptance criterion:** Configure the specification's example from an empty campaign.
Inspect years 2 and 3 as a player: Bloom moves from month 2 to 3; today does not
move. Return to today. As GM, correct a rejected edit, set an exact date, reopen
the page and remove the calendar. No player view exposes a write action. Check
visual acceptance items 1–3 in the specification, including the narrow week layout,
keyboard reordering and the absence of a live draft preview.

## W2 — Advance or rewind during play

**User:** GM. **Depends on:** W1 and live B2. **Covers:** CAL-05–06, 09, 15, 17–18.

Place **+1 день** and **Сдвинуть на…** alongside the compact button that opens the
exact date modal. Use the same shift command for +1 and the signed whole-day form.
Both forms have apply and cancel actions. Shift from the saved campaign date,
never the browsed month. Prevent
duplicate submission while pending. Refresh today and the grid from the response.
On an invalid shift retain the saved date and allow correction; on an uncertain
outcome reread instead of sending the delta again.

**Final acceptance criterion:** While viewing a different month, shift from day 29 by three days
and see day 2 of the next month. Reverse the move and verify the original weekday.
A rejected move before year 1 leaves today unchanged. Check visual acceptance
item 4 with the +1 action and verify that the new today marker is in view.

## Constitution check and verification

- **Ownership and trust:** Web owns browsing and draft state. Campaign Service owns
  date arithmetic, validation, access and saved state. Do not infer access from
  visible controls or change the campaign date when browsing.
- **Compatibility:** reuse one composition across roles. Keep controls keyboard
  accessible, provide day and weekday labels and distinguish today without
  relying solely on color. Adapt the grid to narrow screens
  without dropping days or actions. Keep existing workspace navigation intact.
- **Verification per iteration:** from `apps/web`, run
  `npm run typecheck --workspaces --if-present` and `npm run build:campaign`.
  No unit tests for presentation alone. If new client-side domain behavior
  is needed, reassess existing coverage of its main outcome after the production
  check. Do not duplicate calendar arithmetic in Web or add browser tests.
- **User acceptance:** check both roles, narrow and wide layouts, and a non-seven-day
  week only after both features' Backend and Web stages and their required technical
  checks are complete.

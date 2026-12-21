# Tasks: Campaign Calendar — Web

**Status:** Approved · **Date:** 2026-12-18

**Inputs:** [Specification and visual acceptance](spec.md#web-interface) · [Web plan](plan-web.md) · [Shared HTTP contract](web-api-contract.md)

Source paths below are relative to `apps/web/apps/campaign/src/workspace`.
Run Web commands from `apps/web`. Use the live [Backend iterations](tasks-backend.md)
for acceptance. Keep calendar arithmetic and permission enforcement on the server.

## W1 — Set up and browse the calendar

**Depends on:** live B1, not B2. **Outcome:** Players can browse the campaign's
calendar. A GM can configure it, set today, correct rules and remove it.
Covers CAL-01–18 except relative shifts.

### Production

- [ ] **W001 — Connect the calendar client.** In `types.ts` and `api.ts` add the
  contract types and six B1 operations using the existing Campaign transport.
  Distinguish the nullable calendar read from direct write results, month reads
  and bodyless deletion. Pass expected revisions and preserve typed error codes.
- [ ] **W002 — Open one page from both workspaces.** Place **Календарь** under
  **Мир** and **Приключение** for the GM and after **Мир** for players in `CampaignNavigator.tsx`. Connect `WorkspacePageRequest.ts`,
  `WorkspacePage.tsx` and `PlayerWorkspace.tsx` to the same calendar page. Follow
  existing navigation, dismissal and focus behavior. Expose administration only
  in GM mode with confirmed campaign write permission.
- [ ] **W003 — Load the saved state and browse independently.** In the calendar
  page, distinguish loading, not configured, denied and unavailable states.
  Open the saved current month. Keep viewed coordinates separate from today.
  Use adjacent coordinates, direct month selection, the first month of a selected
  year and return to today. Ignore obsolete responses and reconcile revision
  mismatches before combining rules and month data.
- [ ] **W004 — Render the custom grid.** Build `CalendarGrid` and `CalendarDay`
  with calendar-scoped styles. Use the returned first weekday, day count and
  ordered headings. Leave padding cells empty. Distinguish past dates and mark
  only the full current date with outline, tint and **Сегодня**. Keep long headings
  aligned with the cells in a single horizontally scrollable region. Keep date
  and navigation controls outside it.
- [ ] **W005 — Share game date entry.** Use `CalendarDatePicker` for initial,
  anchor and exact dates. Offer the returned month's year-specific choices for
  saved rules and numeric month positions with guidance for unsaved rules.
  Preserve invalid input for correction. Do not use a Gregorian picker or calculate
  leap years in the client.
- [ ] **W006 — Create and edit rules.** In `CalendarEditor`, replace the grid
  with the full-page form. Support named weekday and month rows, drag and keyboard
  reordering, ordinary and leap lengths, leap-only months, cycle and anchor.
  Show initial date entry only during creation. Use editable rows and a single
  full-width flow. Keep Save and Cancel at the top while scrolling, omit a
  duplicate page title, and use purpose-matched SDK icons. Protect modified
  drafts on exit. No live preview or writes while typing.
- [ ] **W007 — Save rules, set today and remove the calendar.** Connect the
  editor and page actions to W001. Initialize exact date setting from saved today,
  not the viewed month. Support apply and cancel. After confirmed writes show
  the saved current month. Separate deletion from save, confirm the loss of rules
  and today, then return to the empty state after successful deletion.
- [ ] **W008 — Recover safely from rejected or uncertain writes.** Follow
  `CampaignSettings.tsx` for permission changes, pending actions and rereads.
  Identify an invalid anchor or blocking current date. Retain the draft and
  distinguish a conflict from an unknown outcome. Never resubmit automatically
  or present unsaved rules as the saved calendar.

### Verification and documentation

- [ ] **W009 — Pass the production check.** Run
  `npm run typecheck --workspaces --if-present`. Record the command, directory and
  result. Resolve production errors before any selected test work.
- [ ] **W011 — Finish W1.** Document verified navigation and editing in
  `apps/web/apps/campaign/README.md`. Run `npm run build:campaign` and record the
  result. Keep the page usable without a shift command.

## W2 — Advance or rewind during play

**Depends on:** W1 and live B2. **Outcome:** A GM can move from the saved date
without calculating the destination. Covers CAL-05–06, CAL-09, CAL-15 and CAL-17–18.

### Production

- [ ] **W012 — Connect the shift command.** In `api.ts` and `types.ts` add
  `POST /day/commands` with the signed delta and saved revision. Reuse W001's
  state and error handling. Do not derive a target date or retry the command.
- [ ] **W013 — Add GM time controls.** Place **+1 день** and **Сдвинуть на…**
  beside the button that opens the exact date modal. Send one command directly
  for +1. For arbitrary shifts show the saved starting date, signed
  input and apply/cancel actions. Use one submission path and prevent repeat clicks.
- [ ] **W014 — Show the confirmed result.** Reuse W003 and W008 to open the
  returned current month and bring today into view. Preserve rejected input and
  the last confirmed date. On conflict or uncertainty reread before another move.

### Verification and documentation

- [ ] **W015 — Pass the production check.** Repeat W009 for W2.
- [ ] **W017 — Finish W2.** Document verified time controls in
  `apps/web/apps/campaign/README.md`, run `npm run build:campaign` and record results.

**Unit-test scope for both iterations:** no tests for rendering, layout or styling.
If client-side subject data handling adds an uncovered domain outcome, apply the
project's test decision rules to that outcome after the production check. Do not
add browser tests. User acceptance belongs to the final delivery, not W1 or W2.

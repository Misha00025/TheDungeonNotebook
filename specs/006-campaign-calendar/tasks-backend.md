# Tasks: Campaign Calendar — Backend

**Status:** Approved · **Date:** 2026-12-18

**Inputs:** [Specification](spec.md) · [Backend plan](plan-backend.md) · [Shared HTTP contract](web-api-contract.md)

Paths are relative to `apps/backend/campaign-service` unless stated otherwise.
Gateway paths use `../api-gateway`. Complete each iteration through its public API
before starting the next. Neither iteration requires Web.

## B1 — Configure, inspect, correct and remove a calendar

**Outcome:** A GM can create a custom calendar and set today. Members can browse
any valid month. The GM can correct or remove the calendar. Covers CAL-01–04,
CAL-08–11 except relative shifts.

### Production

- [ ] **B001 — Resolve calendar rules and dates.** In `Source/Calendar/`, implement
  the ordered rules, anchor and date values from the contract. Validate names,
  lengths, cycle and anchor. Resolve present months in year order, day counts,
  date validity and weekdays on either side of the anchor. Share the year-start
  and day-offset calculations across reads and writes. Avoid Gregorian date types,
  per-day traversal and overflow for valid contract inputs.
- [ ] **B002 — Persist one optional calendar per campaign.** In
  `Source/Persistence/CampaignDbContext.cs`, the calendar store and
  `Source/Persistence/Migrations/`, map the campaign-owned SQL row, ordered rules,
  current date and revision. Include migration and snapshot. Preserve campaigns
  without calendars and remove owned data on campaign deletion. Enforce unique
  creation and atomic revision checks; a replacement calendar must not accept a
  revision issued before deletion.
- [ ] **B003 — Implement calendar reads and writes.** In `Source/Calendar/` use
  `GetAccessAsync` and `IsAdmin` before disclosing existence or changing state.
  Return an authorized unconfigured state, a consistent saved state or a month
  projection with adjacent coordinates. Support creation, complete rule replacement,
  exact date setting and deletion. Preserve numeric today on rule edits; reject an
  invalid anchor or invalidated today without saving any part of the edit.
- [ ] **B004 — Expose B1 through Campaign Service.** Register dependencies in
  `Source/CampaignApplication.cs` and add `Source/Http/CalendarController.cs`.
  Implement `GET/POST/PUT/DELETE /calendar`, `GET /calendar/month` and `PUT /day`
  under the contract parent. Match nullable reads, write responses, `Location`,
  binding errors, conflict precedence and domain `ProblemDetails`. Preserve the
  distinction between unavailable storage and an unconfirmed write.
- [ ] **B005 — Expose the same six operations through Gateway.** Add explicit
  routes and methods in `../api-gateway/configs/routes.yaml`. Use the verified
  subject and preserve paths, query parameters, bodies, status, headers and errors.
  Do not expose a shift command before B2.

### Verification and documentation

- [ ] **B006 — Pass the production gate.** Run `dotnet build CampaignService.csproj`
  in the service and `make build-api-gateway` at repository root. Record commands,
  directories and results. Resolve failures and repeat before any test work.
- [ ] **B007 — Verify the main month lookup.** After B006, if still uncovered,
  add one focused scenario in `Tests/CalendarServiceTests.cs` using real calendar
  rules: a member reads month 2 of year 3 from the contract example and receives
  Thaw, two days and first weekday 4. Check test compilation and run only this
  scenario with `dotnet test CampaignService.sln --filter FullyQualifiedName~CalendarServiceTests.ReadLeapMonth`.
- [ ] **B008 — Check the public lifecycle.** Through Gateway, start unconfigured,
  create the example calendar and compare month 2 in years 2 and 3. Check a date
  before the anchor, set today and reread it. Confirm browsing leaves the revision
  unchanged, a player cannot write, and a rejected rule edit preserves saved state.
  Delete and recreate; confirm the old revision cannot change the replacement.
- [ ] **B009 — Document and finish B1.** Document verified operations in
  `docs/calendar.md`, `docs/README.md`, `docs/gateway.md` and `../api-gateway/README.md`.
  Run `dotnet build CampaignService.sln` in the service and `make build-api-gateway`
  at repository root. Record actual results and outstanding limitations.

**Handoff:** [W1](tasks-web.md#w1--set-up-and-browse-the-calendar) can use the live B1
routes without waiting for B2.

## B2 — Shift the saved date during play

**Depends on:** B1. **Outcome:** The GM can advance or rewind by a signed whole
number of days in one request. Covers the shift portions of CAL-06, CAL-08–10 and CAL-15.

### Production

- [ ] **B010 — Resolve a signed shift.** In `Source/Calendar/`, reuse B001 to
  convert today to an offset and locate the resulting year, present month and day.
  Handle zero, negative moves and leap-only months. Reject results outside the
  representable years without changing the saved date or anchor.
- [ ] **B011 — Apply the command once per accepted revision.** In the calendar
  service, store and `Source/Http/CalendarController.cs`, implement
  `POST /day/commands` with `command: "shift"`. Require GM access, compare the
  revision and apply the delta to saved today in the same write. Return the new
  state or the contracted error; never retry an uncertain relative write.
- [ ] **B012 — Publish the command.** Add the authenticated POST route in
  `../api-gateway/configs/routes.yaml` using the B1 forwarding rules.

### Verification and documentation

- [ ] **B013 — Pass the production gate.** Repeat B006 for the completed B2 changes.
- [ ] **B014 — Verify the main movement scenario.** After B013, if still uncovered,
  add one scenario in `Tests/CalendarServiceTests.cs`: shifting three days from
  Ice 30 in year 3 of the contract example saves Thaw 2, weekday 5. Check the
  persisted result with the actual domain calculation. Check test compilation and
  run only `dotnet test CampaignService.sln --filter FullyQualifiedName~CalendarServiceTests.ShiftAcrossMonth`.
- [ ] **B015 — Check signed movement through Gateway.** Advance from day 29 of a
  30-day month by three days and reverse it. Compare a shift across Harvest into
  the next year with exact date setting. Confirm a stale repeat and a move before
  year 1 do not change the saved state.
- [ ] **B016 — Document and finish B2.** Extend the B1 service and Gateway
  documentation with the verified command and failure semantics. Repeat the final
  builds in B009 and record results. The live command is now available to W2.

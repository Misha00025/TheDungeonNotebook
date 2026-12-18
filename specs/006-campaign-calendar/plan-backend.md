# Implementation Plan: Campaign Calendar — Backend

**Status:** Approved · **Date:** 2026-12-18 · [Approved specification](spec.md) · [Web plan](plan-web.md)

## Outcome and boundaries

An API client can maintain a fictional calendar, inspect any month and advance the
campaign date without calculating dates itself. Campaign Service owns all rules and
writes. API Gateway exposes each operation in the iteration that introduces it.
No Web deployment is required.

## API boundary

Use the [shared calendar HTTP contract](web-api-contract.md) for all operations.
B1 delivers everything except the shift command; B2 adds that command. Keep the
calendar independent of its consumers, including their validation and storage.

Use the calendar revision on month reads and require the expected revision on changes
to existing state. A stale write must not overwrite an intervening change. If a
response is lost, reread before deciding what remains to be done; never replay a
relative shift automatically. Ensure a stale revision from a deleted calendar cannot
authorize a write to its replacement.

## B1 — Configure, inspect, correct and remove a calendar

**Consumer:** GM and player API clients. **Depends on:** existing campaign membership
and administration. **Covers:** CAL-01–04, 08–11.

- Follow `Source/Http/WorldMaterialsController.cs` for subject handling and resource
  verbs. Use campaign access from `GetAccessAsync` and its `IsAdmin` result. Allow
  members to read and only administrators to write. Distinguish an authorized empty
  campaign from denied or hidden campaign access.
- Add the calendar to `Source/Persistence/CampaignDbContext.cs` with an EF migration
  and snapshot. Use a campaign-owned SQL table with a unique campaign relationship,
  revision, current date and ordered rule data including the anchor. Months and
  weekdays are ordered values, not independently addressable campaign resources.
  Existing campaigns require no new rows. Remove owned calendar data on campaign deletion.
- Keep date validation and arithmetic in one Campaign Service domain implementation.
  Resolve the year type, omit absent months and number the remaining months from 1.
  Compute a zero-based day offset using complete ordinary years, the number of leap
  years strictly before the target year and the difference in year lengths. Add
  preceding present months and the day offset. Derive weekdays by wrapping the
  signed difference from the anchor with nonnegative modulo. Do not iterate from
  year 1 or use the host's Gregorian calendar.
- Deliver calendar CRUD, month reads and exact day setting together. Validate the
  proposed anchor and existing numeric date against proposed rules in the same write.
  Reject invalid edits without partial saves. Identify the blocking date. The GM
  can set today to another valid date before retrying. No relative moves yet.

**Final acceptance criterion:** Create the specification's Ice/Thaw/Bloom/Harvest
calendar, inspect years 2 and 3, set today and reread it. Check the weekday before
the anchor. A player can browse but cannot change today. A rejected edit leaves the
saved calendar intact. Deletion returns the campaign to the unconfigured state.

## B2 — Shift time by a signed number of days

**Consumer:** GM API client. **Depends on:** B1. **Covers:** CAL-06, 08–10.

Add the day command to the service and Gateway. Within one revision-checked write,
convert today to its day offset, add the signed delta with checked arithmetic and
resolve the target year using the same year-start calculation, then the present
month and day. Reject offsets before year 1 or outside the agreed representable
range without writing. Do not change the anchor or traverse one day per step.

**Final acceptance criterion:** Day 29 of a 30-day month plus three days becomes day 2 of the next
month. Reversing the move restores the date and weekday. Crossing the last inserted
month into an ordinary year agrees with setting the result directly.

## Constitution check and verification

- **Ownership and trust:** follow the [campaign access contract](../../apps/backend/campaign-service/docs/permissions.md)
  and [Gateway rules](../../apps/backend/campaign-service/docs/gateway.md). Add explicit
  method/path entries in `apps/backend/api-gateway/configs/routes.yaml` per iteration.
  Preserve verified subject, query, payload, response status, Location and ProblemDetails.
- **Compatibility:** additive routes only. Keep the existing campaign and character
  payloads intact. Update the service API documentation, `docs/gateway.md` and Gateway
  README with verified behavior in each affected iteration.
- **Verification per iteration:** build production with `dotnet build CampaignService.csproj`
  in `apps/backend/campaign-service` and `make build-api-gateway` at repository root
  for Gateway changes. Finish
  with `dotnet build CampaignService.sln` in the service and the relevant Gateway build.
  Existing service tests do not cover calendar arithmetic. After a successful production
  build, check coverage again and limit new unit work to the uncovered main outcome
  of that iteration: configured month lookup or signed date movement.
  Run only the selected test with `dotnet test CampaignService.sln
  --filter FullyQualifiedName~<selected-test>` in the service.
- **User acceptance:** assess the criteria only after both features' Backend and
  Web stages and their required technical checks are complete.

# Campaign Calendar HTTP Contract

**Status:** Approved · **Date:** 2026-12-18 · **Consumers:** Campaign Web and Backend

## Addressing and access

All paths below are relative to `/api/campaigns/{campaignId}/chronology`. `campaignId` is a
positive int32. The public Gateway authenticates the caller and supplies the verified
subject to Campaign Service. Clients do not supply `X-Subject`. The existing
[campaign access rules](../../apps/backend/campaign-service/docs/campaigns.md) apply:
campaign members can read; only campaign administrators can write. No character
selection is required. Access is checked before revealing calendar existence.

Requests with bodies and successful responses with bodies use `application/json`.
Field names below are the JSON names. All listed fields are required unless stated
otherwise; `null` is a value, not an omitted field. Query integers use decimal
notation. Dates and weekdays describe game time, not timestamps.

## Operations

| Method and path | Request | Success |
|---|---|---|
| `GET /calendar` | No body | `200` with `{"calendar":null}` or `{"calendar":State}` |
| `POST /calendar` | `{rules: Rules, currentDate: Date}` | `201 State`; `Location: /api/campaigns/{campaignId}/chronology/calendar` |
| `PUT /calendar` | `{expectedRevision: Revision, rules: Rules}` | `200 State`; replace the complete rules including the anchor, retaining the numeric current date |
| `DELETE /calendar?expectedRevision={revision}` | No body | `204` without a body; subsequent `GET /calendar` returns `{"calendar":null}` |
| `GET /calendar/month?year={year}&month={month}` | Both coordinates required; no body | `200 MonthView`; does not change the current date or revision |
| `PUT /day` | `{expectedRevision: Revision, currentDate: Date}` | `200 State`; set the exact date without changing the rules |
| `POST /day/commands` | `{expectedRevision: Revision, command: "shift", days: int32}` | `200 State`; move by the signed number of days from the saved current date |

`State` is the response body itself on successful writes other than deletion. Only
the calendar read wraps it in a nullable `calendar` property. `shift` is the only
command; zero is a valid shift that leaves the date unchanged.

## Wire types

| Type | Fields or representation |
|---|---|
| `Positive` | JSON integer from 1 through 2,147,483,647 |
| `int32` | JSON integer from −2,147,483,648 through 2,147,483,647 |
| `Revision` | Positive JSON integer no greater than 9,007,199,254,740,991; compare for equality only |
| `Name` | Non-blank JSON string |
| `MonthRef` | `{year: Positive, month: Positive}` |
| `Date` | `{year: Positive, month: Positive, day: Positive}` |
| `Cycle` | `{firstYear: Positive, interval: Positive}` |
| `MonthRule` | `{name: Name, ordinaryDays: Positive or null, leapDays: Positive or null}` |
| `Rules` | `{weekdays: Name[], months: MonthRule[], leapCycle: Cycle or null, anchor: {date: Date, weekday: Positive}}` |
| `State` | `{revision: Revision, rules: Rules, currentDate: Date, currentWeekday: Positive}` |
| `MonthView` | `{revision: Revision, year: Positive, month: Positive, months: Name[], dayCount: Positive, firstWeekday: Positive, previous: MonthRef or null, next: MonthRef or null}` |

- Both rule lists are nonempty and ordered. Weekday numbers start at 1 in `weekdays`.
  The anchor fixes that weekday on its date. Weekdays wrap continuously in both
  directions, across every month and year boundary.
- `leapCycle: null` means every year is ordinary. Otherwise a year is leap if it is
  at least `firstYear` and its difference from `firstYear` is divisible by `interval`.
- `ordinaryDays: null` denotes a leap-only month and requires a cycle and a positive
  `leapDays`. At least one month has a positive `ordinaryDays`. For an ordinary
  month, `leapDays: null` means use its ordinary length in leap years too. Without
  a cycle all `leapDays` are null.
- A month number is its 1-based position **after** omitting absent months in that
  year. `day` starts at 1 and cannot exceed that month's length. A rules replacement
  validates the supplied anchor and retained current date under the new rules.
  No date is clamped, renamed by matching a month name, or rolled into another month.
- `MonthView.months` contains the names present in `year` in numeric order.
  `dayCount` and `firstWeekday` describe the requested month. `previous` and `next`
  cross year boundaries and are null only outside the representable year range.
  All fields in a response refer to one revision. A month from a different revision
  cannot be interpreted using a previously read set of weekday names.

## Example

`POST /api/campaigns/7/chronology/calendar`:

```json
{
  "rules": {
    "weekdays": ["Ash", "Oak", "Elm", "Fir", "Yew"],
    "months": [
      {"name":"Ice","ordinaryDays":30,"leapDays":31},
      {"name":"Thaw","ordinaryDays":null,"leapDays":2},
      {"name":"Bloom","ordinaryDays":20,"leapDays":22},
      {"name":"Harvest","ordinaryDays":null,"leapDays":4}
    ],
    "leapCycle": {"firstYear":3,"interval":5},
    "anchor": {"date":{"year":3,"month":1,"day":1},"weekday":3}
  },
  "currentDate": {"year":3,"month":1,"day":30}
}
```

For a saved revision of `17`, `GET /api/campaigns/7/chronology/calendar/month?year=3&month=2`
returns:

```json
{
  "revision":17, "year":3, "month":2,
  "months":["Ice","Thaw","Bloom","Harvest"],
  "dayCount":2, "firstWeekday":4,
  "previous":{"year":3,"month":1}, "next":{"year":3,"month":3}
}
```

`POST /api/campaigns/7/chronology/day/commands` with
`{"expectedRevision":17,"command":"shift","days":3}` returns `200` with the same
rules, a new revision, `currentDate: {"year":3,"month":2,"day":2}` and `currentWeekday: 5`.

## Concurrency and errors

One revision covers rules and current date. Every successful update issues a new
revision. Creation requires absence. Revisions are never reused within a campaign,
including after deletion and recreation. Comparing the revision and applying the
write are atomic. A rejected operation changes nothing. A missing response does not
establish failure; a shift is not an idempotent operation. `GET /calendar` supplies
the latest state, not a receipt for a particular request.

Campaign domain errors use `application/problem+json` with `status` (integer),
`title`, `detail` and `code` (strings). Only status and code carry machine-readable
meaning. Gateway authentication failures and framework binding errors retain their
standard formats; a calendar-specific code is not required for those responses.

| HTTP | Code or source | Meaning |
|---|---|---|
| `400` | Request binding | Missing required input, malformed JSON or wrong wire type/range |
| `400` | `invalid_calendar_rules` | Invalid names, month lengths, lists or leap configuration |
| `400` | `invalid_calendar_anchor` | Anchor date or weekday does not exist in the proposed rules |
| `400` | `invalid_calendar_month` | Requested month is absent in the requested year |
| `400` | `invalid_calendar_date` | Initial or explicitly supplied current date does not exist |
| `400` | `invalid_day_command` | Unknown command discriminator |
| `400` | `calendar_shift_out_of_range` | Result is before year 1 or beyond the representable years |
| `401` | Gateway | Authentication required |
| `403` | Campaign access | Authenticated member lacks write access |
| `404` | Campaign access | Campaign absent or hidden |
| `404` | `calendar_not_found` | Authorized month read or mutation requiring an existing calendar, but none exists |
| `409` | `calendar_already_exists` | Creation would replace an existing calendar |
| `409` | `revision_conflict` | Expected revision differs from the current revision |
| `409` | `current_date_invalidated` | Proposed rules would invalidate the saved current date |
| `503` | `dependency_unavailable` | Required storage unavailable |
| `503` | `write_outcome_unknown` | Commit outcome unconfirmed; the write may have succeeded |

For a well-formed authorized update, existence and revision conflicts take precedence
over validation against saved rules. `current_date_invalidated` refers to `currentDate`
at the supplied revision. No partial rule update is returned.

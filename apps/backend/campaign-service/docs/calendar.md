# Campaign Calendar API

The campaign calendar stores custom calendar rules and a current game date. It does
not use the host's Gregorian calendar or advance with real time. All endpoints are
under `/api/campaigns/{campaignId}`.

## Access and routes

Campaign members can read the calendar and month views. Only campaign administrators
can create, replace, delete, set, or shift the saved date. Campaign Service checks
campaign access before reading calendar data; a missing or hidden campaign is
reported as `404`. The Gateway supplies the verified subject in `X-Subject`; clients
do not provide it.

| Method and path | Request | Success |
|---|---|---|
| `GET /calendar` | — | `200` with `{"calendar":null}` or `{"calendar":State}` |
| `POST /calendar` | `{rules, currentDate}` | `201 State`, with a `Location` header for `/calendar` |
| `PUT /calendar` | `{rules, currentDate}` | `200 State`; replaces both together |
| `PATCH /calendar` | Merge patch of rules or current date | `200 State` |
| `DELETE /calendar` | — | `204` |
| `GET /calendar/month?year={year}&month={month}` | Both query values required | `200 MonthView`; does not change saved state |
| `POST /calendar/commands` | `{"command":"shift","days":5}` | `200 State`; shifts by signed whole days |

`State` is the response body for successful writes, except deletion. It contains:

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
  "currentDate": {"year":3,"month":1,"day":30},
  "currentWeekday": 2
}
```

Years, month positions, days, and weekday positions are positive int32 values.
Names must be non-blank. Rule lists are ordered
and nonempty. Every year has at least one present month. A `null` ordinary month
length means the month exists only in leap years and requires a leap cycle and a
positive leap length. A `null` leap length on an ordinary month means it keeps its
ordinary length in leap years. Without a leap cycle, leap lengths must be `null`.
Leap years begin at `firstYear` and repeat at `interval`; months absent in a year are
omitted before month numbers are assigned.

`MonthView` contains `year`, `month`, the ordered names of months present
in that year, `dayCount`, and the 1-based `firstWeekday`. Its `previous` and `next`
fields are adjacent `{year, month}` coordinates or `null` at the supported range
boundaries. The supported years are 1 through `2147483647`. Weekdays are calculated
continuously in either direction from the configured anchor.

## Writes

Send `application/json` for POST and PUT. To set the date without replacing
rules, PATCH the calendar with `application/merge-patch+json` and, for example,
`{"currentDate":{"year":3,"month":2,"day":1}}`. Omit the computed weekday.
The resulting anchor and current date must both be valid. A PUT can correct
the current date in the same request as a rule change. Neither changing nor
deleting the calendar rewrites [journal deadlines](journal.md).

Shifts use signed int32 days relative to the stored date. No client revision
is required. If a shift response is lost or the
service reports `write_outcome_unknown`, the shift may have been committed; read
`GET /calendar` before deciding what to do. Do not automatically replay a shift.

## Errors

Campaign domain errors use `application/problem+json` with `status`, `title`,
`detail`, and a machine-readable `code`. Standard request binding and authentication
errors retain their framework or Gateway response formats.

| Status | Code or source | Meaning |
|---|---|---|
| `400` | Request binding (`invalid_request`) | Missing or malformed input, wrong wire type, or out-of-range integer |
| `400` | `invalid_calendar_rules` | Invalid names, lists, month lengths, or leap configuration |
| `400` | `invalid_calendar_anchor` | Anchor date or weekday is invalid |
| `400` | `invalid_calendar_month` | Requested month is not present in the requested year |
| `400` | `invalid_calendar_date` | Initial or explicitly supplied date is invalid |
| `400` | `invalid_day_command` | Command is not exactly `shift` |
| `400` | `calendar_shift_out_of_range` | Shift result is outside the supported years |
| `401` | Gateway | Authentication is required |
| `403` | `forbidden` | Caller has campaign access but is not an administrator for a write |
| `404` | Campaign access | Campaign is missing or hidden from the caller |
| `404` | `calendar_not_found` | Calendar is absent for an operation that requires one |
| `409` | `calendar_already_exists` | Creation would replace an existing calendar |
| `409` | `current_date_invalidated` | Proposed rules invalidate the saved current date |
| `503` | `dependency_unavailable` | Required storage is unavailable |
| `503` | `write_outcome_unknown` | A write or commit outcome could not be confirmed |

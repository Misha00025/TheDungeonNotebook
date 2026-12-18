# Campaign Calendar API

The campaign calendar stores custom calendar rules and a current game date. It does
not use the host's Gregorian calendar or advance with real time. All endpoints are
under `/api/campaigns/{campaignId}/chronology`.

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
| `PUT /calendar` | `{expectedRevision, rules}` | `200 State`; replaces all rules and retains today's numeric date |
| `DELETE /calendar?expectedRevision={revision}` | — | `204` |
| `GET /calendar/month?year={year}&month={month}` | Both query values required | `200 MonthView`; does not change saved state |
| `PUT /day` | `{expectedRevision, currentDate}` | `200 State`; sets an exact date |
| `POST /day/commands` | `{expectedRevision, command:"shift", days}` | `200 State`; shifts by signed whole days |

`State` is the response body for successful writes, except deletion. It contains:

```json
{
  "revision": 17,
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
Revisions are positive safe JSON integers no greater than `9007199254740991` and
must be compared for equality only. Names must be non-blank. Rule lists are ordered
and nonempty. Every year has at least one present month. A `null` ordinary month
length means the month exists only in leap years and requires a leap cycle and a
positive leap length. A `null` leap length on an ordinary month means it keeps its
ordinary length in leap years. Without a leap cycle, leap lengths must be `null`.
Leap years begin at `firstYear` and repeat at `interval`; months absent in a year are
omitted before month numbers are assigned.

`MonthView` contains `revision`, `year`, `month`, the ordered names of months present
in that year, `dayCount`, and the 1-based `firstWeekday`. Its `previous` and `next`
fields are adjacent `{year, month}` coordinates or `null` at the supported range
boundaries. The supported years are 1 through `2147483647`. Weekdays are calculated
continuously in either direction from the configured anchor.

## Writes and revisions

Every successful create or update returns a new revision. Month reads do not change
the revision. Creation requires that no calendar exists. Replacing rules validates
the new anchor and the saved numeric current date together; an invalid date rejects
the whole change. To correct an invalidated current date, set it separately before
replacing the rules.

Exact date setting and shifting both require the current revision. A shift accepts
any signed int32 `days`, including zero. Zero leaves the date unchanged but still
performs a revision-checked write and issues a new revision. The shift calculates
from the saved date, preserves the anchor, and rejects results before year 1 or
after the last day of year `2147483647`. It does not traverse individual days. A
successful delete removes the calendar; a later recreation receives a revision
greater than the deleted calendar's last revision.

Calendar rule replacement and deletion also coordinate with journal deadlines.
Replacement retains each live deadline's numeric coordinates and rejects rules that
would make any such date invalid, including dates on closed records. Deletion
converts live deadlines to historical display text using the removed calendar's
month names, advances affected record revisions, and removes the calendar together
with those changes. Existing historical text is preserved; recreating a calendar
does not restore historical dates as live deadlines. See the [Journal API](journal.md)
for the blocker response and deadline formats.

Revision comparison and writes are atomic. If a shift response is lost or the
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
| `409` | `revision_conflict` | Supplied revision is stale |
| `409` | `current_date_invalidated` | Proposed rules invalidate the saved current date |
| `409` | `journal_deadline_conflict` | Proposed rules invalidate live journal deadlines; `blockers` identifies the affected records |
| `503` | `dependency_unavailable` | Required storage is unavailable |
| `503` | `write_outcome_unknown` | A write or commit outcome could not be confirmed |

## Verification record

On 2026-12-18, the production Docker and Gateway builds and selected focused unit
tests for calendar and journal behavior completed successfully.

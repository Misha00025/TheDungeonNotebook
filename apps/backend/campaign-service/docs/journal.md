# Campaign Journal API

The journal stores campaign quests and promises under
`/api/campaigns/{campaignId}/chronology`. A record has its own revision and closure
state. Optional campaign statuses and calendar deadlines are separate data; neither
changes whether a record is closed.

## Access and visibility

For record collection and detail operations, campaign administrators can omit a
character context. Other callers provide `characterId` to select an accessible
character. A record is visible in that context only when the character participates.
Record edits and deletion use the existing author and character-write permissions;
administrators can manage any record in the campaign. Status-definition reads do
not require a character context.
Non-administrator record creation also requires an accessible `characterId`, and
that character must participate in the new record.

Parties are projected for the caller. When a linked character is not readable in the
selected context, its `characterId` is omitted and an available display name is
returned instead. Hidden character IDs are not included in the projection.

All journal routes require Gateway authentication. Gateway forwards the verified
subject in `X-Subject`; clients do not supply that identity themselves.

## Records

| Method and path | Request | Success |
|---|---|---|
| `GET /records` | Optional `characterId`, `kind`, and `closed` query filters | `200 RecordSummary[]` |
| `POST /records` | `{kind, title, description, parties, deadline?}`; optional `characterId` query | `201 Record` and `Location` |
| `GET /records/{recordId}` | Optional `characterId` query | `200 Record` |
| `PATCH /records/{recordId}` | Optional `characterId` query; `{expectedRevision, ...changes}` | `200 Record`, or `204` if the caller loses its character scope after the edit |
| `DELETE /records/{recordId}?expectedRevision={revision}` | Optional `characterId` query | `204` |

`kind` is `quest` or `promise`. Both summary and detail responses contain
`id`, `revision`, `kind`, `title`, projected `parties`, `closed`, `status`,
`deadline`, and `canManage`; detail also contains `description`. New records start
open, unassigned to a status, and with no deadline unless one is supplied.

PATCH requires a positive `expectedRevision` and at least one change. Omitted
properties do not change the record. Supported properties are `title`, `description`,
`participantChanges`, `closed`, `statusId`, and `deadline`. A successful record edit
advances the record revision. `closed` and `statusId` are independent: setting or
clearing a status does not close or reopen the record.

## Campaign statuses

All campaign members may read the shared status definitions. Only campaign
administrators may create, rename, or delete them.

| Method and path | Request | Success |
|---|---|---|
| `GET /statuses` | — | `200 Status[]` |
| `POST /statuses` | `{name}` | `201 Status` and `Location` |
| `GET /statuses/{statusId}` | — | `200 Status` |
| `PUT /statuses/{statusId}` | `{expectedRevision, name}` | `200 Status` |
| `DELETE /statuses/{statusId}?expectedRevision={revision}` | — | `204` |

A status is `{id, name, revision}`. Record PATCH accepts `statusId` as an ID to
assign a definition or `null` to clear it. Assignment uses the same record
authorization as other record changes; a status from another campaign is rejected.
Definitions and records have independent revisions. Renaming a definition advances
only its revision; reads resolve the current name. Deleting a definition clears its
assignments and advances each affected record revision without changing closure.

## Deadlines and due records

`deadline` is `null`, a live date, or server-authored historical text. A live deadline
is returned as `{"date":{"year":3,"month":2,"day":2},"monthName":"Thaw"}`.
Historical dates are returned as `{"text":"2 Thaw, year 3"}`. Undated records return
`null`.

On creation, an omitted or `null` deadline means undated. A live deadline requires
the current calendar revision and a valid date:

```json
{"calendarRevision":17,"date":{"year":3,"month":2,"day":2}}
```

In PATCH, omitting `deadline` preserves it. `deadline: null` clears a live deadline;
historical text cannot be submitted or cleared. Assigning a new live date replaces
historical text. Other record edits leave the deadline unchanged. Advancing the
calendar's current date does not alter deadlines.

`GET /records/due?year={year}&month={month}&calendarRevision={revision}` accepts
the same optional `characterId` scope as record reads. The supplied revision must
match the configured calendar. The response is
`{calendarRevision, year, month, entries}`; each entry contains only `id`, `day`,
`title`, and `closed`. It includes visible live deadlines for that month, including
closed records, and excludes undated and historical deadlines. Empty results contain
`entries: []`; hidden records do not affect the response. Calendar state and entries
are read from one repeatable-read snapshot.

## Calendar changes, revisions, and recovery

Calendar rule replacement retains numeric deadline coordinates. After the existing
calendar access, revision, rule, anchor, and current-date checks pass, the proposed
rules are checked against every live deadline, including closed records. If any date
would become invalid, the write returns `409 journal_deadline_conflict` with a
`blockers` array of `{id, title, date}` for the affected records. The calendar rules
are not replaced.

Deleting a calendar converts each live deadline to display text using the removed
calendar's month names, for example `"2 Thaw, year 3"`. Existing historical text is
preserved, affected record revisions advance, and conversion is coordinated with
calendar removal. Recreating a calendar does not restore links to historical dates.

Record and status revisions are independent positive safe integers; compare them for
equality. A stale record or status revision returns `409 revision_conflict`. A stale
calendar revision on a deadline write or due read returns
`409 calendar_revision_conflict`. Invalid live dates return `400 invalid_deadline`.

Writes are not automatically retried. If a response reports `write_outcome_unknown`,
the operation may have committed. Read the relevant calendar, status, or record
resource or collection before deciding what to do. Creation is not idempotent; blindly
repeating a POST can create a duplicate.

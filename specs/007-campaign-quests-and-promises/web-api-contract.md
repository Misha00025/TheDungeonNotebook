# Campaign Quests and Promises HTTP Contract

**Status:** Approved · **Date:** 2026-12-18 · **Consumers:** Campaign Web and Backend

## Addressing and access

All paths are relative to `/api/campaigns/{campaignId}/chronology`. `campaignId` is a
positive int32. The public Gateway authenticates the caller and supplies the
verified subject. Clients do not supply `X-Subject`, author identity or permissions.
The existing [campaign](../../apps/backend/campaign-service/docs/campaigns.md) and
[character](../../apps/backend/campaign-service/docs/characters.md) access rules apply.

Every `/records` operation, including detail, writes and due dates, accepts the
same optional query parameter `characterId`. Its presence selects exactly one
character, not a union of the caller's assignments.

| Request context | Visible records | Permitted changes |
|---|---|---|
| No `characterId`, campaign administrator | All records in this campaign | Create and manage all records |
| No `characterId`, ordinary member | None; `403 character_context_required` | None |
| `characterId` supplied and readable | Only records linking that character on either side | A writable character is required to create. An ordinary member must also be the author to change an existing record. |
| `characterId` not readable in this campaign | None; `403 character_access_denied` | None |

A character-scoped administrator request also filters by that character; administrator
authority does not broaden the result set. A creation in character scope must link
that character. Read-only assignments never grant writes, even to the author.
The GM uses unscoped operations to manage all records. Reading an inspected
character's journal has no effect on any other request. No server-side active
character is changed by a read.

Check campaign access, scope and **saved** participation before returning a record,
checking its revision or authorizing its replacement. A record outside the selected
scope is indistinguishable from an absent record. A name match never grants access.
Status definitions belong to the campaign and do not take a character selector.

## Wire conventions

Body-bearing requests and successful responses use `application/json`. No body is
sent on GET or DELETE. All fields are required unless marked `?`. A nullable field
is present with value `null` when empty. Arrays are always present, including when
empty. Unknown write fields and unsupported enum values are invalid. Query integers
use decimal notation; query booleans are `true` or `false`.

| Type | Representation |
|---|---|
| `Id` | Non-empty GUID string in hyphenated form |
| `Kind` | `"quest"` or `"promise"` |
| `Name` | Non-blank string |
| `Date`, `Revision`, `Positive` | As defined in the [calendar wire types](../006-campaign-calendar/web-api-contract.md#wire-types); a revision belongs to its named resource |
| `Participant` | Exactly `{"characterId":Id}` or `{"name":Name}` on input |
| `VisibleParticipant` | `{name: Name, characterId?: Id}` on output; omission rules below |
| `Parties` | `{first: Participant[], second: Participant[]}` |
| `VisibleParties` | `{first: VisibleParticipant[], second: VisibleParticipant[]}` |
| `Status` | `{id: Id, name: Name, revision: Revision}` |
| `LiveDate` | `{date: Date, calendarRevision: Revision}` on input |
| `Deadline` | `{date: Date, monthName: Name}` for a live date, `{text: Name}` for historical text, or `null` for no deadline |

Both parties are ordered, nonempty lists. For a quest `first` means requesters and
`second` performers. For a promise `first` means those giving their word and `second`
recipients. The direction is fixed regardless of who reads the record.

## Records

In the table, append `characterId` to the query when using character scope. All
successful writes other than deletion return the representation in the same scope,
except when the change itself removes participation.

| Method and path | Request | Success |
|---|---|---|
| `GET /records` | Optional query `kind: Kind`, `closed: boolean` | `200 RecordSummary[]` |
| `POST /records` | `CreateRecord` | `201 Record` and `Location` of the scoped detail |
| `GET /records/{recordId}` | No other parameters | `200 Record` |
| `PATCH /records/{recordId}` | `ChangeRecord` | `200 Record`, or `204` without a body if the selected character no longer participates |
| `DELETE /records/{recordId}?expectedRevision={revision}` | Required record revision | `204` without a body |

Omitting a list filter includes both values of that dimension. Provided filters
are combined with AND after applying visibility. Each record occurs once even
when the character is linked more than once. `[]` means no visible matches.
No hidden totals are returned. The collection includes undated records.

| Type | JSON fields |
|---|---|
| `RecordSummary` | `{id: Id, revision: Revision, kind: Kind, title: Name, parties: VisibleParties, closed: boolean, status: Status or null, deadline: Deadline, canManage: boolean}` |
| `Record` | All `RecordSummary` fields plus `description: string` |
| `CreateRecord` | `{kind: Kind, title: Name, description: string, parties: Parties, deadline?: LiveDate or null}` |
| `ChangeRecord` | `{expectedRevision: Revision, title?: Name, description?: string, participantChanges?: ParticipantChange[], closed?: boolean, statusId?: Id or null, deadline?: LiveDate or null}` |

`canManage` describes current permission to edit, close, reopen and delete in the
requested scope. It is not a grant. Authorship is established from the original
verified subject; the response does not need to expose account identifiers.
Creation is always open and unlabelled. `kind` and author are not patch fields.
Descriptions are strings; an empty description is allowed. A patch must specify
at least one change. Omission preserves the value. Only `statusId` and `deadline`
accept explicit `null` in a patch. There is no implicit transition between status
and closure. Deletion removes the record from all reads, including due dates.

### Participant visibility and changes

For a readable linked character, return its current name and `characterId`. For
typed text and **every inaccessible link**, return only `{"name":"…"}`. No hidden
ID, link flag, URL, discriminator or per-entry permission distinguishes the two.
Apply the same projection to list, detail and write responses. A new link requires
read access to the target in this campaign. A supplied name always creates text.
Deleting a character leaves its last name as text in every affected position.

`participantChanges` is a nonempty array when supplied. Each element has exactly
one of these shapes. `side` is `"first"` or `"second"`.

| Operation | Fields | Meaning |
|---|---|---|
| Add | `{op: "add", side, participant: Participant}` | Append in request order |
| Replace | `{op: "replace", side, index: integer, participant: Participant}` | Replace one entry in place |
| Remove | `{op: "remove", side, index: integer}` | Remove one entry |

Indices start at zero and refer to the **original** side at `expectedRevision`,
never to an intermediate array. Each original position may be targeted once.
Apply removals and replacements to original positions, retain relative order,
then append additions. Reject out-of-range or duplicate targets and empty resulting
sides. A replacement replaces the entry explicitly, even if the name is unchanged.
Untouched positions preserve their stored links, including duplicate display names.
There is no full-party replacement on PATCH. All edits in one request succeed or
fail together. If the last link to the scoped character is removed, a `204` does
not disclose the updated record; later reads in that scope return `404`.

### Record examples

`POST /api/campaigns/7/chronology/records?characterId=11111111-1111-4111-8111-111111111111`

```json
{
  "kind": "quest",
  "title": "Deliver the letter",
  "description": "Take it to the harbour master.",
  "parties": {
    "first": [{"name": "Captain"}],
    "second": [
      {"characterId": "11111111-1111-4111-8111-111111111111"},
      {"name": "Ren"}
    ]
  }
}
```

`201 Created`, `Location: /api/campaigns/7/chronology/records/22222222-2222-4222-8222-222222222222?characterId=11111111-1111-4111-8111-111111111111`

```json
{
  "id": "22222222-2222-4222-8222-222222222222",
  "revision": 1,
  "kind": "quest",
  "title": "Deliver the letter",
  "description": "Take it to the harbour master.",
  "parties": {
    "first": [{"name": "Captain"}],
    "second": [
      {"name": "Iva", "characterId": "11111111-1111-4111-8111-111111111111"},
      {"name": "Ren"}
    ]
  },
  "closed": false,
  "status": null,
  "deadline": null,
  "canManage": true
}
```

Administrator `PATCH /api/campaigns/7/chronology/records/22222222-2222-4222-8222-222222222222`:

```json
{
  "expectedRevision": 1,
  "participantChanges": [
    {"op": "replace", "side": "second", "index": 1,
     "participant": {"characterId": "33333333-3333-4333-8333-333333333333"}}
  ]
}
```

If the resulting revision is `2`, a subsequent read by Iva without access to Ren's
sheet still contains `{"name":"Ren"}` at `second[1]`. A scoped patch with
`{"expectedRevision":2,"description":"Deliver at dawn."}` leaves Ren linked.

## Campaign statuses

All campaign members may read definitions. Only administrators may create, rename
or delete them. The same list applies to both record kinds.

| Method and path | Request | Success |
|---|---|---|
| `GET /statuses` | None | `200 Status[]` |
| `POST /statuses` | `{name: Name}` | `201 Status`; `Location` points to `/api/campaigns/{campaignId}/chronology/statuses/{statusId}` |
| `GET /statuses/{statusId}` | None | `200 Status` |
| `PUT /statuses/{statusId}` | `{expectedRevision: Revision, name: Name}` | `200 Status` |
| `DELETE /statuses/{statusId}?expectedRevision={revision}` | Required status revision | `204` without a body |

Assign with the record patch `statusId` and clear with `statusId: null`. A status
must belong to the same campaign. Renaming changes the status revision and displayed
name, not the record's assignment. Deletion atomically clears every reference and
advances the revision of each affected record. Neither operation changes closure.

## Deadlines and due titles

Omitted or null deadlines on creation mean undated. A live assignment requires
the current calendar revision and a valid game date. For example, a record patch:

```json
{
  "expectedRevision": 3,
  "deadline": {"calendarRevision": 17, "date": {"year": 3, "month": 2, "day": 2}}
}
```

`deadline: null` clears a live deadline. Historical text is server-authored and
remains until explicitly replaced by a live date; it cannot be submitted or cleared
as a live date. Omitted deadlines never change on unrelated edits. A live deadline
is returned with its current calendar month name, for example
`{"date":{"year":3,"month":2,"day":2},"monthName":"Thaw"}`. Advancing today
has no effect on record state. No overdue flag is exchanged.

### GET /records/due

Required query: `year: Positive`, `month: Positive`, `calendarRevision: Revision`.
The same `characterId` scope applies as for `/records`. The literal `due` segment
is not a record ID. A successful response is `200` with:

```json
{
  "calendarRevision": 17,
  "year": 3,
  "month": 2,
  "entries": [
    {
      "id": "22222222-2222-4222-8222-222222222222",
      "day": 2,
      "title": "Deliver the letter",
      "closed": true
    }
  ]
}
```

Each entry is `{id: Id, day: Positive, title: Name, closed: boolean}`. Include
each visible live deadline in that month once, including closed records. Exclude
undated and historical records. No visible entries means `entries: []`, regardless
of hidden records. The supplied revision identifies the calendar, not a snapshot of
the journal. Calendar reads do not return journal data or accept a journal selector.

### Journal constraints on existing calendar writes

The [calendar operations](../006-campaign-calendar/web-api-contract.md#operations)
retain their requests and success responses. These additional guarantees apply
to direct API calls as well as Web calls. No separate validation call is required.

- `PUT /calendar` retains numeric deadline coordinates, including when the month
  name changes. After calendar access, revision and intrinsic date checks succeed,
  an invalidated live deadline rejects the entire write with
  `409 journal_deadline_conflict`. Only an authorized administrator receives the
  nonempty `blockers` array. Include all affected live deadlines, even on closed
  records. Each blocker is `{id: Id, title: Name, date: Date}` using the saved date.
- `DELETE /calendar` converts live deadlines to `{"text":"2 Thaw, year 3"}` using
  their readable dates under the removed calendar. The string is display text,
  not a parseable date. Conversion, affected record revision changes and removal
  succeed together. Existing historical text is unchanged. Recreating the calendar
  does not restore a link.
- A concurrent deadline write and calendar change cannot both succeed with an
  invalid resulting date. Neither a rejected calendar change nor a rejected
  deadline write leaves partial changes.

Example `409` response:

```json
{
  "status": 409,
  "title": "Calendar change blocked",
  "detail": "The proposed calendar would invalidate a deadline.",
  "code": "journal_deadline_conflict",
  "blockers": [
    {
      "id": "22222222-2222-4222-8222-222222222222",
      "title": "Deliver the letter",
      "date": {"year": 3, "month": 2, "day": 2}
    }
  ]
}
```

## Concurrency, recovery and errors

Record and status revisions are independent. Compare revisions for equality,
not sequence. Each accepted update issues a new revision of the changed resource.
Character deletion that converts links to text advances affected record revisions.
Read permissions and related display names are resolved at read time; a record
revision is not a cache key for permissions, character names or status labels.

For well-formed requests, authorization and visibility precede revision checks.
Check the target resource revision before evaluating changes by position. A live
date assignment also checks `calendarRevision`. Rejected writes do not mutate state.
Creation is not idempotent. A lost response or unknown commit outcome is not proof
of failure. A repeated POST may create a duplicate; do not automatically replay
it. Collection reads show current visible data, not proof of a particular creation.
After an uncertain update or deletion, a fresh read may also reflect later changes
or access loss.

Domain errors use `application/problem+json` with `status` (integer), `title`,
`detail` and `code` (strings). Only status, code and documented extension fields
carry machine-readable meaning. Standard Gateway and request-binding errors may
use their existing formats. Do not include hidden participant or record data in errors.

| HTTP | Code or source | Meaning |
|---|---|---|
| `400` | Request binding | Missing fields, invalid types, malformed identifiers or unsupported input |
| `400` | `invalid_record` | Invalid kind, title, description or empty change |
| `400` | `invalid_parties` | Empty side, invalid participant shape or invalid positional change |
| `400` | `character_participation_required` | Scoped creation omitted the selected character link |
| `400` | `invalid_character_reference` | New character link is absent, inaccessible or outside the campaign |
| `400` | `invalid_status` | Blank status name or unavailable status reference |
| `400` | `invalid_deadline` | Invalid live date, submitted historical text or attempted clearing of historical text |
| `400` | `invalid_calendar_month` | Requested due month does not exist |
| `401` | Gateway | Authentication required |
| `403` | `character_context_required` | Ordinary member omitted `characterId` on a record operation |
| `403` | `character_access_denied` | Character scope is unavailable to the caller |
| `403` | `journal_write_denied` | Visible record cannot be managed, character is read-only or caller cannot manage statuses |
| `404` | Campaign access | Campaign absent or hidden |
| `404` | `record_not_found` | Record absent or outside the authorized scope |
| `404` | `status_not_found` | Addressed status definition absent from this campaign |
| `404` | `calendar_not_found` | A live deadline or due-month read requires a configured calendar |
| `409` | `revision_conflict` | Stale record or status revision |
| `409` | `calendar_revision_conflict` | Stale calendar revision on a deadline write or due-month read |
| `409` | `journal_deadline_conflict` | Calendar rules would invalidate one or more live deadlines; includes `blockers` |
| `503` | `dependency_unavailable` | Required storage unavailable |
| `503` | `write_outcome_unknown` | Commit outcome unconfirmed; the write may have succeeded |

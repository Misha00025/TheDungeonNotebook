# Stage 1 — Calendar and journal HTTP contract

**Status:** Stage 1 target contract · **Date:** 2026-12-29. These sixteen operations complement the twelve campaign operations. This is not a description of the deployed API.

All paths start with `/api/campaigns/{campaignId}`. Campaign IDs are integers. Record and character IDs are UUIDs. JSON uses camelCase. POST and PUT use `application/json`. PATCH uses `application/merge-patch+json`: objects merge, arrays replace, omission preserves, `null` removes an optional value. Reject invalid final states and writes to managed fields. No revision fields, preconditions or request IDs.

Successful reads and updates return `200` unless stated. A creation returns `201` with the canonical resource address in `Location`. A `204` has no body. A protected request without authentication returns `401`; forbidden actions on a readable resource return `403`, absent or unreadable resources `404`, invalid input `400`, domain conflicts `409`, unavailable dependencies `503`. Service errors use Problem Details with a stable `code`.

## 1. Game dates

`GameDate` is `{year, month, day}` with three positive signed 32-bit integers. Years, months, days and weekdays start at 1. No time, timezone, real-world date conversion, calendar ID or revision. Month numbers refer to the ordered months present in the given year. Retaining a numerical date preserves its coordinates, not a month name after reordering.

## 2. Calendar

Members may read; campaign administrators, the matching `Group` and global `Admin` may write. The campaign has at most one calendar.

| Method and path | Request | Result |
|---|---|---|
| `GET /calendar` | — | `{"calendar":null}` if not configured, otherwise `{"calendar":state}` |
| `POST /calendar` | Complete `rules` and `currentDate` | `201` state; `409 calendar_already_exists` if present |
| `PUT /calendar` | Complete `rules` and `currentDate` | Replaced state |
| `PATCH /calendar` | Changes to `rules` or `currentDate`, or both | Updated state |
| `DELETE /calendar` | — | `204`; no journal changes |
| `GET /calendar/month?year=3&month=2` | Positive integer year and month | Month projection |
| `POST /calendar/commands` | `{"command":"shift","days":-2}` | Updated state after a signed 32-bit day shift |

Except for GET of the singleton and POST creation, operations require a configured calendar (`404 calendar_not_found`). The nullable wrapper is limited to the singleton GET. The state returned by writes has this shape; omit the calculated `currentWeekday` from requests:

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
  "currentDate": {"year":3,"month":2,"day":1},
  "currentWeekday": 4
}
```

`weekdays` and `months` are non-empty ordered arrays with non-blank names. At least one month has `ordinaryDays`. Every supplied day count is positive. Without a leap cycle all months require `ordinaryDays` and none may specify a non-null `leapDays`. With a cycle, `firstYear` and `interval` are positive integers; leap years begin at `firstYear` and repeat every `interval` years. A null ordinary length means leap-only; a null leap length means use the ordinary length. The anchor must be a valid date paired with a weekday in the configured week.

Validate the resulting rules, anchor and current date together. An invalid rule, anchor, explicitly submitted date, month, command or out-of-range shift returns `400` with `invalid_calendar_rules`, `invalid_calendar_anchor`, `invalid_calendar_date`, `invalid_calendar_month`, `invalid_day_command` or `calendar_shift_out_of_range`, respectively. If a rules-only change invalidates the unchanged current date, return `409 current_date_invalidated`. The caller can change both in one request. A journal deadline never blocks a calendar write.

Month projection for the example above:

```json
{
  "year": 3,
  "month": 2,
  "months": ["Ice","Thaw","Bloom","Harvest"],
  "dayCount": 2,
  "firstWeekday": 4,
  "previous": {"year":3,"month":1},
  "next": {"year":3,"month":3}
}
```

Adjacent references cross year boundaries and are `null` beyond the supported range. The projection contains no journal events.

## 3. Journal

`J` stands for `/journal`; `R` stands for `/journal/{recordId}`. Quests and promises share one resource, authorization model and lifecycle. There is no configurable status, journal settings resource, Markdown document or per-kind route.

| Method and path | Input | Result |
|---|---|---|
| `GET J` | Filters below | Visible Metadata array |
| `POST J` | Writable Metadata and optional `participants`, without Data | `201` full record; initial description `""` |
| `GET R` | — | Full record |
| `PUT R` | All replaceable Metadata | Metadata; does not replace participants or Data |
| `PATCH R` | Selected writable Metadata | Metadata; does not replace participants or Data |
| `DELETE R` | — | `204` |
| `PUT R/data` | `{"description":"Deliver the letter."}` | Data object |
| `PATCH R/data` | Data merge patch | Data object |
| `PUT R/participants/{side}` | Ordered array replacing `first` or `second` | Updated Metadata, or `204` if caller lost visibility |

### Record shapes

Create input:

```json
{
  "kind": "quest",
  "title": "Deliver the letter",
  "participants": [
    {"name":"The marshal","side":"first"},
    {"characterId":"c0777982-5575-48f1-b464-70b636f19108","side":"second"}
  ],
  "deadline": {"year":3,"month":2,"day":2}
}
```

Full record after a separate Data edit. Omit only `data` for Metadata, including list items:

```json
{
  "id": "fe72536a-d81d-41c8-96fb-df98a2621001",
  "authorId": 202,
  "kind": "quest",
  "title": "Deliver the letter",
  "closed": false,
  "deadline": {"year":3,"month":2,"day":2},
  "historicalDeadline": null,
  "participants": [
    {"name":"The marshal","side":"first"},
    {"characterId":"c0777982-5575-48f1-b464-70b636f19108","name":"Iva","side":"second"}
  ],
  "canManage": true,
  "data": {"description":"Deliver the letter."}
}
```

* `kind` is `quest` or `promise`, required at creation and immutable. `title` is a required non-blank string. `closed` is the only completion flag and defaults to `false`. The service manages `id`, `authorId`, `canManage` and historical text.
* Metadata and full records always include `authorId`: the player's user ID (signed integer) for a player entry or `null` for a GM entry.
* Replaceable Metadata is `title`, `closed` and `deadline`. PUT requires `title` and `closed`; an omitted numeric deadline clears. PATCH can clear `deadline` with `null`. `PATCH R` with `{"closed":true}` closes the record; `{"closed":false}` reopens it. Neither operation changes participants, dates or Data.
* The read projection includes `participants`; record PUT/PATCH does not replace them. Changing Data never changes Metadata or links. `description` is a string; use `""` to clear it.
* Save the initial Metadata and links together. Save a non-empty description at `R/data` after creation. If that write fails, retain the returned ID and retry only the Data edit; do not create a duplicate record.

### Access and participants

Administrators see and manage all records. For ordinary members, list only records linked to at least one readable character. `characterId` narrows this authorized set; it never grants access. Check that the selected character itself is readable before filtering; an absent or inaccessible character returns `404` even when the caller can read another character on the same record. For creation, require at least one linked character the caller can write. For edits, relationship replacement and deletion, require both authorship and write access to at least one currently linked character. Use those same rules for `canManage`. A member with no readable link cannot read the record by ID.

`participants` is a flat array, not two required lists. Each entry has `side` (`first` or `second`) and exactly one input identity: `characterId` or a non-blank `name`. Preserve order within each side. Either side may be empty. An administrator may omit the field or send `[]`; return `participants: []` for a record with no participants. A player must include at least one writable character on either side. Free names alone do not grant access.

Clients label `first` and `second` as requesters and performers for a quest, or people making and receiving the promise for a promise. Labels have no effect on access or validation.

A new character link requires a readable character in the same campaign. Reject malformed or unavailable links with `400 invalid_character_reference` without revealing the target. Return `side` for every entry. Include the current name and ID for a readable link, the name for a free name, and the name plus `restricted:true` without the ID for a restricted link. Do not accept `restricted` as input.

For side replacement, the URL supplies `side`; the body is an array of identities without a repeated side. `[]` clears that side. The other side is untouched. If an existing link on the addressed side is restricted, reject replacement by that caller with `403` rather than converting or dropping it. Other edits remain possible. Return `first` entries followed by `second` entries in their respective stored order. After replacement, recalculate visibility and `canManage` before returning anything. Deleting a character preserves its last name, side and position in place of each link. Deleting a record never deletes a character.

### Deadlines and collection reads

* `deadline` is a `GameDate` or `null`. On assigning a new or changed date, validate against the current calendar. Return `409 calendar_not_configured` if absent, `503` if the required store cannot be read and `400 invalid_deadline` for an impossible date. A concurrent calendar edit can make a stored date uninterpretable later. Do not revalidate an unchanged deadline on unrelated edits. No calendar revision is exchanged.
* Without a usable calendar, return the same coordinates. Display them numerically when no month name can be resolved. Never synthesize text on calendar changes. Imported `historicalDeadline` is read-only text, mutually exclusive with a numeric date; preserve it on unrelated edits and clear it only when assigning a new numeric deadline.
* `GET J` supports `characterId`, `kind`, `closed`, `search` on title, `sort` by title or ID, `order`, `offset`, `limit`. Combine distinct filters with AND. Use ascending title then ID by default. Deduplicate records before counting and paginating. Return `X-Total-Count` for the accessible filtered set when paginated.
* `GET J?year=3&month=2` replaces the dedicated due endpoint. Require both positive integers together. Filter the stored numeric coordinates, excluding historical text. Return normal Metadata, including `deadline.day`. A month grid combines this response with the calendar projection and shows only days that exist. Dates outside the current rules remain visible in the journal. Calendar changes never cause a write to the journal.

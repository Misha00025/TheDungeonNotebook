# Campaign journal

Paths are relative to `/api/campaigns/{campaignId}/journal`. Use JSON for POST and PUT and `application/merge-patch+json` for PATCH. There are no record revisions or configurable statuses. `closed` is independent of the deadline.

| Method and path | Request | Success |
|---|---|---|
| `GET` collection | Filters below | `200` metadata array |
| `POST` collection | `kind`, `title`, optional `closed`, `deadline`, `participants` | `201` full record and `Location` |
| `GET /{recordId}` | — | `200` full record |
| `PUT /{recordId}` | Replace editable metadata: `title`, `closed`, `deadline` | `200` metadata |
| `PATCH /{recordId}` | Only changed metadata fields | `200` metadata |
| `DELETE /{recordId}` | — | `204` |
| `PUT /{recordId}/data` | `{"description":"Deliver the letter."}` | `200` description object |
| `PATCH /{recordId}/data` | Changes to the description object | `200` description object |
| `PUT /{recordId}/participants/{side}` | Complete array for `first` or `second`, without `side` in each entry | `200` metadata, or `204` if visibility is lost |

Example full record (metadata responses omit `data`):

```json
{
  "id":"a90d0b32-418b-48ef-a3c1-0f476338fa25",
  "authorId":null,
  "kind":"quest","title":"Deliver the letter","closed":false,
  "deadline":{"year":3,"month":2,"day":2},"historicalDeadline":null,
  "participants":[{"name":"Keeper","side":"first"}],
  "canManage":true,"data":{"description":""}
}
```

Every list item, metadata response and full record includes `authorId`: the player's user ID or `null` for a GM entry. The service sets it at creation. Do not send it on writes, even as `null`. Later role changes do not change the stored author.

`kind` is `quest` or `promise` and cannot change. Supply a nonblank title. Create the record first, then write its description separately. An absent description reads as an empty string. If a description write fails, retry that write, not creation.

DELETE removes the record and its participant links in one SQL transaction. Only after a confirmed commit does the service attempt to remove the description from MongoDB. A cleanup failure does not change the `204` response or make the record readable again.

## Visibility and participants

Administrators can see and manage all records, including those without participants. Other members see records linked to a readable character. Creation requires a writable linked character; subsequent management requires both authorship and a writable link. `canManage` describes the caller's current rights.

For edits and deletion, an unreadable record returns `404`, just like a missing record. A caller who can see the record but cannot manage it receives `403`.

On creation each participant has `side` and either `characterId` or a free `name`. Entries retain their order within each side. An unreadable link exposes a display name and `restricted:true`, not its ID. Do not submit a redacted response as a replacement: replacing a side containing an inaccessible link returns `403`. Use `[]` to clear a fully accessible side. Editing metadata or description leaves both sides intact. Character deletion keeps the last known name in the same position.

## Lists and dates

Combine `characterId`, `kind`, `closed`, title `search`, and a `year`/`month` pair. An inaccessible or missing selected character returns `404`. Sort by `title` or `id`, with `order=asc|desc`. `offset` and `limit` paginate the visible matches; `X-Total-Count` counts matches before pagination.

Use `GET /api/campaigns/7/journal?year=3&month=2` for a month overlay. The result includes open and closed records with numeric deadlines, not undated records or imported historical text. Match `deadline.day` against the days present in the [calendar month](calendar.md).

A new numeric deadline must resolve in the current calendar. `deadline:null` clears a numeric deadline. Imported `historicalDeadline` is read-only; a new valid date can replace it. Calendar edits and deletion never rewrite journal dates. An unrelated edit preserves even a date that no longer exists in the current rules.

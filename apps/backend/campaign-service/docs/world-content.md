# World and system materials

Each campaign has two independent collections. Use the same operations on either collection `E`:

- `/api/campaigns/{campaignId}/world/materials`
- `/api/campaigns/{campaignId}/system/materials`

`R` is `E/{materialId}`. The campaign ID is an integer and the material ID is a UUID. A type is a label within a collection, not part of the address.

| Request | Result |
|---|---|
| `GET E` | `200` array of visible cards |
| `POST E` | `201` private card and `Location` pointing to `R` |
| `GET E/settings` | `200` ordered type list |
| `PUT E/settings` | `200` settings after replacing the type list |
| `PATCH E/settings` | `200` settings after applying the supplied changes |
| `GET R` | `200` visible card |
| `PUT R` | `200` card after replacing its writable fields |
| `PATCH R` | `200` card after applying the supplied changes |
| `DELETE R` | `204` after the SQL deletion commits |
| `GET R/content` | `200` main Markdown for a visible card |
| `PUT R/content` | `204` after replacing or clearing the main text |
| `GET R/secrets` | `200` GM-only Markdown |
| `PUT R/secrets` | `204` after replacing or clearing Secrets |

Campaign administrators, the matching Group and a trusted global Admin can manage and read all cards. Other members can read the type list and only public cards. The campaign's definition-read setting does not restrict system materials. Members get `403` for administrator-only actions. An inaccessible campaign, a private card requested by an ordinary member, and an ID outside the addressed collection all return `404`.

## Cards

List items, reads, creates and edits have the same JSON shape:

```json
{
  "id": "d702ae90-334f-4bfc-a4aa-4aebbb918dcd",
  "campaignId": 15,
  "title": "North Gate",
  "description": "",
  "typeKey": "location",
  "tags": ["bridge", "north"],
  "isPublic": false
}
```

Send `application/json` for POST and PUT. Both require a non-blank `title`, a string `description` and an array `tags` of non-empty strings. `""` is valid for the description, and `[]` for tags. Tag spelling, order and duplicates are preserved. `typeKey` is optional and must be an exact key in this collection or `null`. The response includes `typeKey` even when it is `null`.

POST assigns the ID and creates a private card without documents. Do not send `isPublic` on creation. Each POST is independent: do not replay a create blindly after `503 write_outcome_unknown`. PUT requires `isPublic` and clears an omitted `typeKey`. Neither operation accepts a request ID or revision.

Send `application/merge-patch+json` for PATCH. Omitted fields keep their values. For example, `{"isPublic":true,"typeKey":null}` makes the card public and clears its type without changing its tags. Arrays replace the entire list. Duplicate, unknown and read-only fields are rejected.

## Search and pagination

`GET E?search=gate&typeKey=location&tag=north&limit=10` combines all three filters. Search trims the query and matches a literal case-insensitive substring in the title, description or a single tag. Blank search terms do not filter. `typeKey` and `tag` are exact, case-sensitive matches. Multiple matching tags do not duplicate a card.

Sort by `title` (default) or `id`, with `order=asc` (default) or `desc`. Title ties use ascending ID. `offset` starts at zero and `limit` must be positive when supplied. Without a limit the response includes all remaining results. Supplying either pagination parameter adds `X-Total-Count` for the visible filtered set before pagination.

## Collection settings

`GET E/settings` returns `{"types":[{"key":"rule","name":"Правило"}]}` for a system collection with no saved settings. The initial world list contains `lore` (Лор), `organization` (Организация) and `location` (Локация), in that order. A saved empty list stays empty. Reading defaults does not create a settings document.

Administrators can replace the list with PUT (`application/json`) or PATCH (`application/merge-patch+json`). PUT requires `types`; PATCH with `{}` leaves it unchanged. When present, `types` replaces the whole list. Send `{"types":[]}` to remove all unused types when no materials have a selection. `null` is invalid.

Each entry must contain only `key` and `name`, both non-blank strings. Keys must be unique within the collection and are case-sensitive. Keep the key when renaming or reordering a type. Changing the key counts as removal and addition.

If a removed key is still selected, no part of the change is saved. The service returns `409` with `code: "setting_option_in_use"`, `key` and `usageCount`. The first conflict in the previous list order wins. The count includes private and public cards in this campaign and collection only. Clear or change those selections before removing the type.

## Markdown documents

Use `text/markdown; charset=utf-8` for PUT requests and expect the same media type on successful GETs. Send the text directly, not a JSON string or object. Whitespace and line endings are preserved. A zero-byte PUT clears the addressed document. An absent document on an accessible card reads as `200` with zero bytes. A storage failure is not an empty document.

Administrators can read and write both documents on private and public cards. Other members can read only the main text of a public card. They get `404` for private main text and `403` for Secrets or either write. Editing a document changes neither the other document nor the card's visibility. There are no document revisions, PATCH or DELETE operations.

After creating a card, use its returned address for subsequent document writes. If a write fails, keep the card ID and resolve the state of that document before retrying.

## Storage and deletion

The active SQL tables are `WorldMaterial` and `SystemMaterial`. MongoDB stores each campaign's settings separately in `worldMaterialSettings` and `systemMaterialSettings`. Cards and search results contain no Markdown.

After a confirmed deletion the service attempts to remove the material's main and GM files independently. Campaign deletion removes both live collections and attempts to clear their settings and the campaign's directory under `WorldContent:RootPath/content`. Cleanup failures do not undo a committed deletion. The [migration sources](../README.md#startup-and-migration) are not cleanup targets.

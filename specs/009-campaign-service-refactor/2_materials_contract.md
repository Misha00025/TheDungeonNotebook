# Stage 2 — World and system material HTTP contract

**Status:** Target contract for review · **Date:** 2026-12-31

This contract replaces the [current material interface](../../apps/backend/campaign-service/docs/world-content.md) for both collections. It does not describe the deployed API.

## 1. Addresses and operations

`E` denotes exactly one of these collection paths. `R` is `E/{materialId}`. `campaignId` is the integer campaign ID; `materialId` is a UUID. Neither the type key nor the display name is part of the address.

| Collection | `E` | PAT grant prefix |
|---|---|---|
| World | `/api/campaigns/{campaignId}/world/materials` | `world` |
| System | `/api/campaigns/{campaignId}/system/materials` | `system` |

The same 13 operations apply to each collection. The last column gives the suffix of the required personal access token (PAT) grant, not a substitute for campaign authorization. For example, `read` on world materials means `world.read`.

| Method and path | Request | Success | PAT |
|---|---|---|---|
| `GET E` | Selection in §3 | `200` array of visible Metadata | `read` |
| `POST E` | Creation fields in §2 | `201` Metadata and `Location: E/{newId}` | `create` |
| `GET E/settings` | — | `200` effective collection settings | `read` |
| `PUT E/settings` | Complete settings | `200` resulting settings | `update` |
| `PATCH E/settings` | Settings merge patch | `200` resulting settings | `update` |
| `GET R` | — | `200` Metadata | `read` |
| `PUT R` | Complete writable Metadata | `200` resulting Metadata | `update` |
| `PATCH R` | Metadata merge patch | `200` resulting Metadata | `update` |
| `DELETE R` | No body | `204` | `delete` |
| `GET R/content` | — | `200` main Markdown | `read` |
| `PUT R/content` | Raw Markdown, including empty text | `204` | `update` |
| `GET R/secrets` | — | `200` GM Markdown | `read` |
| `PUT R/secrets` | Raw Markdown, including empty text | `204` | `update` for replacement; `delete` for clearing |

JSON uses camelCase. Send `application/json` for JSON POST and PUT, `application/merge-patch+json` for PATCH. A `204` has no body. No `requestId`, revisions, expected versions, ETags, creation lookup, `kind`, `scope`, `/body`, `/data` or document DELETE. Do not send legacy fields on the replacement routes.

## 2. Material Metadata

The list item, single read, creation response and Metadata update response all have the same shape. There is no `material`, `metadata`, `data` or `permissions` wrapper and no embedded document.

```json
{
  "id": "d702ae90-334f-4bfc-a4aa-4aebbb918dcd",
  "campaignId": 15,
  "title": "North Gate",
  "description": "The last crossing before the pass.",
  "typeKey": "location",
  "tags": ["bridge", "north", "old road"],
  "isPublic": false
}
```

| Field | Rule |
|---|---|
| `id`, `campaignId` | Read-only. The server assigns the UUID and obtains the campaign from the path. |
| `title` | Required non-blank string. |
| `description` | Required string; `""` is valid. |
| `tags` | Required array of non-empty strings; `[]` is valid. Preserve spelling, order and repeated values. No tag IDs, prior registration or vocabulary. |
| `typeKey` | Optional on write. A non-blank string identifying one type in this campaign and collection, or `null` for no type. Always present in responses, including when `null`. |
| `isPublic` | Boolean visibility, not an editorial state. Creation retains the GM-only default. Writable on PUT and PATCH. |

**POST** accepts `title`, `description`, `tags` and optional `typeKey`. It returns `isPublic: false`. A create-only grant does not confer authority to make a material public. The material already exists and is usable without either document.

**PUT** requires `title`, `description`, `tags` and `isPublic`. Omitted `typeKey` clears the selection. **PATCH** changes only supplied writable fields. `{"typeKey":null}` clears the type, `{"tags":[]}` clears tags and `{"isPublic":false}` restricts visibility without changing either document. Omission preserves a value. Arrays replace as a whole; `null` is invalid for required fields. Neither form changes the material's ID, campaign or collection.

Reject duplicate JSON properties, unknown or read-only fields and invalid resulting states. A type key is scoped to the collection in the URL. A matching name, another campaign's setting or a type in the other collection cannot establish that a key is valid here.

## 3. Selection

`GET E` accepts the following parameters independently. Combine different filters with AND. With no filters, include all accessible materials in the addressed collection, including untyped ones.

| Parameter | Meaning |
|---|---|
| `search` | Trim the query. A non-empty term matches a literal case-insensitive substring in the title, description or any one tag. No wildcard syntax or document search. |
| `typeKey` | Exact, case-sensitive match on the stored key. An unknown key yields an empty selection. |
| `tag` | Exact, case-sensitive match on one tag, not a substring or a search in serialized JSON. |
| `sort`, `order` | `title` (default) or `id`; `asc` (default) or `desc`. Break title ties by ascending ID. |
| `offset`, `limit` | Nonnegative offset, positive limit. Omitted offset is zero; omitted limit means all remaining rows. |

For example, `GET /api/campaigns/15/world/materials?typeKey=location&tag=north&search=gate&limit=10` selects visible locations tagged `north` that also match `gate`. A record matching multiple tags appears once. With either pagination parameter, return `X-Total-Count` for the visible filtered set before pagination, including on an empty page. Return a JSON array, not a pagination envelope.

## 4. Collection settings

The complete initial world settings are:

```json
{
  "types": [
    { "key": "lore", "name": "Лор" },
    { "key": "organization", "name": "Организация" },
    { "key": "location", "name": "Локация" }
  ]
}
```

The complete initial system settings are:

```json
{
  "types": [
    { "key": "rule", "name": "Правило" }
  ]
}
```

- GET returns the effective list in the configured order. It includes unused types but no usage counts or material details. Defaults apply only when no settings have been saved. `{"types":[]}` is a valid saved list, not a request to restore defaults.
- PUT requires `types`. PATCH without `types` preserves the list. When supplied, `types` replaces the entire array in either operation. Reject `null`, missing entry fields, blank keys or names and duplicate keys. Entries contain only `key` and `name`.
- Supply a stable string key when adding a type. Compare keys exactly within this list. The service does not derive keys from a name or index. Rename by changing `name` and retaining `key`; reorder by sending the new sequence. The initial types have no special protection.
- Changing a key removes one option and adds another. Reject the entire settings change if a removed key is still referenced. Return `409 setting_option_in_use` with the first such `key` in the previous list order and `usageCount` for that key across **all** materials in this campaign and collection. Reassign or clear those selections before removing the type.

## 5. Documents and access

Use `text/markdown; charset=utf-8` for successful document GET responses and document PUT requests. Transfer raw text, not a JSON string or envelope. Preserve whitespace, line endings and non-ASCII text. For an accessible material, a missing document reads as `200` with zero bytes. A zero-byte PUT clears only the addressed document; whitespace is not empty. No document operation creates the material or changes its visibility.

An administrator is an administrator member of the campaign, its matching `Group` or a trusted global `Admin`. Public means visible **within the campaign**, never anonymously. The campaign's definition-read setting does not govern system materials.

| Action | Administrator | Ordinary campaign member |
|---|---|---|
| Read collection settings | Full list | Full list |
| List, search, count, read Metadata or main Content | All materials in the collection | Only `isPublic: true` |
| Read Secrets | Allowed, regardless of `isPublic` | Forbidden, even for public materials |
| Create, edit, change visibility, write documents, delete, change settings | Allowed | Forbidden |

Enforce campaign access first. A non-member or nonmatching group gets `404`. A member requesting a GM-only card or main document gets `404`. For administrator-only actions, including reading Secrets, deny ordinary members with `403` before checking whether the target file exists. An authorized caller addressing an absent material, the wrong collection or a different campaign's material gets `404`.

PATs must also match the campaign restriction and the exact operation in §1. A clear of Secrets replaces the previous secret deletion operation; a delete-only grant cannot write non-empty text. A grant in one domain never applies to the other. The Gateway retains its authentication and `insufficient_scope` responses.

## 6. Failures

Service failures use Problem Details with a machine-readable `code`. A failed read is never a successful empty response. A failed document write or clear is not a successful deletion of the material.

| Status | Codes and meaning |
|---|---|
| `400` | `invalid_request`, `duplicate_field`, `non_writable_field` for malformed or unsupported input; `invalid_title`, `invalid_material`, `invalid_material_type`, `invalid_settings` for an invalid resulting value or selection |
| `400` | `invalid_sort`, `invalid_order`, `invalid_offset`, `invalid_limit` for invalid selection parameters |
| `401` / `403` / `404` | `authentication_required` / `forbidden` / `not_found` as scoped above |
| `409` | `setting_option_in_use` with `key` and integer `usageCount` |
| `500` | `internal_error` for corrupt stored values or an unexpected service failure |
| `503` | `dependency_unavailable` for a required unavailable store; `write_outcome_unknown` when the service cannot confirm whether a write took effect |

Do not blindly replay a POST with an unknown outcome. If an independent text edit fails after a successful creation, keep the returned ID and retry only the failed part after resolving its state.

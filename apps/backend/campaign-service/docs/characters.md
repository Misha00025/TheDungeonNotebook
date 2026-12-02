# Characters, assignments, and sheets

All routes are scoped to `/api/campaigns/{campaignId:int}` and use the shared JSON `X-Subject` header described in [the API overview](README.md). A campaign admin is a global Admin, matching Group, or User campaign member whose membership is admin. User access to a character requires direct assignment. An assignment with `canWrite=false` permits reading the character and sheet but not writing. Group access remains scoped to its campaign. Other-campaign or non-member campaign access is hidden as `404`; a campaign member who is not assigned to a specific character receives `403`.

Character custom virtual fields, formula overrides, and the computed-sheet response are documented in [formulas, virtual fields, and computed sheets](formulas.md).

## Character metadata

```json
{"id":"4abe7cae-3a0a-42f3-82bf-75347f96daf2","campaignId":7,"name":"Mira","importance":"Background","metadataRevision":1}
```

Importance is `Background`, `Secondary`, or `Key` (numeric enum values `0`, `1`, `2` are also accepted). New characters default to `Characters:DefaultImportance` (`background`); POST can explicitly provide another valid value. PUT requires importance.

## `GET /api/campaigns/{campaignId}/characters`

Returns `200` metadata array. Admins receive all characters; Users receive only directly assigned characters. A matching Group has campaign-admin access. A User who is a campaign member but has no direct assignments receives an empty array.

## `POST /api/campaigns/{campaignId}/characters`

Admin only. Required body fields: `requestId` (non-empty GUID) and `name` (non-whitespace string). `importance` is optional and must be a known enum value when supplied. The request has no template selector: character creation checks that the campaign's canonical template metadata exists and creates the character in that campaign. Character ID is an independent server-generated GUID; `requestId` is only the retry identity. The service creates an empty Mongo sheet without copying template values, then publishes SQL metadata. Success is `201 Created` with a metadata DTO.

An atomic Redis reservation scopes the `requestId` to campaign and verified admin subject. The accepted command fingerprint covers normalized `name` and resolved `importance`; the request body is not stored. Repeating the same request and payload while running returns `409 operation_in_progress`; after completion it returns the same metadata DTO with `201` without writing again. Reusing the ID with a different accepted payload returns `409 request_id_conflict`. An unknown write or an unconfirmed result returns `503 operation_outcome_unknown`; Redis admission failure returns `503 dependency_unavailable` before Mongo/SQL writes. No SQL fallback, automatic retry, key release, or prepared-sheet cleanup is performed.

## `GET /api/campaigns/{campaignId}/characters/creation/{requestId:guid}`

Admin only. Returns `200` with `{"requestId":"...","state":"running|completed|unknown","result":null}`. A completed result is the original character metadata DTO. The route checks current admin access and reads only this subject/campaign operation. Missing or expired operation returns `404 operation_not_found`; this is not evidence that no character was published. Running is a Redis lease state and does not guarantee that a handler is currently alive. Unknown outcomes never expose the internal owner or fingerprint.

## `GET /api/campaigns/{campaignId}/characters/{characterId:guid}`

Returns `200` metadata to an admin or a directly assigned User. A campaign member without an assignment receives `403`; missing character or another campaign's character returns `404`.

Read the current subject's effective character permissions with [`GET /api/campaigns/{campaignId}/characters/{characterId}/permissions`](permissions.md). A read-only assignment can read its own permissions; this does not open the admin-only assignment list.

## `PUT /api/campaigns/{campaignId}/characters/{characterId:guid}`

Admin or an assigned User with `canWrite=true`. Body requires `name` (non-whitespace), `importance` (known enum), and `expectedRevision` (int64 >= 1). Success is `200` metadata with incremented `metadataRevision`; stale revision is `409`; missing character is `404`; missing write permission is `403`. This is SQL-only and does not change Mongo content revision.

## `DELETE /api/campaigns/{campaignId}/characters/{characterId:guid}?expectedRevision={revision}`

Admin only. `expectedRevision` is required int64 >= 1 and is compared with character `metadataRevision`. Success is `204`; missing character is `404`; stale revision is `409`; non-admin is `403`. Deletion removes the character's sheet, assignments, item/skill instances, local item/skill content, and add receipts, while preserving shared item/skill definitions and all other characters. Mongo content is removed by revision CAS before SQL dependents and character metadata are deleted in one SQL transaction under the character row lock. SQL and Mongo do not share a transaction; if an outcome cannot be confirmed the service returns `503 deletion_outcome_unknown`, leaves SQL metadata available for retry where SQL rolled back, and treats already-absent Mongo documents as cleaned.

## `GET /api/campaigns/{campaignId}/characters/{characterId:guid}/sheet`

Admin or directly assigned User, regardless of `canWrite`. Returns `200` effective sheet only; it never returns the stored raw `BaseValues` array. The response contains character `contentRevision`, current campaign `templateContentRevision`, character `description`, and active base-field definitions from the campaign's single template with `effectiveValue` and `isExplicit`.

For an active field, a stored value is explicit only when field ID, `typeRevision`, and value type match and the value remains compatible with current options. Otherwise the current campaign template value is returned. If any key in an explicit single- or multi-choice record was removed from current options, the entire explicit record is incompatible and the complete template fallback is returned. GET never copies template defaults, writes Mongo content, cleans incompatible values, or exposes values for deleted fields.

## `PUT /api/campaigns/{campaignId}/characters/{characterId:guid}/description`

Admin or assigned User with `canWrite=true`. Body requires `description` (string; empty allowed) and `expectedRevision` (int64 >= 1). It replaces only the description, preserving all saved base values including hidden/incompatible entries, custom virtual fields, and formula overrides. Success is `200` with `{"contentRevision":2}`; stale content revision is `409`.

## Character Markdown content

`GET /api/campaigns/{campaignId}/characters/{characterId:guid}/content` is available to an admin or directly assigned User, including read-only assignments. It returns `200` with `{"body":null,"contentRevision":1}` when no page exists, or the stored Markdown body otherwise. This is a separate Markdown page, not the short character `description`; it does not change the `/sheet`, `/computed-sheet`, metadata, or list DTOs.

`PUT /api/campaigns/{campaignId}/characters/{characterId:guid}/content` requires an admin or assigned User with `canWrite=true`. The body requires non-whitespace `body` and `expectedRevision` (int64 >= 1). It replaces only the Markdown page and returns the same `{body, contentRevision}` envelope with the incremented shared character-sheet `contentRevision`. Stale revisions return `409 content_revision_conflict`.

`DELETE /api/campaigns/{campaignId}/characters/{characterId:guid}/content?expectedRevision={revision}` has the same write permission and requires `expectedRevision` (int64 >= 1). It returns the same envelope with `body:null`. Deleting an existing page increments the shared revision; deleting when no page exists still validates the expected revision and returns the current revision without incrementing it. All these operations preserve short description, base values, custom virtual fields, and formula overrides. Older Mongo sheet documents without `body` are read as `null`; no migration is required.

The current Gateway PAT policy permits these routes with the existing `characters.read`, `characters.update`, and `characters.delete` grants for GET, PUT, and DELETE respectively; it adds no grants and does not bypass campaign scope or these service access checks. TDN MCP exposes `get_character_content`, `replace_character_content`, and `delete_character_content` for the same routes. The replacement accepts non-whitespace Markdown and uses full replacement without a preliminary read or automatic retry; for an unknown write outcome, read the page before deciding whether further action is safe. The page and short `description` remain separate, while both use the character sheet `contentRevision`.

## `PUT /api/campaigns/{campaignId}/characters/{characterId:guid}/base-values/{fieldId:guid}`

Admin or assigned writer. Body requires native JSON `value` and `expectedRevision` (int64 >= 1). The field must be currently active in the campaign's single template or the request returns `404`; incompatible values/options return `400`. The service reads the current template and sheet, replaces only that field's explicit record (using server-owned current type and `typeRevision`), preserves every other stored record, including custom virtual fields and formula overrides, and atomically replaces the Mongo document at the expected revision. Success returns `200` effective sheet with the new revision; stale content revision is `409`.

Values are native JSON: `Integer` is int64 and accepts integral forms such as `1.0`; `Number` is finite double without rounding; `String` includes the empty string; `Boolean` includes false; `SingleChoice` is one existing option key; `MultiChoice` is a unique array of existing keys and may be empty. JSON null is not a value for these field types.

## `DELETE /api/campaigns/{campaignId}/characters/{characterId:guid}/base-values/{fieldId:guid}?expectedRevision={revision}`

Admin or assigned writer. `expectedRevision` is required int64 >= 1. Only a currently active field can be reset; otherwise return `404`. The explicit entry is removed, leaving every other record untouched, and the template fallback becomes effective. Success is `200` with the effective sheet. If the field has no explicit entry, the operation is a successful no-op and does not increment content revision. A stale revision returns `409`.

## `GET /api/campaigns/{campaignId}/characters/{characterId:guid}/assignments`

Admin only. Returns `200` with assignment DTO array. Missing character is `404`; other campaign access is `404`; non-admin campaign member is `403`.

## `PUT /api/campaigns/{campaignId}/characters/{characterId:guid}/assignments/{userId:int}`

Admin only. The path `userId` must identify a current member of this campaign; absent membership returns `404`. Body requires `canWrite` (boolean, including false) and `expectedRevision` (int64 >= 0). Zero is insert-only: success `201 Created` with assignment DTO; an existing assignment is `409`. A positive revision updates via SQL CAS: success `200` with incremented assignment `metadataRevision`; missing assignment is `404`; stale revision is `409`. There is no remote account lookup or one-owner rule.

## `DELETE /api/campaigns/{campaignId}/characters/{characterId:guid}/assignments/{userId:int}?expectedRevision={revision}`

Admin only. `expectedRevision` is required int64 >= 1. Success is `204`; missing assignment/character is `404`; stale revision is `409`; non-admin is `403`.

Character assignments use restrictive foreign keys to campaign membership. Explicitly delete a member's character assignments before deleting that campaign membership; otherwise membership deletion returns `409` (`member_has_assignments`). Character deletion explicitly removes only assignments owned by that character.

## Publication, revisions, and failures

Character Mongo sheets are inserted first with content revision 1 and never upserted; SQL metadata is published only after sheet preparation, both using the independent server-generated character ID. Template metadata is created with its campaign, and template content is optional until first update, which creates it at revision 1 from logical revision 0. Character sheet operations always use the current campaign template; no public template ID or character-to-template selector exists. Redis running leases are refreshed only by the owner; loss of ownership stops subsequent writes. Once a subject write has started, an unconfirmed result is recorded as unknown where Redis is available. Redis-only idempotency cannot guarantee exactly-once behavior across Redis loss, process pauses, or lease expiry; it does not add SQL fencing. Prepared content is not automatically deleted. DB/Mongo details and credentials are not exposed.

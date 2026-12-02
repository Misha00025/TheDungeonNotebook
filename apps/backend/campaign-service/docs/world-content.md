# World materials

World materials are campaign-scoped records in the SQL `WorldMaterials` table, separate from item and skill catalogs. The supported `kind` path values are exactly `locations`, `organizations`, and `lore`.

All endpoints are under `/api/campaigns/{campaignId}/world/{kind}`:

| Method and path | Contract |
| --- | --- |
| `GET /` | List visible cards; optional `?search=` searches titles, descriptions, and individual tags. Bodies are not read. |
| `POST /` | Create with `requestId`, `title`, `description`, `tags`, and `body`. Publication starts false. Returns `201` and the material card/body version. |
| `GET /creation/{requestId}` | Administrator-only creation status, scoped to current subject and campaign. |
| `GET /{id}` | Read one visible material card. |
| `PUT /{id}` | Update `title`, `description`, `tags`, `isPublished`, and `expectedRevision`. |
| `DELETE /{id}?expectedRevision=` | Delete the metadata row and then remove its body file. |
| `GET /{id}/body` | Read `{ body, bodyVersion }`. |
| `PUT /{id}/body` | Update `{ body, expectedVersion }`; returns the body and its new version. |
| `GET /{id}/secrets` | Administrator-only read returning `{ body, bodyVersion }`; an absent secret returns `{ body: null, bodyVersion: null }` without creating a file. |
| `PUT /{id}/secrets` | Administrator-only update with `{ body, expectedVersion }`. `body` is required and may be empty; `expectedVersion` is required but may be `null` to create only when no secret exists. A non-empty SHA-256 version updates only on a match. Returns the saved body and version. |
| `DELETE /{id}/secrets?expectedVersion=` | Administrator-only deletion of the secret file if its non-empty SHA-256 version matches; returns `204`. |

Titles must contain non-whitespace characters. Description, tags, and body are required; description and body may be empty. Tags are non-empty strings and are preserved as supplied. Search trims surrounding whitespace and treats an absent or empty value as an ordinary list; otherwise it matches a literal substring using ordinal, case-insensitive comparison in the title, description, or any individual tag. The `tag` query parameter is not supported. Metadata revisions and body versions are independent. Body versions are lowercase hexadecimal SHA-256 of the file's UTF-8 bytes.

Creation requires current campaign-administrator access before Redis reservation. The request's `requestId` identifies the idempotent operation; a separate server-generated GUID identifies the SQL material and its body, secret, and lock paths. POST retains its existing `201` response shape `{ material, bodyVersion }` and `Location`, and a matching retry replays the original response snapshot. `GET /creation/{requestId}` returns `{ requestId, state, result }`, where a completed `result` has the same `WorldMaterialCreatedDto` shape and running/unknown states have `result: null`. Status and replay require current campaign-admin access and are scoped by material family, campaign, and subject.

The status result is the existing POST result, not a copy of the request body or secret:

```json
{
  "requestId": "operation-guid",
  "state": "completed",
  "result": {
    "material": {
      "id": "server-generated-resource-guid",
      "campaignId": 7,
      "kind": "locations",
      "title": "The Ashen Keep",
      "description": "A fortress above the pass.",
      "tags": ["fortress"],
      "isPublished": false,
      "metadataRevision": 1
    },
    "bodyVersion": "lowercase-sha256"
  }
}
```

Redis stores the operation fingerprint and the original metadata/body-version response snapshot for the configured retention (five minutes by default); it does not store the submitted body, secret content, credentials, or tokens. The fingerprint covers the complete accepted payload (`title`, `description`, ordered `tags`, and `body`) without trimming or otherwise normalizing those values. Changed payload under the same request ID returns `409 request_id_conflict`; a matching active operation returns `409 operation_in_progress`. Missing or expired status returns `404 operation_not_found`, which does not prove that no material was published. Publication errors identify the server resource GUID separately from the operation `requestId`.

Campaign access is required. Campaign administrators (campaign master, matching Group, or global Admin) can create, edit, publish, delete, and read all materials. Other campaign members can read only published materials. Non-members follow the existing campaign `404` access contract. Unknown kinds and unavailable/unpublished materials are `404`.

Each body is stored as UTF-8 Markdown at `{WorldContent:RootPath}/{campaignId}/{guid}.md`; the administrator-only secret is a separate UTF-8 Markdown file at `{WorldContent:RootPath}/{campaignId}/{guid}.gm.md`. Secret content is not included in cards, search, or publication. Titles, kinds, and request paths do not form filesystem paths. The default root path is the relative `world-content`. The existing per-material lock file serializes creation, body/secret replacement, and deletion across processes. Deleting a material removes its regular and secret body files; deleting a campaign removes its campaign directory recursively. SQL metadata and files do not share a transaction. A failed SQL publication with an unknown outcome returns `publication_outcome_unknown` and retains the prepared file. Missing published regular body files are content errors, not empty bodies. Secret operations require campaign access and administrator rights; members receive `403` before secret-file existence is checked, while non-members retain the campaign `404` access contract.

The route proxy definitions are in the Gateway [`routes.yaml`](../../api-gateway/configs/routes.yaml), with the routing overview in [`gateway.md`](gateway.md).

## System rules

System rules reuse the same metadata, publication, revision, Markdown body, and administrator-only secret behavior. They are stored in `WorldMaterials` with `Scope = system` and `Kind = rules`; existing world records retain the default `Scope = world`. The system API has the fixed base path `/api/campaigns/{campaignId}/system/materials/rules`; it does not accept a kind selector.

| Method and path | Contract |
| --- | --- |
| `GET /` and `POST /` | List visible rules (optional `search`) and create an unpublished rule using the same request and response DTOs as world materials. |
| `GET /creation/{requestId}` | Administrator-only creation status with the same operation/result contract as world materials. |
| `GET /{id}` and `PUT /{id}` | Read a visible card and update/publish it using the same metadata revision contract. |
| `DELETE /{id}?expectedRevision=` | Delete rule metadata and both existing Markdown files. |
| `GET /{id}/body` and `PUT /{id}/body` | Read or replace the Markdown body using its independent SHA-256 body version. |
| `GET /{id}/secrets`, `PUT /{id}/secrets`, `DELETE /{id}/secrets?expectedVersion=` | Administrator-only secret operations, with the same version contract as world materials. |

Campaign administrators can create, edit, publish, and read drafts. Other members can read only published rules; they cannot write or access secrets. Rule creation uses its own `system.rules.create` idempotency scope and the same server-generated resource ID, snapshot replay, five-minute default retention, and status authorization behavior. Campaign deletion continues to remove every material scope and the shared campaign directory. Bodies remain at the existing `WorldContent:RootPath/{campaignId}/{guid}.md` and `.gm.md` paths; the root configuration and volume are unchanged.

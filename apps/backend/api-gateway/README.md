# API Gateway

Сборка из корня репозитория:

```bash
make build-api-gateway
```

Локальный endpoint: http://localhost:5000

[Campaign Service API](../campaign-service/docs/README.md) · [Users API](../users-service/README.md) · [Configured routes](configs/routes.yaml) · [Historical HTML reference](../../../docs/api/index.html)

Gateway validates tokens through Account Service and the external provider configured there.

Personal access tokens (PATs) use the same Bearer header and are revalidated by Account Service on every request. PAT permissions are enforced in the Gateway against the actual matched FastAPI route template and method; routes absent from the policy are denied. Campaign scope is checked against the canonical positive `campaignId` route parameter. Every PAT response uses `Cache-Control: no-store`; PATs sent to public or otherwise unregistered routes are rejected before the route handler runs.

The PAT route policy is in [`pat_policy.py`](pat_policy.py). Its allowed operations are:

| Grant | Allowed operations |
|---|---|
| `characters.read` | Character lists, character data/sheets, custom virtual fields and overrides, and character item/skill reads |
| `characters.create` | Character creation, skill assignment, and item assignment when combined with `characters.update` |
| `characters.update` | Character updates, base values, custom virtual fields/overrides, character item/skill attributes and item quantity, and skill activation commands |
| `characters.delete` | Character, base-value, override, item, and skill deletion |
| `world.read` | Location, organization, and lore collection/resource/body/secrets reads |
| `world.create` | Location, organization, and lore creation |
| `world.update` | Location, organization, and lore updates, including publishing and secrets replacement |
| `world.delete` | Location, organization, and lore/secrets deletion |
| `system.read` | Template, view, formula, and published system-rule reads |
| `system.create` | View, formula, and system-rule creation |
| `system.update` | Template, view, formula, and system-rule updates |
| `system.delete` | View, formula, and system-rule deletion |
| `catalog.read` | Item/skill definitions, definition content, schemas, group summaries/configuration, and group entries |
| `catalog.create` | Item/skill definition creation |
| `catalog.update` | Item/skill metadata/content, full schema replacement, and full group-configuration replacement |
| `catalog.delete` | Item/skill definition deletion |

`GET /api/campaigns` is discovery and requires any valid, non-empty PAT grant set. For a campaign-scoped PAT, the Gateway validates the response and returns only the matching campaign. Other campaign-root operations, catalog routes not listed below, member/assignment and permission endpoints, users, `whoami`, presentation routes, and system definition routes not listed above are not PAT-enabled. `GET /api/campaigns/{campaignId}/system/views/{viewId}/sources` requires both `system.read` and `characters.read`. System definitions and rules use explicit routes below `/api/campaigns/{campaignId}/system`; no general `/system` or presentation permission is granted. Full-replacement updates retain their existing service semantics.

Catalog PAT access covers only the exact existing item and skill routes below. Each row represents two distinct registered method/path pairs:

| Method | Item path | Skill path | Grant |
|---|---|---|---|
| `GET` | `/api/campaigns/{campaignId}/catalog/items` | `/api/campaigns/{campaignId}/catalog/skills` | `catalog.read` |
| `GET` | `/api/campaigns/{campaignId}/catalog/items/{entryId}` | `/api/campaigns/{campaignId}/catalog/skills/{entryId}` | `catalog.read` |
| `GET` | `/api/campaigns/{campaignId}/catalog/items/{entryId}/content` | `/api/campaigns/{campaignId}/catalog/skills/{entryId}/content` | `catalog.read` |
| `GET` | `/api/campaigns/{campaignId}/catalog/items/attributes` | `/api/campaigns/{campaignId}/catalog/skills/attributes` | `catalog.read` |
| `GET` | `/api/campaigns/{campaignId}/catalog/items/groups` | `/api/campaigns/{campaignId}/catalog/skills/groups` | `catalog.read` |
| `GET` | `/api/campaigns/{campaignId}/catalog/items/groups/configuration` | `/api/campaigns/{campaignId}/catalog/skills/groups/configuration` | `catalog.read` |
| `GET` | `/api/campaigns/{campaignId}/catalog/items/groups/{groupId}/entries` | `/api/campaigns/{campaignId}/catalog/skills/groups/{groupId}/entries` | `catalog.read` |
| `POST` | `/api/campaigns/{campaignId}/catalog/items` | `/api/campaigns/{campaignId}/catalog/skills` | `catalog.create` |
| `PUT` | `/api/campaigns/{campaignId}/catalog/items/{entryId}` | `/api/campaigns/{campaignId}/catalog/skills/{entryId}` | `catalog.update` |
| `PUT` | `/api/campaigns/{campaignId}/catalog/items/{entryId}/content` | `/api/campaigns/{campaignId}/catalog/skills/{entryId}/content` | `catalog.update` |
| `PUT` | `/api/campaigns/{campaignId}/catalog/items/attributes` | `/api/campaigns/{campaignId}/catalog/skills/attributes` | `catalog.update` |
| `PUT` | `/api/campaigns/{campaignId}/catalog/items/groups` | `/api/campaigns/{campaignId}/catalog/skills/groups` | `catalog.update` |
| `DELETE` | `/api/campaigns/{campaignId}/catalog/items/{entryId}` | `/api/campaigns/{campaignId}/catalog/skills/{entryId}` | `catalog.delete` |

These are exact route grants, not a prefix-wide catalog permission. Campaign Service continues to enforce campaign access, hidden-definition visibility, creator/admin access, and revisions. Schema and group PUTs remain full replacements and require only `catalog.update`. `catalog.*` grants do not authorize `/characters/{characterId}/items/create` or `/skills/create`; inventory assignment remains under the existing character grants. Definition deletion retains the catalog cascade: attached instances and their local content, and explicit group references are removed, while other definitions and characters remain. See the Campaign Service [catalog contract](../campaign-service/docs/catalog.md).

PATs can be selected and managed through the Account API exposed by the BFF. This does not imply PAT support in the Web UI.

## Campaign Service routes

Campaign Service routes are forwarded one-to-one under `/api/campaigns/...`; the upstream path is identical to the external path. Protected routes use the existing Account Service authentication and forward only the verified `X-Subject`. This includes `GET /api/campaigns/{campaignId}/permissions` and `GET /api/campaigns/{campaignId}/characters/{characterId}/permissions`; neither has parameter injection. Gateway does not inject `userId` or rewrite request bodies and does not wrap campaign responses. The active methods are defined in [`configs/routes.yaml`](configs/routes.yaml); see the Campaign Service [Gateway routing contract](../campaign-service/docs/gateway.md), [permissions contract](../campaign-service/docs/permissions.md), and [contribution rules](../campaign-service/CONTRIBUTING.md).

Character deletion uses `DELETE /api/campaigns/{campaignId}/characters/{characterId}?expectedRevision={revision}` on the existing character route. Gateway forwards the verified subject and revision unchanged; the service enforces admin-only access.


Character Markdown content uses explicit `GET`, `PUT`, and `DELETE` methods on `/api/campaigns/{campaignId}/characters/{characterId}/content`, authorized for PATs by the existing `characters.read`, `characters.update`, and `characters.delete` grants respectively. Gateway forwards the verified subject, query, and body unchanged. This Markdown page is distinct from the short character `description`; content mutations use the same `contentRevision` as the rest of the character sheet. Campaign Service continues to enforce campaign and character access.

[Bestiary authoring](../campaign-service/docs/bestiary.md) uses explicit routes under `/api/campaigns/{campaignId}/bestiary` with standard campaign proxy hooks and verified subject forwarding. Campaign Service requires campaign-admin access; these routes are not PAT-enabled.

`POST /api/campaigns/{campaignId}/bestiary/commands` forwards the `CreateCharacterFromCreature` command and preserves the generated ordinary character's `Location`. It uses the same Bestiary access rules.

Campaign deletion uses `DELETE /api/campaigns/{campaignId}?expectedRevision={revision}` on the existing campaign route. Gateway forwards the verified subject and revision unchanged; campaign-service enforces campaign-admin access and removes campaign-owned SQL, MongoDB, and world-content data.

The template proxy exposes only GET/PUT on `/api/campaigns/{campaignId}/system/template`, `/system/template/content`, and `/system/template/virtual-fields`. The former `/template` paths are not active; plural template catalog/create routes and template-GUID routes are also not active. Gateway/BFF transport and verified `X-Subject` forwarding are unchanged; see the [singleton-template Web handoff](../campaign-service/docs/singleton-template-web.md) for client contract changes.

Separate item and skill routes use `/api/campaigns/{campaignId}/catalog/items` and `/catalog/skills`, including each scope's attribute-schema and group routes. Attribute schemas are replaced through full PUT with `expectedRevision`; definitions omitted from the replacement are deleted. Catalog definitions can also be deleted on their existing resource routes with `DELETE .../{entryId}?expectedRevision={revision}`; the verified subject and query pass through unchanged and campaign-service enforces admin access. See the campaign-service [catalog contract](../campaign-service/docs/catalog.md).

Character items and skills use separate explicit routes under `/api/campaigns/{campaignId}/characters/{characterId}/items` and `/skills`; the POST collection routes assign entries and GET resource routes read them. There are no operation-result lookup routes. See the campaign-service [character catalog contract](../campaign-service/docs/character-catalog.md). These routes forward the verified `X-Subject` one-to-one and do not add policy hooks or parameter injection.

Skill activation uses `POST /api/campaigns/{campaignId}/characters/{characterId}/commands`. The route is passed through with the verified `X-Subject`; PAT callers need the `characters.update` grant.

World materials are proxied one-to-one under `/api/campaigns/{campaignId}/world/{kind}`, including metadata, `/body`, and explicit `/{id}/secrets` routes (`GET`, `PUT`, `DELETE`). Routes use the existing campaign upstream/response hooks and verified `X-Subject`; query parameters and bodies are not rewritten, so list `search` and secret `expectedVersion` pass through unchanged. The former exact `tag` filter is not part of the service contract. The supported kinds and service behavior are documented in the campaign-service [world content contract](../campaign-service/docs/world-content.md).

System rules are proxied one-to-one under `/api/campaigns/{campaignId}/system/materials/rules`, including collection, metadata, `/body`, and `/secrets` routes. They use the same campaign hooks and verified `X-Subject`; query parameters and bodies pass through unchanged. The literal `rules` route is separately authorized and is not covered by the world kind policy.

Item and skill groups use separate route families under `/api/campaigns/{campaignId}/catalog/items/groups` and `/catalog/skills/groups`. Campaign administrators manage groups through full-configuration PUT with `expectedRevision`; omitting a group and its descendants removes them while preserving catalog definitions and instances. See the campaign-service [catalog groups contract](../campaign-service/docs/catalog-groups.md).

Virtual-field requests use ordinary `bindings` only; separate parent-field properties are not part of the service contract. Existing template/custom virtual-field and override routes pass bodies through without rewrites.

View definitions are proxied under `/api/campaigns/{campaignId}/system/views`, including metadata, content, and sources. Deletion is available at `DELETE /api/campaigns/{campaignId}/system/views/{viewId}?expectedRevision={revision}`. The verified subject and revision query are forwarded unchanged; the service enforces administrator access and can reject Views still selected by presentation defaults. `/presentation` and `/presentation/resolve` remain unchanged.

Formula definitions are proxied under `/api/campaigns/{campaignId}/system/formulas`, including metadata and content routes. Formula deletion uses `DELETE /api/campaigns/{campaignId}/system/formulas/{formulaId}?expectedRevision={revision}`. Gateway forwards the verified subject and query unchanged; the service requires admin access and rejects deletion while virtual-field references remain.

Campaign calendar routes are proxied one-to-one under `/api/campaigns/{campaignId}/chronology`: calendar reads and writes, month reads, exact day setting, and `POST /day/commands` for signed shifts. Gateway forwards the verified `X-Subject`, query, and body without rewriting the campaign responses. Campaign Service grants reads to campaign members and restricts writes to administrators. Calendar rule replacement can be rejected when it invalidates a live journal deadline; calendar deletion converts live deadlines to historical text. Calendar routes are not PAT-enabled; see the Campaign Service [calendar API](../campaign-service/docs/calendar.md).

Campaign journal routes are also proxied one-to-one under `/api/campaigns/{campaignId}/chronology`: `GET`/`POST /records`, `GET /records/due`, `GET`/`PATCH`/`DELETE /records/{recordId}`, `GET`/`POST /statuses`, and `GET`/`PUT`/`DELETE /statuses/{statusId}`. The `due` route is explicit and distinct from record IDs. Gateway forwards the verified `X-Subject`, query, and body without rewriting responses. Campaign Service applies record visibility, author/character write permissions, and administrator-only status-definition writes. These routes are not PAT-enabled; see the Campaign Service [Journal API](../campaign-service/docs/journal.md).

**Внимание:** root-команда `make test` очищает тестовые данные баз данных перед запуском интеграционных тестов.

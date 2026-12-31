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
| `world.read` | World material lists, cards, documents and collection settings |
| `world.create` | World material creation |
| `world.update` | World card and type settings edits, main text writes and non-empty Secrets writes |
| `world.delete` | World material deletion and clearing Secrets |
| `system.read` | Template, view and formula reads; system material lists, cards, documents and collection settings |
| `system.create` | View, formula and system material creation |
| `system.update` | Template, view, formula, system card and type settings edits; system main text writes and non-empty Secrets writes |
| `system.delete` | View, formula and system material deletion; clearing system material Secrets |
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

Campaign Service routes are forwarded one-to-one under `/api/campaigns/...`. Gateway forwards the verified `X-Subject`, not client identity headers. For scoped PAT discovery it adds `campaignId` alongside the user identity. Campaign Service applies the scope before counting and paging. The response hook rejects malformed or out-of-scope results with `502` rather than trimming the returned array.

`GET /api/campaigns/{campaignId}` includes campaign permissions. Character permissions still use `GET /api/campaigns/{campaignId}/characters/{characterId}/permissions`. See the [Gateway routing contract](../campaign-service/docs/gateway.md), [permissions contract](../campaign-service/docs/permissions.md), and [contribution rules](../campaign-service/CONTRIBUTING.md).

Character deletion uses `DELETE /api/campaigns/{campaignId}/characters/{characterId}?expectedRevision={revision}` on the existing character route. Gateway forwards the verified subject and revision unchanged; the service enforces admin-only access.


Character Markdown content uses explicit `GET`, `PUT`, and `DELETE` methods on `/api/campaigns/{campaignId}/characters/{characterId}/content`, authorized for PATs by the existing `characters.read`, `characters.update`, and `characters.delete` grants respectively. Gateway forwards the verified subject, query, and body unchanged. This Markdown page is distinct from the short character `description`; content mutations use the same `contentRevision` as the rest of the character sheet. Campaign Service continues to enforce campaign and character access.

[Bestiary authoring](../campaign-service/docs/bestiary.md) uses explicit routes under `/api/campaigns/{campaignId}/bestiary` with standard campaign proxy hooks and verified subject forwarding. Campaign Service requires campaign-admin access; these routes are not PAT-enabled.

`POST /api/campaigns/{campaignId}/bestiary/commands` forwards the `CreateCharacterFromCreature` command and preserves the generated ordinary character's `Location`. It uses the same Bestiary access rules.

[Campaigns, membership and settings](../campaign-service/docs/campaigns.md) do not use revision parameters. Campaign deletion uses `DELETE /api/campaigns/{campaignId}`. Campaign creation has no request-ID lookup route.

The template proxy exposes only GET/PUT on `/api/campaigns/{campaignId}/system/template`, `/system/template/content`, and `/system/template/virtual-fields`. The former `/template` paths are not active; plural template catalog/create routes and template-GUID routes are also not active. Gateway/BFF transport and verified `X-Subject` forwarding are unchanged; see the [singleton-template Web handoff](../campaign-service/docs/singleton-template-web.md) for client contract changes.

Separate item and skill routes use `/api/campaigns/{campaignId}/catalog/items` and `/catalog/skills`, including each scope's attribute-schema and group routes. Attribute schemas are replaced through full PUT with `expectedRevision`; definitions omitted from the replacement are deleted. Catalog definitions can also be deleted on their existing resource routes with `DELETE .../{entryId}?expectedRevision={revision}`; the verified subject and query pass through unchanged and campaign-service enforces admin access. See the campaign-service [catalog contract](../campaign-service/docs/catalog.md).

Character items and skills use separate explicit routes under `/api/campaigns/{campaignId}/characters/{characterId}/items` and `/skills`; the POST collection routes assign entries and GET resource routes read them. There are no operation-result lookup routes. See the campaign-service [character catalog contract](../campaign-service/docs/character-catalog.md). These routes forward the verified `X-Subject` one-to-one and do not add policy hooks or parameter injection.

Skill activation uses `POST /api/campaigns/{campaignId}/characters/{characterId}/commands`. The route is passed through with the verified `X-Subject`; PAT callers need the `characters.update` grant.

[World and system materials](../campaign-service/docs/world-content.md) use `/api/campaigns/{campaignId}/world/materials` and `/api/campaigns/{campaignId}/system/materials`. Each collection has explicit list, create and card routes. Use GET, PUT and PATCH on the collection's `/settings` for the ordered type list. The proxy uses the verified subject and does not rewrite filters or merge patches. The old `/world/{kind}` and `/system/materials/rules` route families are not registered.

Gateway forwards material card and settings writes as the original bytes with the client's `Content-Type`. Campaign Service parses the JSON and rejects duplicate properties, including those in type entries.

Use GET and PUT on `/{materialId}/content` and `/{materialId}/secrets` with `text/markdown; charset=utf-8`. A zero-byte PUT clears the selected document. A whitespace-only body is a write, not a clear. Clearing the main text still requires `update`. Campaign Service restricts Secrets and all document writes to campaign administrators regardless of token grants.

Item and skill groups use separate route families under `/api/campaigns/{campaignId}/catalog/items/groups` and `/catalog/skills/groups`. Campaign administrators manage groups through full-configuration PUT with `expectedRevision`; omitting a group and its descendants removes them while preserving catalog definitions and instances. See the campaign-service [catalog groups contract](../campaign-service/docs/catalog-groups.md).

Virtual-field requests use ordinary `bindings` only; separate parent-field properties are not part of the service contract. Existing template/custom virtual-field and override routes pass bodies through without rewrites.

View definitions are proxied under `/api/campaigns/{campaignId}/system/views`, including metadata, content, and sources. Deletion is available at `DELETE /api/campaigns/{campaignId}/system/views/{viewId}?expectedRevision={revision}`. The verified subject and revision query are forwarded unchanged; the service enforces administrator access and can reject Views still selected by presentation defaults. `/presentation` and `/presentation/resolve` remain unchanged.

Formula definitions are proxied under `/api/campaigns/{campaignId}/system/formulas`, including metadata and content routes. Formula deletion uses `DELETE /api/campaigns/{campaignId}/system/formulas/{formulaId}?expectedRevision={revision}`. Gateway forwards the verified subject and query unchanged; the service requires admin access and rejects deletion while virtual-field references remain.

The [calendar](../campaign-service/docs/calendar.md) and [journal](../campaign-service/docs/journal.md) use `/api/campaigns/{campaignId}/calendar` and `/api/campaigns/{campaignId}/journal`. There are no chronology aliases or status resources. Use `POST /calendar/commands` for shifts and `GET /journal?year=3&month=2` for deadline lists. Journal records include a read-only `authorId` (player ID or `null` for a GM). Neither family is PAT-enabled.

**Внимание:** root-команда `make test` очищает тестовые данные баз данных перед запуском интеграционных тестов.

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
| `characters.read` | Character lists, cards, Markdown, raw and computed sheets, character items and skills |
| `characters.create` | Character creation, skill assignment, and item assignment when combined with `characters.update` |
| `characters.update` | Character Metadata, setting field values, nonempty Markdown writes, inventory attributes, item quantity and skill activation |
| `characters.delete` | Character deletion, resetting fields, clearing Markdown and deleting character items or skills |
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

`GET /api/campaigns` is discovery and requires any valid, nonempty PAT grant set. A campaign-scoped PAT can discover only its campaign. Other campaign-root operations, membership, assignments, creatures, generation, presentation, users and `whoami` are not PAT-enabled. Grants apply to explicit routes, not whole path prefixes.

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

`GET /api/campaigns/{campaignId}` and `GET /api/campaigns/{campaignId}/characters/{characterId}` include the caller's [permissions](../campaign-service/docs/permissions.md). Neither has a separate permissions route. See [Gateway routing](../campaign-service/docs/gateway.md) and the [contribution rules](../campaign-service/CONTRIBUTING.md).

`GET`, `PUT` and `PATCH /api/campaigns/{campaignId}/characters/settings` address [default importance](../campaign-service/docs/characters.md#default-importance). Members can read the setting; only administrators can change it. PATs cannot access settings. The Gateway applies character card grants only when `characterId` is a nonzero, hyphenated UUID.

Under `/api/campaigns/{campaignId}/characters/{characterId}`, PUT and PATCH edit Metadata and require `characters.update` for PATs. GET `/sheet` returns raw values by default. GET `/sheet?mode=computed` and the bot endpoint GET `/computed-sheet` use the same result and `characters.read`. Character deletion requires administrator access and no revision.

For PATs, `PATCH /fields` requires `characters.update` to set values and `characters.delete` to reset them with `null`. A mixed patch requires both, and `{}` requires `characters.update`. The Gateway rejects duplicate keys and malformed patches. It forwards the original bytes with `application/merge-patch+json`.

GET and PUT `/content` read or replace a [character page](../campaign-service/docs/characters.md#character-markdown-content) as raw UTF-8 Markdown. A zero-byte PUT clears the page and requires `characters.delete` instead of `characters.update`. Whitespace is content. Page changes are independent of fields and the short description.

[Bestiary authoring](../campaign-service/docs/bestiary.md) uses `/api/campaigns/{campaignId}/catalog/creatures`. Edit a creature at `/{creatureId}` with PUT or PATCH. Manage its choices under `/{creatureId}/items` and `/{creatureId}/skills`. `POST /api/campaigns/{campaignId}/characters/commands` forwards `createFromCreature` and preserves the generated character's `Location`. The caller may supply `requestId` for replay. Without it, each submission creates another character. All these operations require campaign administration rights.

[Campaigns, membership and settings](../campaign-service/docs/campaigns.md) do not use revision parameters. Campaign deletion uses `DELETE /api/campaigns/{campaignId}`. Campaign creation has no request-ID lookup route.

The [campaign template](../campaign-service/docs/templates.md) uses GET, PUT and PATCH on `/api/campaigns/{campaignId}/system/template`. PUT and PATCH on `/system/template/data` edit the ordered base and virtual field lists. Bindings and skill modifiers reference fields by `fieldKey`.

Separate item and skill routes use `/api/campaigns/{campaignId}/catalog/items` and `/catalog/skills`, including each scope's attribute-schema and group routes. Attribute schemas are replaced through full PUT with `expectedRevision`; definitions omitted from the replacement are deleted. Catalog definitions can also be deleted on their existing resource routes with `DELETE .../{entryId}?expectedRevision={revision}`; the verified subject and query pass through unchanged and campaign-service enforces admin access. See the campaign-service [catalog contract](../campaign-service/docs/catalog.md).

Character items and skills use separate explicit routes under `/api/campaigns/{campaignId}/characters/{characterId}/items` and `/skills`; the POST collection routes assign entries and GET resource routes read them. There are no operation-result lookup routes. See the campaign-service [character catalog contract](../campaign-service/docs/character-catalog.md). These routes forward the verified `X-Subject` one-to-one and do not add policy hooks or parameter injection.

Skill activation uses `POST /api/campaigns/{campaignId}/characters/{characterId}/commands`. The route is passed through with the verified `X-Subject`; PAT callers need the `characters.update` grant.

[World and system materials](../campaign-service/docs/world-content.md) use `/api/campaigns/{campaignId}/world/materials` and `/api/campaigns/{campaignId}/system/materials`. Each collection has explicit list, create and card routes. Use GET, PUT and PATCH on the collection's `/settings` for the ordered type list. The proxy uses the verified subject and does not rewrite filters or merge patches. The old `/world/{kind}` and `/system/materials/rules` route families are not registered.

Gateway forwards material card and settings writes as the original bytes with the client's `Content-Type`. Campaign Service parses the JSON and rejects duplicate properties, including those in type entries.

Use GET and PUT on `/{materialId}/content` and `/{materialId}/secrets` with `text/markdown; charset=utf-8`. A zero-byte PUT clears the selected document. A whitespace-only body is a write, not a clear. Clearing the main text still requires `update`. Campaign Service restricts Secrets and all document writes to campaign administrators regardless of token grants.

Item and skill groups use separate route families under `/api/campaigns/{campaignId}/catalog/items/groups` and `/catalog/skills/groups`. Campaign administrators manage groups through full-configuration PUT with `expectedRevision`; omitting a group and its descendants removes them while preserving catalog definitions and instances. See the campaign-service [catalog groups contract](../campaign-service/docs/catalog-groups.md).

[Views](../campaign-service/docs/views.md) and [formulas](../campaign-service/docs/formulas.md) use `/api/campaigns/{campaignId}/system/views` and `/api/campaigns/{campaignId}/system/formulas`. GET by ID includes Data. PUT and PATCH address Metadata at the resource path and Data at `/data`. Both require `system.update` for PATs. Deletion has no revision parameter. Campaign Service checks live references.

Use GET, PUT and PATCH on `/system/presentation` for view assignments and context parameters. Clearing an assignment with PATCH preserves its parameters. `GET /system/presentation/resolve?contextKey=…` returns the assigned view and parameters without reading a character sheet. Presentation routes do not accept PATs.

The [calendar](../campaign-service/docs/calendar.md) and [journal](../campaign-service/docs/journal.md) use `/api/campaigns/{campaignId}/calendar` and `/api/campaigns/{campaignId}/journal`. There are no chronology aliases or status resources. Use `POST /calendar/commands` for shifts and `GET /journal?year=3&month=2` for deadline lists. Journal records include a read-only `authorId` (player ID or `null` for a GM). Neither family is PAT-enabled.

**Внимание:** root-команда `make test` очищает тестовые данные баз данных перед запуском интеграционных тестов.

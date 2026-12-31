# API Gateway

Gateway exposes the campaign-service API one-to-one: the external path and upstream path are both `/api/campaigns/...`. The active route list is maintained in [`routes.yaml`](../../api-gateway/configs/routes.yaml); the domain methods and request contracts are documented in [the service API index](README.md) and its linked endpoint pages. The old `/groups/...` and `/polices/...` campaign proxy routes are not served by this Gateway configuration. Updating BFF or Web clients is separate from this Gateway routing contract.

Template, formula, and View definitions now use `/api/campaigns/{campaignId}/system/...`; the previous campaign-root `/template`, `/formulas`, and `/views` address families have no aliases or redirects. Presentation routes remain under `/presentation`.

`GET` and `POST` use `/api/campaigns`. The campaign resource supports `GET`, `PUT`, `PATCH` and `DELETE` without a revision parameter. Membership and settings routes are listed in [campaigns](campaigns.md). There is no campaign creation-status route.

Template routes are singleton paths: `GET`/`PUT /api/campaigns/{campaignId}/system/template`, `GET`/`PUT .../system/template/content`, and `GET`/`PUT .../system/template/virtual-fields`. No plural template catalog, create POST, or template-GUID route is proxied. The former `/template` paths are no longer served. This is a route-contract change only; Gateway/BFF authentication, verified identity forwarding, request/response passthrough, and body/query transport are unchanged.

Item routes are explicitly proxied one-to-one under `/api/campaigns/{campaignId}/catalog/items`, including the `/attributes` schema GET/PUT route and `/groups` with its `configuration` and `{groupId}/entries` reads. Skill routes have the same shape under `/api/campaigns/{campaignId}/catalog/skills`. Full schema PUT removes definitions omitted from the submitted schema using its `expectedRevision` compare-and-set; full group configuration PUT similarly removes omitted groups. Definition DELETE remains available on each existing `/{entryId}` route and forwards the required `expectedRevision` query and verified subject unchanged. Character item and skill routes are respectively under `/api/campaigns/{campaignId}/characters/{characterId}/items` and `/skills`; each has its own `create` and record routes. There is no operation-result lookup route. Only item records have a `quantity` route. These routes forward the verified subject and response without parameter injection; detailed contracts are in [catalog.md](catalog.md), [character-catalog.md](character-catalog.md), and [catalog-groups.md](catalog-groups.md).

[World and system materials](world-content.md) use `/api/campaigns/{campaignId}/world/materials` and `/api/campaigns/{campaignId}/system/materials`. Each collection supports GET and POST, `/settings` supports GET, PUT and PATCH, and `/{materialId}` supports GET, PUT, PATCH and DELETE. The literal settings route precedes the ID route. Token grants use `world.*` or `system.*` according to the collection. Reading settings requires `read` and changing them requires `update`. There are no fixed-kind aliases.

`/{materialId}/content` and `/{materialId}/secrets` support GET and PUT of raw UTF-8 Markdown. GET requires the collection's `read` grant for PATs. PUT requires `update` except when clearing Secrets, which requires `delete` instead. Gateway distinguishes zero bytes from whitespace using the request body, not `Content-Length`. Campaign Service checks administrator rights separately.

Character deletion is proxied on the existing character metadata route as `DELETE /api/campaigns/{campaignId}/characters/{characterId}?expectedRevision={revision}`. Gateway forwards the verified subject and query unchanged; campaign-service enforces administrator access and returns `204`, `404`, `409`, or an explicit `503` unknown deletion outcome.

Skill activation commands use `POST /api/campaigns/{campaignId}/characters/{characterId}/commands`. Gateway forwards the request body unchanged and supplies only the verified `X-Subject`; the command is authorized by campaign-service character-write rules.


Character Markdown content is proxied one-to-one at `/api/campaigns/{campaignId}/characters/{characterId}/content` for `GET`, `PUT`, and `DELETE`, with the existing campaign upstream/response hooks and verified `X-Subject`. It is a separate full Markdown page from short character `description`; its updates share the character sheet's `contentRevision`.

[Bestiary authoring](bestiary.md) has explicit routes under `/api/campaigns/{campaignId}/bestiary`. The existing campaign proxy forwards the verified subject, query, body, and response. These routes require campaign-admin access in Campaign Service and are not PAT-enabled.

The [Bestiary generation command](bestiary.md#create-a-character-from-a-creature) uses `POST /api/campaigns/{campaignId}/bestiary/commands` with the same proxy and access rules. Gateway forwards the `201` response and its ordinary character `Location`.

View definitions are proxied under `/api/campaigns/{campaignId}/system/views`, including metadata, content, and sources routes. View deletion is available as `DELETE /api/campaigns/{campaignId}/system/views/{viewId}`. The required `expectedRevision` query is forwarded unchanged with the verified subject; campaign-service performs the administrator check and returns `204`, `409 view_in_use`/revision conflict, or an explicit `503` for an unknown or partial cleanup outcome. Presentation configuration and resolve routes remain under `/presentation`.


Full group configuration reads and PUTs are administrator-only in campaign-service; Gateway applies no group-specific access hook or parameter injection. PUT replaces the full configuration by Mongo CAS; groups omitted from the submitted configuration are removed while submitted groups, definitions, and instances are preserved. Item and skill scopes have separate group configuration and revisions.

Virtual-field inputs use ordinary `bindings` only; the separate parent-field properties are not part of the service contract. Existing template/custom virtual-field and override proxy routes pass their request bodies through without rewrites.

Formula definitions are proxied under `/api/campaigns/{campaignId}/system/formulas`, including metadata and content routes. Formula deletion is available on `/api/campaigns/{campaignId}/system/formulas/{formulaId}` with `DELETE`; Gateway forwards the required `expectedRevision` query and verified subject unchanged. Campaign-service enforces admin access and rejects deletion with `409 formula_in_use` while template or custom virtual fields still reference the formula.

## Calendar and journal

The [calendar](calendar.md) and [journal](journal.md) use `/api/campaigns/{campaignId}/calendar` and `/api/campaigns/{campaignId}/journal` directly. There are no `/chronology` aliases. Use `POST /calendar/commands` to shift the date and `GET /journal?year=3&month=2` to list deadlines. Neither family is PAT-enabled.

The Gateway forwards journal `authorId` unchanged, including `null` for GM entries. Campaign Service determines the author from the verified subject and campaign role.

## Authentication and identity

Protected campaign routes require the Gateway's existing Bearer authentication through Account Service. The Gateway does not trust a client-supplied `X-Subject`: it removes supplied identity and credential headers and forwards the subject produced by successful authentication. User subjects identify users; Group subjects identify a campaign and are not Party identities. The Gateway does not inject `userId` into query parameters or request bodies. Campaign-service enforces campaign and character permissions.

## Request and response forwarding

Campaign routes do not configure query/body rewrites or body skipping. Forward `application/merge-patch+json` for PATCH. Material card and settings writes bypass the proxy's JSON parser so that Campaign Service can detect duplicate fields in the original body. Retained resources such as characters still use `expectedRevision` and creation `requestId`; campaigns do not. `X-Request-ID` is a tracing header.

For campaign discovery with a scoped PAT, Gateway adds `campaignId` to the verified user subject. Campaign Service applies this restriction before counting and paging. The response hook rejects malformed or out-of-scope results with `502` instead of filtering the returned page.

For successful material document reads, the campaign response hook returns the upstream bytes and content type directly, even when the text looks like JSON. Other responses use PyApiGate's `passthrough` handling for status and headers, including `Location`, `X-Total-Count` and `application/problem+json`. JSON response semantics are preserved; byte-for-byte JSON serialization equality is not promised. No campaign DTO wrapping is applied.

`GET /api/campaigns/{campaignId}` includes campaign permissions. `GET /api/campaigns/{campaignId}/characters/{characterId}/permissions` remains a separate [character permissions read](permissions.md).

For the supported methods and domain contracts, see [campaigns and members](campaigns.md), [templates](templates.md), [characters](characters.md), [catalog](catalog.md), [character catalog entries](character-catalog.md), [catalog groups](catalog-groups.md), [world and system materials](world-content.md), [formulas and virtual fields](formulas.md), and [views and presentation contexts](views.md).

# API Gateway

Gateway exposes the campaign-service API one-to-one: the external path and upstream path are both `/api/campaigns/...`. The active route list is maintained in [`routes.yaml`](../../api-gateway/configs/routes.yaml); the domain methods and request contracts are documented in [the service API index](README.md) and its linked endpoint pages. The old `/groups/...` and `/polices/...` campaign proxy routes are not served by this Gateway configuration. Updating BFF or Web clients is separate from this Gateway routing contract.

Template, formula, and View definitions now use `/api/campaigns/{campaignId}/system/...`; the previous campaign-root `/template`, `/formulas`, and `/views` address families have no aliases or redirects. Presentation routes remain under `/presentation`.

Campaign deletion is available on the existing `/api/campaigns/{campaignId}` route as `DELETE` with required `expectedRevision`. Gateway forwards the verified subject and query unchanged; campaign-service applies its campaign-admin rules and returns `204`, `404`, `409`, or `503 deletion_outcome_unknown`.

Template routes are singleton paths: `GET`/`PUT /api/campaigns/{campaignId}/system/template`, `GET`/`PUT .../system/template/content`, and `GET`/`PUT .../system/template/virtual-fields`. No plural template catalog, create POST, or template-GUID route is proxied. The former `/template` paths are no longer served. This is a route-contract change only; Gateway/BFF authentication, verified identity forwarding, request/response passthrough, and body/query transport are unchanged.

Item routes are explicitly proxied one-to-one under `/api/campaigns/{campaignId}/catalog/items`, including the `/attributes` schema GET/PUT route and `/groups` with its `configuration` and `{groupId}/entries` reads. Skill routes have the same shape under `/api/campaigns/{campaignId}/catalog/skills`. Full schema PUT removes definitions omitted from the submitted schema using its `expectedRevision` compare-and-set; full group configuration PUT similarly removes omitted groups. Definition DELETE remains available on each existing `/{entryId}` route and forwards the required `expectedRevision` query and verified subject unchanged. Character item and skill routes are respectively under `/api/campaigns/{campaignId}/characters/{characterId}/items` and `/skills`; each has its own `create` and record routes. There is no operation-result lookup route. Only item records have a `quantity` route. These routes forward the verified subject and response without parameter injection; detailed contracts are in [catalog.md](catalog.md), [character-catalog.md](character-catalog.md), and [catalog-groups.md](catalog-groups.md).


World-material routes are explicitly proxied under `/api/campaigns/{campaignId}/world/{kind}` for list/create, individual metadata read/update/delete, and individual `/body` and `/secrets` routes. These routes use the existing campaign upstream and response hooks and forward the verified subject, query, and body unchanged; `GET` list accepts optional `search` without Gateway query rewriting. The former exact `tag` filter is not part of the service contract. The service recognizes only `locations`, `organizations`, and `lore`; see [world-content.md](world-content.md).

System rules use their own explicit one-to-one route family at `/api/campaigns/{campaignId}/system/materials/rules`, with collection and resource metadata, `/body`, and `/secrets` methods. They use the same campaign hooks and verified subject forwarding. The literal `rules` resource is intentionally separate from world-material kind routes; see [world-content.md](world-content.md#system-rules).

Character deletion is proxied on the existing character metadata route as `DELETE /api/campaigns/{campaignId}/characters/{characterId}?expectedRevision={revision}`. Gateway forwards the verified subject and query unchanged; campaign-service enforces administrator access and returns `204`, `404`, `409`, or an explicit `503` unknown deletion outcome.

Skill activation commands use `POST /api/campaigns/{campaignId}/characters/{characterId}/commands`. Gateway forwards the request body unchanged and supplies only the verified `X-Subject`; the command is authorized by campaign-service character-write rules.


Character Markdown content is proxied one-to-one at `/api/campaigns/{campaignId}/characters/{characterId}/content` for `GET`, `PUT`, and `DELETE`, with the existing campaign upstream/response hooks and verified `X-Subject`. It is a separate full Markdown page from short character `description`; its updates share the character sheet's `contentRevision`.

[Bestiary authoring](bestiary.md) has explicit routes under `/api/campaigns/{campaignId}/bestiary`. The existing campaign proxy forwards the verified subject, query, body, and response. These routes require campaign-admin access in Campaign Service and are not PAT-enabled.

The [Bestiary generation command](bestiary.md#create-a-character-from-a-creature) uses `POST /api/campaigns/{campaignId}/bestiary/commands` with the same proxy and access rules. Gateway forwards the `201` response and its ordinary character `Location`.

View definitions are proxied under `/api/campaigns/{campaignId}/system/views`, including metadata, content, and sources routes. View deletion is available as `DELETE /api/campaigns/{campaignId}/system/views/{viewId}`. The required `expectedRevision` query is forwarded unchanged with the verified subject; campaign-service performs the administrator check and returns `204`, `409 view_in_use`/revision conflict, or an explicit `503` for an unknown or partial cleanup outcome. Presentation configuration and resolve routes remain under `/presentation`.


Full group configuration reads and PUTs are administrator-only in campaign-service; Gateway applies no group-specific access hook or parameter injection. PUT replaces the full configuration by Mongo CAS; groups omitted from the submitted configuration are removed while submitted groups, definitions, and instances are preserved. Item and skill scopes have separate group configuration and revisions.

Virtual-field inputs use ordinary `bindings` only; the separate parent-field properties are not part of the service contract. Existing template/custom virtual-field and override proxy routes pass their request bodies through without rewrites.

Formula definitions are proxied under `/api/campaigns/{campaignId}/system/formulas`, including metadata and content routes. Formula deletion is available on `/api/campaigns/{campaignId}/system/formulas/{formulaId}` with `DELETE`; Gateway forwards the required `expectedRevision` query and verified subject unchanged. Campaign-service enforces admin access and rejects deletion with `409 formula_in_use` while template or custom virtual fields still reference the formula.

## Campaign calendar

The calendar is exposed one-to-one under `/api/campaigns/{campaignId}/chronology`:
`GET`, `POST`, `PUT`, and `DELETE /calendar`; `GET /calendar/month`;
`PUT /day`; and `POST /day/commands`. The command route accepts the `shift` command.
These routes use the standard authenticated campaign proxy, forward only the
verified `X-Subject`, and pass request bodies, query values, upstream status, and
response headers through without campaign-specific rewrites. Campaign Service
allows campaign members to read and enforces administrator access for writes.
Calendar routes are not registered in the Gateway PAT route policy. See the
[Campaign Calendar API](calendar.md) for request and response fields, revision
semantics, errors, and the recorded verification scope.

## Campaign journal

Journal routes are explicitly proxied one-to-one under
`/api/campaigns/{campaignId}/chronology`: `GET`/`POST /records`,
`GET /records/due`, `GET`/`PATCH`/`DELETE /records/{recordId}`,
`GET`/`POST /statuses`, and `GET`/`PUT`/`DELETE /statuses/{statusId}`.
The `due` collection route is registered separately from record-ID routes. The
proxy forwards the verified `X-Subject`, query, and body and passes upstream status
and response headers through. Campaign Service applies record visibility and
write permissions, and status-administration rules. These routes are not PAT-enabled.
See the [Journal API](journal.md) for record, status, deadline, and revision behavior.

The existing calendar `PUT` and `DELETE` routes remain unchanged externally.
Campaign Service coordinates them with journal deadlines; rule replacement may
return `409 journal_deadline_conflict`, and deletion converts live dates to historical
text. Gateway forwards these responses without rewriting them.


## Authentication and identity

Protected campaign routes require the Gateway's existing Bearer authentication through Account Service. The Gateway does not trust a client-supplied `X-Subject`: it removes supplied identity and credential headers and forwards the subject produced by successful authentication. User subjects identify users; Group subjects identify a campaign and are not Party identities. The Gateway does not inject `userId` into query parameters or request bodies. Campaign-service enforces campaign and character permissions.

## Request and response forwarding

Campaign routes do not configure query/body rewrites or body skipping. Request query parameters and bodies are forwarded as provided by the Gateway proxy mechanism. This includes endpoint-specific inputs such as `expectedRevision` query values and `characterId` on `GET .../system/views/{viewId}/sources`; creation `requestId` is a JSON body field, distinct from the tracing `X-Request-ID` header.

The campaign response hook uses the PyApiGate response builder's `passthrough` contract. It delegates upstream status and response headers—including `Location` and `application/problem+json` content type—to that standard response handling. JSON response semantics are preserved; byte-for-byte JSON serialization equality is not promised. No campaign DTO wrapping is applied.

The two current-permissions reads are `GET /api/campaigns/{campaignId}/permissions` and `GET /api/campaigns/{campaignId}/characters/{characterId}/permissions`; each is an authenticated one-to-one proxy with the verified `X-Subject` and no parameter injection. See the [permissions contract](permissions.md).

For the supported methods and domain contracts, see [campaigns and members](campaigns.md), [templates](templates.md), [characters](characters.md), [catalog](catalog.md), [character catalog entries](character-catalog.md), [catalog groups](catalog-groups.md), [world materials and system rules](world-content.md), [formulas and virtual fields](formulas.md), and [views and presentation contexts](views.md).

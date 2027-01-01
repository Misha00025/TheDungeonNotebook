# API Gateway

The [configured routes](../../api-gateway/configs/routes.yaml) forward Campaign Service requests one-to-one. Paths below are relative to `/api/campaigns/{campaignId}` unless stated otherwise. The [API index](README.md) links the request and response formats.

## Identity and forwarding

The Gateway validates Bearer credentials through Account Service, strips caller-supplied identity headers and sends the verified `X-Subject`. It does not inject `userId` into the query or body. Campaign Service enforces campaign membership, definition visibility, character assignments and administration rights. [Personal access token grants](../../api-gateway/README.md) further restrict these rights by method, route and campaign. An unlisted operation is denied for PATs. PAT responses use `Cache-Control: no-store`.

`GET /api/campaigns` accepts any valid nonempty grant set. For scoped discovery the Gateway includes `campaignId` in the verified subject. Campaign Service applies this restriction before counting and paging. The response hook rejects malformed or out-of-scope results with `502` instead of filtering the page.

The proxy preserves the query, status, `Location`, `X-Total-Count` and Problem Details without adding a response envelope. Use `application/merge-patch+json` for PATCH. Game system, character, creature and material writes registered in [`JSON_BODY_PATHS`](../../api-gateway/pat_policy.py) forward the original JSON bytes and content type so duplicate keys and numeric values reach the service unchanged. Successful Markdown reads return upstream bytes and content type even when the text looks like JSON. `X-Request-ID` is for tracing.

## Characters and game system

| Resource | Routes and PAT rules |
|---|---|
| [Template](templates.md) | `GET`, `PUT`, `PATCH` on `/system/template`; `PUT`, `PATCH` on `/system/template/data`. Use `system.read` or `system.update`. |
| [Formulas](formulas.md) and [views](views.md) | `/system/formulas` and `/system/views`. Read a full definition at its ID. PUT and PATCH on `/{id}` (Metadata) and `/{id}/data` (Data) require `system.update`. Use the matching `system.read`, `system.create` or `system.delete` grant for other operations. |
| [Presentation](views.md#presentation) | GET, PUT and PATCH on `/system/presentation`, GET on `/system/presentation/resolve?contextKey=…`. No PAT access, including reads. |
| [Characters](characters.md) | `/characters` and `/characters/{characterId}`. For PAT requests to a card, `characterId` must be a nonzero, hyphenated UUID or the Gateway returns `403 insufficient_scope`. PUT and PATCH of Metadata require `characters.update`. A full read includes [permissions](permissions.md). Assignment links are not PAT-enabled. |
| [Default importance](characters.md#default-importance) | GET, PUT and PATCH on `/characters/settings`. No PAT access, including reads. |
| [Sheets](characters.md#sheets) | `GET /characters/{characterId}/sheet` in either mode and `GET /characters/{characterId}/computed-sheet` require `characters.read`. |
| [Bestiary](bestiary.md) | `/catalog/creatures` for creatures, `/catalog/creatures/{creatureId}/items` and `/catalog/creatures/{creatureId}/skills` for choices. No PAT access. |
| [Generation](bestiary.md#create-a-character-from-a-creature) | `POST /characters/commands` with `createFromCreature` and optional `requestId` returns `201` and the character `Location`. No PAT access. |
| [Skill activation](character-catalog.md#skill-activation) | `POST /characters/{characterId}/commands` with `SetSkillActive` requires `characters.update`. |

`PATCH /characters/{characterId}/fields` uses the top-level values to select PAT grants. Any `null` requires `characters.delete`; any non-null value requires `characters.update`. Mixed changes require both. `{}` requires `characters.update`. A malformed, non-object or duplicate-key PAT request returns `400` before forwarding.

Character and creature pages support only GET and PUT on `/{id}/content`. Reading a character page with a PAT requires `characters.read`. A zero-byte PUT requires `characters.delete` instead of `characters.update`. Whitespace is a write. The Gateway checks the actual body, not `Content-Length`.

## Other campaign resources

- [Campaigns, membership and settings](campaigns.md) use `/api/campaigns` and its resources. Campaign and character permissions are part of the corresponding full reads, not separate routes.
- [Calendar](calendar.md) and [journal](journal.md) use `/calendar` and `/journal`. Use `POST /calendar/commands` to shift the date and `GET /journal?year=3&month=2` to list deadlines. The Gateway preserves `authorId`, including `null` for GM entries. Neither family is PAT-enabled.
- [Catalogs](catalog.md) use `/catalog/items` and `/catalog/skills`, including independent schemas and [groups](catalog-groups.md). [Character inventory](character-catalog.md) uses `/characters/{characterId}/items` and `/characters/{characterId}/skills`. These operations retain their own revision and request ID rules. Only items have quantity routes.
- [Materials](world-content.md) use `/world/materials` and `/system/materials`, each with `/settings`, card routes and GET/PUT of `/content` and `/secrets`. PATs need the corresponding `world.*` or `system.*` grant. Clearing Secrets requires `delete` instead of `update`; clearing main text still requires `update`. Campaign Service restricts Secrets and material document writes to administrators.

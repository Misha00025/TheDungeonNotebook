# API Gateway

Сборка из корня репозитория:

```bash
make build-api-gateway
```

Локальный endpoint: http://localhost:5000

[Публичная HTML-документация](../../../docs/api/index.html)

Gateway validates tokens through Account Service and the external provider configured there.

## Campaign Service routes

Campaign Service routes are forwarded one-to-one under `/api/campaigns/...`; the upstream path is identical to the external path. Protected routes use the existing Account Service authentication and forward only the verified `X-Subject`. This includes `GET /api/campaigns/{campaignId}/permissions` and `GET /api/campaigns/{campaignId}/characters/{characterId}/permissions`; neither has parameter injection. Gateway does not inject `userId` or rewrite request bodies and does not wrap campaign responses. The active methods are defined in [`configs/routes.yaml`](configs/routes.yaml); see the Campaign Service [Gateway routing contract](../campaign-service/docs/gateway.md), [permissions contract](../campaign-service/docs/permissions.md), and [contribution rules](../campaign-service/CONTRIBUTING.md).

Character deletion uses `DELETE /api/campaigns/{campaignId}/characters/{characterId}?expectedRevision={revision}` on the existing character route. Gateway forwards the verified subject and revision unchanged; the service enforces admin-only access.

Campaign deletion uses `DELETE /api/campaigns/{campaignId}?expectedRevision={revision}` on the existing campaign route. Gateway forwards the verified subject and revision unchanged; campaign-service enforces campaign-admin access and removes campaign-owned SQL, MongoDB, and world-content data.

The template proxy exposes only GET/PUT on `/api/campaigns/{campaignId}/template`, `/template/content`, and `/template/virtual-fields`. Plural template catalog/create routes and template-GUID routes are not active. Gateway/BFF transport and verified `X-Subject` forwarding are unchanged; see the [singleton-template Web handoff](../campaign-service/docs/singleton-template-web.md) for client contract changes.

Separate item and skill routes use `/api/campaigns/{campaignId}/catalog/items` and `/catalog/skills`, including each scope's attribute-schema and group routes. Attribute schemas are replaced through full PUT with `expectedRevision`; definitions omitted from the replacement are deleted. Catalog definitions can also be deleted on their existing resource routes with `DELETE .../{entryId}?expectedRevision={revision}`; the verified subject and query pass through unchanged and campaign-service enforces admin access. See the campaign-service [catalog contract](../campaign-service/docs/catalog.md).

Character items and skills use separate explicit routes under `/api/campaigns/{campaignId}/characters/{characterId}/items` and `/skills`; see the campaign-service [character catalog contract](../campaign-service/docs/character-catalog.md). These routes forward the verified `X-Subject` one-to-one and do not add policy hooks or parameter injection.

World materials are proxied one-to-one under `/api/campaigns/{campaignId}/world/{kind}`, including metadata and `/body` routes. They use the existing campaign upstream/response hooks and verified `X-Subject`; query parameters and bodies are not rewritten, so list `search` passes through unchanged. The former exact `tag` filter is not part of the service contract. The supported kinds and service behavior are documented in the campaign-service [world content contract](../campaign-service/docs/world-content.md).

Item and skill groups use separate route families under `/api/campaigns/{campaignId}/catalog/items/groups` and `/catalog/skills/groups`. Campaign administrators manage groups through full-configuration PUT with `expectedRevision`; omitting a group and its descendants removes them while preserving catalog definitions and instances. See the campaign-service [catalog groups contract](../campaign-service/docs/catalog-groups.md).

Virtual-field requests use ordinary `bindings` only; separate parent-field properties are not part of the service contract. Existing template/custom virtual-field and override routes pass bodies through without rewrites.

View deletion is available at `DELETE /api/campaigns/{campaignId}/views/{viewId}?expectedRevision={revision}`. The verified subject and revision query are forwarded unchanged; the service enforces administrator access and can reject Views still selected by presentation defaults.

Formula deletion uses `DELETE /api/campaigns/{campaignId}/formulas/{formulaId}?expectedRevision={revision}` on the existing formula route. Gateway forwards the verified subject and query unchanged; the service requires admin access and rejects deletion while virtual-field references remain.

**Внимание:** root-команда `make test` очищает тестовые данные баз данных перед запуском интеграционных тестов.

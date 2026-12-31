from fastapi import HTTPException


_CHARACTERS = "characters"
_WORLD = "world"
_SYSTEM = "system"
_READ = "read"
_CREATE = "create"
_UPDATE = "update"
_DELETE = "delete"
PAT_EMPTY_SECRETS_SCOPE_KEY = "_tdn_pat_empty_secrets"
MATERIAL_CONTENT_TYPE_SCOPE_KEY = "_tdn_material_content_type"

MATERIAL_DOCUMENT_PATHS = set()
PAT_SECRET_CLEAR_GRANTS = {}
MATERIAL_JSON_PATHS = set()


PAT_ROUTE_GRANTS = {
    ("GET", "/api/campaigns"): None,
    ("GET", "/api/campaigns/{campaignId}/characters"): {_CHARACTERS + "." + _READ},
    ("POST", "/api/campaigns/{campaignId}/characters"): {_CHARACTERS + "." + _CREATE},
}


def _add(method, path, *grants):
    key = (method, path)
    if key in PAT_ROUTE_GRANTS:
        raise RuntimeError(f"duplicate PAT route policy: {method} {path}")
    PAT_ROUTE_GRANTS[key] = set(grants)


for _path in (
    "/api/campaigns/{campaignId}/characters/{characterId}",
    "/api/campaigns/{campaignId}/characters/{characterId}/sheet",
    "/api/campaigns/{campaignId}/characters/{characterId}/content",
    "/api/campaigns/{campaignId}/characters/{characterId}/computed-sheet",
    "/api/campaigns/{campaignId}/characters/{characterId}/custom-virtual-fields",
    "/api/campaigns/{campaignId}/characters/{characterId}/virtual-overrides",
    "/api/campaigns/{campaignId}/characters/{characterId}/items",
    "/api/campaigns/{campaignId}/characters/{characterId}/items/{entryId}",
    "/api/campaigns/{campaignId}/characters/{characterId}/skills",
    "/api/campaigns/{campaignId}/characters/{characterId}/skills/{entryId}",
):
    _add("GET", _path, _CHARACTERS + "." + _READ)

for _path in (
    "/api/campaigns/{campaignId}/characters/{characterId}",
    "/api/campaigns/{campaignId}/characters/{characterId}/description",
    "/api/campaigns/{campaignId}/characters/{characterId}/content",
    "/api/campaigns/{campaignId}/characters/{characterId}/base-values/{fieldId}",
    "/api/campaigns/{campaignId}/characters/{characterId}/custom-virtual-fields",
    "/api/campaigns/{campaignId}/characters/{characterId}/virtual-overrides/{virtualFieldId}",
    "/api/campaigns/{campaignId}/characters/{characterId}/items/{entryId}/attributes",
    "/api/campaigns/{campaignId}/characters/{characterId}/items/{entryId}/quantity",
    "/api/campaigns/{campaignId}/characters/{characterId}/skills/{entryId}/attributes",
):
    _add("PUT", _path, _CHARACTERS + "." + _UPDATE)

_add("POST", "/api/campaigns/{campaignId}/characters/{characterId}/commands",
     _CHARACTERS + "." + _UPDATE)

for _path in (
    "/api/campaigns/{campaignId}/characters/{characterId}",
    "/api/campaigns/{campaignId}/characters/{characterId}/content",
    "/api/campaigns/{campaignId}/characters/{characterId}/base-values/{fieldId}",
    "/api/campaigns/{campaignId}/characters/{characterId}/virtual-overrides/{virtualFieldId}",
    "/api/campaigns/{campaignId}/characters/{characterId}/items/{entryId}",
    "/api/campaigns/{campaignId}/characters/{characterId}/skills/{entryId}",
):
    _add("DELETE", _path, _CHARACTERS + "." + _DELETE)

_add("POST", "/api/campaigns/{campaignId}/characters/{characterId}/items",
     _CHARACTERS + "." + _CREATE, _CHARACTERS + "." + _UPDATE)
_add("POST", "/api/campaigns/{campaignId}/characters/{characterId}/skills",
     _CHARACTERS + "." + _CREATE)

for _scope in ("items", "skills"):
    _catalog = f"/api/campaigns/{{campaignId}}/catalog/{_scope}"
    for _suffix in (
        "",
        "/{entryId}",
        "/{entryId}/content",
        "/attributes",
        "/groups",
        "/groups/configuration",
        "/groups/{groupId}/entries",
    ):
        _add("GET", _catalog + _suffix, "catalog.read")
    _add("POST", _catalog, "catalog.create")
    for _suffix in ("/{entryId}", "/{entryId}/content", "/attributes", "/groups"):
        _add("PUT", _catalog + _suffix, "catalog.update")
    _add("DELETE", _catalog + "/{entryId}", "catalog.delete")

for _area in (_WORLD, _SYSTEM):
    _base = f"/api/campaigns/{{campaignId}}/{_area}/materials"
    MATERIAL_JSON_PATHS.add(_base)
    _add("GET", _base, _area + "." + _READ)
    _add("POST", _base, _area + "." + _CREATE)
    _settings_path = _base + "/settings"
    MATERIAL_JSON_PATHS.add(_settings_path)
    _add("GET", _settings_path, _area + "." + _READ)
    _add("PUT", _settings_path, _area + "." + _UPDATE)
    _add("PATCH", _settings_path, _area + "." + _UPDATE)
    _material_path = _base + "/{materialId}"
    MATERIAL_JSON_PATHS.add(_material_path)
    _add("GET", _material_path, _area + "." + _READ)
    _add("PUT", _material_path, _area + "." + _UPDATE)
    _add("PATCH", _material_path, _area + "." + _UPDATE)
    _add("DELETE", _material_path, _area + "." + _DELETE)
    for _document in ("content", "secrets"):
        _document_path = _material_path + "/" + _document
        MATERIAL_DOCUMENT_PATHS.add(_document_path)
        _add("GET", _document_path, _area + "." + _READ)
        _add("PUT", _document_path, _area + "." + _UPDATE)
        if _document == "secrets":
            PAT_SECRET_CLEAR_GRANTS[("PUT", _document_path)] = _area + "." + _DELETE

for _path in (
    "/api/campaigns/{campaignId}/system/template",
    "/api/campaigns/{campaignId}/system/template/content",
    "/api/campaigns/{campaignId}/system/template/virtual-fields",
):
    _add("GET", _path, _SYSTEM + "." + _READ)
    _add("PUT", _path, _SYSTEM + "." + _UPDATE)

for _path in (
    "/api/campaigns/{campaignId}/system/views",
    "/api/campaigns/{campaignId}/system/views/{viewId}",
    "/api/campaigns/{campaignId}/system/views/{viewId}/content",
    "/api/campaigns/{campaignId}/system/formulas",
    "/api/campaigns/{campaignId}/system/formulas/{formulaId}",
    "/api/campaigns/{campaignId}/system/formulas/{formulaId}/content",
):
    _add("GET", _path, _SYSTEM + "." + _READ)
_add("GET", "/api/campaigns/{campaignId}/system/views/{viewId}/sources",
     _SYSTEM + "." + _READ, _CHARACTERS + "." + _READ)
for _path in (
    "/api/campaigns/{campaignId}/system/views/{viewId}",
    "/api/campaigns/{campaignId}/system/views/{viewId}/content",
    "/api/campaigns/{campaignId}/system/formulas/{formulaId}",
    "/api/campaigns/{campaignId}/system/formulas/{formulaId}/content",
):
    _add("PUT", _path, _SYSTEM + "." + _UPDATE)
for _path in (
    "/api/campaigns/{campaignId}/system/views",
    "/api/campaigns/{campaignId}/system/formulas",
):
    _add("POST", _path, _SYSTEM + "." + _CREATE)
for _path in (
    "/api/campaigns/{campaignId}/system/views/{viewId}",
    "/api/campaigns/{campaignId}/system/formulas/{formulaId}",
):
    _add("DELETE", _path, _SYSTEM + "." + _DELETE)

_VALID_GRANTS = {
    f"{domain}.{action}"
    for domain in ("characters", "world", "system", "catalog")
    for action in ("read", "create", "update", "delete")
}
def route_pat_grants(ctx, empty_secrets=None):
    request = ctx.request._req
    route = request.scope.get("route")
    if route is None or not hasattr(route, "path"):
        raise HTTPException(status_code=503, detail={"error": "authentication_unavailable"})
    grants = PAT_ROUTE_GRANTS.get((request.method, route.path), ...)
    if grants is ...:
        raise HTTPException(status_code=403, detail={"error": "insufficient_scope"})
    secret_clear_grant = PAT_SECRET_CLEAR_GRANTS.get((request.method, route.path))
    if secret_clear_grant is not None:
        if type(empty_secrets) is not bool:
            raise HTTPException(status_code=403, detail={"error": "insufficient_scope"})
        if empty_secrets:
            grants = {secret_clear_grant}

    params = request.scope.get("path_params", {})
    campaign_id = params.get("campaignId")
    if campaign_id is not None:
        if not isinstance(campaign_id, str) or not campaign_id.isascii() or not campaign_id.isdecimal():
            raise HTTPException(status_code=403, detail={"error": "insufficient_scope"})
        parsed_id = int(campaign_id)
        if not 1 <= parsed_id <= 2147483647 or str(parsed_id) != campaign_id:
            raise HTTPException(status_code=403, detail={"error": "insufficient_scope"})
    return grants


def validate_pat_metadata(payload):
    token_type = payload.get("tokenType")
    if token_type != "pat":
        return None
    if set(payload) != {"valid", "accountId", "tokenType", "campaignId", "permissions"}:
        raise ValueError
    campaign_id = payload.get("campaignId")
    if campaign_id is not None and (type(campaign_id) is not int or not 1 <= campaign_id <= 2147483647):
        raise ValueError
    permissions = payload.get("permissions")
    if not isinstance(permissions, list):
        raise ValueError
    if any(not isinstance(value, str) or value not in _VALID_GRANTS for value in permissions):
        raise ValueError
    if len(set(permissions)) != len(permissions):
        raise ValueError
    return campaign_id, set(permissions)

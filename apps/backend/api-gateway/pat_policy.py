import json
import uuid

from fastapi import HTTPException


_CHARACTERS = "characters"
_WORLD = "world"
_SYSTEM = "system"
_READ = "read"
_CREATE = "create"
_UPDATE = "update"
_DELETE = "delete"
PAT_EMPTY_DOCUMENT_SCOPE_KEY = "_tdn_pat_empty_document"
DOCUMENT_CONTENT_TYPE_SCOPE_KEY = "_tdn_document_content_type"
PAT_FIELD_GRANTS_SCOPE_KEY = "_tdn_pat_field_grants"

DOCUMENT_PATHS = set()
PAT_EMPTY_DOCUMENT_GRANTS = {}
JSON_BODY_PATHS = set()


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


_character = "/api/campaigns/{campaignId}/characters/{characterId}"
CHARACTER_FIELDS_PATCH = ("PATCH", _character + "/fields")
JSON_BODY_PATHS.add("/api/campaigns/{campaignId}/characters/settings")
JSON_BODY_PATHS.add(_character)
JSON_BODY_PATHS.add("/api/campaigns/{campaignId}/characters")
for _path in (
    _character,
    _character + "/sheet",
    _character + "/content",
    _character + "/computed-sheet",
    _character + "/items",
    _character + "/items/{entryId}",
    _character + "/skills",
    _character + "/skills/{entryId}",
):
    _add("GET", _path, _CHARACTERS + "." + _READ)

for _path in (
    _character,
    _character + "/items/{entryId}/attributes",
    _character + "/items/{entryId}/quantity",
    _character + "/skills/{entryId}/attributes",
):
    _add("PUT", _path, _CHARACTERS + "." + _UPDATE)

_add("PATCH", _character, _CHARACTERS + "." + _UPDATE)
_add(*CHARACTER_FIELDS_PATCH, _CHARACTERS + "." + _UPDATE, _CHARACTERS + "." + _DELETE)

_add("PUT", _character + "/content", _CHARACTERS + "." + _UPDATE)
PAT_EMPTY_DOCUMENT_GRANTS[("PUT", _character + "/content")] = _CHARACTERS + "." + _DELETE
_add("POST", _character + "/commands", _CHARACTERS + "." + _UPDATE)

for _path in (
    _character,
    _character + "/items/{entryId}",
    _character + "/skills/{entryId}",
):
    _add("DELETE", _path, _CHARACTERS + "." + _DELETE)

_add("POST", _character + "/items", _CHARACTERS + "." + _CREATE, _CHARACTERS + "." + _UPDATE)
_add("POST", _character + "/skills", _CHARACTERS + "." + _CREATE)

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
    JSON_BODY_PATHS.add(_base)
    _add("GET", _base, _area + "." + _READ)
    _add("POST", _base, _area + "." + _CREATE)
    _settings_path = _base + "/settings"
    JSON_BODY_PATHS.add(_settings_path)
    _add("GET", _settings_path, _area + "." + _READ)
    _add("PUT", _settings_path, _area + "." + _UPDATE)
    _add("PATCH", _settings_path, _area + "." + _UPDATE)
    _material_path = _base + "/{materialId}"
    JSON_BODY_PATHS.add(_material_path)
    _add("GET", _material_path, _area + "." + _READ)
    _add("PUT", _material_path, _area + "." + _UPDATE)
    _add("PATCH", _material_path, _area + "." + _UPDATE)
    _add("DELETE", _material_path, _area + "." + _DELETE)
    for _document in ("content", "secrets"):
        _document_path = _material_path + "/" + _document
        DOCUMENT_PATHS.add(_document_path)
        _add("GET", _document_path, _area + "." + _READ)
        _add("PUT", _document_path, _area + "." + _UPDATE)
        if _document == "secrets":
            PAT_EMPTY_DOCUMENT_GRANTS[("PUT", _document_path)] = _area + "." + _DELETE

_template = "/api/campaigns/{campaignId}/system/template"
_template_data = _template + "/data"
JSON_BODY_PATHS.update((_template, _template_data))
_add("GET", _template, _SYSTEM + "." + _READ)
_add("PUT", _template, _SYSTEM + "." + _UPDATE)
_add("PATCH", _template, _SYSTEM + "." + _UPDATE)
_add("PUT", _template_data, _SYSTEM + "." + _UPDATE)
_add("PATCH", _template_data, _SYSTEM + "." + _UPDATE)

_formula_collection = "/api/campaigns/{campaignId}/system/formulas"
JSON_BODY_PATHS.add(_formula_collection)
_add("GET", _formula_collection, _SYSTEM + "." + _READ)
_add("POST", _formula_collection, _SYSTEM + "." + _CREATE)
_formula = _formula_collection + "/{formulaId}"
JSON_BODY_PATHS.add(_formula)
_add("GET", _formula, _SYSTEM + "." + _READ)
_add("PUT", _formula, _SYSTEM + "." + _UPDATE)
_add("PATCH", _formula, _SYSTEM + "." + _UPDATE)
_add("DELETE", _formula, _SYSTEM + "." + _DELETE)
JSON_BODY_PATHS.add(_formula + "/data")
_add("PUT", _formula + "/data", _SYSTEM + "." + _UPDATE)
_add("PATCH", _formula + "/data", _SYSTEM + "." + _UPDATE)

_views = "/api/campaigns/{campaignId}/system/views"
JSON_BODY_PATHS.add(_views)
_add("GET", _views, _SYSTEM + "." + _READ)
_add("POST", _views, _SYSTEM + "." + _CREATE)
_view = _views + "/{viewId}"
JSON_BODY_PATHS.add(_view)
_add("GET", _view, _SYSTEM + "." + _READ)
_add("PUT", _view, _SYSTEM + "." + _UPDATE)
_add("PATCH", _view, _SYSTEM + "." + _UPDATE)
_add("DELETE", _view, _SYSTEM + "." + _DELETE)
JSON_BODY_PATHS.add(_view + "/data")
_add("PUT", _view + "/data", _SYSTEM + "." + _UPDATE)
_add("PATCH", _view + "/data", _SYSTEM + "." + _UPDATE)

for _path in (
    "/api/campaigns/{campaignId}/catalog/creatures",
    "/api/campaigns/{campaignId}/catalog/creatures/{creatureId}",
    _character + "/assignments/{userId}",
    "/api/campaigns/{campaignId}/characters/commands",
    CHARACTER_FIELDS_PATCH[1],
    "/api/campaigns/{campaignId}/system/presentation",
    "/api/campaigns/{campaignId}/catalog/skills",
    "/api/campaigns/{campaignId}/catalog/skills/{entryId}/content",
    _character + "/skills/create",
):
    JSON_BODY_PATHS.add(_path)
JSON_BODY_PATHS.add("/api/campaigns/{campaignId}/catalog/creatures/{creatureId}/fields")
DOCUMENT_PATHS.add(_character + "/content")
DOCUMENT_PATHS.add("/api/campaigns/{campaignId}/catalog/creatures/{creatureId}/content")

class FieldPatchError(ValueError):
    def __init__(self, code):
        self.code = code


def classify_character_field_patch(body):
    def pairs(values):
        result = {}
        for key, value in values:
            if key in result:
                raise FieldPatchError("duplicate_field")
            result[key] = value
        return result

    def reject_constant(_value):
        raise ValueError

    try:
        value = json.loads(
            body,
            object_pairs_hook=pairs,
            parse_int=str,
            parse_float=str,
            parse_constant=reject_constant,
        )
    except FieldPatchError:
        raise
    except (ValueError, UnicodeDecodeError, RecursionError):
        raise FieldPatchError("invalid_request") from None
    if not isinstance(value, dict):
        raise FieldPatchError("invalid_request")
    grants = {_CHARACTERS + "." + (_DELETE if item is None else _UPDATE) for item in value.values()}
    return grants or {_CHARACTERS + "." + _UPDATE}


_VALID_GRANTS = {
    f"{domain}.{action}"
    for domain in ("characters", "world", "system", "catalog")
    for action in ("read", "create", "update", "delete")
}


def route_pat_grants(ctx):
    request = ctx.request._req
    route = request.scope.get("route")
    if route is None or not hasattr(route, "path"):
        raise HTTPException(status_code=503, detail={"error": "authentication_unavailable"})
    key = (request.method, route.path)
    grants = PAT_ROUTE_GRANTS.get(key, ...)
    if grants is ...:
        raise HTTPException(status_code=403, detail={"error": "insufficient_scope"})
    if key == CHARACTER_FIELDS_PATCH:
        grants = request.scope.get(PAT_FIELD_GRANTS_SCOPE_KEY)
        if not isinstance(grants, frozenset) or not grants or not grants.issubset({
            _CHARACTERS + "." + _UPDATE,
            _CHARACTERS + "." + _DELETE,
        }):
            raise HTTPException(status_code=403, detail={"error": "insufficient_scope"})
    empty_grant = PAT_EMPTY_DOCUMENT_GRANTS.get(key)
    if empty_grant is not None:
        empty_document = request.scope.get(PAT_EMPTY_DOCUMENT_SCOPE_KEY)
        if type(empty_document) is not bool:
            raise HTTPException(status_code=403, detail={"error": "insufficient_scope"})
        if empty_document:
            grants = {empty_grant}

    params = request.scope.get("path_params", {})
    campaign_id = params.get("campaignId")
    if campaign_id is not None:
        if not isinstance(campaign_id, str) or not campaign_id.isascii() or not campaign_id.isdecimal():
            raise HTTPException(status_code=403, detail={"error": "insufficient_scope"})
        parsed_id = int(campaign_id)
        if not 1 <= parsed_id <= 2147483647 or str(parsed_id) != campaign_id:
            raise HTTPException(status_code=403, detail={"error": "insufficient_scope"})
    if route.path == _character:
        character_id = params.get("characterId")
        if not isinstance(character_id, str):
            raise HTTPException(status_code=403, detail={"error": "insufficient_scope"})
        try:
            parsed_character_id = uuid.UUID(character_id)
        except ValueError:
            raise HTTPException(status_code=403, detail={"error": "insufficient_scope"}) from None
        if parsed_character_id.int == 0 or str(parsed_character_id) != character_id.lower():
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

from app.engine.context import RouteContext
from app.engine.registry import register_response_handler
from app.engine.status import ok, forbidden
from starlette.responses import Response
from starlette.datastructures import Headers
from handlers.trusted import trusted_headers
from pat_policy import MATERIAL_DOCUMENT_PATHS


def get_user_id(jwt_payload: dict | None) -> str | None:
    if jwt_payload is None:
        return None
    if jwt_payload.get("groupId") is not None:
        return None
    return jwt_payload.get("accountId") or jwt_payload.get("userId")


@register_response_handler("get_api")
async def handle_get_api(ctx: RouteContext):
    return ok({
        "message": "PyApiGate",
        "api_methods": []
    })


@register_response_handler("legacy_auth_unavailable")
async def handle_legacy_auth_unavailable(ctx: RouteContext):
    return Response(content='{"error":"external_identity_required"}', status_code=410, media_type="application/json")


@register_response_handler("whoami")
async def handle_whoami(ctx: RouteContext):
    jwt_payload = ctx.jwt or {}
    gid = jwt_payload.get("groupId")

    if gid is not None:
        return ok({
            "id": int(gid),
            "type": "group",
            "userId": None,
            "sub": jwt_payload.get("sub"),
            "accountId": None,
            "groupId": gid,
        })

    uid = get_user_id(jwt_payload)
    if uid is not None:
        return ok({
            "id": int(uid),
            "type": "user",
            "userId": uid,
            "accountId": jwt_payload.get("accountId"),
            "sub": jwt_payload.get("sub"),
            "groupId": None,
        })

    return ok({
        "id": None,
        "type": "anonymous",
        "userId": None,
        "sub": None,
        "groupId": None,
    })


@register_response_handler("user_create")
async def handle_user_create(ctx: RouteContext):
    uid = get_user_id(ctx.jwt)
    if uid is None:
        return forbidden()

    data = ctx.request.json or {}
    data["id"] = int(uid)

    result = ctx.services.users.post("/users", json=data, headers=trusted_headers(ctx))

    return Response(content=result.content, status_code=result.status_code, media_type="application/json")


@register_response_handler("campaign_response")
async def handle_campaign_response(ctx: RouteContext):
    request = getattr(ctx, "request", None)
    route = getattr(getattr(request, "_req", None), "scope", {}).get("route")
    if (
        request is not None
        and request.method == "GET"
        and route is not None
        and getattr(route, "path", None) in MATERIAL_DOCUMENT_PATHS
        and ctx.response.status_code == 200
    ):
        raw_response = ctx.response._base
        ctx.response.set_body(raw_response.content)
        content_type = Headers(raw_response.headers).get("content-type")
        if content_type is not None:
            ctx.response.set_header("Content-Type", content_type)
        return

    pat = getattr(ctx, "state", {}).get("verified_pat")
    if (
        pat is not None
        and pat["campaign_id"] is not None
        and ctx.request.method == "GET"
        and route is not None
        and getattr(route, "path", None) == "/api/campaigns"
        and ctx.response.status_code == 200
    ):
        body = ctx.response.body
        valid = isinstance(body, list) and len(body) <= 1 and all(
            isinstance(item, dict)
            and set(item) == {"id", "name"}
            and type(item["id"]) is int
            and isinstance(item["name"], str)
            and bool(item["name"].strip())
            and item["id"] == pat["campaign_id"]
            for item in body
        )
        headers = getattr(ctx.response, "headers", {})
        total = headers.get("X-Total-Count") if hasattr(headers, "get") else None
        if total is not None:
            valid = valid and total in ("0", "1") and int(total) >= len(body)
        if not valid:
            ctx.response.set_status(502)
            ctx.response.set_json({"error": "upstream_invalid_response"})
            for header in ("Content-Length", "ETag", "X-Total-Count"):
                ctx.response.remove_header(header)
            return
        ctx.response.passthrough()
        return
    ctx.response.passthrough()

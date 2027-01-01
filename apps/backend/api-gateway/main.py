import handlers  # noqa: F401 — register custom handlers
from app import create_app
import os
import re
from fastapi.routing import APIRoute
from starlette.datastructures import Headers
from starlette.requests import ClientDisconnect
from starlette.requests import Request
from starlette.responses import JSONResponse
from ingress import IngressIdentitySanitizer
from pat_policy import (
    PAT_EMPTY_DOCUMENT_SCOPE_KEY,
    DOCUMENT_PATHS,
    DOCUMENT_CONTENT_TYPE_SCOPE_KEY,
    JSON_BODY_PATHS,
    PAT_FIELD_GRANTS_SCOPE_KEY,
    CHARACTER_FIELDS_PATCH,
    PAT_ROUTE_GRANTS,
    PAT_EMPTY_DOCUMENT_GRANTS,
    classify_character_field_patch,
    FieldPatchError,
)

app = create_app(
    config_path=os.environ.get("APP_CONFIG"),
)


def _reserved_pat_attempt(scope):
    values = Headers(scope=scope).getlist("authorization")
    if not values:
        return None

    def is_pat(value):
        match = re.match(r"(?i:Bearer)\s+([^\s]*)", value)
        return match is not None and match.group(1).startswith("tdn_pat_")

    if not any(is_pat(value) for value in values):
        return None
    return len(values) > 1


def _no_store_send(send):
    async def send_with_no_store(message):
        if message["type"] == "http.response.start":
            copied = dict(message)
            copied["headers"] = [
                (name, value)
                for name, value in message.get("headers", [])
                if name.lower() != b"cache-control"
            ] + [(b"cache-control", b"no-store")]
            await send(copied)
        else:
            await send(message)
    return send_with_no_store


for route in app.routes:
    if not isinstance(route, APIRoute):
        continue
    downstream = route.app
    canonical = route.path

    async def guarded_route(scope, receive, send, downstream=downstream, canonical=canonical):
        ambiguous = _reserved_pat_attempt(scope)
        method = scope.get("method", "").upper()
        if ambiguous is not None:
            protected_send = _no_store_send(send)
            if ambiguous or (method, canonical) not in PAT_ROUTE_GRANTS:
                response = JSONResponse(
                    {"error": "insufficient_scope"},
                    status_code=403,
                    headers={"Cache-Control": "no-store"},
                )
                await response(scope, receive, protected_send)
                return
            downstream_send = protected_send
        else:
            downstream_send = send

        document_put = method == "PUT" and canonical in DOCUMENT_PATHS
        json_write = method in ("POST", "PUT", "PATCH") and canonical in JSON_BODY_PATHS
        if document_put or json_write:
            content_types = Headers(scope=scope).getlist("content-type")
            has_json_type = bool(content_types) and "json" in content_types[0].lower()
            if len(content_types) > 1 or (document_put and has_json_type):
                response = JSONResponse(
                    {"error": "unsupported_media_type"},
                    status_code=415,
                )
                await response(scope, receive, downstream_send)
                return
            if json_write and has_json_type:
                scope[DOCUMENT_CONTENT_TYPE_SCOPE_KEY] = content_types[0]
                scope["headers"] = [
                    (name, value)
                    for name, value in scope["headers"]
                    if name.lower() != b"content-type"
                ]

        first = None
        if ambiguous is False and (method, canonical) == CHARACTER_FIELDS_PATCH:
            try:
                body = await Request(scope, receive).body()
            except ClientDisconnect:
                return
            try:
                scope[PAT_FIELD_GRANTS_SCOPE_KEY] = frozenset(classify_character_field_patch(body))
            except FieldPatchError as error:
                response = JSONResponse(
                    {
                        "type": "about:blank",
                        "title": "Invalid request",
                        "status": 400,
                        "code": error.code,
                    },
                    status_code=400,
                    media_type="application/problem+json",
                )
                await response(scope, receive, downstream_send)
                return
            first = {"type": "http.request", "body": body, "more_body": False}
        elif ambiguous is False and method == "PUT" and ("PUT", canonical) in PAT_EMPTY_DOCUMENT_GRANTS:
            while True:
                try:
                    first = await receive()
                except ClientDisconnect:
                    return
                if first["type"] == "http.disconnect":
                    return
                if first["type"] != "http.request":
                    continue
                body = first.get("body", b"")
                if body or not first.get("more_body", False):
                    scope[PAT_EMPTY_DOCUMENT_SCOPE_KEY] = len(body) == 0
                    break

        async def replay_receive():
            nonlocal first
            if first is not None:
                message = first
                first = None
                return message
            return await receive()

        await downstream(scope, replay_receive, downstream_send)

    route.app = guarded_route
app.add_middleware(IngressIdentitySanitizer)

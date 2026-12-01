import handlers  # noqa: F401 — register custom handlers
from app import create_app
import os
import re
from fastapi.routing import APIRoute
from starlette.datastructures import Headers
from starlette.responses import JSONResponse
from ingress import IngressIdentitySanitizer
from pat_policy import PAT_ROUTE_GRANTS, validate_pat_registry

app = create_app(
    config_path=os.environ.get("APP_CONFIG"),
)
validate_pat_registry(app)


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
        if ambiguous is not None:
            protected_send = _no_store_send(send)
            method = scope.get("method", "").upper()
            if ambiguous or (method, canonical) not in PAT_ROUTE_GRANTS:
                response = JSONResponse(
                    {"error": "insufficient_scope"},
                    status_code=403,
                    headers={"Cache-Control": "no-store"},
                )
                await response(scope, receive, protected_send)
                return
            await downstream(scope, receive, protected_send)
            return
        await downstream(scope, receive, send)

    route.app = guarded_route
app.add_middleware(IngressIdentitySanitizer)

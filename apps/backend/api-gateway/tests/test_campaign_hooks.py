import asyncio
import json
import types
import unittest
from unittest.mock import Mock, call

from fastapi import FastAPI
from test_support import FakeContext, FakeResponse, make_validator, auth_strategy
from handlers.responses import handle_campaign_response
from pat_policy import DOCUMENT_CONTENT_TYPE_SCOPE_KEY


class RequestBuilder:
    def __init__(self, headers):
        self.headers = dict(headers)

    def remove_header(self, name):
        self.headers.pop(name, None)

    def set_header(self, name, value):
        self.headers[name] = value


class CampaignHookTests(unittest.TestCase):
    def test_verified_user_and_group_subjects_are_forwarded_without_client_identity_or_service_key(self):
        for payload, expected_subject in (
            ({"valid": True, "accountId": 42}, '{"type": "user", "id": 42}'),
            ({"valid": True, "groupId": 23, "accessLevel": 0}, '{"type": "group", "id": 23}'),
        ):
            client_headers = {
                "Authorization": "Bearer verified-token",
                "aUtHoRiZaTiOn": "Bearer client-token",
                "cOoKiE": "client-cookie",
                "x-sUbJeCt": "spoofed-subject",
                "X-USER-ID": "spoofed-user",
                "x-Account-Id": "spoofed-account",
                "X-ACCOUNT-SERVICE-KEY": "spoofed-account-key",
                "x-internal-service-key": "spoofed-internal-key",
            }
            ctx = FakeContext(client_headers, FakeResponse(payload=payload))
            self.assertIsNotNone(make_validator(ctx)(ctx))
            request = RequestBuilder({
                **client_headers,
                "Authorization": "configured-token",
                "Cookie": "configured-cookie",
                "X-Subject": "configured-subject",
                "X-User-Id": "configured-user",
                "X-Account-Id": "configured-account",
                "X-Account-Service-Key": "configured-account-key",
                "X-Internal-Service-Key": "configured-internal-key",
                "Content-Type": "application/json",
                "X-Request-ID": "request-id",
            })
            asyncio.run(auth_strategy.campaign_upstream(ctx, request))
            self.assertEqual(request.headers, {
                "Content-Type": "application/json",
                "X-Request-ID": "request-id",
                "X-Subject": expected_subject,
            })

    def test_anonymous_campaign_hook_does_not_inject_subject_or_service_key(self):
        ctx = FakeContext({"X-Subject": "spoofed", "Authorization": "Bearer invalid"}, FakeResponse(payload={"valid": False}))
        self.assertIsNone(make_validator(ctx)(ctx))
        request = RequestBuilder({
            "X-Subject": "configured-spoof",
            "X-Internal-Service-Key": "configured-key",
            "x-account-service-key": "client-key",
            "Content-Type": "application/json",
        })
        asyncio.run(auth_strategy.campaign_upstream(ctx, request))
        self.assertEqual(request.headers, {"Content-Type": "application/json"})

    def test_campaign_hook_preserves_formula_binding_request_body(self):
        payloads = (
            {
                "baseFields": [{
                    "key": "strength", "title": "Strength", "description": "",
                    "valueType": "Integer", "value": 10, "options": [],
                }],
                "virtualFields": [{
                    "key": "damage", "title": "Damage", "description": "", "resultType": "Integer",
                    "formulaId": "11111111-1111-4111-8111-111111111111",
                    "bindings": {
                        "value": {"kind": "Base", "fieldKey": "strength"},
                        "parent": {"kind": "Virtual", "fieldKey": "armor"},
                    },
                }, {
                    "key": "armor", "title": "Armor", "description": "", "resultType": "Integer",
                    "formulaId": "22222222-2222-4222-8222-222222222222",
                    "bindings": {"strength": {"kind": "Base", "fieldKey": "strength"}},
                }],
            },
            {
                "baseFields": [{
                    "key": "focus", "title": "Focus", "description": "",
                    "valueType": "Integer", "value": 4, "options": [],
                }],
                "virtualFields": [{
                    "key": "custom", "title": "Custom", "description": "", "resultType": "Number",
                    "formulaId": "55555555-5555-4555-8555-555555555555",
                    "bindings": {"focus": {"kind": "Base", "fieldKey": "focus"}},
                }],
            },
        )
        route_path = "/api/campaigns/{campaignId}/system/template/data"
        app = FastAPI()

        async def endpoint():
            return None

        app.add_api_route(route_path, endpoint, methods=["PATCH"])
        route = next(route for route in app.routes if getattr(route, "path", None) == route_path)
        for payload in payloads:
            with self.subTest(payload=payload):
                body = json.dumps(payload, separators=(",", ":")).encode()
                ctx = FakeContext(
                    {"Authorization": "Bearer verified-token", "X-Subject": "spoofed"},
                    FakeResponse(payload={"valid": True, "accountId": 42}),
                    method="PATCH",
                    url_path="/api/campaigns/7/system/template/data",
                    route=route,
                    path_params={"campaignId": "7"},
                )
                self.assertIsNotNone(make_validator(ctx)(ctx))
                ctx.request._req.scope[DOCUMENT_CONTENT_TYPE_SCOPE_KEY] = "application/merge-patch+json"
                request = RequestBuilder({
                    "X-Subject": "configured-subject",
                    "X-Internal-Service-Key": "configured-key",
                    "Content-Type": "application/json",
                    "X-Request-ID": "request-id",
                })
                request.body = body

                asyncio.run(auth_strategy.campaign_upstream(ctx, request))

                self.assertIs(request.body, body)
                self.assertEqual(request.body, body)
                self.assertEqual(request.headers, {
                    "Content-Type": "application/merge-patch+json",
                    "X-Request-ID": "request-id",
                    "X-Subject": '{"type": "user", "id": 42}',
                })

    def test_material_secret_hooks_preserve_raw_markdown_query_subject_and_problem_details(self):
        body = b"  # GM notes\r\n\r\nA hidden passage.  \r\n"
        route_path = "/api/campaigns/{campaignId}/world/materials/{materialId}/secrets"
        app = FastAPI()

        async def endpoint():
            return None

        app.add_api_route(route_path, endpoint, methods=["PUT"])
        route = next(route for route in app.routes if getattr(route, "path", None) == route_path)
        ctx = FakeContext(
            {"Authorization": "Bearer verified-token", "X-Subject": "spoofed"},
            FakeResponse(payload={"valid": True, "accountId": 42}),
            method="PUT",
            url_path="/api/campaigns/7/world/materials/11111111-1111-4111-8111-111111111111/secrets?keep=this",
            route=route,
            path_params={"campaignId": "7", "materialId": "11111111-1111-4111-8111-111111111111"},
        )
        self.assertIsNotNone(make_validator(ctx)(ctx))
        request = RequestBuilder({
            "X-Subject": "configured-subject",
            "X-Internal-Service-Key": "configured-key",
            "Content-Type": "text/markdown; charset=utf-8",
            "X-Request-ID": "request-id",
        })
        request.body = body

        asyncio.run(auth_strategy.campaign_upstream(ctx, request))

        self.assertEqual(ctx.request.url.query, "keep=this")
        self.assertIs(request.body, body)
        self.assertEqual(request.headers, {
            "Content-Type": "text/markdown; charset=utf-8",
            "X-Request-ID": "request-id",
            "X-Subject": '{"type": "user", "id": 42}',
        })

        problem = {
            "type": "about:blank",
            "title": "Invalid request",
            "status": 400,
            "code": "invalid_request",
            "detail": "The request was rejected.",
        }
        response = type("Response", (), {
            "status_code": 400,
            "body": problem,
            "passthrough": Mock(),
        })()
        response_ctx = type("Context", (), {
            "response": response,
            "request": type("Request", (), {"method": "PUT"})(),
            "state": {},
        })()
        asyncio.run(handle_campaign_response(response_ctx))
        response.passthrough.assert_called_once_with()
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.body, problem)

        get_app = FastAPI()
        get_path = "/api/campaigns/{campaignId}/world/materials/{materialId}/content"
        get_app.add_api_route(get_path, endpoint, methods=["GET"])
        get_route = next(route for route in get_app.routes if getattr(route, "path", None) == get_path)
        raw_body = b'{"markdown":"not a JSON envelope"}'
        raw_response = type("Response", (), {
            "status_code": 200,
            "_base": types.SimpleNamespace(
                content=raw_body,
                headers={"content-type": "text/markdown; charset=utf-8"},
            ),
            "set_body": Mock(),
            "set_header": Mock(),
            "passthrough": Mock(),
        })()
        get_ctx = FakeContext(
            method="GET",
            url_path="/api/campaigns/7/world/materials/11111111-1111-4111-8111-111111111111/content",
            route=get_route,
            path_params={"campaignId": "7", "materialId": "11111111-1111-4111-8111-111111111111"},
        )
        get_ctx.response = raw_response
        asyncio.run(handle_campaign_response(get_ctx))
        raw_response.set_body.assert_called_once_with(raw_body)
        raw_response.set_header.assert_called_once_with("Content-Type", "text/markdown; charset=utf-8")
        raw_response.passthrough.assert_not_called()

    def test_response_hook_calls_only_passthrough(self):
        response = Mock(spec=["passthrough"])
        ctx = type("Context", (), {"response": response})()
        asyncio.run(handle_campaign_response(ctx))
        response.passthrough.assert_called_once_with()
        self.assertEqual(response.method_calls, [call.passthrough()])


if __name__ == "__main__":
    unittest.main()

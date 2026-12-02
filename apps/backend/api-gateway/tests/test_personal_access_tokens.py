import asyncio
import subprocess
import sys
import textwrap
import unittest

from fastapi import FastAPI, HTTPException
from fastapi.routing import APIRoute

from handlers.responses import handle_campaign_response
from test_support import GATEWAY, FakeContext, FakeResponse, make_validator


CAMPAIGN_SCOPE = {"campaignId": "7"}
PAT = {
    "valid": True,
    "accountId": 41,
    "tokenType": "pat",
    "campaignId": 7,
    "permissions": ["world.read", "world.update", "characters.read"],
}


def actual_route(path, method):
    app = FastAPI()

    async def endpoint():
        return {}

    app.add_api_route(path, endpoint, methods=[method])
    return next(
        route for route in app.routes
        if isinstance(route, APIRoute) and method in route.methods
    )


def request_context(method, url_path, route_path, path_params, account_result):
    return FakeContext(
        {"Authorization": "Bearer tdn_pat_scenario"},
        FakeResponse(payload=account_result),
        method=method,
        url_path=url_path,
        route=actual_route(route_path, method),
        path_params=path_params,
    )


class CampaignResponseBuilder:
    def __init__(self, body):
        self._body = body
        self.status_code = 200
        self.headers = {"Content-Length": "stale", "ETag": '"stale"'}
        self.passthrough_called = False

    @property
    def body(self):
        return self._body

    def set_json(self, body):
        self._body = body

    def set_status(self, status_code):
        self.status_code = status_code

    def remove_header(self, name):
        self.headers.pop(name, None)

    def passthrough(self):
        self.passthrough_called = True


class PersonalAccessTokenTests(unittest.TestCase):
    def test_scoped_pat_can_manage_character_content_only_with_matching_grant_and_campaign_scope(self):
        route_path = "/api/campaigns/{campaignId}/characters/{characterId}/content"
        path = "/api/campaigns/7/characters/12/content"
        allowed_requests = (
            ("GET", "characters.read"),
            ("PUT", "characters.update"),
            ("DELETE", "characters.delete"),
        )
        upstream = []

        for method, grant in allowed_requests:
            context = request_context(
                method,
                path,
                route_path,
                {**CAMPAIGN_SCOPE, "characterId": "12"},
                {**PAT, "permissions": [grant]},
            )
            principal = make_validator(context)(context)
            self.assertIsNotNone(principal)
            self.assertEqual(len(context.services.account.calls), 1)
            upstream.append((method, path))

        self.assertEqual(
            upstream,
            [("GET", path), ("PUT", path), ("DELETE", path)],
        )

        missing_grant = request_context(
            "PUT",
            path,
            route_path,
            {**CAMPAIGN_SCOPE, "characterId": "12"},
            {**PAT, "permissions": ["characters.read", "characters.delete"]},
        )
        with self.assertRaises(HTTPException) as raised:
            make_validator(missing_grant)(missing_grant)
        self.assertEqual(raised.exception.status_code, 403)
        self.assertEqual(len(missing_grant.services.account.calls), 1)

        other_campaign = request_context(
            "GET",
            "/api/campaigns/8/characters/12/content",
            route_path,
            {"campaignId": "8", "characterId": "12"},
            {**PAT, "permissions": ["characters.read"]},
        )
        with self.assertRaises(HTTPException) as raised:
            make_validator(other_campaign)(other_campaign)
        self.assertEqual(raised.exception.status_code, 403)
        self.assertEqual(len(other_campaign.services.account.calls), 1)
        self.assertEqual(upstream, [("GET", path), ("PUT", path), ("DELETE", path)])

    def test_scoped_pat_can_manage_world_material_secrets_only_with_grant_and_campaign_scope(self):
        grants = ["world.read", "world.update", "world.delete"]
        allowed_requests = (
            ("GET", "world.read"),
            ("PUT", "world.update"),
            ("DELETE", "world.delete"),
        )
        upstream = []
        route_path = "/api/campaigns/{campaignId}/world/{kind}/{id}/secrets"

        for method, grant in allowed_requests:
            token = {**PAT, "permissions": [grant]}
            context = request_context(
                method,
                f"/api/campaigns/7/world/lore/9/secrets",
                route_path,
                {**CAMPAIGN_SCOPE, "kind": "lore", "id": "9"},
                token,
            )
            principal = make_validator(context)(context)
            self.assertIsNotNone(principal)
            self.assertEqual(len(context.services.account.calls), 1)
            upstream.append((method, context.request.url.path))

        self.assertEqual(
            upstream,
            [
                ("GET", "/api/campaigns/7/world/lore/9/secrets"),
                ("PUT", "/api/campaigns/7/world/lore/9/secrets"),
                ("DELETE", "/api/campaigns/7/world/lore/9/secrets"),
            ],
        )

        missing_grant = request_context(
            "GET",
            "/api/campaigns/7/world/lore/9/secrets",
            route_path,
            {**CAMPAIGN_SCOPE, "kind": "lore", "id": "9"},
            {**PAT, "permissions": ["world.update", "world.delete"]},
        )
        with self.assertRaises(HTTPException) as raised:
            make_validator(missing_grant)(missing_grant)
        self.assertEqual(raised.exception.status_code, 403)
        self.assertEqual(len(missing_grant.services.account.calls), 1)

        other_campaign = request_context(
            "GET",
            "/api/campaigns/8/world/lore/9/secrets",
            route_path,
            {"campaignId": "8", "kind": "lore", "id": "9"},
            {**PAT, "permissions": grants},
        )
        with self.assertRaises(HTTPException) as raised:
            make_validator(other_campaign)(other_campaign)
        self.assertEqual(raised.exception.status_code, 403)
        self.assertEqual(len(other_campaign.services.account.calls), 1)
        self.assertEqual(len(upstream), 3)

    def test_scoped_pat_reads_updates_filters_and_revalidates_current_grants(self):
        upstream = []

        def allow(method, path, route_path, params, account_result=PAT):
            context = request_context(method, path, route_path, params, account_result)
            principal = make_validator(context)(context)
            self.assertIsNotNone(principal)
            self.assertEqual(len(context.services.account.calls), 1)
            upstream.append((method, path))
            return context

        allow(
            "GET",
            "/api/campaigns/7/world/lore",
            "/api/campaigns/{campaignId}/world/{kind}",
            {**CAMPAIGN_SCOPE, "kind": "lore"},
        )
        allow(
            "GET",
            "/api/campaigns/7/characters/12",
            "/api/campaigns/{campaignId}/characters/{characterId}",
            {**CAMPAIGN_SCOPE, "characterId": "12"},
        )
        allow(
            "PUT",
            "/api/campaigns/7/world/lore/9",
            "/api/campaigns/{campaignId}/world/{kind}/{id}",
            {**CAMPAIGN_SCOPE, "kind": "lore", "id": "9"},
        )

        campaign = {"id": 7, "name": "Selected", "metadataRevision": 3}
        other_campaign = {"id": 8, "name": "Other", "metadataRevision": 6}
        listing = request_context(
            "GET", "/api/campaigns", "/api/campaigns", {},
            PAT,
        )
        self.assertIsNotNone(make_validator(listing)(listing))
        listing.response = CampaignResponseBuilder([campaign, other_campaign])
        asyncio.run(handle_campaign_response(listing))
        self.assertEqual(listing.response.body, [campaign])
        self.assertEqual(listing.response.status_code, 200)
        self.assertFalse(listing.response.passthrough_called)
        self.assertEqual(listing.response.headers, {})

        forbidden_requests = (
            (
                "PUT",
                "/api/campaigns/7/characters/12",
                "/api/campaigns/{campaignId}/characters/{characterId}",
                {**CAMPAIGN_SCOPE, "characterId": "12"},
                PAT,
            ),
            (
                "GET",
                "/api/campaigns/8/world/lore",
                "/api/campaigns/{campaignId}/world/{kind}",
                {"campaignId": "8", "kind": "lore"},
                PAT,
            ),
            (
                "GET",
                "/api/campaigns/7/permissions",
                "/api/campaigns/{campaignId}/permissions",
                CAMPAIGN_SCOPE,
                PAT,
            ),
        )
        for method, path, route_path, params, account_result in forbidden_requests:
            context = request_context(method, path, route_path, params, account_result)
            with self.subTest(method=method, path=path):
                with self.assertRaises(HTTPException) as raised:
                    make_validator(context)(context)
                self.assertEqual(raised.exception.status_code, 403)
                self.assertEqual(len(context.services.account.calls), 1)

        revoked = {**PAT, "permissions": ["world.read"]}
        context = request_context(
            "PUT",
            "/api/campaigns/7/world/lore/9",
            "/api/campaigns/{campaignId}/world/{kind}/{id}",
            {**CAMPAIGN_SCOPE, "kind": "lore", "id": "9"},
            revoked,
        )
        with self.assertRaises(HTTPException) as raised:
            make_validator(context)(context)
        self.assertEqual(raised.exception.status_code, 403)
        self.assertEqual(len(context.services.account.calls), 1)
        self.assertEqual(len(upstream), 3)
        self.assertEqual(len(listing.services.account.calls), 1)

    def test_real_fastapi_route_wrapper_blocks_reserved_pat_before_public_handler(self):
        script = textwrap.dedent(
            """
            import sys
            import types

            from fastapi import FastAPI
            from fastapi.testclient import TestClient

            sys.path.insert(0, ".")
            calls = []
            fake_app = types.ModuleType("app")

            def create_app(config_path=None):
                from pat_policy import PAT_ROUTE_GRANTS

                application = FastAPI()

                async def endpoint():
                    return {}

                for method, path in PAT_ROUTE_GRANTS:
                    application.add_api_route(path, endpoint, methods=[method])

                @application.get("/public")
                async def public_endpoint():
                    calls.append("called")
                    return {"ok": True}

                return application

            fake_app.create_app = create_app
            sys.modules["app"] = fake_app
            sys.modules["handlers"] = types.ModuleType("handlers")

            import main

            with TestClient(main.app) as client:
                ordinary = client.get("/public")
                assert ordinary.status_code == 200
                assert ordinary.json() == {"ok": True}
                assert calls == ["called"]

                pat = client.get(
                    "/public",
                    headers={"Authorization": "Bearer tdn_pat_malformed"},
                )
                assert pat.status_code == 403
                assert pat.json() == {"error": "insufficient_scope"}
                assert pat.headers["cache-control"] == "no-store"
                assert calls == ["called"]
            """
        )
        completed = subprocess.run(
            [sys.executable, "-c", script],
            cwd=GATEWAY,
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(completed.returncode, 0, completed.stderr)


if __name__ == "__main__":
    unittest.main()

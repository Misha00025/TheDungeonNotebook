import asyncio
import json
import subprocess
import sys
import textwrap
import unittest

from fastapi import FastAPI, HTTPException
from fastapi.routing import APIRoute

from test_support import GATEWAY, FakeContext, FakeResponse, make_validator
from handlers.responses import handle_campaign_response
from pat_policy import PAT_EMPTY_DOCUMENT_SCOPE_KEY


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


class RulesHttpUpstreamStub:
    def __init__(self):
        self.calls = []
        self.rules = {}
        self.content = {}

    def request(self, method, path, body=None):
        self.calls.append((method, path, body))
        parts = path.split("/")
        if method == "POST" and path == "/api/campaigns/7/system/materials":
            rule = {
                "id": "3f48a3ea-4a2f-4bb3-9eb3-a5b1d83b3675",
                "campaignId": 7,
                **body,
                "isPublic": False,
            }
            self.rules[rule["id"]] = rule
            return 201, rule
        if len(parts) == 7 and parts[5] == "materials" and method == "PUT":
            rule = self.rules[parts[6]]
            rule.update(body)
            return 200, rule
        if len(parts) == 7 and parts[5] == "materials" and method == "GET":
            rule = self.rules[parts[6]]
            if not rule["isPublic"]:
                return 404, None
            return 200, rule
        if len(parts) == 8 and parts[5] == "materials" and parts[7] == "content":
            rule_id = parts[6]
            if method == "PUT":
                self.content[rule_id] = body
                return 204, None
            if method == "GET":
                return 200, self.content[rule_id]
        raise AssertionError(f"unexpected upstream request: {method} {path}")


class ItemCatalogHttpUpstreamStub:
    def __init__(self):
        self.calls = []
        self.entries = {}

    def request(self, method, path, body=None):
        self.calls.append((method, path, body))
        parts = path.split("/")
        if method == "POST" and path == "/api/campaigns/7/catalog/items":
            entry_id = body["requestId"]
            entry = {
                "id": entry_id,
                "campaignId": 7,
                "name": body["name"],
                "creatorUserId": 41,
                "isHidden": body["isHidden"],
                "quantityUnit": body["quantityUnit"],
                "allowNegative": body["allowNegative"],
                "metadataRevision": 1,
            }
            content = {
                "campaignId": 7,
                "resourceId": entry_id,
                "contentRevision": 1,
                "data": {
                    "description": body["description"],
                    "attributes": body["attributes"],
                },
            }
            self.entries[entry_id] = {"entry": entry, "content": content}
            return 201, self.entries[entry_id]
        if len(parts) == 7 and parts[5] == "items" and method == "GET":
            return 200, self.entries[parts[6]]["entry"]
        if len(parts) == 8 and parts[5] == "items" and parts[7] == "content" and method == "GET":
            return 200, self.entries[parts[6]]["content"]
        if len(parts) == 7 and parts[5] == "items" and method == "PUT":
            entry = self.entries[parts[6]]["entry"]
            entry.update(body)
            entry["metadataRevision"] += 1
            return 200, entry
        raise AssertionError(f"unexpected upstream request: {method} {path}")


class PersonalAccessTokenTests(unittest.TestCase):
    def test_scoped_pat_can_manage_character_content_only_with_matching_grant_and_campaign_scope(self):
        route_path = "/api/campaigns/{campaignId}/characters/{characterId}/content"
        path = "/api/campaigns/7/characters/12/content"
        upstream = []

        read = request_context(
            "GET",
            path,
            route_path,
            {**CAMPAIGN_SCOPE, "characterId": "12"},
            {**PAT, "permissions": ["characters.read"]},
        )
        self.assertIsNotNone(make_validator(read)(read))
        self.assertEqual(len(read.services.account.calls), 1)
        upstream.append(("GET", path, None))

        def send(body, grant):
            context = request_context(
                "PUT",
                path,
                route_path,
                {**CAMPAIGN_SCOPE, "characterId": "12"},
                {**PAT, "permissions": [grant]},
            )
            context.request._req.scope[PAT_EMPTY_DOCUMENT_SCOPE_KEY] = len(body) == 0
            principal = make_validator(context)(context)
            self.assertIsNotNone(principal)
            self.assertEqual(len(context.services.account.calls), 1)
            upstream.append(("PUT", path, body))

        nonempty = b"  # Character notes\r\n\r\n "
        send(nonempty, "characters.update")
        send(b"", "characters.delete")
        self.assertEqual([("GET", path, None), ("PUT", path, nonempty), ("PUT", path, b"")], upstream)

        for body, grant in ((b"notes", "characters.delete"), (b"", "characters.update")):
            denied = request_context(
                "PUT",
                path,
                route_path,
                {**CAMPAIGN_SCOPE, "characterId": "12"},
                {**PAT, "permissions": [grant]},
            )
            denied.request._req.scope[PAT_EMPTY_DOCUMENT_SCOPE_KEY] = len(body) == 0
            with self.subTest(body=body, grant=grant):
                with self.assertRaises(HTTPException) as raised:
                    make_validator(denied)(denied)
                self.assertEqual(raised.exception.status_code, 403)
                self.assertEqual(len(denied.services.account.calls), 1)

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
        self.assertEqual(upstream, [("GET", path, None), ("PUT", path, nonempty), ("PUT", path, b"")])

    def test_scoped_pat_reads_and_writes_world_material_secrets_with_body_specific_grants(self):
        material_id = "64a58e82-7e42-4dac-91c3-461edc9aad2e"
        path = f"/api/campaigns/7/world/materials/{material_id}/secrets"
        route_path = "/api/campaigns/{campaignId}/world/materials/{materialId}/secrets"
        upstream = []

        read = request_context(
            "GET",
            path,
            route_path,
            {**CAMPAIGN_SCOPE, "materialId": material_id},
            {**PAT, "permissions": ["world.read"]},
        )
        self.assertIsNotNone(make_validator(read)(read))
        upstream.append(("GET", path, None))

        def send(body, permissions):
            context = request_context(
                "PUT",
                path,
                route_path,
                {**CAMPAIGN_SCOPE, "materialId": material_id},
                {**PAT, "permissions": permissions},
            )
            context.request._req.scope[PAT_EMPTY_DOCUMENT_SCOPE_KEY] = len(body) == 0
            principal = make_validator(context)(context)
            self.assertIsNotNone(principal)
            self.assertEqual(len(context.services.account.calls), 1)
            upstream.append(("PUT", path, body))

        nonempty = b"  # Hidden text\r\n\r\n  "
        send(nonempty, ["world.update"])
        send(b"", ["world.delete"])
        self.assertEqual([("GET", path, None), ("PUT", path, nonempty), ("PUT", path, b"")], upstream)

        for body, permissions in (
            (b"nonempty", ["world.delete"]),
            (b"", ["world.update"]),
        ):
            denied = request_context(
                "PUT",
                path,
                route_path,
                {**CAMPAIGN_SCOPE, "materialId": material_id},
                {**PAT, "permissions": permissions},
            )
            denied.request._req.scope[PAT_EMPTY_DOCUMENT_SCOPE_KEY] = len(body) == 0
            with self.subTest(body=body, permissions=permissions):
                with self.assertRaises(HTTPException) as raised:
                    make_validator(denied)(denied)
                self.assertEqual(403, raised.exception.status_code)
                self.assertEqual(1, len(denied.services.account.calls))

        other_campaign = request_context(
            "GET",
            f"/api/campaigns/8/world/materials/{material_id}/secrets",
            route_path,
            {"campaignId": "8", "materialId": material_id},
            {**PAT, "permissions": ["world.read"]},
        )
        with self.assertRaises(HTTPException) as raised:
            make_validator(other_campaign)(other_campaign)
        self.assertEqual(raised.exception.status_code, 403)
        self.assertEqual(len(other_campaign.services.account.calls), 1)
        self.assertEqual(len(upstream), 3)

    def test_system_material_pat_can_create_write_content_publish_and_read_without_changing_content(self):
        upstream = RulesHttpUpstreamStub()
        grants = ["system.create", "system.update", "system.read"]
        rule_id = "3f48a3ea-4a2f-4bb3-9eb3-a5b1d83b3675"
        collection_path = "/api/campaigns/7/system/materials"
        item_path = f"{collection_path}/{rule_id}"
        content_path = f"{item_path}/content"
        original_content = b"# Emberfall rules\r\n\r\n  Exact original text.  "

        def send(method, path, route_path, path_params, permissions, body=None):
            context = request_context(
                method,
                path,
                route_path,
                path_params,
                {**PAT, "permissions": permissions},
            )
            principal = make_validator(context)(context)
            self.assertIsNotNone(principal)
            return upstream.request(method, path, body)

        create_status, draft = send(
            "POST",
            collection_path,
            "/api/campaigns/{campaignId}/system/materials",
            CAMPAIGN_SCOPE,
            grants,
            {
                "title": "Emberfall Rules",
                "description": "Rules for momentum.",
                "tags": ["combat"],
                "typeKey": "rule",
            },
        )
        self.assertEqual(201, create_status)
        self.assertFalse(draft["isPublic"])
        self.assertEqual(rule_id, draft["id"])
        self.assertEqual("rule", draft["typeKey"])

        content_status, _ = send(
            "PUT",
            content_path,
            "/api/campaigns/{campaignId}/system/materials/{materialId}/content",
            {**CAMPAIGN_SCOPE, "materialId": rule_id},
            grants,
            original_content,
        )
        self.assertEqual(204, content_status)
        read_content_status, read_content = send(
            "GET",
            content_path,
            "/api/campaigns/{campaignId}/system/materials/{materialId}/content",
            {**CAMPAIGN_SCOPE, "materialId": rule_id},
            ["system.read"],
        )
        self.assertEqual(200, read_content_status)
        self.assertEqual(original_content, read_content)

        publish_status, published = send(
            "PUT",
            item_path,
            "/api/campaigns/{campaignId}/system/materials/{materialId}",
            {**CAMPAIGN_SCOPE, "materialId": rule_id},
            grants,
            {
                "title": "Emberfall Rules",
                "description": "Rules for momentum.",
                "tags": ["combat"],
                "typeKey": "rule",
                "isPublic": True,
            },
        )
        self.assertEqual(200, publish_status)
        self.assertTrue(published["isPublic"])

        read_status, read_body = send(
            "GET",
            item_path,
            "/api/campaigns/{campaignId}/system/materials/{materialId}",
            {**CAMPAIGN_SCOPE, "materialId": rule_id},
            ["system.read"],
        )
        self.assertEqual(200, read_status)
        self.assertEqual("Emberfall Rules", read_body["title"])
        self.assertEqual(original_content, upstream.content[rule_id])

        upstream_call_count = len(upstream.calls)
        denied = request_context(
            "PUT",
            content_path,
            "/api/campaigns/{campaignId}/system/materials/{materialId}/content",
            {**CAMPAIGN_SCOPE, "materialId": rule_id},
            {**PAT, "permissions": ["system.read"]},
        )
        with self.assertRaises(HTTPException) as raised:
            make_validator(denied)(denied)
        self.assertEqual(403, raised.exception.status_code)
        self.assertEqual(upstream_call_count, len(upstream.calls))
        self.assertTrue(upstream.rules[rule_id]["isPublic"])
        self.assertEqual(original_content, upstream.content[rule_id])

    def test_catalog_pat_grants_are_separate_for_item_creation_read_and_update(self):
        upstream = ItemCatalogHttpUpstreamStub()
        entry_id = "9dbfd691-8dc9-4c88-b42e-559e487f400b"
        attribute_id = "43d5f09f-88fa-43b7-a478-76a8a43db288"
        collection_path = "/api/campaigns/7/catalog/items"
        entry_path = f"{collection_path}/{entry_id}"
        content_path = f"{entry_path}/content"
        attributes = [{
            "id": "c1f83740-a624-44ef-951b-01c21211359d",
            "attributeId": attribute_id,
            "value": 7,
            "editLevel": "Definition",
        }]

        def send(method, path, route_path, path_params, permissions, body=None):
            context = request_context(
                method,
                path,
                route_path,
                path_params,
                {**PAT, "permissions": permissions},
            )
            principal = make_validator(context)(context)
            self.assertIsNotNone(principal)
            return upstream.request(method, path, body)

        create_status, created = send(
            "POST",
            collection_path,
            "/api/campaigns/{campaignId}/catalog/items",
            CAMPAIGN_SCOPE,
            ["catalog.create", "catalog.read"],
            {
                "requestId": entry_id,
                "name": "Silver Key",
                "isHidden": False,
                "quantityUnit": "Whole",
                "allowNegative": False,
                "description": "Opens the eastern archive.",
                "attributes": attributes,
            },
        )
        self.assertEqual(201, create_status)
        self.assertEqual("Silver Key", created["entry"]["name"])
        self.assertEqual(attributes, created["content"]["data"]["attributes"])

        read_permissions = ["catalog.read"]
        entry_status, entry = send(
            "GET",
            entry_path,
            "/api/campaigns/{campaignId}/catalog/items/{entryId}",
            {**CAMPAIGN_SCOPE, "entryId": entry_id},
            read_permissions,
        )
        content_status, content = send(
            "GET",
            content_path,
            "/api/campaigns/{campaignId}/catalog/items/{entryId}/content",
            {**CAMPAIGN_SCOPE, "entryId": entry_id},
            read_permissions,
        )
        self.assertEqual(200, entry_status)
        self.assertEqual("Silver Key", entry["name"])
        self.assertEqual(200, content_status)
        self.assertEqual(attributes, content["data"]["attributes"])

        upstream_call_count = len(upstream.calls)
        denied_update = request_context(
            "PUT",
            entry_path,
            "/api/campaigns/{campaignId}/catalog/items/{entryId}",
            {**CAMPAIGN_SCOPE, "entryId": entry_id},
            {**PAT, "permissions": read_permissions},
        )
        with self.assertRaises(HTTPException) as raised:
            make_validator(denied_update)(denied_update)
        self.assertEqual(403, raised.exception.status_code)
        self.assertEqual(upstream_call_count, len(upstream.calls))

        old_grant = request_context(
            "GET",
            entry_path,
            "/api/campaigns/{campaignId}/catalog/items/{entryId}",
            {**CAMPAIGN_SCOPE, "entryId": entry_id},
            {**PAT, "permissions": ["system.read"]},
        )
        with self.assertRaises(HTTPException) as raised:
            make_validator(old_grant)(old_grant)
        self.assertEqual(403, raised.exception.status_code)
        self.assertEqual(upstream_call_count, len(upstream.calls))
        self.assertEqual("Silver Key", upstream.entries[entry_id]["entry"]["name"])
        self.assertEqual(attributes, upstream.entries[entry_id]["content"]["data"]["attributes"])

    def test_scoped_pat_reads_updates_validates_campaign_list_and_revalidates_current_grants(self):
        upstream = []
        material_id = "64a58e82-7e42-4dac-91c3-461edc9aad2e"
        character_id = "7328101b-c711-4cd7-bf8e-bb5304ee26a2"

        def allow(method, path, route_path, params, account_result=PAT):
            context = request_context(method, path, route_path, params, account_result)
            principal = make_validator(context)(context)
            self.assertIsNotNone(principal)
            self.assertEqual(len(context.services.account.calls), 1)
            upstream.append((method, path))
            return context

        allow(
            "GET",
            "/api/campaigns/7/world/materials",
            "/api/campaigns/{campaignId}/world/materials",
            CAMPAIGN_SCOPE,
        )
        allow(
            "GET",
            f"/api/campaigns/7/characters/{character_id}",
            "/api/campaigns/{campaignId}/characters/{characterId}",
            {**CAMPAIGN_SCOPE, "characterId": character_id},
        )
        allow(
            "PUT",
            f"/api/campaigns/7/world/materials/{material_id}",
            "/api/campaigns/{campaignId}/world/materials/{materialId}",
            {**CAMPAIGN_SCOPE, "materialId": material_id},
        )

        campaign = {"id": 7, "name": "Selected"}
        other_campaign = {"id": 8, "name": "Other"}
        listing = request_context(
            "GET", "/api/campaigns", "/api/campaigns", {},
            PAT,
        )
        self.assertIsNotNone(make_validator(listing)(listing))
        self.assertEqual(
            {"type": "user", "id": 41, "campaignId": 7},
            json.loads(listing.state["x_subject"]),
        )
        listing.response = CampaignResponseBuilder([campaign])
        listing.response.headers["X-Total-Count"] = "1"
        asyncio.run(handle_campaign_response(listing))
        self.assertEqual(listing.response.body, [campaign])
        self.assertEqual(listing.response.status_code, 200)
        self.assertTrue(listing.response.passthrough_called)
        self.assertEqual(
            {
                "Content-Length": "stale",
                "ETag": '"stale"',
                "X-Total-Count": "1",
            },
            listing.response.headers,
        )

        listing.response = CampaignResponseBuilder([other_campaign])
        listing.response.headers["X-Total-Count"] = "1"
        asyncio.run(handle_campaign_response(listing))
        self.assertEqual(502, listing.response.status_code)
        self.assertEqual({"error": "upstream_invalid_response"}, listing.response.body)
        self.assertFalse(listing.response.passthrough_called)
        self.assertEqual({}, listing.response.headers)

        forbidden_requests = (
            (
                "PUT",
                f"/api/campaigns/7/characters/{character_id}",
                "/api/campaigns/{campaignId}/characters/{characterId}",
                {**CAMPAIGN_SCOPE, "characterId": character_id},
                PAT,
            ),
            (
                "GET",
                "/api/campaigns/7/characters/12",
                "/api/campaigns/{campaignId}/characters/{characterId}",
                {**CAMPAIGN_SCOPE, "characterId": "12"},
                PAT,
            ),
            (
                "GET",
                "/api/campaigns/8/world/materials",
                "/api/campaigns/{campaignId}/world/materials",
                {"campaignId": "8"},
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
            f"/api/campaigns/7/world/materials/{material_id}",
            "/api/campaigns/{campaignId}/world/materials/{materialId}",
            {**CAMPAIGN_SCOPE, "materialId": material_id},
            revoked,
        )
        with self.assertRaises(HTTPException) as raised:
            make_validator(context)(context)
        self.assertEqual(raised.exception.status_code, 403)
        self.assertEqual(len(context.services.account.calls), 1)
        self.assertEqual(len(upstream), 3)
        self.assertEqual(len(listing.services.account.calls), 1)

    def test_real_fastapi_route_wrapper_preserves_document_bytes_and_validates_mixed_field_patch(self):
        script = textwrap.dedent(
            r"""
            import sys
            import types

            from fastapi import FastAPI
            from fastapi import HTTPException, Request, Response
            from fastapi.testclient import TestClient

            sys.path.insert(0, "tests")
            from test_support import FakeContext, FakeResponse, make_validator
            from pat_policy import (
                PAT_EMPTY_DOCUMENT_SCOPE_KEY,
                PAT_FIELD_GRANTS_SCOPE_KEY,
                PAT_ROUTE_GRANTS,
            )

            sys.path.insert(0, ".")
            calls = []
            published = []
            fake_app = types.ModuleType("app")

            def create_app(config_path=None):
                application = FastAPI()

                async def endpoint(request: Request):
                    if request.method == "PATCH" and request.url.path.endswith("/fields"):
                        body = await request.body()
                        permissions = (
                            ["characters.update", "characters.delete"]
                            if request.headers["authorization"].endswith("both")
                            else ["characters.update"]
                        )
                        context = FakeContext(
                            {
                                "Authorization": request.headers["authorization"],
                            },
                            FakeResponse(payload={
                                "valid": True,
                                "accountId": 41,
                                "tokenType": "pat",
                                "campaignId": 7,
                                "permissions": permissions,
                            }),
                            method=request.method,
                            url_path=str(request.url),
                            route=request.scope["route"],
                            path_params=request.path_params,
                        )
                        context.request._req.scope[PAT_FIELD_GRANTS_SCOPE_KEY] = request.scope.get(
                            PAT_FIELD_GRANTS_SCOPE_KEY
                        )
                        if make_validator(context)(context) is None:
                            raise HTTPException(status_code=401)
                        assert len(context.services.account.calls) == 1
                        published.append(body)
                        return Response(status_code=204)
                    calls.append((
                        request.method,
                        await request.body(),
                        request.scope.get(PAT_EMPTY_DOCUMENT_SCOPE_KEY),
                    ))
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

                secrets = "/api/campaigns/7/world/materials/64a58e82-7e42-4dac-91c3-461edc9aad2e/secrets"
                for body, empty in ((b"", True), (b"  \r\n ", False)):
                    response = client.put(
                        secrets,
                        content=body,
                        headers={
                            "Authorization": "Bearer tdn_pat_wrapper_test",
                            "Content-Type": "text/markdown; charset=utf-8",
                        },
                    )
                    assert response.status_code == 200
                    assert response.headers["cache-control"] == "no-store"
                    assert calls[-1] == ("PUT", body, empty)

                fields = "/api/campaigns/7/characters/7328101b-c711-4cd7-bf8e-bb5304ee26a2/fields"
                patch_body = b'{"hp": 0, "title": null}'
                mixed = client.patch(
                    fields,
                    content=patch_body,
                    headers={
                        "Authorization": "Bearer tdn_pat_both",
                        "Content-Type": "application/merge-patch+json",
                    },
                )
                assert mixed.status_code == 204
                assert mixed.headers["cache-control"] == "no-store"
                assert published == [patch_body]

                partial = client.patch(
                    fields,
                    content=patch_body,
                    headers={
                        "Authorization": "Bearer tdn_pat_update_only",
                        "Content-Type": "application/merge-patch+json",
                    },
                )
                assert partial.status_code == 403
                assert partial.headers["cache-control"] == "no-store"
                assert published == [patch_body]

                pat = client.get(
                    "/public",
                    headers={"Authorization": "Bearer tdn_pat_malformed"},
                )
                assert pat.status_code == 403
                assert pat.json() == {"error": "insufficient_scope"}
                assert pat.headers["cache-control"] == "no-store"
                assert calls == ["called", ("PUT", b"", True), ("PUT", b"  \r\n ", False)]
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

import json
from uuid import UUID

import httpx
import pytest
from mcp.server.context import ServerRequestContext
from mcp.server.mcpserver.context import Context

from tdn_mcp.config import Settings
from tdn_mcp.gateway import GatewayClient
from tdn_mcp.registration import create_server


@pytest.mark.asyncio
async def test_create_character_set_integer_base_value_and_read_effective_sheets():
    campaign_id = 17
    character_id = UUID("b1dc4a77-465a-4c48-b365-967ff13c040f")
    field_id = UUID("e5087ac8-0c32-4e51-95f8-41dd3588fd4d")
    initial_revision = 9007199254741039
    integer_value = 9223372036854775807
    template_default = 12
    state = {
        "character": None,
        "content_revision": initial_revision,
        "explicit_value": None,
        "create_payload": None,
        "operation_id": None,
        "template_default": template_default,
    }

    def effective_field():
        return {
            "id": str(field_id),
            "key": "strength",
            "title": "Strength",
            "description": "",
            "valueType": "Integer",
            "typeRevision": 1,
            "options": [],
            "effectiveValue": (
                state["explicit_value"]
                if state["explicit_value"] is not None
                else state["template_default"]
            ),
            "isExplicit": state["explicit_value"] is not None,
        }

    def sheet():
        return {
            "contentRevision": state["content_revision"],
            "templateContentRevision": 4,
            "description": "",
            "baseFields": [effective_field()],
        }

    def gateway_handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        collection = f"/api/campaigns/{campaign_id}/characters"
        if request.method == "POST" and path == collection:
            payload = json.loads(request.content)
            state["create_payload"] = payload
            operation_id = UUID(payload["requestId"])
            assert operation_id.int != 0
            assert operation_id != character_id
            assert payload["name"] == "Mira"
            state["operation_id"] = operation_id
            state["character"] = {
                "id": str(character_id),
                "campaignId": campaign_id,
                "name": payload["name"],
                "importance": "Background",
                "metadataRevision": 1,
            }
            return httpx.Response(201, json=state["character"])
        if path == f"{collection}/{character_id}/base-values/{field_id}" and request.method == "PUT":
            payload = json.loads(request.content)
            assert type(payload["value"]) is int
            assert payload["value"] == integer_value
            assert type(payload["expectedRevision"]) is int
            assert payload["expectedRevision"] == state["content_revision"]
            state["explicit_value"] = payload["value"]
            state["content_revision"] += 1
            return httpx.Response(200, json=sheet())
        if path == f"{collection}/{character_id}/sheet" and request.method == "GET":
            return httpx.Response(200, json=sheet())
        if path == f"{collection}/{character_id}/computed-sheet" and request.method == "GET":
            return httpx.Response(
                200,
                json={
                    **sheet(),
                    "formulaContentRevisions": [],
                    "virtualFields": [],
                },
            )
        return httpx.Response(404, json={"detail": {"error": "not_found"}})

    settings = Settings(
        gateway_url="https://gateway.test",
        pat="test-pat",
        request_timeout_seconds=30,
        mcp_host="127.0.0.1",
        mcp_port=8000,
        allowed_hosts=("localhost:*", "127.0.0.1:*"),
        allowed_origins=("http://localhost:*", "http://127.0.0.1:*"),
    )
    gateway = GatewayClient(settings)
    await gateway._client._transport.aclose()
    gateway._client._transport = httpx.MockTransport(gateway_handler)
    server = create_server(settings)

    async def call(name: str, arguments: dict):
        request_context = ServerRequestContext(
            session=None,
            lifespan_context={"gateway": gateway},
            protocol_version="2025-11-25",
            method="tools/call",
            params={"name": name, "arguments": arguments},
        )
        context = Context(request_context=request_context, mcp_server=server)
        return await server.call_tool(name, arguments, context=context)

    try:
        created = await call(
            "create_character",
            {
                "campaign_id": campaign_id,
                "name": "Mira",
            },
        )
        assert created.is_error is False
        character = created.structured_content["data"]
        assert state["create_payload"]["requestId"] == str(state["operation_id"])
        assert state["create_payload"]["name"] == "Mira"
        assert character["id"] == str(character_id)
        assert character["id"] != str(state["operation_id"])
        assert character["name"] == "Mira"
        assert character["importance"] == "Background"

        updated = await call(
            "set_character_base_value",
            {
                "campaign_id": campaign_id,
                "character_id": str(character_id),
                "field_id": str(field_id),
                "value_json": "9223372036854775807",
                "expected_revision": str(initial_revision),
            },
        )
        assert updated.is_error is False
        assert updated.structured_content["data"]["contentRevision"] == str(initial_revision + 1)
        assert state["template_default"] == template_default

        effective = await call(
            "get_character_sheet",
            {"campaign_id": campaign_id, "character_id": str(character_id)},
        )
        computed = await call(
            "get_computed_character_sheet",
            {"campaign_id": campaign_id, "character_id": str(character_id)},
        )
        assert effective.is_error is False
        assert computed.is_error is False
        for result in (effective, computed):
            data = result.structured_content["data"]
            assert data["contentRevision"] == str(initial_revision + 1)
            assert data["contentRevision"] != str(initial_revision)
            assert data["baseFields"] == [
                {
                    "id": str(field_id),
                    "key": "strength",
                    "title": "Strength",
                    "description": "",
                    "valueType": "Integer",
                    "typeRevision": "1",
                    "options": [],
                    "effectiveValue": str(integer_value),
                    "isExplicit": True,
                }
            ]
        assert state["template_default"] == template_default
    finally:
        await gateway.close()


@pytest.mark.asyncio
async def test_character_content_lifecycle_through_registered_mcp_tools():
    campaign_id = 17
    character_id = UUID("b1dc4a77-465a-4c48-b365-967ff13c040f")
    initial_revision = 9007199254741039
    markdown = "# Mira\n\nA complete character page.\n"
    state = {
        "body": None,
        "revision": initial_revision,
        "description": "Keep the short description unchanged.",
        "requests": [],
    }

    def content_envelope():
        return {"body": state["body"], "contentRevision": state["revision"]}

    def gateway_handler(request: httpx.Request) -> httpx.Response:
        content_path = f"/api/campaigns/{campaign_id}/characters/{character_id}/content"
        state["requests"].append(request)
        if request.url.path == content_path and request.method == "GET":
            return httpx.Response(200, json=content_envelope())
        if request.url.path == content_path and request.method == "PUT":
            payload = json.loads(request.content)
            assert type(payload["expectedRevision"]) is int
            if payload["expectedRevision"] != state["revision"]:
                return httpx.Response(
                    409,
                    json={"detail": {"code": "content_revision_conflict"}},
                )
            state["body"] = payload["body"]
            state["revision"] += 1
            return httpx.Response(200, json=content_envelope())
        if request.url.path == content_path and request.method == "DELETE":
            assert request.url.params["expectedRevision"] == str(state["revision"])
            state["body"] = None
            state["revision"] += 1
            return httpx.Response(200, json=content_envelope())
        return httpx.Response(404, json={"detail": {"error": "not_found"}})

    settings = Settings(
        gateway_url="https://gateway.test",
        pat="test-pat",
        request_timeout_seconds=30,
        mcp_host="127.0.0.1",
        mcp_port=8000,
        allowed_hosts=("localhost:*", "127.0.0.1:*"),
        allowed_origins=("http://localhost:*", "http://127.0.0.1:*"),
    )
    gateway = GatewayClient(settings)
    await gateway._client._transport.aclose()
    gateway._client._transport = httpx.MockTransport(gateway_handler)
    server = create_server(settings)

    async def call(name: str, arguments: dict):
        request_context = ServerRequestContext(
            session=None,
            lifespan_context={"gateway": gateway},
            protocol_version="2025-11-25",
            method="tools/call",
            params={"name": name, "arguments": arguments},
        )
        context = Context(request_context=request_context, mcp_server=server)
        return await server.call_tool(name, arguments, context=context)

    common = {"campaign_id": campaign_id, "character_id": str(character_id)}
    try:
        absent = await call("get_character_content", common)
        assert absent.is_error is False
        assert absent.structured_content["data"] == {
            "body": None,
            "contentRevision": str(initial_revision),
        }

        replaced = await call(
            "replace_character_content",
            {**common, "body": markdown, "expected_revision": str(initial_revision)},
        )
        assert replaced.is_error is False
        assert replaced.structured_content["data"] == {
            "body": markdown,
            "contentRevision": str(initial_revision + 1),
        }
        write_request = state["requests"][-1]
        assert write_request.method == "PUT"
        assert json.loads(write_request.content) == {
            "body": markdown,
            "expectedRevision": initial_revision,
        }
        assert type(json.loads(write_request.content)["expectedRevision"]) is int

        persisted = await call("get_character_content", common)
        assert persisted.is_error is False
        assert persisted.structured_content["data"] == {
            "body": markdown,
            "contentRevision": str(initial_revision + 1),
        }

        requests_before_conflict = len(state["requests"])
        conflict = await call(
            "replace_character_content",
            {**common, "body": "# Stale", "expected_revision": str(initial_revision)},
        )
        assert conflict.is_error is True
        assert conflict.structured_content["error"]["httpStatus"] == 409
        assert len(state["requests"]) == requests_before_conflict + 1
        assert state["body"] == markdown

        deleted = await call(
            "delete_character_content",
            {
                **common,
                "expected_revision": persisted.structured_content["data"]["contentRevision"],
            },
        )
        assert deleted.is_error is False
        assert deleted.structured_content["data"] == {
            "body": None,
            "contentRevision": str(initial_revision + 2),
        }
        assert state["description"] == "Keep the short description unchanged."
        assert all(not request.url.path.endswith("/description") for request in state["requests"])
    finally:
        await gateway.close()

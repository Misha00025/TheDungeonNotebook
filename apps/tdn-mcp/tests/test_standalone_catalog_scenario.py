import json
from uuid import UUID

import httpx
import pytest
import simplejson
from mcp.server.context import ServerRequestContext
from mcp.server.mcpserver.context import Context

from tdn_mcp.config import Settings
from tdn_mcp.gateway import GatewayClient
from tdn_mcp.registration import create_server


@pytest.mark.asyncio
async def test_catalog_definition_content_revision_scenario_through_registered_mcp_tools():
    campaign_id = 17
    entry_id = UUID("81be1609-0fba-4631-b8d8-083de4625f59")
    attribute_id = UUID("99cfc214-b80f-41d8-ae4c-c2afc6240e5e")
    occurrence_id = UUID("a11a96b6-6bbf-49fd-9eaa-88bbbf6ab175")
    initial_metadata_revision = 7
    initial_content_revision = 12
    initial_value = 9007199254740993
    updated_value = 9007199254740995
    state = {
        "definition": None,
        "description": None,
        "attributes": None,
        "metadata_revision": initial_metadata_revision,
        "content_revision": initial_content_revision,
        "requests": [],
        "operation_id": None,
    }

    def definition():
        return {
            "id": str(entry_id),
            "campaignId": campaign_id,
            "name": "Ancient Coin",
            "creatorUserId": 23,
            "isHidden": False,
            "quantityUnit": "Whole",
            "allowNegative": False,
            "metadataRevision": state["metadata_revision"],
        }

    def content():
        return {
            "campaignId": campaign_id,
            "resourceId": str(entry_id),
            "contentRevision": state["content_revision"],
            "data": {
                "description": state["description"],
                "attributes": state["attributes"],
            },
        }

    def json_response(status: int, payload: dict):
        return httpx.Response(
            status,
            content=simplejson.dumps(payload, use_decimal=True, allow_nan=False).encode("utf-8"),
            headers={"content-type": "application/json"},
        )

    def gateway_handler(request: httpx.Request) -> httpx.Response:
        collection = f"/api/campaigns/{campaign_id}/catalog/items"
        path = request.url.path
        state["requests"].append(request)
        if request.method == "GET" and path == f"{collection}/attributes":
            return json_response(
                200,
                {
                    "campaignId": campaign_id,
                    "contentRevision": 4,
                    "data": {
                        "definitions": [
                            {
                                "id": str(attribute_id),
                                "title": "Mint value",
                                "typeKey": "integer",
                                "options": [],
                            }
                        ]
                    },
                },
            )
        if request.method == "POST" and path == collection:
            payload = simplejson.loads(request.content, use_decimal=True, allow_nan=False)
            operation_id = UUID(payload["requestId"])
            assert operation_id.int != 0
            assert operation_id != entry_id
            state["operation_id"] = operation_id
            assert payload["quantityUnit"] == "Whole"
            assert type(payload["attributes"][0]["value"]) is int
            assert payload["attributes"][0]["value"] == initial_value
            state["definition"] = payload
            state["description"] = payload["description"]
            state["attributes"] = payload["attributes"]
            return json_response(
                201,
                {
                    "entry": definition(),
                    "content": content(),
                },
            )
        if request.method == "GET" and path == f"{collection}/{entry_id}":
            return json_response(200, definition())
        if request.method == "GET" and path == f"{collection}/{entry_id}/content":
            return json_response(200, content())
        if request.method == "PUT" and path == f"{collection}/{entry_id}/content":
            payload = simplejson.loads(request.content, use_decimal=True, allow_nan=False)
            assert payload["expectedRevision"] == state["content_revision"]
            assert type(payload["expectedRevision"]) is int
            assert type(payload["attributes"][0]["value"]) is int
            assert payload["attributes"][0]["value"] == updated_value
            state["description"] = payload["description"]
            state["attributes"] = payload["attributes"]
            state["content_revision"] += 1
            return json_response(200, content())
        return json_response(404, {"detail": {"error": "not_found"}})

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
        listed_tools = await server.list_tools()
        names = {tool.name for tool in listed_tools}
        assert {
            "list_catalog_entries",
            "get_catalog_entry",
            "create_catalog_entry",
            "replace_catalog_entry_metadata",
            "delete_catalog_entry",
            "get_catalog_entry_content",
            "replace_catalog_entry_content",
            "get_catalog_attribute_schema",
            "replace_catalog_attribute_schema",
            "list_catalog_groups",
            "get_catalog_group_configuration",
            "replace_catalog_groups",
            "get_catalog_group_entries",
        } <= names

        schema = await call(
            "get_catalog_attribute_schema",
            {"campaign_id": campaign_id, "catalog_kind": "items"},
        )
        assert schema.is_error is False
        assert schema.structured_content["data"]["contentRevision"] == "4"
        assert schema.structured_content["data"]["data"]["definitions"][0]["id"] == str(attribute_id)

        created = await call(
            "create_catalog_entry",
            {
                "campaign_id": campaign_id,
                "catalog_kind": "items",
                "name": "Ancient Coin",
                "is_hidden": False,
                "quantity_unit": "Whole",
                "allow_negative": False,
                "description": "A coin from a lost empire.",
                "attributes": [
                    {
                        "id": str(occurrence_id),
                        "attribute_id": str(attribute_id),
                        "value_json": str(initial_value),
                        "edit_level": "Definition",
                    }
                ],
            },
        )
        assert created.is_error is False
        created_data = created.structured_content["data"]
        created_entry_id = created_data["entry"]["id"]
        assert created_entry_id == str(entry_id)
        assert created_entry_id != str(state["operation_id"])
        assert created_data["entry"]["metadataRevision"] == str(initial_metadata_revision)
        assert created_data["content"]["contentRevision"] == str(initial_content_revision)
        assert created_data["content"]["data"]["attributes"][0]["value_json"] == str(initial_value)

        first_read = await call(
            "get_catalog_entry_content",
            {"campaign_id": campaign_id, "catalog_kind": "items", "entry_id": created_entry_id},
        )
        assert first_read.is_error is False
        first_data = first_read.structured_content["data"]
        assert first_data["contentRevision"] == str(initial_content_revision)
        assert first_data["data"]["attributes"][0]["value_json"] == str(initial_value)

        replaced = await call(
            "replace_catalog_entry_content",
            {
                "campaign_id": campaign_id,
                "catalog_kind": "items",
                "entry_id": created_entry_id,
                "description": "A revalued coin from a lost empire.",
                "attributes": [
                    {
                        "id": str(occurrence_id),
                        "attribute_id": str(attribute_id),
                        "value_json": str(updated_value),
                        "edit_level": "Definition",
                    }
                ],
                "expected_revision": first_data["contentRevision"],
            },
        )
        assert replaced.is_error is False
        assert replaced.structured_content["data"]["contentRevision"] == str(initial_content_revision + 1)

        final_read = await call(
            "get_catalog_entry_content",
            {"campaign_id": campaign_id, "catalog_kind": "items", "entry_id": created_entry_id},
        )
        assert final_read.is_error is False
        final_data = final_read.structured_content["data"]
        assert final_data["data"]["description"] == "A revalued coin from a lost empire."
        assert final_data["data"]["attributes"][0]["value_json"] == str(updated_value)
        assert state["attributes"][0]["value"] == updated_value

        metadata = await call(
            "get_catalog_entry",
            {"campaign_id": campaign_id, "catalog_kind": "items", "entry_id": created_entry_id},
        )
        assert metadata.is_error is False
        assert metadata.structured_content["data"]["metadataRevision"] == str(initial_metadata_revision)
        assert final_data["contentRevision"] != metadata.structured_content["data"]["metadataRevision"]
        content_write = next(
            request
            for request in state["requests"]
            if request.method == "PUT" and request.url.path.endswith("/content")
        )
        content_payload = simplejson.loads(content_write.content, use_decimal=True, allow_nan=False)
        assert content_payload["expectedRevision"] == initial_content_revision
        assert json.loads(content_write.content)["attributes"][0]["value"] == updated_value
    finally:
        await gateway.close()

from decimal import Decimal, localcontext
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
async def test_add_fractional_stack_item_and_read_entry():
    campaign_id = 17
    character_id = UUID("b1dc4a77-465a-4c48-b365-967ff13c040f")
    catalog_entry_id = UUID("d42fc064-f863-4e16-ad09-e7504cf0b833")
    entry_id = UUID("36d22e18-c4e7-49b6-9d50-0758383b6e08")
    requested_quantity_text = "0.1234567890123456789012345678"
    requested_quantity = Decimal(requested_quantity_text)
    initial_quantity = Decimal("1")
    state = {
        "quantity": initial_quantity,
        "operation_id": None,
        "wire_quantity": None,
        "wire_attributes": None,
    }

    def envelope():
        return {
            "record": {
                "id": str(entry_id),
                "campaignId": campaign_id,
                "characterId": str(character_id),
                "catalogEntryId": str(catalog_entry_id),
                "quantity": state["quantity"],
                "metadataRevision": 9,
            },
            "definition": {
                "id": str(catalog_entry_id),
                "campaignId": campaign_id,
                "name": "Moon Dust",
                "creatorUserId": None,
                "isHidden": False,
                "quantityUnit": "Fractional",
                "allowNegative": False,
                "metadataRevision": 4,
            },
            "definitionDescription": "A fine powder.",
            "effectiveAttributes": [],
            "explicitAttributes": [],
            "definitionContentRevision": 7,
            "localContentRevision": 0,
        }

    def json_response(status: int, payload: dict):
        return httpx.Response(
            status,
            content=simplejson.dumps(payload, use_decimal=True, allow_nan=False).encode("utf-8"),
            headers={"content-type": "application/json"},
        )

    def gateway_handler(request: httpx.Request) -> httpx.Response:
        collection = f"/api/campaigns/{campaign_id}/characters/{character_id}/items"
        if request.method == "POST" and request.url.path == collection:
            payload = simplejson.loads(request.content, use_decimal=True, allow_nan=False)
            operation_id = UUID(payload["requestId"])
            assert operation_id.int != 0
            assert operation_id != entry_id
            state["operation_id"] = operation_id
            assert payload["catalogEntryId"] == str(catalog_entry_id)
            assert payload["attributes"] == []
            assert type(payload["quantity"]) is Decimal
            assert payload["quantity"] == requested_quantity
            state["wire_quantity"] = payload["quantity"]
            state["wire_attributes"] = payload["attributes"]
            with localcontext() as decimal_context:
                decimal_context.prec = 60
                state["quantity"] = state["quantity"] + payload["quantity"]
            return json_response(
                200,
                {
                    "requestId": str(operation_id),
                    "entry": envelope(),
                },
            )
        if request.method == "GET" and request.url.path == f"{collection}/{entry_id}":
            return json_response(200, envelope())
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
        all_tools = await server.list_tools()
        tools = {tool.name: tool for tool in all_tools}
        inventory_tools = {
            "list_character_items",
            "get_character_item",
            "add_character_item",
            "replace_character_item_attributes",
            "set_character_item_quantity",
            "delete_character_item",
            "list_character_skills",
            "get_character_skill",
            "add_character_skill",
            "replace_character_skill_attributes",
            "delete_character_skill",
        }
        inventory_names = {
            name for name in tools
            if name.startswith(("list_character_item", "get_character_item", "add_character_item",
                                "replace_character_item", "set_character_item", "delete_character_item",
                                "list_character_skill", "get_character_skill", "add_character_skill",
                                "replace_character_skill", "delete_character_skill"))
        }
        assert inventory_names == inventory_tools
        assert not {"get_character_item_addition", "get_character_skill_addition"} & tools.keys()
        for name in ("add_character_item", "add_character_skill"):
            assert "request_id" not in tools[name].input_schema["properties"]

        added = await call(
            "add_character_item",
            {
                "campaign_id": campaign_id,
                "character_id": str(character_id),
                "catalog_entry_id": str(catalog_entry_id),
                "attributes": [],
                "quantity": requested_quantity_text,
            },
        )
        assert added.is_error is False
        add_data = added.structured_content["data"]
        expected_quantity = "1.1234567890123456789012345678"
        assert added.structured_content["httpStatus"] == 200
        assert add_data["requestId"] == str(state["operation_id"])
        assert add_data["entry"]["record"]["quantity"] == expected_quantity
        assert add_data["entry"]["record"]["id"] == str(entry_id)
        assert add_data["entry"]["record"]["characterId"] == str(character_id)
        assert add_data["entry"]["record"]["catalogEntryId"] == str(catalog_entry_id)
        assert add_data["entry"]["definition"]["id"] == str(catalog_entry_id)
        assert add_data["entry"]["effectiveAttributes"] == []
        assert add_data["entry"]["explicitAttributes"] == []
        assert state["wire_quantity"] == requested_quantity
        assert type(state["wire_quantity"]) is Decimal
        assert state["wire_attributes"] == []

        fetched = await call(
            "get_character_item",
            {
                "campaign_id": campaign_id,
                "character_id": str(character_id),
                "entry_id": str(entry_id),
            },
        )
        assert fetched.is_error is False
        entry_data = fetched.structured_content["data"]
        assert entry_data["record"]["quantity"] == expected_quantity
        assert entry_data["record"]["id"] == str(entry_id)
        assert entry_data["record"]["characterId"] == str(character_id)
        assert entry_data["record"]["catalogEntryId"] == str(catalog_entry_id)
        assert entry_data["effectiveAttributes"] == []
        assert entry_data["explicitAttributes"] == []

    finally:
        await gateway.close()

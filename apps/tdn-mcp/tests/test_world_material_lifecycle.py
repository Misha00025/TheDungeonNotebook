import hashlib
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
async def test_world_material_lifecycle_through_registered_mcp_tools():
    campaign_id = 17
    material_id = UUID("3f3a726a-531d-48d2-8e03-9874e5397a65")
    initial_revision = 9007199254741039
    initial_body = "# Draft\n\nFirst version.\n"
    updated_body = "# Published Gazette\n\nA precise Markdown body.\n\n- First\n- Second\n"
    state = {
        "material": None,
        "body": None,
        "body_version": None,
        "revision": initial_revision,
    }

    def card():
        return {
            "id": str(material_id),
            "campaignId": campaign_id,
            "kind": "lore",
            "title": state["material"]["title"],
            "description": state["material"]["description"],
            "tags": state["material"]["tags"],
            "isPublished": state["material"]["isPublished"],
            "metadataRevision": state["revision"],
        }

    def gateway_handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        collection = f"/api/campaigns/{campaign_id}/world/lore"
        if request.method == "POST" and path == collection:
            payload = json.loads(request.content)
            assert payload["requestId"] == str(material_id)
            state["material"] = {
                "title": payload["title"],
                "description": payload["description"],
                "tags": payload["tags"],
                "isPublished": False,
            }
            state["body"] = payload["body"]
            state["body_version"] = hashlib.sha256(state["body"].encode("utf-8")).hexdigest()
            return httpx.Response(201, json={"material": card(), "bodyVersion": state["body_version"]})
        if path == f"{collection}/{material_id}/body" and request.method == "PUT":
            payload = json.loads(request.content)
            assert payload["expectedVersion"] == state["body_version"]
            state["body"] = payload["body"]
            state["body_version"] = hashlib.sha256(state["body"].encode("utf-8")).hexdigest()
            return httpx.Response(200, json={"body": state["body"], "bodyVersion": state["body_version"]})
        if path == f"{collection}/{material_id}" and request.method == "GET":
            return httpx.Response(200, json=card())
        if path == f"{collection}/{material_id}" and request.method == "PUT":
            payload = json.loads(request.content)
            assert payload["expectedRevision"] == state["revision"]
            state["material"].update(
                title=payload["title"],
                description=payload["description"],
                tags=payload["tags"],
                isPublished=payload["isPublished"],
            )
            state["revision"] += 1
            return httpx.Response(200, json=card())
        if path == f"{collection}/{material_id}/body" and request.method == "GET":
            return httpx.Response(200, json={"body": state["body"], "bodyVersion": state["body_version"]})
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
            "create_world_material",
            {
                "campaign_id": campaign_id,
                "kind": "lore",
                "request_id": str(material_id),
                "title": "Draft Gazette",
                "description": "Keep this description",
                "tags": ["archive", "winter"],
                "body": initial_body,
            },
        )
        created_data = created.structured_content["data"]
        assert created.is_error is False
        assert created_data["material"]["isPublished"] is False
        assert created_data["material"]["id"] == str(material_id)
        assert created_data["material"]["metadataRevision"] == str(initial_revision)

        replaced_body = await call(
            "replace_world_material_body",
            {
                "campaign_id": campaign_id,
                "kind": "lore",
                "material_id": str(material_id),
                "body": updated_body,
                "expected_version": created_data["bodyVersion"],
            },
        )
        assert replaced_body.is_error is False
        assert replaced_body.structured_content["data"]["body"] == updated_body

        published = await call(
            "patch_world_material_metadata",
            {
                "campaign_id": campaign_id,
                "kind": "lore",
                "material_id": str(material_id),
                "expected_revision": created_data["material"]["metadataRevision"],
                "title": "Published Gazette",
                "is_published": True,
            },
        )
        assert published.is_error is False
        assert published.structured_content["data"]["metadataRevision"] == str(initial_revision + 1)

        material = await call(
            "get_world_material",
            {"campaign_id": campaign_id, "kind": "lore", "material_id": str(material_id)},
        )
        assert material.is_error is False
        material_data = material.structured_content["data"]
        assert material_data["title"] == "Published Gazette"
        assert material_data["tags"] == ["archive", "winter"]
        assert material_data["description"] == "Keep this description"
        assert material_data["isPublished"] is True
        assert material_data["metadataRevision"] == str(initial_revision + 1)

        body = await call(
            "get_world_material_body",
            {"campaign_id": campaign_id, "kind": "lore", "material_id": str(material_id)},
        )
        assert body.is_error is False
        assert body.structured_content["data"]["body"] == updated_body
    finally:
        await gateway.close()

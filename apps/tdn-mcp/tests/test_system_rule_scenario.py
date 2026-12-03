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
async def test_system_rule_draft_body_publish_scenario_through_registered_mcp_tools():
    campaign_id = 17
    rule_id = UUID("b84ef0d2-8dd1-4a2d-b1ef-0cf89b57ac48")
    initial_revision = 9007199254741039
    draft_body = "# Draft rule\n\nInitial text.\n"
    published_body = "# Published rule\n\nExact Markdown retained.\n\n- First\n- Second\n"
    state = {
        "rule": None,
        "body": None,
        "body_version": None,
        "revision": initial_revision,
        "requests": [],
        "operation_id": None,
    }

    def card():
        return {
            "id": str(rule_id),
            "campaignId": campaign_id,
            "kind": "rules",
            "title": state["rule"]["title"],
            "description": state["rule"]["description"],
            "tags": state["rule"]["tags"],
            "isPublished": state["rule"]["isPublished"],
            "metadataRevision": state["revision"],
        }

    def gateway_handler(request: httpx.Request) -> httpx.Response:
        collection = f"/api/campaigns/{campaign_id}/system/materials/rules"
        state["requests"].append(request)
        if request.method == "POST" and request.url.path == collection:
            payload = json.loads(request.content)
            operation_id = UUID(payload["requestId"])
            assert operation_id.int != 0
            assert operation_id != rule_id
            state["operation_id"] = operation_id
            state["rule"] = {
                "title": payload["title"],
                "description": payload["description"],
                "tags": payload["tags"],
                "isPublished": False,
            }
            state["body"] = payload["body"]
            state["body_version"] = hashlib.sha256(state["body"].encode("utf-8")).hexdigest()
            return httpx.Response(201, json={"material": card(), "bodyVersion": state["body_version"]})
        if request.method == "PUT" and request.url.path == f"{collection}/{rule_id}/body":
            payload = json.loads(request.content)
            assert payload["expectedVersion"] == state["body_version"]
            state["body"] = payload["body"]
            state["body_version"] = hashlib.sha256(state["body"].encode("utf-8")).hexdigest()
            return httpx.Response(200, json={"body": state["body"], "bodyVersion": state["body_version"]})
        if request.method == "GET" and request.url.path == f"{collection}/{rule_id}":
            return httpx.Response(200, json=card())
        if request.method == "PUT" and request.url.path == f"{collection}/{rule_id}":
            payload = json.loads(request.content)
            assert payload["expectedRevision"] == state["revision"]
            state["rule"].update(
                title=payload["title"],
                description=payload["description"],
                tags=payload["tags"],
                isPublished=payload["isPublished"],
            )
            state["revision"] += 1
            return httpx.Response(200, json=card())
        if request.method == "GET" and request.url.path == f"{collection}/{rule_id}/body":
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
            "create_system_rule",
            {
                "campaign_id": campaign_id,
                "title": "Travel through the Ashen Vale",
                "description": "A draft travel rule.",
                "tags": ["travel", "draft"],
                "body": draft_body,
            },
        )
        assert created.is_error is False
        created_data = created.structured_content["data"]
        assert created_data["material"]["kind"] == "rules"
        assert created_data["material"]["id"] == str(rule_id)
        assert created_data["material"]["id"] != str(state["operation_id"])
        assert created_data["material"]["isPublished"] is False
        assert created_data["material"]["metadataRevision"] == str(initial_revision)
        initial_body_version = created_data["bodyVersion"]

        replaced = await call(
            "replace_system_rule_body",
            {
                "campaign_id": campaign_id,
                "rule_id": created_data["material"]["id"],
                "body": published_body,
                "expected_version": initial_body_version,
            },
        )
        assert replaced.is_error is False
        assert replaced.structured_content["data"] == {
            "body": published_body,
            "bodyVersion": hashlib.sha256(published_body.encode("utf-8")).hexdigest(),
        }
        body_write = state["requests"][-1]
        assert body_write.method == "PUT"
        assert json.loads(body_write.content)["expectedVersion"] == initial_body_version

        published = await call(
            "replace_system_rule_metadata",
            {
                "campaign_id": campaign_id,
                "rule_id": created_data["material"]["id"],
                "title": "Travel through the Ashen Vale",
                "description": "A published travel rule.",
                "tags": ["travel", "published"],
                "is_published": True,
                "expected_revision": created_data["material"]["metadataRevision"],
            },
        )
        assert published.is_error is False
        assert published.structured_content["data"]["kind"] == "rules"
        assert published.structured_content["data"]["isPublished"] is True
        assert published.structured_content["data"]["metadataRevision"] == str(initial_revision + 1)
        metadata_write = state["requests"][-1]
        assert metadata_write.method == "PUT"
        assert json.loads(metadata_write.content)["expectedRevision"] == initial_revision
        assert type(json.loads(metadata_write.content)["expectedRevision"]) is int

        read_back = await call(
            "get_system_rule_body",
            {"campaign_id": campaign_id, "rule_id": created_data["material"]["id"]},
        )
        assert read_back.is_error is False
        assert read_back.structured_content["data"]["body"] == published_body
        assert state["rule"]["isPublished"] is True
        assert state["body"] == published_body
    finally:
        await gateway.close()

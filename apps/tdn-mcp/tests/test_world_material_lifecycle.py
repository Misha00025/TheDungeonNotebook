import hashlib
import json
from uuid import UUID

import httpx
import pytest
from mcp.server.context import ServerRequestContext
from mcp.server.mcpserver.context import Context
from mcp.server.mcpserver.exceptions import ToolError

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
        "operation_id": None,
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
            operation_id = UUID(payload["requestId"])
            assert operation_id.int != 0
            assert operation_id != material_id
            state["operation_id"] = operation_id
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
                "title": "Draft Gazette",
                "description": "Keep this description",
                "tags": ["archive", "winter"],
                "body": initial_body,
            },
        )
        created_data = created.structured_content["data"]
        assert created.is_error is False
        assert created_data["material"]["isPublished"] is False
        created_material_id = created_data["material"]["id"]
        assert created_material_id == str(material_id)
        assert created_material_id != str(state["operation_id"])
        assert created_data["material"]["metadataRevision"] == str(initial_revision)

        replaced_body = await call(
            "replace_world_material_body",
            {
                "campaign_id": campaign_id,
                "kind": "lore",
                "material_id": created_material_id,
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
                "material_id": created_material_id,
                "expected_revision": created_data["material"]["metadataRevision"],
                "title": "Published Gazette",
                "is_published": True,
            },
        )
        assert published.is_error is False
        assert published.structured_content["data"]["metadataRevision"] == str(initial_revision + 1)

        material = await call(
            "get_world_material",
            {"campaign_id": campaign_id, "kind": "lore", "material_id": created_material_id},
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
            {"campaign_id": campaign_id, "kind": "lore", "material_id": created_material_id},
        )
        assert body.is_error is False
        assert body.structured_content["data"]["body"] == updated_body
    finally:
        await gateway.close()


@pytest.mark.asyncio
async def test_world_material_secrets_lifecycle_through_registered_mcp_tools():
    campaign_id = 17
    material_id = UUID("3f3a726a-531d-48d2-8e03-9874e5397a65")
    initial_secrets = "# Hidden chamber\n\nThe door opens at midnight.\n"
    updated_secrets = "# Hidden chamber\n\nThe door opens at midnight.\n\nThe key is beneath the altar.\n"
    public_body = "# Public lore\n\nKnown to every traveler.\n"
    state = {
        "secrets": None,
        "secrets_version": None,
        "body": public_body,
        "requests": [],
    }

    def gateway_handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        secrets_path = f"/api/campaigns/{campaign_id}/world/lore/{material_id}/secrets"
        body_path = f"/api/campaigns/{campaign_id}/world/lore/{material_id}/body"
        state["requests"].append(request)
        if request.method == "GET" and path == secrets_path:
            return httpx.Response(
                200,
                json={"body": state["secrets"], "bodyVersion": state["secrets_version"]},
            )
        if request.method == "PUT" and path == secrets_path:
            payload = json.loads(request.content)
            if payload["expectedVersion"] != state["secrets_version"]:
                return httpx.Response(
                    409,
                    json={"detail": {"code": "revision_conflict", "message": "The secrets version no longer matches."}},
                )
            state["secrets"] = payload["body"]
            state["secrets_version"] = hashlib.sha256(state["secrets"].encode("utf-8")).hexdigest()
            return httpx.Response(
                200,
                json={"body": state["secrets"], "bodyVersion": state["secrets_version"]},
            )
        if request.method == "DELETE" and path == secrets_path:
            if request.url.params.get("expectedVersion") != state["secrets_version"]:
                return httpx.Response(
                    409,
                    json={"detail": {"code": "revision_conflict", "message": "The secrets version no longer matches."}},
                )
            state["secrets"] = None
            state["secrets_version"] = None
            return httpx.Response(204)
        if request.method == "GET" and path == body_path:
            return httpx.Response(
                200,
                json={
                    "body": state["body"],
                    "bodyVersion": hashlib.sha256(state["body"].encode("utf-8")).hexdigest(),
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

    common = {
        "campaign_id": campaign_id,
        "kind": "lore",
        "material_id": str(material_id),
    }
    try:
        absent = await call("get_world_material_secrets", common)
        assert absent.is_error is False
        assert absent.structured_content["data"] == {"body": None, "bodyVersion": None}

        before_omission = len(state["requests"])
        with pytest.raises(ToolError) as omitted_version:
            await call(
                "replace_world_material_secrets",
                {**common, "body": initial_secrets},
            )
        assert "expected_version" in str(omitted_version.value)
        assert "required" in str(omitted_version.value).lower()
        assert len(state["requests"]) == before_omission

        created = await call(
            "replace_world_material_secrets",
            {**common, "body": initial_secrets, "expected_version": None},
        )
        assert created.is_error is False
        initial_version = hashlib.sha256(initial_secrets.encode("utf-8")).hexdigest()
        assert created.structured_content["data"] == {
            "body": initial_secrets,
            "bodyVersion": initial_version,
        }
        creation_request = state["requests"][-1]
        assert creation_request.method == "PUT"
        assert creation_request.url.path.endswith("/secrets")
        assert json.loads(creation_request.content) == {
            "body": initial_secrets,
            "expectedVersion": None,
        }

        read_initial = await call("get_world_material_secrets", common)
        assert read_initial.is_error is False
        assert read_initial.structured_content["data"] == {
            "body": initial_secrets,
            "bodyVersion": initial_version,
        }

        before_conflict = len(state["requests"])
        conflict = await call(
            "replace_world_material_secrets",
            {**common, "body": updated_secrets, "expected_version": "0" * 64},
        )
        assert conflict.is_error is True
        assert conflict.structured_content["error"]["code"] == "revision_conflict"
        assert len(state["requests"]) == before_conflict + 1
        assert state["secrets"] == initial_secrets

        replaced = await call(
            "replace_world_material_secrets",
            {**common, "body": updated_secrets, "expected_version": initial_version},
        )
        assert replaced.is_error is False
        updated_version = hashlib.sha256(updated_secrets.encode("utf-8")).hexdigest()
        assert replaced.structured_content["data"] == {
            "body": updated_secrets,
            "bodyVersion": updated_version,
        }
        replacement_request = state["requests"][-1]
        assert json.loads(replacement_request.content) == {
            "body": updated_secrets,
            "expectedVersion": initial_version,
        }

        deleted = await call(
            "delete_world_material_secrets",
            {**common, "expected_version": updated_version},
        )
        assert deleted.is_error is False
        assert deleted.structured_content["data"] is None
        deletion_request = state["requests"][-1]
        assert deletion_request.method == "DELETE"
        assert deletion_request.url.path.endswith("/secrets")
        assert deletion_request.url.params["expectedVersion"] == updated_version

        public = await call("get_world_material_body", common)
        assert public.is_error is False
        assert public.structured_content["data"]["body"] == public_body
        absent_after_delete = await call("get_world_material_secrets", common)
        assert absent_after_delete.is_error is False
        assert absent_after_delete.structured_content["data"] == {
            "body": None,
            "bodyVersion": None,
        }
    finally:
        await gateway.close()

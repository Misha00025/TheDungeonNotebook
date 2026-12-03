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
async def test_template_formula_view_sources_definition_scenario():
    campaign_id = 17
    character_id = UUID("b1dc4a77-465a-4c48-b365-967ff13c040f")
    formula_id = UUID("2e4a393a-421c-4c2b-8c72-ae9ae9e9c9b0")
    view_id = UUID("d6c982a2-4394-4843-bab4-31fd51b900a4")
    base_field_id = UUID("97378740-5060-4cc5-91f1-946a7cad3fa4")
    virtual_field_id = UUID("6a7fc928-1f07-42e5-b610-2eb349c08396")
    opaque_integer = 900719925474099312345
    base_default = 7
    state = {
        "template_content_revision": 0,
        "base_fields": [],
        "virtual_fields": [],
        "formula": None,
        "view": None,
        "view_roots": None,
        "template_payload": None,
        "virtual_fields_payload": None,
        "operation_ids": {},
    }

    def json_response(status: int, payload: dict):
        return httpx.Response(
            status,
            content=simplejson.dumps(payload, use_decimal=True, allow_nan=False).encode("utf-8"),
            headers={"content-type": "application/json"},
        )

    def template_content():
        return {
            "campaignId": campaign_id,
            "contentRevision": state["template_content_revision"],
            "data": {
                "description": "Scenario template",
                "baseFields": state["base_fields"],
                "virtualFields": state["virtual_fields"],
            },
        }

    def gateway_handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        campaign_root = f"/api/campaigns/{campaign_id}"
        if request.method == "PUT" and path == f"{campaign_root}/system/template/content":
            payload = simplejson.loads(request.content, use_decimal=True, allow_nan=False)
            assert payload["expectedRevision"] == 0
            assert type(payload["expectedRevision"]) is int
            assert payload["description"] == "Scenario template"
            assert payload["baseFields"] == [
                {
                    "key": "strength",
                    "title": "Strength",
                    "description": "",
                    "valueType": "Integer",
                    "value": base_default,
                    "options": [],
                }
            ]
            state["template_payload"] = payload
            state["base_fields"] = [
                {
                    **payload["baseFields"][0],
                    "id": str(base_field_id),
                    "typeRevision": 1,
                }
            ]
            state["template_content_revision"] = 1
            return json_response(200, template_content())
        if request.method == "POST" and path == f"{campaign_root}/system/formulas":
            payload = simplejson.loads(request.content, use_decimal=True, allow_nan=False)
            operation_id = UUID(payload["requestId"])
            assert operation_id.int != 0
            assert operation_id != formula_id
            assert {
                key: value for key, value in payload.items() if key != "requestId"
            } == {
                "name": "Double strength",
                "expression": "strength * 2",
                "parameters": ["strength"],
            }
            state["operation_ids"]["formula"] = operation_id
            state["formula"] = {
                "id": str(formula_id),
                "key": formula_id.hex,
                "campaignId": campaign_id,
                "name": payload["name"],
                "metadataRevision": 1,
                "contentRevision": 1,
                "expression": payload["expression"],
                "parameters": payload["parameters"],
            }
            return json_response(
                201,
                {
                    "id": state["formula"]["id"],
                    "key": state["formula"]["key"],
                    "campaignId": campaign_id,
                    "name": state["formula"]["name"],
                    "metadataRevision": state["formula"]["metadataRevision"],
                    "contentRevision": state["formula"]["contentRevision"],
                },
            )
        if request.method == "PUT" and path == f"{campaign_root}/system/template/virtual-fields":
            payload = simplejson.loads(request.content, use_decimal=True, allow_nan=False)
            assert payload["expectedRevision"] == state["template_content_revision"] == 1
            assert payload["virtualFields"] == [
                {
                    "key": "double-strength",
                    "title": "Double strength",
                    "description": "",
                    "resultType": "Integer",
                    "formulaId": str(formula_id),
                    "bindings": {
                        "strength": {
                            "kind": "Base",
                            "fieldId": str(base_field_id),
                        }
                    },
                }
            ]
            state["virtual_fields_payload"] = payload
            state["virtual_fields"] = [
                {
                    **payload["virtualFields"][0],
                    "id": str(virtual_field_id),
                }
            ]
            state["template_content_revision"] = 2
            return json_response(
                200,
                {
                    "contentRevision": state["template_content_revision"],
                    "virtualFields": state["virtual_fields"],
                },
            )
        if request.method == "POST" and path == f"{campaign_root}/system/views":
            payload = simplejson.loads(request.content, use_decimal=True, allow_nan=False)
            operation_id = UUID(payload["requestId"])
            assert operation_id.int != 0
            assert operation_id != view_id
            state["operation_ids"]["view"] = operation_id
            assert payload["name"] == "Strength view"
            assert payload["roots"][0]["kind"] == "layout"
            widget = payload["roots"][0]["children"][0]
            assert widget["kind"] == "widget"
            assert widget["sources"] == [
                {"kind": "virtual", "fieldId": str(virtual_field_id)}
            ]
            assert type(widget["params"]["opaqueInteger"]) is int
            assert widget["params"]["opaqueInteger"] == opaque_integer
            state["view_roots"] = payload["roots"]
            state["view"] = {
                "id": str(view_id),
                "key": view_id.hex,
                "campaignId": campaign_id,
                "name": payload["name"],
                "metadataRevision": 1,
                "contentRevision": 1,
            }
            return json_response(201, state["view"])
        if request.method == "GET" and path == f"{campaign_root}/system/views/{view_id}/sources":
            assert request.url.params.get("characterId") == str(character_id)
            widget = state["view_roots"][0]["children"][0]
            source = widget["sources"][0]
            virtual_field = state["virtual_fields"][0]
            binding = virtual_field["bindings"]["strength"]
            assert source["fieldId"] == virtual_field["id"]
            assert source["kind"] == "virtual"
            assert virtual_field["formulaId"] == state["formula"]["id"]
            assert binding == {"kind": "Base", "fieldId": str(base_field_id)}
            base_field = next(
                field for field in state["base_fields"] if field["id"] == binding["fieldId"]
            )
            assert base_field["value"] == base_default
            assert state["formula"]["expression"] == "strength * 2"
            value = base_field["value"] * 2
            return json_response(
                200,
                {
                    "viewContentRevision": state["view"]["contentRevision"],
                    "contentRevision": 5,
                    "templateContentRevision": state["template_content_revision"],
                    "formulaContentRevisions": [
                        {
                            "id": state["formula"]["id"],
                            "contentRevision": state["formula"]["contentRevision"],
                        }
                    ],
                    "widgets": [
                        {
                            "nodeKey": widget["nodeKey"],
                            "sources": [
                                {
                                    "sourceIndex": 0,
                                    "source": source,
                                    "value": value,
                                    "diagnostic": None,
                                }
                            ],
                        }
                    ],
                },
            )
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
        template = await call(
            "replace_template_content",
            {
                "campaign_id": campaign_id,
                "expected_revision": "0",
                "description": "Scenario template",
                "base_fields": [
                    {
                        "key": "strength",
                        "title": "Strength",
                        "description": "",
                        "value_type": "Integer",
                        "value_json": str(base_default),
                        "options": [],
                    }
                ],
            },
        )
        assert template.is_error is False
        template_data = template.structured_content["data"]
        assert template_data["contentRevision"] == "1"
        assert template_data["data"]["baseFields"][0]["id"] == str(base_field_id)
        assert template_data["data"]["baseFields"][0]["value"] == str(base_default)
        assert state["template_payload"]["expectedRevision"] == 0
        assert state["base_fields"][0]["value"] == base_default

        formula = await call(
            "create_formula",
            {
                "campaign_id": campaign_id,
                "name": "Double strength",
                "expression": "strength * 2",
                "parameters": ["strength"],
            },
        )
        assert formula.is_error is False
        formula_data = formula.structured_content["data"]
        assert formula_data["id"] == str(formula_id)
        assert formula_data["id"] != str(state["operation_ids"]["formula"])
        assert formula_data["contentRevision"] == "1"
        assert state["formula"]["expression"] == "strength * 2"
        assert state["formula"]["parameters"] == ["strength"]

        virtual_fields = await call(
            "replace_template_virtual_fields",
            {
                "campaign_id": campaign_id,
                "expected_revision": template_data["contentRevision"],
                "virtual_fields": [
                    {
                        "key": "double-strength",
                        "title": "Double strength",
                        "description": "",
                        "result_type": "Integer",
                        "formula_id": str(formula_data["id"]),
                        "bindings": {
                            "strength": {
                                "kind": "Base",
                                "field_id": str(base_field_id),
                            }
                        },
                    }
                ],
            },
        )
        assert virtual_fields.is_error is False
        virtual_data = virtual_fields.structured_content["data"]
        assert virtual_data["contentRevision"] == "2"
        assert virtual_data["virtualFields"][0]["id"] == str(virtual_field_id)
        assert virtual_data["virtualFields"][0]["formulaId"] == str(formula_id)
        assert virtual_data["virtualFields"][0]["bindings"]["strength"] == {
            "kind": "Base",
            "fieldId": str(base_field_id),
        }
        assert state["virtual_fields_payload"]["expectedRevision"] == 1

        view = await call(
            "create_view",
            {
                "campaign_id": campaign_id,
                "name": "Strength view",
                "roots": [
                    {
                        "kind": "layout",
                        "node_key": "main",
                        "title": "Main",
                        "params_json": "null",
                        "children": [
                            {
                                "kind": "widget",
                                "node_key": "double-strength",
                                "title": "Double strength",
                                "params_json": (
                                    '{"opaqueInteger":900719925474099312345}'
                                ),
                                "children": [],
                                "sources": [
                                    {
                                        "kind": "virtual",
                                        "field_id": str(virtual_field_id),
                                    }
                                ],
                                "format": "$1",
                            }
                        ],
                    }
                ],
            },
        )
        assert view.is_error is False
        view_data = view.structured_content["data"]
        assert view_data["id"] == str(view_id)
        assert view_data["id"] != str(state["operation_ids"]["view"])
        assert view_data["contentRevision"] == "1"
        persisted_widget = state["view_roots"][0]["children"][0]
        assert type(persisted_widget["params"]["opaqueInteger"]) is int
        assert persisted_widget["params"]["opaqueInteger"] == opaque_integer

        sources = await call(
            "get_view_sources",
            {
                "campaign_id": campaign_id,
                "view_id": view_data["id"],
                "character_id": str(character_id),
            },
        )
        assert sources.is_error is False
        sources_data = sources.structured_content["data"]
        assert sources_data["viewContentRevision"] == "1"
        assert sources_data["contentRevision"] == "5"
        assert sources_data["templateContentRevision"] == virtual_data["contentRevision"]
        assert sources_data["formulaContentRevisions"] == [
            {"id": str(formula_id), "contentRevision": formula_data["contentRevision"]}
        ]
        widget_projection = sources_data["widgets"][0]
        assert widget_projection["nodeKey"] == "double-strength"
        projected_source = widget_projection["sources"][0]
        assert projected_source["sourceIndex"] == 0
        assert projected_source["source"] == {
            "kind": "virtual",
            "fieldId": str(virtual_field_id),
        }
        assert projected_source["value_json"] == "14"
        assert projected_source["diagnostic"] is None
    finally:
        await gateway.close()

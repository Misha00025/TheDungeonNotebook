from collections.abc import Mapping
from typing import Any

from mcp.server.mcpserver.context import Context
from mcp_types import CallToolResult

from tdn_mcp.gateway import GatewayClient, GatewayError
from tdn_mcp.results import error_result, success_result


def client_for(ctx: Context[Any, Any]) -> GatewayClient:
    return ctx.request_context.lifespan_context["gateway"]


def tool_arguments(ctx: Context[Any, Any]) -> Mapping[str, Any]:
    params = ctx.request_context.params
    arguments = params.get("arguments", {}) if isinstance(params, Mapping) else {}
    return arguments if isinstance(arguments, Mapping) else {}


async def call_gateway(
    ctx: Context[Any, Any],
    method: str,
    path: str,
    *,
    params: dict[str, Any] | None = None,
    body: dict[str, Any] | None = None,
    write: bool = False,
    request_id: str | None = None,
    resource_id: str | None = None,
    expected: str | None = None,
) -> CallToolResult:
    read_tool_name = "get_character" if "/characters/" in path or path.endswith("/characters") else "get_world_material"
    try:
        status, data = await client_for(ctx).request(
            method, path, params=params, json_body=body, write=write, request_id=request_id
        )
        valid = (
            expected is None
            or expected == "array"
            and isinstance(data, list)
            and all(isinstance(item, dict) and isinstance(item.get("metadataRevision"), str) for item in data)
            or expected == "metadata"
            and isinstance(data, dict)
            and isinstance(data.get("metadataRevision"), str)
            or expected == "created"
            and isinstance(data, dict)
            and isinstance(data.get("material"), dict)
            and isinstance(data.get("material", {}).get("id"), str)
            and isinstance(data.get("material", {}).get("metadataRevision"), str)
            and isinstance(data.get("bodyVersion"), str)
            or expected == "body"
            and isinstance(data, dict)
            and isinstance(data.get("body"), str)
            and isinstance(data.get("bodyVersion"), str)
            or expected == "null" and data is None
            or expected == "character_created"
            and isinstance(data, dict)
            and isinstance(data.get("id"), str)
            and isinstance(data.get("metadataRevision"), str)
            or expected == "sheet"
            and isinstance(data, dict)
            and isinstance(data.get("contentRevision"), str)
            and isinstance(data.get("templateContentRevision"), str)
            and isinstance(data.get("baseFields"), list)
            or expected == "computed_sheet"
            and isinstance(data, dict)
            and isinstance(data.get("contentRevision"), str)
            and isinstance(data.get("templateContentRevision"), str)
            and isinstance(data.get("baseFields"), list)
            and isinstance(data.get("virtualFields"), list)
            and isinstance(data.get("formulaContentRevisions"), list)
            or expected == "content_revision"
            and isinstance(data, dict)
            and isinstance(data.get("contentRevision"), str)
            or expected == "virtual_fields"
            and isinstance(data, dict)
            and isinstance(data.get("contentRevision"), str)
            and isinstance(data.get("virtualFields"), list)
            or expected == "overrides"
            and isinstance(data, dict)
            and isinstance(data.get("contentRevision"), str)
            and isinstance(data.get("overrides"), list)
        )
        if not valid:
            return error_result(
                "invalid_gateway_response",
                "Gateway returned an invalid response.",
                status,
                resource_id,
                request_id,
                write,
                read_tool_name,
            )
        return success_result(status, data)
    except GatewayError as exc:
        return error_result(
            exc.code,
            exc.message,
            exc.status,
            exc.resource_id or resource_id,
            exc.request_id,
            exc.outcome_unknown,
            read_tool_name,
        )
    except (ValueError, TypeError):
        return error_result("invalid_gateway_response", "Gateway returned an invalid response.", None, request_id=request_id)
    except Exception:
        return error_result("tool_execution_failed", "The operation could not be completed.", None, request_id=request_id)

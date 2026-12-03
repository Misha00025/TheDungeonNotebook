import re
from typing import Any
from uuid import UUID, uuid4

from mcp.server.mcpserver.context import Context
from mcp_types import CallToolResult

from tdn_mcp.gateway import GatewayError, parse_revision
from tdn_mcp.results import error_result, success_result
from tdn_mcp.tools.common import call_gateway, client_for, tool_arguments

_HEX_SHA256 = re.compile(r"^[0-9a-f]{64}$")
_MAX_INT32 = 2147483647


def campaign_id(value: int) -> int:
    if type(value) is not int or not 1 <= value <= _MAX_INT32:
        raise ValueError("campaign_id must be a positive int32.")
    return value


def material_id(value: UUID, argument_name: str = "material_id") -> str:
    if value.int == 0:
        raise ValueError(f"{argument_name} must be a non-zero UUID.")
    return str(value)


def material_path(campaign: int, base_path: str, identifier: str | None = None, suffix: str = "") -> str:
    path = f"/api/campaigns/{campaign}/{base_path}"
    if identifier is not None:
        path += f"/{identifier}"
    return path + suffix


async def list_materials(ctx: Context, path: str, search: str | None) -> CallToolResult:
    return await call_gateway(ctx, "GET", path, params={"search": search} if search is not None else None, expected="array")


async def get_metadata(ctx: Context, path: str, identifier: str, read_tool_name: str) -> CallToolResult:
    return await call_gateway(ctx, "GET", f"{path}/{identifier}", expected="metadata", read_tool_name=read_tool_name)


async def create_material(
    ctx: Context, path: str, title: str, description: str,
    tags: list[str], body: str, read_tool_name: str,
) -> CallToolResult:
    request_id = str(uuid4())
    return await call_gateway(
        ctx, "POST", path,
        body={"requestId": request_id, "title": title, "description": description, "tags": tags, "body": body},
        write=True, request_id=request_id, expected="created",
        read_tool_name=read_tool_name,
        recovery_instruction=(
            "The create outcome is unknown. This invocation used an internal operation key, not a resource ID. "
            "Do not repeat the mutation blindly or GET an entity using that key. The server-generated resource ID "
            "was not received; verify through independently available campaign records before deciding what to do."
        ),
    )


async def replace_metadata(
    ctx: Context, path: str, identifier: str, title: str, description: str,
    tags: list[str], is_published: bool, expected_revision: str, read_tool_name: str,
) -> CallToolResult:
    return await call_gateway(
        ctx, "PUT", f"{path}/{identifier}",
        body={"title": title, "description": description, "tags": tags,
              "isPublished": is_published, "expectedRevision": parse_revision(expected_revision)},
        write=True, resource_id=identifier, expected="metadata", read_tool_name=read_tool_name,
    )


async def patch_metadata(
    ctx: Context, path: str, identifier: str, expected_revision: str,
    fields: dict[str, Any], read_tool_name: str,
) -> CallToolResult:
    revision = parse_revision(expected_revision)
    arguments = tool_arguments(ctx)
    selected = {wire: value for arg, (wire, value) in fields.items() if arg in arguments}
    if not selected:
        return error_result("invalid_patch", "At least one metadata field must be provided.", None)
    if any(value is None for value in selected.values()):
        return error_result("invalid_patch", "Metadata fields cannot be null.", None)
    try:
        _, current = await client_for(ctx).request("GET", f"{path}/{identifier}")
        if not isinstance(current, dict) or type(current.get("metadataRevision")) is not str:
            return error_result("invalid_gateway_response", "Gateway returned an invalid response.", None)
        try:
            current_revision = parse_revision(current["metadataRevision"])
        except ValueError:
            return error_result("invalid_gateway_response", "Gateway returned an invalid response.", None)
        if current_revision != revision:
            return error_result("revision_conflict", "The resource revision no longer matches.", 409, identifier)
        current.update(selected)
        body = {key: current.get(key) for key in ("title", "description", "tags", "isPublished")}
        body["expectedRevision"] = revision
        if (
            not isinstance(body["title"], str) or not body["title"].strip()
            or not isinstance(body["description"], str)
            or not isinstance(body["tags"], list)
            or any(not isinstance(tag, str) or not tag for tag in body["tags"])
            or type(body["isPublished"]) is not bool
        ):
            return error_result("invalid_gateway_response", "Gateway returned an invalid response.", None)
        status, data = await client_for(ctx).request("PUT", f"{path}/{identifier}", json_body=body, write=True)
        if not isinstance(data, dict) or not isinstance(data.get("metadataRevision"), str):
            return error_result("invalid_gateway_response", "Gateway returned an invalid response.", status, identifier, outcome_unknown=True, read_tool_name=read_tool_name)
        return success_result(status, data)
    except GatewayError as exc:
        return error_result(exc.code, exc.message, exc.status, exc.resource_id or identifier, exc.request_id, exc.outcome_unknown, read_tool_name)
    except Exception:
        return error_result("tool_execution_failed", "The operation could not be completed.", None, resource_id=identifier)


async def get_body(ctx: Context, path: str, identifier: str, read_tool_name: str) -> CallToolResult:
    return await call_gateway(ctx, "GET", f"{path}/{identifier}/body", expected="body", read_tool_name=read_tool_name)


async def replace_body(
    ctx: Context, path: str, identifier: str, body: str, expected_version: str,
    read_tool_name: str,
) -> CallToolResult:
    if not _HEX_SHA256.fullmatch(expected_version):
        return error_result("invalid_body_version", "expected_version must be a lowercase SHA-256 bodyVersion.", None)
    return await call_gateway(
        ctx, "PUT", f"{path}/{identifier}/body",
        body={"body": body, "expectedVersion": expected_version}, write=True,
        resource_id=identifier, expected="body", read_tool_name=read_tool_name,
    )


async def delete_material(ctx: Context, path: str, identifier: str, expected_revision: str, read_tool_name: str) -> CallToolResult:
    return await call_gateway(
        ctx, "DELETE", f"{path}/{identifier}", params={"expectedRevision": parse_revision(expected_revision)},
        write=True, resource_id=identifier, expected="null", read_tool_name=read_tool_name,
    )


async def get_secrets(ctx: Context, path: str, identifier: str, read_tool_name: str) -> CallToolResult:
    return await call_gateway(ctx, "GET", f"{path}/{identifier}/secrets", expected="secret", read_tool_name=read_tool_name)


async def replace_secrets(
    ctx: Context, path: str, identifier: str, body: str, expected_version: str | None,
    read_tool_name: str,
) -> CallToolResult:
    if expected_version is not None and not _HEX_SHA256.fullmatch(expected_version):
        return error_result("invalid_body_version", "expected_version must be null or a lowercase SHA-256 bodyVersion.", None)
    return await call_gateway(
        ctx, "PUT", f"{path}/{identifier}/secrets",
        body={"body": body, "expectedVersion": expected_version}, write=True,
        resource_id=identifier, expected="body", read_tool_name=read_tool_name,
    )


async def delete_secrets(ctx: Context, path: str, identifier: str, expected_version: str, read_tool_name: str) -> CallToolResult:
    if not _HEX_SHA256.fullmatch(expected_version):
        return error_result("invalid_body_version", "expected_version must be a lowercase SHA-256 bodyVersion.", None)
    return await call_gateway(
        ctx, "DELETE", f"{path}/{identifier}/secrets", params={"expectedVersion": expected_version},
        write=True, resource_id=identifier, expected="null", read_tool_name=read_tool_name,
    )

import re
from typing import Annotated, Any
from uuid import UUID

from mcp.server.mcpserver.context import Context
from mcp_types import CallToolResult
from pydantic import Field

from tdn_mcp.contracts import CampaignId, MaterialUUID, Revision, WorldKind
from tdn_mcp.gateway import GatewayError, parse_revision
from tdn_mcp.results import error_result, success_result
from tdn_mcp.tools.common import call_gateway, client_for, tool_arguments

_MAX_INT32 = 2147483647
_KIND = re.compile(r"^(locations|organizations|lore)$")
_HEX_SHA256 = re.compile(r"^[0-9a-f]{64}$")


def _campaign_id(value: int) -> int:
    if type(value) is not int or not 1 <= value <= _MAX_INT32:
        raise ValueError("campaign_id must be a positive int32.")
    return value


def _material_id(value: UUID) -> str:
    if value.int == 0:
        raise ValueError("material_id must be a non-zero UUID.")
    return str(value)


def _kind(value: str) -> str:
    if not _KIND.fullmatch(value):
        raise ValueError("kind must be locations, organizations, or lore.")
    return value


def register_world_tools(server: Any) -> None:
    @server.tool(
        name="list_world_materials",
        description="List visible world-material cards. Searches title, description, and tags at Gateway; bodies are not fetched. Requires world.read.",
        structured_output=False,
    )
    async def list_world_materials(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        kind: Annotated[WorldKind, Field(description="Material category: locations, organizations, or lore.")],
        search: Annotated[str | None, Field(description="Optional literal search term; omitted or empty lists without filtering.")] = None,
        ctx: Context = None,
    ) -> CallToolResult:
        campaign_id = _campaign_id(campaign_id)
        kind = _kind(kind)
        return await call_gateway(
            ctx,
            "GET",
            f"/api/campaigns/{campaign_id}/world/{kind}",
            params={"search": search} if search is not None else None,
            expected="array",
        )

    @server.tool(
        name="get_world_material",
        description="Read one visible world-material card by campaign, category, and UUID. Requires world.read.",
        structured_output=False,
    )
    async def get_world_material(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        kind: Annotated[WorldKind, Field(description="Material category: locations, organizations, or lore.")],
        material_id: Annotated[MaterialUUID, Field(description="Non-zero material UUID.")],
        ctx: Context = None,
    ) -> CallToolResult:
        campaign_id = _campaign_id(campaign_id)
        kind = _kind(kind)
        material_id = _material_id(material_id)
        return await call_gateway(ctx, "GET", f"/api/campaigns/{campaign_id}/world/{kind}/{material_id}", expected="metadata")

    @server.tool(
        name="create_world_material",
        description="Create an unpublished Markdown world material. Supply an explicit non-zero requestId UUID. Requires world.create.",
        structured_output=False,
    )
    async def create_world_material(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        kind: Annotated[WorldKind, Field(description="Material category: locations, organizations, or lore.")],
        request_id: Annotated[MaterialUUID, Field(description="Explicit non-zero UUID used as requestId and resource identity.")],
        title: Annotated[str, Field(description="Non-whitespace material title.")],
        description: Annotated[str, Field(description="Description; an empty string is allowed.")],
        tags: Annotated[list[str], Field(description="Required tag strings; each must be non-empty.")],
        body: Annotated[str, Field(description="Markdown body; an empty string is allowed.")],
        ctx: Context = None,
    ) -> CallToolResult:
        campaign_id = _campaign_id(campaign_id)
        kind = _kind(kind)
        request_id = _material_id(request_id)
        return await call_gateway(
            ctx,
            "POST",
            f"/api/campaigns/{campaign_id}/world/{kind}",
            body={
                "requestId": request_id,
                "title": title,
                "description": description,
                "tags": tags,
                "body": body,
            },
            write=True,
            request_id=request_id,
            resource_id=request_id,
            expected="created",
        )

    @server.tool(
        name="replace_world_material_metadata",
        description="Replace all metadata fields using an expected metadataRevision. Requires world.update only; no preliminary read is required.",
        structured_output=False,
    )
    async def replace_world_material_metadata(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        kind: Annotated[WorldKind, Field(description="Material category: locations, organizations, or lore.")],
        material_id: Annotated[MaterialUUID, Field(description="Non-zero material UUID.")],
        title: Annotated[str, Field(description="Non-whitespace material title.")],
        description: Annotated[str, Field(description="Description; an empty string is allowed.")],
        tags: Annotated[list[str], Field(description="Replacement tag strings; each must be non-empty.")],
        is_published: Annotated[bool, Field(description="Whether the material is published.")],
        expected_revision: Annotated[Revision, Field(description="Expected metadataRevision as a decimal int64 string.")],
        ctx: Context = None,
    ) -> CallToolResult:
        campaign_id = _campaign_id(campaign_id)
        kind = _kind(kind)
        material_id = _material_id(material_id)
        revision = parse_revision(expected_revision)
        return await call_gateway(
            ctx,
            "PUT",
            f"/api/campaigns/{campaign_id}/world/{kind}/{material_id}",
            body={
                "title": title,
                "description": description,
                "tags": tags,
                "isPublished": is_published,
                "expectedRevision": revision,
            },
            write=True,
            resource_id=material_id,
            expected="metadata",
        )

    @server.tool(
        name="patch_world_material_metadata",
        description="Read metadata, verify expected_revision, then update only supplied fields using the same metadataRevision. Requires both world.read and world.update; use replace_world_material_metadata for world.update-only access. Null is not a value: omitted fields remain unchanged, while false and empty strings/lists are explicit values. A conflict is returned without retry.",
        structured_output=False,
    )
    async def patch_world_material_metadata(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        kind: Annotated[WorldKind, Field(description="Material category: locations, organizations, or lore.")],
        material_id: Annotated[MaterialUUID, Field(description="Non-zero material UUID.")],
        expected_revision: Annotated[Revision, Field(description="Expected metadataRevision as a decimal int64 string.")],
        title: Annotated[str | None, Field(description="Optional replacement title; null is rejected.")] = None,
        description: Annotated[str | None, Field(description="Optional replacement description; an empty string is explicit, null is rejected.")] = None,
        tags: Annotated[list[str] | None, Field(description="Optional replacement tags; an empty list is explicit, null is rejected.")] = None,
        is_published: Annotated[bool | None, Field(description="Optional publication value; false is explicit, null is rejected.")] = None,
        ctx: Context = None,
    ) -> CallToolResult:
        campaign_id = _campaign_id(campaign_id)
        kind = _kind(kind)
        material_id = _material_id(material_id)
        revision = parse_revision(expected_revision)
        arguments = tool_arguments(ctx)
        names = {
            "title": ("title", title),
            "description": ("description", description),
            "tags": ("tags", tags),
            "is_published": ("isPublished", is_published),
        }
        selected = {
            gateway_name: value
            for argument_name, (gateway_name, value) in names.items()
            if argument_name in arguments
        }
        if not selected:
            return error_result("invalid_patch", "At least one metadata field must be provided.", None)
        if any(value is None for value in selected.values()):
            return error_result("invalid_patch", "Metadata fields cannot be null.", None)
        path = f"/api/campaigns/{campaign_id}/world/{kind}/{material_id}"
        try:
            _, current = await client_for(ctx).request("GET", path)
            if not isinstance(current, dict) or type(current.get("metadataRevision")) is not str:
                return error_result("invalid_gateway_response", "Gateway returned an invalid response.", None)
            try:
                current_revision = parse_revision(current["metadataRevision"])
            except ValueError:
                return error_result("invalid_gateway_response", "Gateway returned an invalid response.", None)
            if current_revision != revision:
                return error_result("revision_conflict", "The resource revision no longer matches.", 409, material_id)
            for name, value in selected.items():
                current[name] = value
            body = {
                "title": current.get("title"),
                "description": current.get("description"),
                "tags": current.get("tags"),
                "isPublished": current.get("isPublished"),
                "expectedRevision": revision,
            }
            if (
                not isinstance(body["title"], str)
                or not body["title"].strip()
                or not isinstance(body["description"], str)
                or not isinstance(body["tags"], list)
                or any(not isinstance(tag, str) or not tag for tag in body["tags"])
                or type(body["isPublished"]) is not bool
            ):
                return error_result("invalid_gateway_response", "Gateway returned an invalid response.", None)
            status, data = await client_for(ctx).request("PUT", path, json_body=body, write=True)
            if not isinstance(data, dict) or not isinstance(data.get("metadataRevision"), str):
                return error_result(
                    "invalid_gateway_response",
                    "Gateway returned an invalid response.",
                    status,
                    material_id,
                    outcome_unknown=True,
                )
            return success_result(status, data)
        except GatewayError as exc:
            return error_result(exc.code, exc.message, exc.status, exc.resource_id or material_id, exc.request_id, exc.outcome_unknown)
        except Exception:
            return error_result("tool_execution_failed", "The operation could not be completed.", None, resource_id=material_id)

    @server.tool(
        name="get_world_material_body",
        description="Read the exact Markdown body and its opaque SHA-256 bodyVersion. Requires world.read.",
        structured_output=False,
    )
    async def get_world_material_body(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        kind: Annotated[WorldKind, Field(description="Material category: locations, organizations, or lore.")],
        material_id: Annotated[MaterialUUID, Field(description="Non-zero material UUID.")],
        ctx: Context = None,
    ) -> CallToolResult:
        campaign_id = _campaign_id(campaign_id)
        kind = _kind(kind)
        material_id = _material_id(material_id)
        return await call_gateway(ctx, "GET", f"/api/campaigns/{campaign_id}/world/{kind}/{material_id}/body", expected="body")

    @server.tool(
        name="replace_world_material_body",
        description="Replace only the Markdown body using its opaque SHA-256 bodyVersion as expectedVersion; it is not metadataRevision. Requires world.update.",
        structured_output=False,
    )
    async def replace_world_material_body(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        kind: Annotated[WorldKind, Field(description="Material category: locations, organizations, or lore.")],
        material_id: Annotated[MaterialUUID, Field(description="Non-zero material UUID.")],
        body: Annotated[str, Field(description="Replacement Markdown body; an empty string is allowed.")],
        expected_version: Annotated[str, Field(description="Opaque bodyVersion SHA-256 string returned by get_world_material_body.")],
        ctx: Context = None,
    ) -> CallToolResult:
        campaign_id = _campaign_id(campaign_id)
        kind = _kind(kind)
        material_id = _material_id(material_id)
        if not _HEX_SHA256.fullmatch(expected_version):
            return error_result("invalid_body_version", "expected_version must be a lowercase SHA-256 bodyVersion.", None)
        return await call_gateway(
            ctx,
            "PUT",
            f"/api/campaigns/{campaign_id}/world/{kind}/{material_id}/body",
            body={"body": body, "expectedVersion": expected_version},
            write=True,
            resource_id=material_id,
            expected="body",
        )

    @server.tool(
        name="delete_world_material",
        description="Delete a world material using its expected metadataRevision. A successful HTTP 204 returns data=null. Requires world.delete.",
        structured_output=False,
    )
    async def delete_world_material(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        kind: Annotated[WorldKind, Field(description="Material category: locations, organizations, or lore.")],
        material_id: Annotated[MaterialUUID, Field(description="Non-zero material UUID.")],
        expected_revision: Annotated[Revision, Field(description="Expected metadataRevision as a decimal int64 string.")],
        ctx: Context = None,
    ) -> CallToolResult:
        campaign_id = _campaign_id(campaign_id)
        kind = _kind(kind)
        material_id = _material_id(material_id)
        revision = parse_revision(expected_revision)
        return await call_gateway(
            ctx,
            "DELETE",
            f"/api/campaigns/{campaign_id}/world/{kind}/{material_id}",
            params={"expectedRevision": revision},
            write=True,
            resource_id=material_id,
            expected="null",
        )

    @server.tool(
        name="get_world_material_secrets",
        description="Read the private Markdown secrets for a world material and its opaque bodyVersion. Requires world.read; campaign administrators only.",
        structured_output=False,
    )
    async def get_world_material_secrets(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        kind: Annotated[WorldKind, Field(description="Material category: locations, organizations, or lore.")],
        material_id: Annotated[MaterialUUID, Field(description="Non-zero material UUID.")],
        ctx: Context = None,
    ) -> CallToolResult:
        campaign_id = _campaign_id(campaign_id)
        kind = _kind(kind)
        material_id = _material_id(material_id)
        return await call_gateway(
            ctx,
            "GET",
            f"/api/campaigns/{campaign_id}/world/{kind}/{material_id}/secrets",
            expected="secret",
        )

    @server.tool(
        name="replace_world_material_secrets",
        description="Replace the private Markdown secrets using its opaque SHA-256 bodyVersion. Pass expected_version=null to create a missing secrets file; an empty body is allowed. Requires world.update; campaign administrators only.",
        structured_output=False,
    )
    async def replace_world_material_secrets(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        kind: Annotated[WorldKind, Field(description="Material category: locations, organizations, or lore.")],
        material_id: Annotated[MaterialUUID, Field(description="Non-zero material UUID.")],
        body: Annotated[str, Field(description="Replacement Markdown body; an empty string is allowed.")],
        expected_version: Annotated[str | None, Field(description="Current lowercase SHA-256 bodyVersion, or explicit null to create a missing secrets file.")],
        ctx: Context = None,
    ) -> CallToolResult:
        campaign_id = _campaign_id(campaign_id)
        kind = _kind(kind)
        material_id = _material_id(material_id)
        if expected_version is not None and not _HEX_SHA256.fullmatch(expected_version):
            return error_result("invalid_body_version", "expected_version must be null or a lowercase SHA-256 bodyVersion.", None)
        return await call_gateway(
            ctx,
            "PUT",
            f"/api/campaigns/{campaign_id}/world/{kind}/{material_id}/secrets",
            body={"body": body, "expectedVersion": expected_version},
            write=True,
            resource_id=material_id,
            expected="body",
            read_tool_name="get_world_material_secrets",
        )

    @server.tool(
        name="delete_world_material_secrets",
        description="Delete private Markdown secrets using their lowercase SHA-256 bodyVersion as expectedVersion. Requires world.delete; campaign administrators only.",
        structured_output=False,
    )
    async def delete_world_material_secrets(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        kind: Annotated[WorldKind, Field(description="Material category: locations, organizations, or lore.")],
        material_id: Annotated[MaterialUUID, Field(description="Non-zero material UUID.")],
        expected_version: Annotated[str, Field(description="Lowercase SHA-256 bodyVersion returned by get_world_material_secrets.")],
        ctx: Context = None,
    ) -> CallToolResult:
        campaign_id = _campaign_id(campaign_id)
        kind = _kind(kind)
        material_id = _material_id(material_id)
        if not _HEX_SHA256.fullmatch(expected_version):
            return error_result("invalid_body_version", "expected_version must be a lowercase SHA-256 bodyVersion.", None)
        return await call_gateway(
            ctx,
            "DELETE",
            f"/api/campaigns/{campaign_id}/world/{kind}/{material_id}/secrets",
            params={"expectedVersion": expected_version},
            write=True,
            resource_id=material_id,
            expected="null",
            read_tool_name="get_world_material_secrets",
        )

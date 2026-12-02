from typing import Annotated, Any

from mcp.server.mcpserver.context import Context
from mcp_types import CallToolResult
from pydantic import Field

from tdn_mcp.contracts import CampaignId, MaterialUUID, Revision, WorldKind
from tdn_mcp.tools.materials import (
    campaign_id,
    create_material,
    delete_material,
    delete_secrets,
    get_body,
    get_metadata,
    get_secrets,
    list_materials,
    material_id,
    material_path,
    patch_metadata,
    replace_body,
    replace_metadata,
    replace_secrets,
)


def _kind(value: str) -> str:
    if value not in ("locations", "organizations", "lore"):
        raise ValueError("kind must be locations, organizations, or lore.")
    return value


def _path(campaign: int, kind: str) -> str:
    return material_path(campaign, f"world/{kind}")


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
        campaign = campaign_id_fn(campaign_id)
        category = _kind(kind)
        return await list_materials(ctx, _path(campaign, category), search)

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
        campaign = campaign_id_fn(campaign_id)
        category = _kind(kind)
        identifier = material_id_fn(material_id)
        return await get_metadata(ctx, _path(campaign, category), identifier, "get_world_material")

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
        campaign = campaign_id_fn(campaign_id)
        category = _kind(kind)
        request = material_id_fn(request_id)
        return await create_material(ctx, _path(campaign, category), request, title, description, tags, body, "get_world_material")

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
        campaign = campaign_id_fn(campaign_id)
        category = _kind(kind)
        identifier = material_id_fn(material_id)
        return await replace_metadata(ctx, _path(campaign, category), identifier, title, description, tags, is_published, expected_revision, "get_world_material")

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
        campaign = campaign_id_fn(campaign_id)
        category = _kind(kind)
        identifier = material_id_fn(material_id)
        fields = {
            "title": ("title", title),
            "description": ("description", description),
            "tags": ("tags", tags),
            "is_published": ("isPublished", is_published),
        }
        return await patch_metadata(ctx, _path(campaign, category), identifier, expected_revision, fields, "get_world_material")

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
        campaign = campaign_id_fn(campaign_id)
        category = _kind(kind)
        identifier = material_id_fn(material_id)
        return await get_body(ctx, _path(campaign, category), identifier, "get_world_material_body")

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
        campaign = campaign_id_fn(campaign_id)
        category = _kind(kind)
        identifier = material_id_fn(material_id)
        return await replace_body(ctx, _path(campaign, category), identifier, body, expected_version, "get_world_material_body")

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
        campaign = campaign_id_fn(campaign_id)
        category = _kind(kind)
        identifier = material_id_fn(material_id)
        return await delete_material(ctx, _path(campaign, category), identifier, expected_revision, "get_world_material")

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
        campaign = campaign_id_fn(campaign_id)
        category = _kind(kind)
        identifier = material_id_fn(material_id)
        return await get_secrets(ctx, _path(campaign, category), identifier, "get_world_material_secrets")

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
        campaign = campaign_id_fn(campaign_id)
        category = _kind(kind)
        identifier = material_id_fn(material_id)
        return await replace_secrets(ctx, _path(campaign, category), identifier, body, expected_version, "get_world_material_secrets")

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
        campaign = campaign_id_fn(campaign_id)
        category = _kind(kind)
        identifier = material_id_fn(material_id)
        return await delete_secrets(ctx, _path(campaign, category), identifier, expected_version, "get_world_material_secrets")


campaign_id_fn = campaign_id
material_id_fn = material_id

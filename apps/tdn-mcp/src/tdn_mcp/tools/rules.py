from typing import Annotated, Any
from mcp.server.mcpserver.context import Context
from mcp_types import CallToolResult
from pydantic import Field

from tdn_mcp.contracts import CampaignId, MaterialUUID, Revision
from tdn_mcp.tools.materials import (
    campaign_id, create_material, delete_material, delete_secrets, get_body,
    get_metadata, get_secrets, list_materials, material_id, material_path,
    patch_metadata, replace_body, replace_metadata, replace_secrets,
)

_READ = "get_system_rule"
_BODY_READ = "get_system_rule_body"
_SECRETS_READ = "get_system_rule_secrets"
_BASE = "system/materials/rules"


def register_rule_tools(server: Any) -> None:
    @server.tool(name="list_system_rules", description="List visible system-rule cards. Requires system.read.", structured_output=False)
    async def list_system_rules(campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")], search: Annotated[str | None, Field(description="Optional literal search term.")] = None, ctx: Context = None) -> CallToolResult:
        campaign = campaign_id_fn(campaign_id)
        return await list_materials(ctx, material_path(campaign, _BASE), search)

    @server.tool(name="get_system_rule", description="Read system-rule metadata by non-zero UUID. Requires system.read.", structured_output=False)
    async def get_system_rule(campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")], rule_id: Annotated[MaterialUUID, Field(description="Non-zero rule UUID.")], ctx: Context = None) -> CallToolResult:
        campaign = campaign_id_fn(campaign_id)
        identifier = material_id(rule_id, "rule_id")
        return await get_metadata(ctx, material_path(campaign, _BASE), identifier, _READ)

    @server.tool(name="create_system_rule", description="Create an unpublished system rule. Supply request_id as its explicit UUID. Requires system.create.", structured_output=False)
    async def create_system_rule(campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")], request_id: Annotated[MaterialUUID, Field(description="Explicit non-zero UUID used as requestId and rule identity.")], title: Annotated[str, Field(description="Non-whitespace rule title.")], description: Annotated[str, Field(description="Description; empty is allowed.")], tags: Annotated[list[str], Field(description="Rule tags.")], body: Annotated[str, Field(description="Markdown body; empty is allowed.")], ctx: Context = None) -> CallToolResult:
        campaign = campaign_id_fn(campaign_id)
        identifier = material_id(request_id, "request_id")
        return await create_material(ctx, material_path(campaign, _BASE), identifier, title, description, tags, body, _READ)

    @server.tool(name="replace_system_rule_metadata", description="Replace rule metadata using metadataRevision; publish by setting is_published. Requires system.update.", structured_output=False)
    async def replace_system_rule_metadata(campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")], rule_id: Annotated[MaterialUUID, Field(description="Non-zero rule UUID.")], title: Annotated[str, Field(description="Non-whitespace title.")], description: Annotated[str, Field(description="Description; empty is allowed.")], tags: Annotated[list[str], Field(description="Replacement tags.")], is_published: Annotated[bool, Field(description="Whether the rule is published.")], expected_revision: Annotated[Revision, Field(description="Expected metadataRevision.")], ctx: Context = None) -> CallToolResult:
        campaign = campaign_id_fn(campaign_id)
        identifier = material_id(rule_id, "rule_id")
        return await replace_metadata(ctx, material_path(campaign, _BASE), identifier, title, description, tags, is_published, expected_revision, _READ)

    @server.tool(name="patch_system_rule_metadata", description="Read then patch supplied metadata fields. Requires system.read and system.update; false is explicit and null is rejected.", structured_output=False)
    async def patch_system_rule_metadata(campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")], rule_id: Annotated[MaterialUUID, Field(description="Non-zero rule UUID.")], expected_revision: Annotated[Revision, Field(description="Expected metadataRevision.")], title: Annotated[str | None, Field(description="Optional title; null rejected.")] = None, description: Annotated[str | None, Field(description="Optional description; null rejected.")] = None, tags: Annotated[list[str] | None, Field(description="Optional tags; null rejected.")] = None, is_published: Annotated[bool | None, Field(description="Optional publication value; false is explicit.")] = None, ctx: Context = None) -> CallToolResult:
        campaign = campaign_id_fn(campaign_id)
        identifier = material_id(rule_id, "rule_id")
        fields = {"title": ("title", title), "description": ("description", description), "tags": ("tags", tags), "is_published": ("isPublished", is_published)}
        return await patch_metadata(ctx, material_path(campaign, _BASE), identifier, expected_revision, fields, _READ)

    @server.tool(name="get_system_rule_body", description="Read exact rule Markdown and its SHA-256 bodyVersion. Requires system.read.", structured_output=False)
    async def get_system_rule_body(campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")], rule_id: Annotated[MaterialUUID, Field(description="Non-zero rule UUID.")], ctx: Context = None) -> CallToolResult:
        campaign = campaign_id_fn(campaign_id)
        return await get_body(ctx, material_path(campaign, _BASE), material_id(rule_id, "rule_id"), _READ)

    @server.tool(name="replace_system_rule_body", description="Replace Markdown using its SHA-256 bodyVersion. Requires system.update.", structured_output=False)
    async def replace_system_rule_body(campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")], rule_id: Annotated[MaterialUUID, Field(description="Non-zero rule UUID.")], body: Annotated[str, Field(description="Replacement Markdown; empty is allowed.")], expected_version: Annotated[str, Field(description="SHA-256 bodyVersion.")], ctx: Context = None) -> CallToolResult:
        campaign = campaign_id_fn(campaign_id)
        return await replace_body(ctx, material_path(campaign, _BASE), material_id(rule_id, "rule_id"), body, expected_version, _BODY_READ)

    @server.tool(name="delete_system_rule", description="Delete a rule using metadataRevision. Requires system.delete.", structured_output=False)
    async def delete_system_rule(campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")], rule_id: Annotated[MaterialUUID, Field(description="Non-zero rule UUID.")], expected_revision: Annotated[Revision, Field(description="Expected metadataRevision.")], ctx: Context = None) -> CallToolResult:
        campaign = campaign_id_fn(campaign_id)
        return await delete_material(ctx, material_path(campaign, _BASE), material_id(rule_id, "rule_id"), expected_revision, _READ)

    @server.tool(name="get_system_rule_secrets", description="Read private rule Markdown. Requires system.read; campaign administrators only.", structured_output=False)
    async def get_system_rule_secrets(campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")], rule_id: Annotated[MaterialUUID, Field(description="Non-zero rule UUID.")], ctx: Context = None) -> CallToolResult:
        campaign = campaign_id_fn(campaign_id)
        return await get_secrets(ctx, material_path(campaign, _BASE), material_id(rule_id, "rule_id"), _SECRETS_READ)

    @server.tool(name="replace_system_rule_secrets", description="Replace private rule Markdown using bodyVersion; null creates a missing file. Requires system.update; campaign administrators only.", structured_output=False)
    async def replace_system_rule_secrets(campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")], rule_id: Annotated[MaterialUUID, Field(description="Non-zero rule UUID.")], body: Annotated[str, Field(description="Markdown; empty is allowed.")], expected_version: Annotated[str | None, Field(description="Current SHA-256 version, or null when absent.")], ctx: Context = None) -> CallToolResult:
        campaign = campaign_id_fn(campaign_id)
        return await replace_secrets(ctx, material_path(campaign, _BASE), material_id(rule_id, "rule_id"), body, expected_version, _SECRETS_READ)

    @server.tool(name="delete_system_rule_secrets", description="Delete private rule Markdown using its bodyVersion. Requires system.delete; campaign administrators only.", structured_output=False)
    async def delete_system_rule_secrets(campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")], rule_id: Annotated[MaterialUUID, Field(description="Non-zero rule UUID.")], expected_version: Annotated[str, Field(description="SHA-256 bodyVersion.")], ctx: Context = None) -> CallToolResult:
        campaign = campaign_id_fn(campaign_id)
        return await delete_secrets(ctx, material_path(campaign, _BASE), material_id(rule_id, "rule_id"), expected_version, _SECRETS_READ)


campaign_id_fn = campaign_id

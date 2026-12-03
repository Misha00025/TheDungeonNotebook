from typing import Annotated, Any
from uuid import uuid4

from mcp.server.mcpserver.context import Context
from mcp_types import CallToolResult
from pydantic import Field

from tdn_mcp.contracts import (
    BaseFieldInput,
    CampaignId,
    ContentRevision,
    MaterialUUID,
    Revision,
    ViewNodeInput,
    WidgetNodeInput,
    LayoutNodeInput,
    VirtualFieldInput,
)
from tdn_mcp.gateway import decode_json_value, decode_native_json, parse_revision
from tdn_mcp.results import error_result
from tdn_mcp.tools.common import call_gateway


def _campaign_path(campaign_id: int) -> str:
    return f"/api/campaigns/{campaign_id}/system"


def _create_recovery_instruction() -> str:
    return (
        "The create outcome is unknown. This invocation used an internal operation key, not a resource ID. "
        "Do not repeat the mutation blindly or GET an entity using that key. The server-generated resource ID "
        "was not received; verify through independently available campaign records before deciding what to do."
    )


def _view_node_payload(node: LayoutNodeInput | WidgetNodeInput) -> dict[str, Any]:
    result: dict[str, Any] = {
        "kind": node.kind,
        "nodeKey": node.node_key,
        "title": node.title,
        "params": decode_native_json(node.params_json),
        "children": [_view_node_payload(child) for child in node.children],
    }
    if isinstance(node, WidgetNodeInput):
        result["sources"] = [
            {"kind": source.kind, "fieldId": str(source.field_id)}
            for source in node.sources
        ]
        result["format"] = node.format
    return result


def _base_field_payload(field: BaseFieldInput) -> dict[str, Any]:
    result: dict[str, Any] = {
        "key": field.key,
        "title": field.title,
        "description": field.description,
        "valueType": field.value_type,
        "value": decode_json_value(field.value_json, allow_null=True),
        "options": [option.model_dump(mode="json", by_alias=True) for option in field.options],
    }
    if field.id is not None:
        result["id"] = str(field.id)
    return result


def _virtual_field_payload(field: VirtualFieldInput) -> dict[str, Any]:
    return field.model_dump(mode="json", by_alias=True, exclude_none=True)


def register_definition_tools(server: Any) -> None:
    @server.tool(
        name="get_template_metadata",
        description="Read the campaign's single canonical system template metadata. Requires system.read.",
        structured_output=False,
    )
    async def get_template_metadata(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(ctx, "GET", f"{_campaign_path(campaign_id)}/template", expected="metadata")

    @server.tool(
        name="rename_template",
        description="Rename the campaign's single canonical system template using metadataRevision as expected_revision. No preliminary GET. Requires system.update.",
        structured_output=False,
    )
    async def rename_template(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        name: Annotated[str, Field(description="Non-whitespace template name.")],
        expected_revision: Annotated[Revision, Field(description="Expected metadataRevision as a positive decimal int64 string.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(
            ctx,
            "PUT",
            f"{_campaign_path(campaign_id)}/template",
            body={"name": name, "expectedRevision": parse_revision(expected_revision)},
            write=True,
            expected="metadata",
        )

    @server.tool(
        name="get_template_content",
        description="Read the full canonical template content, including base-field definitions and preserved virtual fields. Content revision zero is valid for an uninitialized template. Requires system.read.",
        structured_output=False,
    )
    async def get_template_content(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(
            ctx,
            "GET",
            f"{_campaign_path(campaign_id)}/template/content",
            expected="template_content",
        )

    @server.tool(
        name="replace_template_content",
        description="Replace the complete active baseFields array and description using the shared template contentRevision. Existing virtualFields are preserved by the service. Revision zero is allowed for first creation. Requires system.update.",
        structured_output=False,
    )
    async def replace_template_content(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        description: Annotated[str, Field(description="Template description; empty string is allowed.")],
        base_fields: Annotated[list[BaseFieldInput], Field(description="Complete replacement active base-field definitions.")],
        expected_revision: Annotated[ContentRevision, Field(description="Expected shared template contentRevision as a non-negative decimal int64 string.")],
        ctx: Context = None,
    ) -> CallToolResult:
        try:
            fields = [_base_field_payload(field) for field in base_fields]
        except (ValueError, TypeError):
            return error_result("invalid_value_json", "Each base-field value_json must contain valid JSON.", None)
        return await call_gateway(
            ctx,
            "PUT",
            f"{_campaign_path(campaign_id)}/template/content",
            body={
                "expectedRevision": parse_revision(expected_revision, allow_zero=True),
                "description": description,
                "baseFields": fields,
            },
            write=True,
            expected="template_content",
        )

    @server.tool(
        name="get_template_virtual_fields",
        description="Read the full virtual-field set and shared template contentRevision. Revision zero is valid for an uninitialized template. Requires system.read.",
        structured_output=False,
    )
    async def get_template_virtual_fields(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(
            ctx,
            "GET",
            f"{_campaign_path(campaign_id)}/template/virtual-fields",
            expected="template_virtual_fields",
        )

    @server.tool(
        name="replace_template_virtual_fields",
        description="Replace the complete canonical template virtualFields set while preserving description and baseFields. Uses the same template contentRevision as replace_template_content; revision zero is valid for initial creation. Requires system.update.",
        structured_output=False,
    )
    async def replace_template_virtual_fields(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        virtual_fields: Annotated[list[VirtualFieldInput], Field(description="Complete replacement template virtual-field set.")],
        expected_revision: Annotated[ContentRevision, Field(description="Expected shared template contentRevision as a non-negative decimal int64 string.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(
            ctx,
            "PUT",
            f"{_campaign_path(campaign_id)}/template/virtual-fields",
            body={
                "expectedRevision": parse_revision(expected_revision, allow_zero=True),
                "virtualFields": [_virtual_field_payload(field) for field in virtual_fields],
            },
            write=True,
            expected="template_virtual_fields",
        )

    @server.tool(
        name="list_views",
        description="List campaign view metadata. Requires system.read.",
        structured_output=False,
    )
    async def list_views(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(ctx, "GET", f"{_campaign_path(campaign_id)}/views", expected="array")

    @server.tool(
        name="get_view",
        description="Read view metadata by UUID. Requires system.read.",
        structured_output=False,
    )
    async def get_view(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        view_id: Annotated[MaterialUUID, Field(description="Non-zero view UUID.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(
            ctx,
            "GET",
            f"{_campaign_path(campaign_id)}/views/{view_id}",
            expected="metadata",
        )

    @server.tool(
        name="create_view",
        description="Create a view; the MCP server generates an internal operation key for each invocation, and the response supplies the view resource ID. A view is definition data; this does not configure presentation defaults. If the outcome is unknown, do not repeat the mutation blindly or use an operation key as a view ID. Requires system.create.",
        structured_output=False,
    )
    async def create_view(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        name: Annotated[str, Field(description="Non-whitespace view name.")],
        roots: Annotated[list[ViewNodeInput], Field(description="Complete ordered root node array; may be empty.")],
        ctx: Context = None,
    ) -> CallToolResult:
        try:
            wire_roots = [_view_node_payload(node) for node in roots]
        except (ValueError, TypeError):
            return error_result("invalid_params_json", "Every params_json must contain valid JSON.", None)
        operation_id = str(uuid4())
        return await call_gateway(
            ctx,
            "POST",
            f"{_campaign_path(campaign_id)}/views",
            body={"requestId": operation_id, "name": name, "roots": wire_roots},
            write=True,
            request_id=operation_id,
            expected="view_created",
            read_tool_name="get_view",
            recovery_instruction=_create_recovery_instruction(),
        )

    @server.tool(
        name="rename_view",
        description="Rename a view using metadataRevision as expected_revision. No preliminary GET. Requires system.update.",
        structured_output=False,
    )
    async def rename_view(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        view_id: Annotated[MaterialUUID, Field(description="Non-zero view UUID.")],
        name: Annotated[str, Field(description="Non-whitespace view name.")],
        expected_revision: Annotated[Revision, Field(description="Expected metadataRevision as a positive decimal int64 string.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(
            ctx,
            "PUT",
            f"{_campaign_path(campaign_id)}/views/{view_id}",
            body={"name": name, "expectedRevision": parse_revision(expected_revision)},
            write=True,
            resource_id=str(view_id),
            expected="metadata",
        )

    @server.tool(
        name="delete_view",
        description="Delete a view using metadataRevision as expected_revision. The service may reject deletion when a presentation default references it; dependency errors are returned unchanged. Requires system.delete.",
        structured_output=False,
    )
    async def delete_view(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        view_id: Annotated[MaterialUUID, Field(description="Non-zero view UUID.")],
        expected_revision: Annotated[Revision, Field(description="Expected metadataRevision as a positive decimal int64 string.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(
            ctx,
            "DELETE",
            f"{_campaign_path(campaign_id)}/views/{view_id}",
            params={"expectedRevision": parse_revision(expected_revision)},
            write=True,
            resource_id=str(view_id),
            expected="null",
        )

    @server.tool(
        name="get_view_content",
        description="Read a view content envelope with its current ordered layout/widget node tree. Node params are returned as JSON text in params_json. Requires system.read.",
        structured_output=False,
    )
    async def get_view_content(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        view_id: Annotated[MaterialUUID, Field(description="Non-zero view UUID.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(
            ctx,
            "GET",
            f"{_campaign_path(campaign_id)}/views/{view_id}/content",
            expected="view_content",
        )

    @server.tool(
        name="replace_view_content",
        description="Replace the complete ordered layout/widget root tree using the current view contentRevision. No preliminary GET or automatic conflict retry. Requires system.update.",
        structured_output=False,
    )
    async def replace_view_content(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        view_id: Annotated[MaterialUUID, Field(description="Non-zero view UUID.")],
        roots: Annotated[list[ViewNodeInput], Field(description="Complete ordered root node replacement; may be empty.")],
        expected_revision: Annotated[Revision, Field(description="Expected view contentRevision as a positive decimal int64 string.")],
        ctx: Context = None,
    ) -> CallToolResult:
        try:
            wire_roots = [_view_node_payload(node) for node in roots]
        except (ValueError, TypeError):
            return error_result("invalid_params_json", "Every params_json must contain valid JSON.", None)
        return await call_gateway(
            ctx,
            "PUT",
            f"{_campaign_path(campaign_id)}/views/{view_id}/content",
            body={"expectedRevision": parse_revision(expected_revision), "roots": wire_roots},
            write=True,
            resource_id=str(view_id),
            expected="view_content",
        )

    @server.tool(
        name="get_view_sources",
        description="Project a view's declared widget sources for the explicitly selected character. Requires both system.read and characters.read. Values are returned as JSON text in value_json; source type is not inferred.",
        structured_output=False,
    )
    async def get_view_sources(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        view_id: Annotated[MaterialUUID, Field(description="Non-zero view UUID.")],
        character_id: Annotated[MaterialUUID, Field(description="Non-zero character UUID to project; no character is selected implicitly.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(
            ctx,
            "GET",
            f"{_campaign_path(campaign_id)}/views/{view_id}/sources",
            params={"characterId": str(character_id)},
            expected="view_sources",
        )

    @server.tool(
        name="list_formulas",
        description="List campaign formula metadata. Requires system.read.",
        structured_output=False,
    )
    async def list_formulas(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(ctx, "GET", f"{_campaign_path(campaign_id)}/formulas", expected="array")

    @server.tool(
        name="get_formula",
        description="Read formula metadata by UUID. Requires system.read.",
        structured_output=False,
    )
    async def get_formula(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        formula_id: Annotated[MaterialUUID, Field(description="Non-zero formula UUID.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(
            ctx,
            "GET",
            f"{_campaign_path(campaign_id)}/formulas/{formula_id}",
            expected="metadata",
        )

    @server.tool(
        name="create_formula",
        description="Create a formula; the MCP server generates an internal operation key for each invocation, and the response supplies the formula resource ID. If the outcome is unknown, do not repeat the mutation blindly or use an operation key as a formula ID. Requires system.create.",
        structured_output=False,
    )
    async def create_formula(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        name: Annotated[str, Field(description="Formula name.")],
        expression: Annotated[str, Field(description="Formula expression parsed by the service.")],
        parameters: Annotated[list[str], Field(description="Required formula parameter array; may be empty.")],
        ctx: Context = None,
    ) -> CallToolResult:
        operation_id = str(uuid4())
        return await call_gateway(
            ctx,
            "POST",
            f"{_campaign_path(campaign_id)}/formulas",
            body={
                "requestId": operation_id,
                "name": name,
                "expression": expression,
                "parameters": parameters,
            },
            write=True,
            request_id=operation_id,
            expected="formula_created",
            read_tool_name="get_formula",
            recovery_instruction=_create_recovery_instruction(),
        )

    @server.tool(
        name="rename_formula",
        description="Rename a formula using metadataRevision as expected_revision. No preliminary GET. Requires system.update.",
        structured_output=False,
    )
    async def rename_formula(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        formula_id: Annotated[MaterialUUID, Field(description="Non-zero formula UUID.")],
        name: Annotated[str, Field(description="Formula name.")],
        expected_revision: Annotated[Revision, Field(description="Expected metadataRevision as a positive decimal int64 string.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(
            ctx,
            "PUT",
            f"{_campaign_path(campaign_id)}/formulas/{formula_id}",
            body={"name": name, "expectedRevision": parse_revision(expected_revision)},
            write=True,
            resource_id=str(formula_id),
            expected="metadata",
        )

    @server.tool(
        name="delete_formula",
        description="Delete a formula using metadataRevision as expected_revision. The service may reject formulas still referenced by template or custom virtual fields; dependency errors are returned unchanged. Requires system.delete.",
        structured_output=False,
    )
    async def delete_formula(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        formula_id: Annotated[MaterialUUID, Field(description="Non-zero formula UUID.")],
        expected_revision: Annotated[Revision, Field(description="Expected metadataRevision as a positive decimal int64 string.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(
            ctx,
            "DELETE",
            f"{_campaign_path(campaign_id)}/formulas/{formula_id}",
            params={"expectedRevision": parse_revision(expected_revision)},
            write=True,
            resource_id=str(formula_id),
            expected="null",
        )

    @server.tool(
        name="get_formula_content",
        description="Read a formula content envelope containing expression and parameters. Requires system.read.",
        structured_output=False,
    )
    async def get_formula_content(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        formula_id: Annotated[MaterialUUID, Field(description="Non-zero formula UUID.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(
            ctx,
            "GET",
            f"{_campaign_path(campaign_id)}/formulas/{formula_id}/content",
            expected="formula_content",
        )

    @server.tool(
        name="replace_formula_content",
        description="Replace formula expression and complete parameters array using formula contentRevision. No preliminary GET or automatic conflict retry. Requires system.update.",
        structured_output=False,
    )
    async def replace_formula_content(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        formula_id: Annotated[MaterialUUID, Field(description="Non-zero formula UUID.")],
        expression: Annotated[str, Field(description="Replacement formula expression.")],
        parameters: Annotated[list[str], Field(description="Complete replacement formula parameter array; may be empty.")],
        expected_revision: Annotated[Revision, Field(description="Expected formula contentRevision as a positive decimal int64 string.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(
            ctx,
            "PUT",
            f"{_campaign_path(campaign_id)}/formulas/{formula_id}/content",
            body={
                "expression": expression,
                "parameters": parameters,
                "expectedRevision": parse_revision(expected_revision),
            },
            write=True,
            resource_id=str(formula_id),
            expected="formula_content",
        )

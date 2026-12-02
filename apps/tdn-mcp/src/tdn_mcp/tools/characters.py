import json
from typing import Annotated, Any

from mcp.server.mcpserver.context import Context
from mcp_types import CallToolResult
from pydantic import Field

from tdn_mcp.contracts import CampaignId, Importance, MaterialUUID, Revision, VirtualFieldInput
from tdn_mcp.gateway import GatewayError, decode_json_value, parse_revision
from tdn_mcp.results import error_result, success_result
from tdn_mcp.tools.common import call_gateway, client_for, tool_arguments


def _character_path(campaign_id: int, character_id: str | None = None) -> str:
    root = f"/api/campaigns/{campaign_id}/characters"
    return root if character_id is None else f"{root}/{character_id}"


def _id(value) -> str:
    return str(value)


def _virtual_fields_payload(fields: list[VirtualFieldInput]) -> list[dict[str, Any]]:
    return [field.model_dump(mode="json", by_alias=True, exclude_none=True) for field in fields]


def register_character_tools(server: Any) -> None:
    @server.tool(
        name="list_characters",
        description="List character metadata visible to the configured PAT in a campaign. Requires characters.read.",
        structured_output=False,
    )
    async def list_characters(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(ctx, "GET", _character_path(campaign_id), expected="array")

    @server.tool(
        name="create_character",
        description="Create a character using request_id only as the operation identity; the returned character has an independent server-generated UUID. importance is optional; when omitted, the campaign service applies its configured default. If the outcome is unknown, call get_character_creation_status with the same campaign_id and request_id; do not retry automatically or use get_character with request_id. Requires characters.create.",
        structured_output=False,
    )
    async def create_character(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        request_id: Annotated[MaterialUUID, Field(description="Explicit non-zero UUID used only as the creation operation requestId.")],
        name: Annotated[str, Field(description="Non-whitespace character name.")],
        importance: Annotated[Importance | None, Field(description="Optional importance: Background, Secondary, or Key. Omit to use the service default.")] = None,
        ctx: Context = None,
    ) -> CallToolResult:
        body: dict[str, Any] = {"requestId": _id(request_id), "name": name}
        if importance is not None:
            body["importance"] = importance
        return await call_gateway(
            ctx,
            "POST",
            _character_path(campaign_id),
            body=body,
            write=True,
            request_id=_id(request_id),
            expected="character_created",
            expected_campaign_id=campaign_id,
            read_tool_name="get_character_creation_status",
            recovery_instruction=f"Check the operation with get_character_creation_status using campaign_id={campaign_id} and the original request_id={_id(request_id)}. A 404 operation_not_found does not prove that creation did not happen. Do not retry automatically or use get_character with request_id.",
        )

    @server.tool(
        name="get_character_creation_status",
        description="Read the status of a character creation operation using its original request_id. A completed result contains the server-generated character UUID; running and unknown states have no result. A 404 operation_not_found does not prove creation did not happen. Requires characters.create and campaign-administrator access.",
        structured_output=False,
    )
    async def get_character_creation_status(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        request_id: Annotated[MaterialUUID, Field(description="Original non-zero UUID used for this creation operation.")],
        ctx: Context = None,
    ) -> CallToolResult:
        operation_id = _id(request_id)
        return await call_gateway(
            ctx,
            "GET",
            f"{_character_path(campaign_id)}/creation/{operation_id}",
            expected="character_creation_status",
            expected_request_id=operation_id,
            expected_campaign_id=campaign_id,
        )

    @server.tool(
        name="get_character",
        description="Read character metadata by campaign and UUID. Requires characters.read.",
        structured_output=False,
    )
    async def get_character(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        character_id: Annotated[MaterialUUID, Field(description="Non-zero character UUID.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(ctx, "GET", _character_path(campaign_id, _id(character_id)), expected="metadata")

    @server.tool(
        name="replace_character_metadata",
        description="Replace name and importance using metadataRevision as expected_revision. No preliminary GET is required. Requires characters.update.",
        structured_output=False,
    )
    async def replace_character_metadata(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        character_id: Annotated[MaterialUUID, Field(description="Non-zero character UUID.")],
        name: Annotated[str, Field(description="Non-whitespace character name.")],
        importance: Annotated[Importance, Field(description="Importance: Background, Secondary, or Key.")],
        expected_revision: Annotated[Revision, Field(description="Expected metadataRevision as a decimal int64 string.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(
            ctx,
            "PUT",
            _character_path(campaign_id, _id(character_id)),
            body={"name": name, "importance": importance, "expectedRevision": parse_revision(expected_revision)},
            write=True,
            resource_id=_id(character_id),
            expected="metadata",
        )

    @server.tool(
        name="patch_character_metadata",
        description="Read metadata, verify expected_revision against metadataRevision, and PUT only supplied name/importance merged with current values using the same revision. Requires characters.read and characters.update. Null is rejected, omitted fields are preserved, and conflicts are returned without retry.",
        structured_output=False,
    )
    async def patch_character_metadata(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        character_id: Annotated[MaterialUUID, Field(description="Non-zero character UUID.")],
        expected_revision: Annotated[Revision, Field(description="Expected metadataRevision as a decimal int64 string.")],
        name: Annotated[str | None, Field(description="Optional replacement non-whitespace name; null is rejected.")] = None,
        importance: Annotated[Importance | None, Field(description="Optional replacement importance; null is rejected.")] = None,
        ctx: Context = None,
    ) -> CallToolResult:
        resource_id = _id(character_id)
        path = _character_path(campaign_id, resource_id)
        revision = parse_revision(expected_revision)
        args = tool_arguments(ctx)
        selected = {key: value for key, value in (("name", name), ("importance", importance)) if key in args}
        if not selected:
            return error_result("invalid_patch", "At least one metadata field must be provided.", None)
        if any(value is None for value in selected.values()):
            return error_result("invalid_patch", "Metadata fields cannot be null.", None, resource_id)
        try:
            _, current = await client_for(ctx).request("GET", path)
            if (
                not isinstance(current, dict)
                or not isinstance(current.get("metadataRevision"), str)
                or not isinstance(current.get("name"), str)
                or not isinstance(current.get("importance"), str)
            ):
                return error_result("invalid_gateway_response", "Gateway returned an invalid response.", None, resource_id)
            try:
                current_revision = parse_revision(current["metadataRevision"])
            except ValueError:
                return error_result("invalid_gateway_response", "Gateway returned an invalid response.", None, resource_id)
            if current_revision != revision:
                return error_result("revision_conflict", "The resource revision no longer matches.", 409, resource_id)
            current.update(selected)
            status, data = await client_for(ctx).request(
                "PUT",
                path,
                json_body={"name": current["name"], "importance": current["importance"], "expectedRevision": revision},
                write=True,
            )
            if not isinstance(data, dict) or not isinstance(data.get("metadataRevision"), str):
                return error_result(
                    "invalid_gateway_response",
                    "Gateway returned an invalid response.",
                    status,
                    resource_id,
                    outcome_unknown=True,
                    read_tool_name="get_character",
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
                "get_character",
            )
        except Exception:
            return error_result(
                "tool_execution_failed",
                "The operation could not be completed.",
                None,
                resource_id,
                read_tool_name="get_character",
            )

    @server.tool(
        name="delete_character",
        description="Delete a character using expected_revision from its metadataRevision. Requires characters.delete; the campaign service enforces administrator access.",
        structured_output=False,
    )
    async def delete_character(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        character_id: Annotated[MaterialUUID, Field(description="Non-zero character UUID.")],
        expected_revision: Annotated[Revision, Field(description="Expected metadataRevision as a decimal int64 string.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(
            ctx,
            "DELETE",
            _character_path(campaign_id, _id(character_id)),
            params={"expectedRevision": parse_revision(expected_revision)},
            write=True,
            resource_id=_id(character_id),
            expected="null",
        )

    @server.tool(
        name="get_character_sheet",
        description="Read the effective base-field sheet. contentRevision belongs to character content; templateContentRevision belongs to the campaign template. Requires characters.read.",
        structured_output=False,
    )
    async def get_character_sheet(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        character_id: Annotated[MaterialUUID, Field(description="Non-zero character UUID.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(
            ctx,
            "GET",
            f"{_character_path(campaign_id, _id(character_id))}/sheet",
            expected="sheet",
        )

    @server.tool(
        name="get_computed_character_sheet",
        description="Read the effective base fields and calculated virtual fields with their observed formula content revisions. contentRevision, templateContentRevision, and each formula contentRevision are independent. Requires characters.read.",
        structured_output=False,
    )
    async def get_computed_character_sheet(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        character_id: Annotated[MaterialUUID, Field(description="Non-zero character UUID.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(
            ctx,
            "GET",
            f"{_character_path(campaign_id, _id(character_id))}/computed-sheet",
            expected="computed_sheet",
        )

    @server.tool(
        name="replace_character_description",
        description="Replace only the character description using expected_revision from the character sheet contentRevision. Requires characters.update.",
        structured_output=False,
    )
    async def replace_character_description(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        character_id: Annotated[MaterialUUID, Field(description="Non-zero character UUID.")],
        description: Annotated[str, Field(description="Replacement description; empty string is allowed.")],
        expected_revision: Annotated[Revision, Field(description="Expected character contentRevision as a decimal int64 string.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(
            ctx,
            "PUT",
            f"{_character_path(campaign_id, _id(character_id))}/description",
            body={"description": description, "expectedRevision": parse_revision(expected_revision)},
            write=True,
            resource_id=_id(character_id),
            expected="content_revision",
        )

    @server.tool(
        name="get_character_content",
        description="Read the character's separate About character / О персонаже Markdown page. body is null when no page exists. contentRevision is shared with the character sheet and is distinct from the short description. Requires characters.read.",
        structured_output=False,
    )
    async def get_character_content(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        character_id: Annotated[MaterialUUID, Field(description="Non-zero character UUID.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(
            ctx,
            "GET",
            f"{_character_path(campaign_id, _id(character_id))}/content",
            expected="character_content",
            read_tool_name="get_character_content",
        )

    @server.tool(
        name="replace_character_content",
        description="Replace the complete About character / О персонаже Markdown page; this is separate from the short character description. body must contain non-whitespace Markdown. expected_revision is the shared character sheet contentRevision. Full replacement sends the supplied revision without a preliminary GET or automatic retry. Requires characters.update.",
        structured_output=False,
    )
    async def replace_character_content(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        character_id: Annotated[MaterialUUID, Field(description="Non-zero character UUID.")],
        body: Annotated[str, Field(description="Complete replacement Markdown body; whitespace-only content is rejected.")],
        expected_revision: Annotated[Revision, Field(description="Expected shared character sheet contentRevision as a decimal int64 string.")],
        ctx: Context = None,
    ) -> CallToolResult:
        resource_id = _id(character_id)
        if not body.strip():
            return error_result(
                "invalid_body",
                "Character content body must contain non-whitespace Markdown.",
                None,
                resource_id,
                read_tool_name="get_character_content",
            )
        return await call_gateway(
            ctx,
            "PUT",
            f"{_character_path(campaign_id, resource_id)}/content",
            body={"body": body, "expectedRevision": parse_revision(expected_revision)},
            write=True,
            resource_id=resource_id,
            expected="character_content",
            read_tool_name="get_character_content",
        )

    @server.tool(
        name="delete_character_content",
        description="Delete the About character / О персонаже Markdown page using the shared character sheet contentRevision. Returns the content envelope with body null. Requires characters.delete.",
        structured_output=False,
    )
    async def delete_character_content(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        character_id: Annotated[MaterialUUID, Field(description="Non-zero character UUID.")],
        expected_revision: Annotated[Revision, Field(description="Expected shared character sheet contentRevision as a decimal int64 string.")],
        ctx: Context = None,
    ) -> CallToolResult:
        resource_id = _id(character_id)
        return await call_gateway(
            ctx,
            "DELETE",
            f"{_character_path(campaign_id, resource_id)}/content",
            params={"expectedRevision": parse_revision(expected_revision)},
            write=True,
            resource_id=resource_id,
            expected="character_content",
            read_tool_name="get_character_content",
        )

    @server.tool(
        name="set_character_base_value",
        description="Set one active base field's native JSON value. Pass value_json as JSON text (for example 9223372036854775807, true, or \"text\"); integral decimals are encoded as exact integers and non-integral numbers as finite doubles. JSON null is not a value. expected_revision is the character sheet contentRevision. The server determines the field type and validates the value. Requires characters.update.",
        structured_output=False,
    )
    async def set_character_base_value(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        character_id: Annotated[MaterialUUID, Field(description="Non-zero character UUID.")],
        field_id: Annotated[MaterialUUID, Field(description="Non-zero base-field UUID.")],
        value_json: Annotated[str, Field(description="JSON text encoding one native JSON value, not a quoted JSON string unless the field value itself is a string.")],
        expected_revision: Annotated[Revision, Field(description="Expected character sheet contentRevision as a decimal int64 string.")],
        ctx: Context = None,
    ) -> CallToolResult:
        try:
            value = decode_json_value(value_json)
        except (json.JSONDecodeError, ValueError, TypeError):
            return error_result("invalid_value_json", "value_json must be valid JSON and cannot be null or contain non-finite numbers.", None)
        character = _id(character_id)
        return await call_gateway(
            ctx,
            "PUT",
            f"{_character_path(campaign_id, character)}/base-values/{_id(field_id)}",
            body={"value": value, "expectedRevision": parse_revision(expected_revision)},
            write=True,
            resource_id=character,
            expected="sheet",
        )

    @server.tool(
        name="reset_character_base_value",
        description="Remove one explicit base-field value so the current template value becomes effective. expected_revision is the character sheet contentRevision. Requires characters.delete.",
        structured_output=False,
    )
    async def reset_character_base_value(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        character_id: Annotated[MaterialUUID, Field(description="Non-zero character UUID.")],
        field_id: Annotated[MaterialUUID, Field(description="Non-zero base-field UUID.")],
        expected_revision: Annotated[Revision, Field(description="Expected character sheet contentRevision as a decimal int64 string.")],
        ctx: Context = None,
    ) -> CallToolResult:
        character = _id(character_id)
        return await call_gateway(
            ctx,
            "DELETE",
            f"{_character_path(campaign_id, character)}/base-values/{_id(field_id)}",
            params={"expectedRevision": parse_revision(expected_revision)},
            write=True,
            resource_id=character,
            expected="sheet",
        )

    @server.tool(
        name="get_character_virtual_fields",
        description="Read the character's custom virtual-field definitions. contentRevision is the character sheet revision. Requires characters.read.",
        structured_output=False,
    )
    async def get_character_virtual_fields(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        character_id: Annotated[MaterialUUID, Field(description="Non-zero character UUID.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(
            ctx,
            "GET",
            f"{_character_path(campaign_id, _id(character_id))}/custom-virtual-fields",
            expected="virtual_fields",
        )

    @server.tool(
        name="replace_character_virtual_fields",
        description="Replace the complete custom virtual-field set. Each field uses id?, key, title, description, resultType, formulaId, and bindings whose values are {kind: Base|Virtual, fieldId}. expected_revision is the character sheet contentRevision. Requires characters.update.",
        structured_output=False,
    )
    async def replace_character_virtual_fields(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        character_id: Annotated[MaterialUUID, Field(description="Non-zero character UUID.")],
        virtual_fields: Annotated[list[VirtualFieldInput], Field(description="Complete replacement custom virtual-field set; each binding references a Base or Virtual field UUID.")],
        expected_revision: Annotated[Revision, Field(description="Expected character sheet contentRevision as a decimal int64 string.")],
        ctx: Context = None,
    ) -> CallToolResult:
        character = _id(character_id)
        return await call_gateway(
            ctx,
            "PUT",
            f"{_character_path(campaign_id, character)}/custom-virtual-fields",
            body={
                "expectedRevision": parse_revision(expected_revision),
                "virtualFields": _virtual_fields_payload(virtual_fields),
            },
            write=True,
            resource_id=character,
            expected="virtual_fields",
        )

    @server.tool(
        name="get_character_virtual_overrides",
        description="Read formula overrides for active template virtual fields. contentRevision is the character sheet revision. Requires characters.read.",
        structured_output=False,
    )
    async def get_character_virtual_overrides(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        character_id: Annotated[MaterialUUID, Field(description="Non-zero character UUID.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(
            ctx,
            "GET",
            f"{_character_path(campaign_id, _id(character_id))}/virtual-overrides",
            expected="overrides",
        )

    @server.tool(
        name="set_character_virtual_override",
        description="Replace the expression override for one active template virtual field. expression is formula text, not a value. expected_revision is the character sheet contentRevision. Requires characters.update.",
        structured_output=False,
    )
    async def set_character_virtual_override(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        character_id: Annotated[MaterialUUID, Field(description="Non-zero character UUID.")],
        virtual_field_id: Annotated[MaterialUUID, Field(description="Non-zero active template virtual-field UUID.")],
        expression: Annotated[str, Field(description="Formula expression replacing this field's formula for this character.")],
        expected_revision: Annotated[Revision, Field(description="Expected character sheet contentRevision as a decimal int64 string.")],
        ctx: Context = None,
    ) -> CallToolResult:
        character = _id(character_id)
        return await call_gateway(
            ctx,
            "PUT",
            f"{_character_path(campaign_id, character)}/virtual-overrides/{_id(virtual_field_id)}",
            body={"expression": expression, "expectedRevision": parse_revision(expected_revision)},
            write=True,
            resource_id=character,
            expected="content_revision",
        )

    @server.tool(
        name="reset_character_virtual_override",
        description="Remove an override so the current formula is used again. expected_revision is the character sheet contentRevision. Requires characters.delete.",
        structured_output=False,
    )
    async def reset_character_virtual_override(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        character_id: Annotated[MaterialUUID, Field(description="Non-zero character UUID.")],
        virtual_field_id: Annotated[MaterialUUID, Field(description="Non-zero active template virtual-field UUID.")],
        expected_revision: Annotated[Revision, Field(description="Expected character sheet contentRevision as a decimal int64 string.")],
        ctx: Context = None,
    ) -> CallToolResult:
        character = _id(character_id)
        return await call_gateway(
            ctx,
            "DELETE",
            f"{_character_path(campaign_id, character)}/virtual-overrides/{_id(virtual_field_id)}",
            params={"expectedRevision": parse_revision(expected_revision)},
            write=True,
            resource_id=character,
            expected="content_revision",
        )

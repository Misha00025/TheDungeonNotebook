from collections.abc import Mapping
from typing import Any
from uuid import UUID

from mcp.server.mcpserver.context import Context
from mcp_types import CallToolResult

from tdn_mcp.gateway import GatewayClient, GatewayError, parse_revision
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
    expected_request_id: str | None = None,
    expected_campaign_id: int | None = None,
    recovery_instruction: str | None = None,
    read_tool_name: str | None = None,
) -> CallToolResult:
    if read_tool_name is None:
        if "/characters/" in path or path.endswith("/characters"):
            read_tool_name = "get_character"
        elif "/views/" in path and path.endswith("/content"):
            read_tool_name = "get_view_content"
        elif "/views" in path:
            read_tool_name = "get_view"
        elif "/formulas/" in path and path.endswith("/content"):
            read_tool_name = "get_formula_content"
        elif "/formulas" in path:
            read_tool_name = "get_formula"
        elif path.endswith("/system/template/content") or path.endswith("/template/content"):
            read_tool_name = "get_template_content"
        elif path.endswith("/system/template/virtual-fields") or path.endswith("/template/virtual-fields"):
            read_tool_name = "get_template_virtual_fields"
        elif "/template" in path:
            read_tool_name = "get_template_metadata"
        elif "/materials/rules" in path:
            read_tool_name = "get_system_rule"
        else:
            read_tool_name = "get_world_material"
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
            or expected == "secret"
            and isinstance(data, dict)
            and set(data) == {"body", "bodyVersion"}
            and (
                isinstance(data["body"], str)
                and isinstance(data["bodyVersion"], str)
                or data["body"] is None
                and data["bodyVersion"] is None
            )
            or expected == "null" and data is None
            or expected == "character_created"
            and _is_character_metadata(data, expected_campaign_id)
            or expected == "character_creation_status"
            and isinstance(data, dict)
            and data.get("requestId") == expected_request_id
            and "result" in data
            and data.get("state") in ("running", "completed", "unknown")
            and (
                data.get("state") == "completed"
                and _is_character_metadata(data.get("result"), expected_campaign_id)
                or data.get("state") in ("running", "unknown")
                and data.get("result") is None
            )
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
            or expected == "character_content"
            and isinstance(data, dict)
            and "body" in data
            and (data["body"] is None or isinstance(data["body"], str))
            and isinstance(data.get("contentRevision"), str)
            and _is_revision(data["contentRevision"])
            or expected == "virtual_fields"
            and isinstance(data, dict)
            and isinstance(data.get("contentRevision"), str)
            and isinstance(data.get("virtualFields"), list)
            or expected == "overrides"
            and isinstance(data, dict)
            and isinstance(data.get("contentRevision"), str)
            and isinstance(data.get("overrides"), list)
            or expected == "catalog_entries"
            and isinstance(data, list)
            and all(_is_catalog_envelope(item) for item in data)
            or expected == "catalog_envelope"
            and _is_catalog_envelope(data)
            or expected == "catalog_add"
            and status in (200, 201)
            and isinstance(data, dict)
            and isinstance(data.get("requestId"), str)
            and _is_catalog_envelope(data.get("entry"))
            or expected == "catalog_addition"
            and isinstance(data, dict)
            and isinstance(data.get("requestId"), str)
            and isinstance(data.get("entryId"), str)
            and isinstance(data.get("catalogEntryId"), str)
            or expected == "template_content"
            and isinstance(data, dict)
            and isinstance(data.get("contentRevision"), str)
            and isinstance(data.get("data"), dict)
            and isinstance(data["data"].get("description"), str)
            and isinstance(data["data"].get("baseFields"), list)
            and isinstance(data["data"].get("virtualFields"), list)
            or expected == "template_virtual_fields"
            and isinstance(data, dict)
            and isinstance(data.get("contentRevision"), str)
            and isinstance(data.get("virtualFields"), list)
            or expected == "view_created"
            and status == 201
            and isinstance(data, dict)
            and isinstance(data.get("id"), str)
            and isinstance(data.get("metadataRevision"), str)
            and isinstance(data.get("contentRevision"), str)
            or expected == "view_content"
            and isinstance(data, dict)
            and isinstance(data.get("contentRevision"), str)
            and isinstance(data.get("data"), dict)
            and isinstance(data["data"].get("roots"), list)
            or expected == "view_sources"
            and isinstance(data, dict)
            and isinstance(data.get("viewContentRevision"), str)
            and isinstance(data.get("contentRevision"), str)
            and isinstance(data.get("templateContentRevision"), str)
            and isinstance(data.get("formulaContentRevisions"), list)
            and isinstance(data.get("widgets"), list)
            or expected == "formula_created"
            and status == 201
            and isinstance(data, dict)
            and isinstance(data.get("id"), str)
            and isinstance(data.get("metadataRevision"), str)
            and isinstance(data.get("contentRevision"), str)
            or expected == "formula_content"
            and isinstance(data, dict)
            and isinstance(data.get("contentRevision"), str)
            and isinstance(data.get("data"), dict)
            and isinstance(data["data"].get("expression"), str)
            and isinstance(data["data"].get("parameters"), list)
            or expected == "catalog_definitions"
            and isinstance(data, list)
            and all(_is_catalog_definition(item) for item in data)
            or expected == "catalog_definition"
            and _is_catalog_definition(data)
            or expected == "catalog_definition_created"
            and status == 201
            and isinstance(data, dict)
            and _is_catalog_definition(data.get("entry"))
            and _is_catalog_content(data.get("content"))
            or expected == "catalog_content"
            and _is_catalog_content(data)
            or expected == "catalog_attribute_schema"
            and _is_catalog_attribute_schema(data)
            or expected == "catalog_groups"
            and _is_catalog_groups(data)
            or expected == "catalog_groups_configuration"
            and _is_catalog_groups_configuration(data)
            or expected == "catalog_group_entries"
            and _is_catalog_group_entries(data)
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
                recovery_instruction,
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
            recovery_instruction,
        )
    except (ValueError, TypeError):
        return error_result(
            "invalid_gateway_response",
            "Gateway returned an invalid response.",
            None,
            request_id=request_id,
            outcome_unknown=write,
            read_tool_name=read_tool_name,
            recovery_instruction=recovery_instruction,
        )
    except Exception:
        return error_result(
            "tool_execution_failed",
            "The operation could not be completed.",
            None,
            request_id=request_id,
            outcome_unknown=write,
            read_tool_name=read_tool_name,
            recovery_instruction=recovery_instruction,
        )


def _is_catalog_envelope(data: Any) -> bool:
    return (
        isinstance(data, dict)
        and isinstance(data.get("record"), dict)
        and isinstance(data["record"].get("id"), str)
        and isinstance(data["record"].get("metadataRevision"), str)
        and isinstance(data.get("definition"), dict)
        and isinstance(data["definition"].get("id"), str)
        and isinstance(data["definition"].get("metadataRevision"), str)
        and isinstance(data.get("definitionContentRevision"), str)
        and isinstance(data.get("localContentRevision"), str)
        and isinstance(data.get("effectiveAttributes"), list)
        and isinstance(data.get("explicitAttributes"), list)
    )


def _is_catalog_definition(data: Any) -> bool:
    return (
        isinstance(data, dict)
        and isinstance(data.get("id"), str)
        and type(data.get("campaignId")) is int
        and isinstance(data.get("name"), str)
        and ("creatorUserId" in data)
        and isinstance(data.get("isHidden"), bool)
        and (data.get("quantityUnit") is None or data.get("quantityUnit") in ("Whole", "Fractional", "Single"))
        and isinstance(data.get("allowNegative"), bool)
        and isinstance(data.get("metadataRevision"), str)
        and _is_revision(data["metadataRevision"])
    )


def _is_catalog_content(data: Any) -> bool:
    return (
        isinstance(data, dict)
        and isinstance(data.get("campaignId"), int)
        and isinstance(data.get("resourceId"), str)
        and isinstance(data.get("contentRevision"), str)
        and _is_revision(data["contentRevision"])
        and isinstance(data.get("data"), dict)
        and isinstance(data["data"].get("description"), str)
        and isinstance(data["data"].get("attributes"), list)
        and all(
            isinstance(attribute, dict)
            and isinstance(attribute.get("id"), str)
            and isinstance(attribute.get("attributeId"), str)
            and isinstance(attribute.get("value_json"), str)
            and attribute.get("editLevel") in ("Definition", "Character")
            for attribute in data["data"]["attributes"]
        )
    )


def _is_catalog_attribute_schema(data: Any) -> bool:
    return (
        isinstance(data, dict)
        and isinstance(data.get("campaignId"), int)
        and isinstance(data.get("contentRevision"), str)
        and _is_content_revision(data["contentRevision"])
        and isinstance(data.get("data"), dict)
        and isinstance(data["data"].get("definitions"), list)
        and all(
            isinstance(definition, dict)
            and isinstance(definition.get("id"), str)
            and isinstance(definition.get("title"), str)
            and definition.get("typeKey") in (
                "integer", "number", "string", "boolean", "singleChoice", "multiChoice"
            )
            and isinstance(definition.get("options"), list)
            for definition in data["data"]["definitions"]
        )
    )


def _is_catalog_groups(data: Any) -> bool:
    return (
        isinstance(data, dict)
        and isinstance(data.get("campaignId"), int)
        and isinstance(data.get("contentRevision"), str)
        and _is_content_revision(data["contentRevision"])
        and isinstance(data.get("groups"), list)
        and all(_is_catalog_group_summary(group) for group in data["groups"])
    )


def _is_catalog_group_summary(data: Any) -> bool:
    return (
        isinstance(data, dict)
        and isinstance(data.get("id"), str)
        and isinstance(data.get("title"), str)
        and ("parentId" in data)
        and (data["parentId"] is None or isinstance(data["parentId"], str))
    )


def _is_catalog_groups_configuration(data: Any) -> bool:
    if not (
        isinstance(data, dict)
        and isinstance(data.get("campaignId"), int)
        and isinstance(data.get("contentRevision"), str)
        and _is_content_revision(data["contentRevision"])
        and isinstance(data.get("data"), dict)
        and isinstance(data["data"].get("groups"), list)
        and isinstance(data.get("diagnostics"), list)
    ):
        return False
    return all(
        _is_catalog_group(group)
        for group in data["data"]["groups"]
    )


def _is_catalog_group(data: Any) -> bool:
    return (
        isinstance(data, dict)
        and isinstance(data.get("id"), str)
        and isinstance(data.get("title"), str)
        and ("parentId" in data)
        and (data["parentId"] is None or isinstance(data["parentId"], str))
        and isinstance(data.get("entryIds"), list)
        and all(isinstance(entry_id, str) for entry_id in data["entryIds"])
        and ("condition" in data)
        and (data["condition"] is None or _is_catalog_condition(data["condition"]))
    )


def _is_catalog_condition(data: Any) -> bool:
    return (
        isinstance(data, dict)
        and data.get("operator") in ("all", "any", "not", "exists", "eq", "contains", "gt", "gte", "lt", "lte")
        and ("attributeId" not in data or isinstance(data["attributeId"], str))
        and ("value_json" not in data or isinstance(data["value_json"], str))
        and ("children" not in data or isinstance(data["children"], list) and all(_is_catalog_condition(child) for child in data["children"]))
    )


def _is_catalog_group_entries(data: Any) -> bool:
    return (
        isinstance(data, dict)
        and isinstance(data.get("campaignId"), int)
        and isinstance(data.get("groupId"), str)
        and isinstance(data.get("configurationRevision"), str)
        and _is_content_revision(data["configurationRevision"])
        and isinstance(data.get("entries"), list)
        and all(_is_catalog_definition(entry) for entry in data["entries"])
        and isinstance(data.get("diagnostics"), list)
    )


def _is_revision(value: Any) -> bool:
    try:
        parse_revision(value)
    except (TypeError, ValueError):
        return False
    return True


def _is_character_metadata(data: Any, campaign_id: int | None) -> bool:
    return (
        isinstance(data, dict)
        and isinstance(data.get("id"), str)
        and _is_nonzero_uuid(data["id"])
        and type(data.get("campaignId")) is int
        and (campaign_id is None or data["campaignId"] == campaign_id)
        and isinstance(data.get("name"), str)
        and data.get("importance") in ("Background", "Secondary", "Key")
        and isinstance(data.get("metadataRevision"), str)
        and _is_revision(data["metadataRevision"])
    )


def _is_nonzero_uuid(value: str) -> bool:
    try:
        return UUID(value).int != 0
    except (ValueError, AttributeError):
        return False


def _is_content_revision(value: Any) -> bool:
    try:
        parse_revision(value, allow_zero=True)
    except (TypeError, ValueError):
        return False
    return True

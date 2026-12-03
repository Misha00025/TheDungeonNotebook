from typing import Annotated, Any, Literal
from uuid import uuid4

from mcp.server.mcpserver.context import Context
from mcp_types import CallToolResult
from pydantic import BaseModel, ConfigDict, Field, model_validator
from pydantic.alias_generators import to_camel

from tdn_mcp.contracts import (
    CampaignId,
    CatalogAttributeInput,
    ChoiceOptionInput,
    ContentRevision,
    MaterialUUID,
    Revision,
)
from tdn_mcp.gateway import decode_native_json, parse_revision
from tdn_mcp.results import error_result
from tdn_mcp.tools.common import call_gateway, tool_arguments

CatalogKind = Literal["items", "skills"]
QuantityUnit = Literal["Whole", "Fractional", "Single"]
AttributeTypeKey = Literal[
    "integer",
    "number",
    "string",
    "boolean",
    "singleChoice",
    "multiChoice",
]
ConditionOperator = Literal[
    "all", "any", "not", "exists", "eq", "contains", "gt", "gte", "lt", "lte"
]


class _InputModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="forbid")


class CatalogAttributeDefinitionInput(_InputModel):
    id: MaterialUUID | None = None
    title: str
    type_key: AttributeTypeKey
    options: list[ChoiceOptionInput]


class CatalogGroupConditionInput(_InputModel):
    operator: ConditionOperator
    attribute_id: MaterialUUID | None = None
    value_json: str | None = Field(default=None, alias="value_json")
    children: list["CatalogGroupConditionInput"] | None = None

    @model_validator(mode="after")
    def validate_operator_shape(self):
        if self.operator in ("all", "any"):
            if not self.children or self.attribute_id is not None or self.value_json is not None:
                raise ValueError(f"{self.operator} requires non-empty children and no leaf fields.")
        elif self.operator == "not":
            if self.children is None or len(self.children) != 1 or self.attribute_id is not None or self.value_json is not None:
                raise ValueError("not requires exactly one child and no leaf fields.")
        elif self.operator == "exists":
            if self.attribute_id is None or self.value_json is not None or self.children is not None:
                raise ValueError("exists requires attribute_id and no value or children.")
        else:
            if self.attribute_id is None or self.value_json is None or self.children is not None:
                raise ValueError(f"{self.operator} requires attribute_id and value_json, with no children.")
            value = decode_native_json(self.value_json)
            if self.operator == "contains" and not isinstance(value, str):
                raise ValueError("contains value_json must encode a JSON string.")
        return self


CatalogGroupConditionInput.model_rebuild()


class CatalogGroupInput(_InputModel):
    id: MaterialUUID | None = None
    title: str
    parent_id: MaterialUUID | None = None
    entry_ids: list[MaterialUUID]
    condition: CatalogGroupConditionInput | None = None


def _catalog_path(campaign_id: int, catalog_kind: CatalogKind) -> str:
    return f"/api/campaigns/{campaign_id}/catalog/{catalog_kind}"


def _attributes_payload(attributes: list[CatalogAttributeInput]) -> list[dict[str, Any]]:
    return [
        {
            "id": str(attribute.id),
            "attributeId": str(attribute.attribute_id),
            "value": decode_native_json(attribute.value_json),
            "editLevel": attribute.edit_level,
        }
        for attribute in attributes
    ]


def _attribute_definitions_payload(
    definitions: list[CatalogAttributeDefinitionInput],
) -> list[dict[str, Any]]:
    result: list[dict[str, Any]] = []
    for definition in definitions:
        item: dict[str, Any] = {
            "title": definition.title,
            "typeKey": definition.type_key,
            "options": [
                option.model_dump(mode="json", by_alias=True)
                for option in definition.options
            ],
        }
        if definition.id is not None:
            item["id"] = str(definition.id)
        result.append(item)
    return result


def _condition_payload(condition: CatalogGroupConditionInput | None) -> dict[str, Any] | None:
    if condition is None:
        return None
    result: dict[str, Any] = {"operator": condition.operator}
    if condition.attribute_id is not None:
        result["attributeId"] = str(condition.attribute_id)
    if condition.value_json is not None:
        result["value"] = decode_native_json(condition.value_json)
    if condition.children is not None:
        result["children"] = [
            _condition_payload(child) for child in condition.children
        ]
    return result


def _groups_payload(groups: list[CatalogGroupInput]) -> list[dict[str, Any]]:
    result: list[dict[str, Any]] = []
    for group in groups:
        item: dict[str, Any] = {
            "title": group.title,
            "parentId": str(group.parent_id) if group.parent_id is not None else None,
            "entryIds": [str(entry_id) for entry_id in group.entry_ids],
            "condition": _condition_payload(group.condition),
        }
        if group.id is not None:
            item["id"] = str(group.id)
        result.append(item)
    return result


def _invalid_value_json() -> CallToolResult:
    return error_result(
        "invalid_value_json",
        "Attribute and condition value_json fields must contain valid JSON with finite numbers.",
        None,
    )


def _condition_error(exc: Exception) -> CallToolResult:
    return error_result("invalid_condition", str(exc), None)


def _create_recovery() -> str:
    return (
        "The create outcome is unknown. This invocation used an internal operation key, not a resource ID. "
        "Do not repeat the mutation blindly or look up an entity using that key. The server-generated resource "
        "ID was not received; verify through independently available campaign records before deciding what to do."
    )


def register_standalone_catalog_tools(server: Any) -> None:
    @server.tool(
        name="list_catalog_entries",
        description="List catalog definitions visible to the caller. Hidden definitions are visible only to a campaign administrator or their creator User. Requires catalog.read.",
        structured_output=False,
    )
    async def list_catalog_entries(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        catalog_kind: Annotated[CatalogKind, Field(description="Definition catalog: items or skills.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(
            ctx, "GET", _catalog_path(campaign_id, catalog_kind),
            expected="catalog_definitions", read_tool_name="get_catalog_entry",
        )

    @server.tool(
        name="get_catalog_entry",
        description="Read catalog definition metadata. Hidden definitions are visible only to a campaign administrator or their creator User. Requires catalog.read.",
        structured_output=False,
    )
    async def get_catalog_entry(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        catalog_kind: Annotated[CatalogKind, Field(description="Definition catalog: items or skills.")],
        entry_id: Annotated[MaterialUUID, Field(description="Non-zero catalog definition UUID.")],
        ctx: Context = None,
    ) -> CallToolResult:
        path = f"{_catalog_path(campaign_id, catalog_kind)}/{entry_id}"
        return await call_gateway(ctx, "GET", path, expected="catalog_definition", read_tool_name="get_catalog_entry")

    @server.tool(
        name="create_catalog_entry",
        description="Create an administrator-only shared item or skill definition; the MCP server generates an internal operation key for each invocation and the response carries the definition resource ID. If the outcome is unknown, do not repeat the mutation blindly or use an operation key as a resource ID. Requires catalog.create. Items require quantity_unit; skills require quantity_unit=null and allow_negative=false.",
        structured_output=False,
    )
    async def create_catalog_entry(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        catalog_kind: Annotated[CatalogKind, Field(description="Definition catalog: items or skills.")],
        name: Annotated[str, Field(description="Non-whitespace definition name.")],
        is_hidden: Annotated[bool, Field(description="Whether the definition is hidden from ordinary members.")],
        description: Annotated[str, Field(description="Definition description; empty is allowed.")],
        attributes: Annotated[list[CatalogAttributeInput], Field(description="Required definition attribute occurrences; use an empty array when none.")],
        allow_negative: Annotated[bool, Field(description="Whether item quantity may be negative; skills require false.")],
        quantity_unit: Annotated[QuantityUnit | None, Field(description="Item quantity unit Whole, Fractional, or Single; required for items and null for skills.")] = None,
        ctx: Context = None,
    ) -> CallToolResult:
        arguments = tool_arguments(ctx)
        if catalog_kind == "items" and ("quantity_unit" not in arguments or quantity_unit is None):
            return error_result("invalid_catalog_input", "quantity_unit is required and non-null for item definitions.", None)
        if catalog_kind == "skills" and (quantity_unit is not None or allow_negative):
            return error_result("invalid_catalog_input", "Skill definitions require quantity_unit=null and allow_negative=false.", None)
        try:
            values = _attributes_payload(attributes)
        except (ValueError, TypeError):
            return _invalid_value_json()
        identifier = str(uuid4())
        body = {
            "requestId": identifier,
            "name": name,
            "isHidden": is_hidden,
            "quantityUnit": quantity_unit if catalog_kind == "items" else None,
            "allowNegative": allow_negative if catalog_kind == "items" else False,
            "description": description,
            "attributes": values,
        }
        return await call_gateway(
            ctx, "POST", _catalog_path(campaign_id, catalog_kind), body=body,
            write=True, request_id=identifier,
            expected="catalog_definition_created",
            read_tool_name="get_catalog_entry",
            recovery_instruction=_create_recovery(),
        )

    @server.tool(
        name="replace_catalog_entry_metadata",
        description="Replace required name and any supplied optional metadata fields using metadataRevision; omitted fields stay unchanged and explicit false/null values are preserved. Campaign administrators and the creator User may update subject to visibility/ownership checks. Requires catalog.update.",
        structured_output=False,
    )
    async def replace_catalog_entry_metadata(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        catalog_kind: Annotated[CatalogKind, Field(description="Definition catalog: items or skills.")],
        entry_id: Annotated[MaterialUUID, Field(description="Non-zero catalog definition UUID.")],
        name: Annotated[str, Field(description="Replacement definition name.")],
        expected_revision: Annotated[Revision, Field(description="Expected metadataRevision as a positive decimal int64 string.")],
        is_hidden: Annotated[bool | None, Field(description="Optional visibility value; false is explicit.")] = None,
        quantity_unit: Annotated[QuantityUnit | None, Field(description="Optional quantity unit; null is retained when explicitly supplied.")] = None,
        allow_negative: Annotated[bool | None, Field(description="Optional quantity policy; false is explicit.")] = None,
        ctx: Context = None,
    ) -> CallToolResult:
        arguments = tool_arguments(ctx)
        body: dict[str, Any] = {
            "name": name,
            "expectedRevision": parse_revision(expected_revision),
        }
        optional_fields = {
            "is_hidden": ("isHidden", is_hidden),
            "quantity_unit": ("quantityUnit", quantity_unit),
            "allow_negative": ("allowNegative", allow_negative),
        }
        for argument_name, (wire_name, value) in optional_fields.items():
            if argument_name in arguments:
                body[wire_name] = value
        return await call_gateway(
            ctx, "PUT", f"{_catalog_path(campaign_id, catalog_kind)}/{entry_id}",
            body=body, write=True, resource_id=str(entry_id), expected="catalog_definition",
            read_tool_name="get_catalog_entry",
            recovery_instruction=f"Check get_catalog_entry with entry_id={entry_id}; do not repeat the metadata write until its result is known.",
        )

    @server.tool(
        name="delete_catalog_entry",
        description="Delete a shared definition using metadataRevision. Campaign administrators only; the Campaign Service removes dependent instances, content, and explicit group references. Requires catalog.delete.",
        structured_output=False,
    )
    async def delete_catalog_entry(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        catalog_kind: Annotated[CatalogKind, Field(description="Definition catalog: items or skills.")],
        entry_id: Annotated[MaterialUUID, Field(description="Non-zero catalog definition UUID.")],
        expected_revision: Annotated[Revision, Field(description="Expected metadataRevision as a positive decimal int64 string.")],
        ctx: Context = None,
    ) -> CallToolResult:
        identifier = str(entry_id)
        return await call_gateway(
            ctx, "DELETE", f"{_catalog_path(campaign_id, catalog_kind)}/{identifier}",
            params={"expectedRevision": parse_revision(expected_revision)}, write=True,
            resource_id=identifier, expected="null", read_tool_name="get_catalog_entry",
            recovery_instruction=f"Check get_catalog_entry with entry_id={identifier}; do not repeat the deletion until its result is known.",
        )

    @server.tool(
        name="get_catalog_entry_content",
        description="Read complete definition content and its contentRevision. Hidden definitions follow catalog visibility rules. Requires catalog.read.",
        structured_output=False,
    )
    async def get_catalog_entry_content(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        catalog_kind: Annotated[CatalogKind, Field(description="Definition catalog: items or skills.")],
        entry_id: Annotated[MaterialUUID, Field(description="Non-zero catalog definition UUID.")],
        ctx: Context = None,
    ) -> CallToolResult:
        identifier = str(entry_id)
        return await call_gateway(
            ctx, "GET", f"{_catalog_path(campaign_id, catalog_kind)}/{identifier}/content",
            expected="catalog_content", read_tool_name="get_catalog_entry_content",
        )

    @server.tool(
        name="replace_catalog_entry_content",
        description="Replace description and the complete attribute occurrence array using contentRevision. Campaign administrators and the creator User may update subject to visibility/ownership checks. Requires catalog.update.",
        structured_output=False,
    )
    async def replace_catalog_entry_content(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        catalog_kind: Annotated[CatalogKind, Field(description="Definition catalog: items or skills.")],
        entry_id: Annotated[MaterialUUID, Field(description="Non-zero catalog definition UUID.")],
        description: Annotated[str, Field(description="Replacement description; empty is allowed.")],
        attributes: Annotated[list[CatalogAttributeInput], Field(description="Complete replacement attribute occurrence array.")],
        expected_revision: Annotated[Revision, Field(description="Expected contentRevision as a positive decimal int64 string.")],
        ctx: Context = None,
    ) -> CallToolResult:
        try:
            values = _attributes_payload(attributes)
        except (ValueError, TypeError):
            return _invalid_value_json()
        identifier = str(entry_id)
        return await call_gateway(
            ctx, "PUT", f"{_catalog_path(campaign_id, catalog_kind)}/{identifier}/content",
            body={
                "expectedRevision": parse_revision(expected_revision),
                "description": description,
                "attributes": values,
            },
            write=True, resource_id=identifier, expected="catalog_content",
            read_tool_name="get_catalog_entry_content",
            recovery_instruction=f"Check get_catalog_entry_content with entry_id={identifier}; do not repeat the content replacement until its result is known.",
        )

    @server.tool(
        name="get_catalog_attribute_schema",
        description="Read the item or skill attribute schema. Any campaign member may read it; a missing schema has revision zero and no definitions. Requires catalog.read.",
        structured_output=False,
    )
    async def get_catalog_attribute_schema(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        catalog_kind: Annotated[CatalogKind, Field(description="Definition catalog: items or skills.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(
            ctx, "GET", f"{_catalog_path(campaign_id, catalog_kind)}/attributes",
            expected="catalog_attribute_schema", read_tool_name="get_catalog_attribute_schema",
        )

    @server.tool(
        name="replace_catalog_attribute_schema",
        description="Replace the complete item or skill attribute schema using its contentRevision; revision zero is valid for initial creation. Campaign administrators only. Requires catalog.update.",
        structured_output=False,
    )
    async def replace_catalog_attribute_schema(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        catalog_kind: Annotated[CatalogKind, Field(description="Definition catalog: items or skills.")],
        definitions: Annotated[list[CatalogAttributeDefinitionInput], Field(description="Complete replacement definitions; each options array is required, including empty arrays.")],
        expected_revision: Annotated[ContentRevision, Field(description="Expected schema contentRevision as a non-negative decimal int64 string.")],
        ctx: Context = None,
    ) -> CallToolResult:
        try:
            payload = _attribute_definitions_payload(definitions)
        except (ValueError, TypeError):
            return _invalid_value_json()
        return await call_gateway(
            ctx, "PUT", f"{_catalog_path(campaign_id, catalog_kind)}/attributes",
            body={
                "expectedRevision": parse_revision(expected_revision, allow_zero=True),
                "definitions": payload,
            },
            write=True, expected="catalog_attribute_schema",
            read_tool_name="get_catalog_attribute_schema",
            recovery_instruction="Check get_catalog_attribute_schema before deciding whether to repeat the schema replacement.",
        )

    @server.tool(
        name="list_catalog_groups",
        description="List item or skill group summaries visible to campaign members. Requires catalog.read.",
        structured_output=False,
    )
    async def list_catalog_groups(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        catalog_kind: Annotated[CatalogKind, Field(description="Definition catalog: items or skills.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(
            ctx, "GET", f"{_catalog_path(campaign_id, catalog_kind)}/groups",
            expected="catalog_groups", read_tool_name="list_catalog_groups",
        )

    @server.tool(
        name="get_catalog_group_configuration",
        description="Read full group configuration, including conditions and explicit IDs (which may include hidden definitions). Campaign administrators only. Requires catalog.read.",
        structured_output=False,
    )
    async def get_catalog_group_configuration(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        catalog_kind: Annotated[CatalogKind, Field(description="Definition catalog: items or skills.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(
            ctx, "GET", f"{_catalog_path(campaign_id, catalog_kind)}/groups/configuration",
            expected="catalog_groups_configuration",
            read_tool_name="get_catalog_group_configuration",
        )

    @server.tool(
        name="replace_catalog_groups",
        description="Replace the complete item or skill group configuration using its contentRevision; zero is valid on first creation. Campaign administrators only; group trees and conditions are validated by Campaign Service. Requires catalog.update.",
        structured_output=False,
    )
    async def replace_catalog_groups(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        catalog_kind: Annotated[CatalogKind, Field(description="Definition catalog: items or skills.")],
        groups: Annotated[list[CatalogGroupInput], Field(description="Complete replacement groups array; may be empty.")],
        expected_revision: Annotated[ContentRevision, Field(description="Expected group configuration contentRevision; zero is valid.")],
        ctx: Context = None,
    ) -> CallToolResult:
        try:
            group_values = _groups_payload(groups)
        except (ValueError, TypeError) as exc:
            return _condition_error(exc)
        return await call_gateway(
            ctx, "PUT", f"{_catalog_path(campaign_id, catalog_kind)}/groups",
            body={
                "expectedRevision": parse_revision(expected_revision, allow_zero=True),
                "groups": group_values,
            },
            write=True, expected="catalog_groups_configuration",
            read_tool_name="get_catalog_group_configuration",
            recovery_instruction="Check get_catalog_group_configuration before deciding whether to repeat the group replacement.",
        )

    @server.tool(
        name="get_catalog_group_entries",
        description="Read visible definitions selected by a group's explicit membership and condition. Requires catalog.read.",
        structured_output=False,
    )
    async def get_catalog_group_entries(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        catalog_kind: Annotated[CatalogKind, Field(description="Definition catalog: items or skills.")],
        group_id: Annotated[MaterialUUID, Field(description="Non-zero group UUID.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(
            ctx, "GET",
            f"{_catalog_path(campaign_id, catalog_kind)}/groups/{group_id}/entries",
            expected="catalog_group_entries", read_tool_name="get_catalog_group_configuration",
        )

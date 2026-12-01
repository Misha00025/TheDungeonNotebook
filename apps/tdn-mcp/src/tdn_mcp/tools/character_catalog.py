import re
from decimal import Decimal, InvalidOperation
from typing import Annotated, Any

from mcp.server.mcpserver.context import Context
from mcp_types import CallToolResult
from pydantic import Field
import simplejson

from tdn_mcp.contracts import CampaignId, CatalogAttributeInput, MaterialUUID, Revision
from tdn_mcp.gateway import parse_revision
from tdn_mcp.results import error_result
from tdn_mcp.tools.common import call_gateway

_DECIMAL_PATTERN = re.compile(r"^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?$")


def _catalog_path(campaign_id: int, character_id: MaterialUUID, catalog: str) -> str:
    return f"/api/campaigns/{campaign_id}/characters/{character_id}/{catalog}"


def _attributes_payload(attributes: list[CatalogAttributeInput]) -> list[dict[str, Any]]:
    result = []
    for attribute in attributes:
        value = simplejson.loads(attribute.value_json, use_decimal=True, allow_nan=False)
        result.append(
            {
                "id": str(attribute.id),
                "attributeId": str(attribute.attribute_id),
                "value": value,
                "editLevel": attribute.edit_level,
            }
        )
    return result


def _quantity_value(value: str) -> Decimal:
    if not _DECIMAL_PATTERN.fullmatch(value):
        raise ValueError("quantity must be a finite decimal string.")
    try:
        quantity = Decimal(value)
    except InvalidOperation as exc:
        raise ValueError("quantity must be a finite decimal string.") from exc
    if not quantity.is_finite():
        raise ValueError("quantity must be a finite decimal string.")
    return quantity


def _invalid_attributes() -> CallToolResult:
    return error_result(
        "invalid_value_json",
        "Each attribute value_json must contain valid JSON with finite numbers.",
        None,
    )


def _add_recovery(catalog: str, request_id: MaterialUUID) -> str:
    tool = "get_character_item_addition" if catalog == "items" else "get_character_skill_addition"
    return f"Check the receipt with {tool} using request_id={request_id}; do not retry or use a new request_id."


def _register_catalog_tools(server: Any, catalog: str, has_quantity: bool) -> None:
    singular = "item" if has_quantity else "skill"
    plural = "items" if has_quantity else "skills"
    read_grant = "characters.read"
    update_grant = "characters.update"
    create_grants = "characters.create and characters.update" if has_quantity else "characters.create"

    @server.tool(
        name=f"list_character_{plural}",
        description=f"List attached character {plural} with definition and effective/local attributes. Requires {read_grant}.",
        structured_output=False,
    )
    async def list_entries(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        character_id: Annotated[MaterialUUID, Field(description="Non-zero character UUID.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(
            ctx,
            "GET",
            _catalog_path(campaign_id, character_id, catalog),
            expected="catalog_entries",
        )

    @server.tool(
        name=f"get_character_{singular}",
        description=f"Read one attached character {singular} by entry UUID. Requires {read_grant}.",
        structured_output=False,
    )
    async def get_entry(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        character_id: Annotated[MaterialUUID, Field(description="Non-zero character UUID.")],
        entry_id: Annotated[MaterialUUID, Field(description="Non-zero attached entry UUID.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(
            ctx,
            "GET",
            f"{_catalog_path(campaign_id, character_id, catalog)}/{entry_id}",
            expected="catalog_envelope",
        )

    async def perform_add(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        character_id: Annotated[MaterialUUID, Field(description="Non-zero character UUID.")],
        request_id: Annotated[MaterialUUID, Field(description="Explicit non-zero operation UUID used to look up the add receipt.")],
        catalog_entry_id: Annotated[MaterialUUID, Field(description="Existing non-zero visible catalog definition UUID.")],
        attributes: Annotated[list[CatalogAttributeInput], Field(description="Required attributes array; use an empty array when there are no explicit attributes.")],
        quantity: str | None,
        ctx: Context = None,
    ) -> CallToolResult:
        try:
            attribute_values = _attributes_payload(attributes)
        except (ValueError, TypeError):
            return _invalid_attributes()
        try:
            quantity_value = _quantity_value(quantity) if quantity is not None else None
        except ValueError:
            return error_result("invalid_quantity", "quantity must be a finite decimal string.", None)
        body: dict[str, Any] = {
            "requestId": str(request_id),
            "catalogEntryId": str(catalog_entry_id),
            "attributes": attribute_values,
        }
        if has_quantity and quantity_value is not None:
            body["quantity"] = quantity_value
        return await call_gateway(
            ctx,
            "POST",
            _catalog_path(campaign_id, character_id, catalog),
            body=body,
            write=True,
            request_id=str(request_id),
            expected="catalog_add",
            recovery_instruction=_add_recovery(catalog, request_id),
        )

    description = (
        f"Attach an existing visible catalog definition by catalog_entry_id using an explicit request_id and required attributes array. "
        f"Requires {create_grants}. Addition outcomes can be checked with the matching get_character_{singular}_addition receipt tool; "
        "do not retry an uncertain add."
    )
    if has_quantity:
        @server.tool(
            name="add_character_item",
            description=description,
            structured_output=False,
        )
        async def add_item(
            campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
            character_id: Annotated[MaterialUUID, Field(description="Non-zero character UUID.")],
            request_id: Annotated[MaterialUUID, Field(description="Explicit non-zero operation UUID used to look up the add receipt.")],
            catalog_entry_id: Annotated[MaterialUUID, Field(description="Existing non-zero visible catalog definition UUID.")],
            attributes: Annotated[list[CatalogAttributeInput], Field(description="Required attributes array; use an empty array when there are no explicit attributes.")],
            quantity: Annotated[str | None, Field(description="Optional finite decimal string quantity for an item; omit when not supplied.")] = None,
            ctx: Context = None,
        ) -> CallToolResult:
            return await perform_add(
                campaign_id, character_id, request_id, catalog_entry_id, attributes, quantity, ctx
            )
    else:
        @server.tool(
            name="add_character_skill",
            description=description,
            structured_output=False,
        )
        async def add_skill(
            campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
            character_id: Annotated[MaterialUUID, Field(description="Non-zero character UUID.")],
            request_id: Annotated[MaterialUUID, Field(description="Explicit non-zero operation UUID used to look up the add receipt.")],
            catalog_entry_id: Annotated[MaterialUUID, Field(description="Existing non-zero visible catalog definition UUID.")],
            attributes: Annotated[list[CatalogAttributeInput], Field(description="Required attributes array; use an empty array when there are no explicit attributes.")],
            ctx: Context = None,
        ) -> CallToolResult:
            return await perform_add(
                campaign_id, character_id, request_id, catalog_entry_id, attributes, None, ctx
            )

    @server.tool(
        name=f"get_character_{singular}_addition",
        description=f"Look up the receipt for an add using its original request_id. Requires {read_grant}.",
        structured_output=False,
    )
    async def get_addition(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        character_id: Annotated[MaterialUUID, Field(description="Non-zero character UUID.")],
        request_id: Annotated[MaterialUUID, Field(description="Original non-zero add request UUID.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(
            ctx,
            "GET",
            f"{_catalog_path(campaign_id, character_id, catalog)}/additions/{request_id}",
            expected="catalog_addition",
        )

    @server.tool(
        name=f"replace_character_{singular}_attributes",
        description=f"Replace the complete local attributes array using localContentRevision as expected_revision. The service rejects unsupported stackable-item local state. Requires {update_grant}.",
        structured_output=False,
    )
    async def replace_attributes(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        character_id: Annotated[MaterialUUID, Field(description="Non-zero character UUID.")],
        entry_id: Annotated[MaterialUUID, Field(description="Non-zero attached entry UUID.")],
        attributes: Annotated[list[CatalogAttributeInput], Field(description="Complete replacement attributes array.")],
        expected_revision: Annotated[Revision, Field(description="Expected localContentRevision as a positive decimal int64 string.")],
        ctx: Context = None,
    ) -> CallToolResult:
        try:
            attribute_values = _attributes_payload(attributes)
        except (ValueError, TypeError):
            return _invalid_attributes()
        return await call_gateway(
            ctx,
            "PUT",
            f"{_catalog_path(campaign_id, character_id, catalog)}/{entry_id}/attributes",
            body={"expectedRevision": parse_revision(expected_revision), "attributes": attribute_values},
            write=True,
            resource_id=str(entry_id),
            expected="catalog_envelope",
        )

    if has_quantity:
        @server.tool(
            name="set_character_item_quantity",
            description="Replace an item's decimal quantity using record metadataRevision as expected_revision. Pass quantity as a finite decimal string; service validation determines representability and item policy. Requires characters.update.",
            structured_output=False,
        )
        async def set_quantity(
            campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
            character_id: Annotated[MaterialUUID, Field(description="Non-zero character UUID.")],
            entry_id: Annotated[MaterialUUID, Field(description="Non-zero attached item entry UUID.")],
            quantity: Annotated[str, Field(description="Finite decimal quantity string; never a binary float.")],
            expected_revision: Annotated[Revision, Field(description="Expected record metadataRevision as a positive decimal int64 string.")],
            ctx: Context = None,
        ) -> CallToolResult:
            try:
                quantity_value = _quantity_value(quantity)
            except ValueError:
                return error_result("invalid_quantity", "quantity must be a finite decimal string.", None)
            return await call_gateway(
                ctx,
                "PUT",
                f"{_catalog_path(campaign_id, character_id, catalog)}/{entry_id}/quantity",
                body={"expectedRevision": parse_revision(expected_revision), "quantity": quantity_value},
                write=True,
                resource_id=str(entry_id),
                expected="catalog_envelope",
            )

    @server.tool(
        name=f"delete_character_{singular}",
        description=f"Delete the attached {singular} record using its metadataRevision. The definition and add receipt remain. Requires characters.delete.",
        structured_output=False,
    )
    async def delete_entry(
        campaign_id: Annotated[CampaignId, Field(description="Positive int32 campaign ID.")],
        character_id: Annotated[MaterialUUID, Field(description="Non-zero character UUID.")],
        entry_id: Annotated[MaterialUUID, Field(description="Non-zero attached entry UUID.")],
        expected_revision: Annotated[Revision, Field(description="Expected record metadataRevision as a positive decimal int64 string.")],
        ctx: Context = None,
    ) -> CallToolResult:
        return await call_gateway(
            ctx,
            "DELETE",
            f"{_catalog_path(campaign_id, character_id, catalog)}/{entry_id}",
            params={"expectedRevision": parse_revision(expected_revision)},
            write=True,
            resource_id=str(entry_id),
            expected="null",
        )


def register_character_catalog_tools(server: Any) -> None:
    _register_catalog_tools(server, "items", has_quantity=True)
    _register_catalog_tools(server, "skills", has_quantity=False)

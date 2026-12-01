import re
from typing import Annotated, Literal
from uuid import UUID

from pydantic import AfterValidator, BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

from tdn_mcp.gateway import parse_revision

_MAX_INT32 = 2147483647
_KIND_PATTERN = r"^(locations|organizations|lore)$"


def _validate_material_uuid(value: UUID) -> UUID:
    if value.int == 0:
        raise ValueError("UUID must be non-zero.")
    return value


def _validate_revision(value: str) -> str:
    parse_revision(value)
    return value


CampaignId = Annotated[int, Field(strict=True, ge=1, le=_MAX_INT32)]
WorldKind = Annotated[str, Field(pattern=_KIND_PATTERN)]
MaterialUUID = Annotated[UUID, AfterValidator(_validate_material_uuid)]
Revision = Annotated[str, Field(pattern=r"^[0-9]+$"), AfterValidator(_validate_revision)]
Importance = Literal["Background", "Secondary", "Key"]
VirtualResultType = Literal["Integer", "Number"]
AttributeEditLevel = Literal["Definition", "Character"]


class FieldReferenceInput(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="forbid")

    kind: Literal["Base", "Virtual"] = Field(description="Whether the binding targets a Base or Virtual field.")
    field_id: MaterialUUID = Field(description="Non-zero UUID of the referenced field.")


class VirtualFieldInput(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="forbid")

    id: MaterialUUID | None = Field(default=None, description="Optional existing non-zero virtual-field UUID.")
    key: str = Field(description="Stable virtual-field key.")
    title: str = Field(description="Display title.")
    description: str = Field(description="Description; an empty string is allowed.")
    result_type: VirtualResultType = Field(description="Numeric result type: Integer or Number.")
    formula_id: MaterialUUID = Field(description="Non-zero UUID of a published campaign formula.")
    bindings: dict[str, FieldReferenceInput] = Field(description="Formula parameter bindings by exact parameter name.")


class CatalogAttributeInput(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="forbid")

    id: MaterialUUID = Field(description="Non-zero UUID of this attribute occurrence.")
    attribute_id: MaterialUUID = Field(description="Non-zero UUID of the catalog attribute definition.")
    edit_level: AttributeEditLevel = Field(description="Whether the occurrence is Definition- or Character-level.")
    value_json: str = Field(description="JSON text encoding the native attribute value.")

# TDN MCP

This standalone local container exposes campaign discovery, world-material, character, and character-catalog tools through the official MCP Streamable HTTP transport. It is a single-user local service; it has no database, local content cache, current-campaign state, resources, prompts, batch jobs, or approval workflow. Tool availability is static. The Gateway enforces the configured PAT's grants on every API request.

The current service registers 76 tools across discovery, world materials, characters/sheets, character items/skills, campaign system definitions, views, formulas, and rules.

The first iteration contains nine discovery/world-material tools:

| Tool | Gateway operation | PAT grant |
|---|---|---|
| `list_campaigns` | `GET /api/campaigns` | Gateway account/campaign access |
| `list_world_materials` | `GET /api/campaigns/{campaignId}/world/{kind}?search=` | `world.read` |
| `get_world_material` | `GET /api/campaigns/{campaignId}/world/{kind}/{id}` | `world.read` |
| `create_world_material` | `POST /api/campaigns/{campaignId}/world/{kind}` | `world.create` |
| `replace_world_material_metadata` | `PUT /api/campaigns/{campaignId}/world/{kind}/{id}` | `world.update` |
| `patch_world_material_metadata` | Read card, then `PUT` metadata | `world.read` and `world.update` |
| `get_world_material_body` | `GET /api/campaigns/{campaignId}/world/{kind}/{id}/body` | `world.read` |
| `replace_world_material_body` | `PUT /api/campaigns/{campaignId}/world/{kind}/{id}/body` | `world.update` |
| `get_world_material_secrets` | `GET /api/campaigns/{campaignId}/world/{kind}/{id}/secrets` | `world.read` |
| `replace_world_material_secrets` | `PUT /api/campaigns/{campaignId}/world/{kind}/{id}/secrets` | `world.update` |
| `delete_world_material_secrets` | `DELETE /api/campaigns/{campaignId}/world/{kind}/{id}/secrets?expectedVersion=` | `world.delete` |
| `delete_world_material` | `DELETE /api/campaigns/{campaignId}/world/{kind}/{id}?expectedRevision=` | `world.delete` |

Supported `kind` values are `locations`, `organizations`, and `lore`. All world tools require an explicit positive int32 `campaign_id`. Create requires an explicit non-zero UUID `request_id`; the Gateway contract uses this UUID as the created resource ID and starts publication as false.

Metadata revisions are int64 values exposed to MCP clients as decimal strings. The write request converts these strings to JSON integers for the Gateway. Body `bodyVersion`/`expectedVersion` is a separate opaque lowercase SHA-256 string for the UTF-8 Markdown body; it must not be substituted for a metadata revision. Metadata and body are changed independently.

Secrets are private world-material Markdown and all three operations require campaign-administrator access in Campaign Service; the PAT grant only narrows access and does not grant administrator rights. A successful read returns both `body` and `bodyVersion`, either as strings or both `null` when no secrets file exists. Replacement accepts an empty `body`; `expected_version` is required and must be either the current lowercase SHA-256 version or explicit `null` to create a missing file. Deletion requires the current version. If a write outcome is unknown, check only with `get_world_material_secrets`; do not retry automatically.

## Characters and sheets

The second iteration adds 19 character tools. Every operation requires an explicit positive int32 `campaign_id`; character and field IDs are non-zero UUIDs.

| Tool | Gateway operation | PAT grant |
|---|---|---|
| `list_characters` | `GET /api/campaigns/{campaignId}/characters` | `characters.read` |
| `create_character` | `POST /api/campaigns/{campaignId}/characters` | `characters.create` |
| `get_character` | `GET /api/campaigns/{campaignId}/characters/{characterId}` | `characters.read` |
| `replace_character_metadata` | `PUT /api/campaigns/{campaignId}/characters/{characterId}` | `characters.update` |
| `patch_character_metadata` | Read metadata, compare revision, then `PUT` | `characters.read` and `characters.update` |
| `delete_character` | `DELETE /api/campaigns/{campaignId}/characters/{characterId}?expectedRevision=` | `characters.delete` |
| `get_character_sheet` | `GET /api/campaigns/{campaignId}/characters/{characterId}/sheet` | `characters.read` |
| `get_computed_character_sheet` | `GET /api/campaigns/{campaignId}/characters/{characterId}/computed-sheet` | `characters.read` |
| `replace_character_description` | `PUT /api/campaigns/{campaignId}/characters/{characterId}/description` | `characters.update` |
| `get_character_content` | `GET /api/campaigns/{campaignId}/characters/{characterId}/content` | `characters.read` |
| `replace_character_content` | `PUT /api/campaigns/{campaignId}/characters/{characterId}/content` | `characters.update` |
| `delete_character_content` | `DELETE /api/campaigns/{campaignId}/characters/{characterId}/content?expectedRevision=` | `characters.delete` |
| `set_character_base_value` | `PUT /api/campaigns/{campaignId}/characters/{characterId}/base-values/{fieldId}` | `characters.update` |
| `reset_character_base_value` | `DELETE /api/campaigns/{campaignId}/characters/{characterId}/base-values/{fieldId}?expectedRevision=` | `characters.delete` |
| `get_character_virtual_fields` | `GET /api/campaigns/{campaignId}/characters/{characterId}/custom-virtual-fields` | `characters.read` |
| `replace_character_virtual_fields` | `PUT /api/campaigns/{campaignId}/characters/{characterId}/custom-virtual-fields` | `characters.update` |
| `get_character_virtual_overrides` | `GET /api/campaigns/{campaignId}/characters/{characterId}/virtual-overrides` | `characters.read` |
| `set_character_virtual_override` | `PUT /api/campaigns/{campaignId}/characters/{characterId}/virtual-overrides/{virtualFieldId}` | `characters.update` |
| `reset_character_virtual_override` | `DELETE /api/campaigns/{campaignId}/characters/{characterId}/virtual-overrides/{virtualFieldId}?expectedRevision=` | `characters.delete` |

Character creation requires a non-zero `request_id`, which becomes the character UUID. `importance` is optional; omit it to use the campaign service's configured default. Available values are `Background`, `Secondary`, and `Key`. The service creates an empty character sheet and does not copy template defaults into stored values.

To create and populate a character, first use `create_character`, then `get_character_sheet` to read active field IDs, effective values, and the character `contentRevision`. Use `set_character_base_value` with a field ID from that sheet and its `contentRevision` as `expected_revision`; read the effective result with `get_character_sheet` or calculated virtual results with `get_computed_character_sheet`. Campaign template content, template virtual fields, and formulas can be managed with the definition tools below; these use campaign-level revisions, not the character's sheet revision.

`set_character_base_value` accepts JSON text to preserve native JSON type distinctions and int64 precision. For example, pass `value_json="9223372036854775807"` for an integer, `value_json="true"` for a boolean, or `value_json="\"Mira\""` for a JSON string. Do not wrap numeric JSON text in additional JSON quotes. JSON `null` and non-finite numbers are rejected; the service determines the field type and validates the value.

Character `metadataRevision` governs metadata replacement, patch, and deletion. Character sheet `contentRevision` governs the short description, the separate About-character Markdown page, base values, custom virtual fields, and overrides. `templateContentRevision` is a separate campaign-template revision; formula `contentRevision` values in a computed-sheet response identify the observed revisions of individual formulas. Revisions and `typeRevision` are exposed as decimal strings; Integer effective/base values and Integer computed virtual values are also strings, while Number values remain native doubles. These values must not be interchanged.

`patch_character_metadata` requires both read and update grants because it reads the current metadata before replacing it; `replace_character_metadata` requires only update and does not perform that read. A patch preserves omitted fields, rejects explicit nulls, checks the supplied revision, and does not retry conflicts. A read-only PAT does not gain access to write tools by their static visibility.

The About-character content tools perform full replacement without a preliminary read or automatic retry. `body` must contain non-whitespace Markdown; empty content is not interpreted as deletion. If a write outcome is unknown, check the page with `get_character_content` before deciding what to do; do not retry automatically.

## Character items and skills

The third iteration adds 13 tools for records already attached to a character. Every tool requires explicit positive int32 `campaign_id` and non-zero `character_id`. `catalog_entry_id` must identify an existing definition known to the caller; this MCP surface does not browse standalone catalogs or create catalog definitions.

| Tool | Gateway operation | PAT grant |
|---|---|---|
| `list_character_items` | `GET /api/campaigns/{campaignId}/characters/{characterId}/items` | `characters.read` |
| `get_character_item` | `GET /api/campaigns/{campaignId}/characters/{characterId}/items/{entryId}` | `characters.read` |
| `add_character_item` | `POST /api/campaigns/{campaignId}/characters/{characterId}/items` | `characters.create` and `characters.update` |
| `get_character_item_addition` | `GET /api/campaigns/{campaignId}/characters/{characterId}/items/additions/{requestId}` | `characters.read` |
| `replace_character_item_attributes` | `PUT /api/campaigns/{campaignId}/characters/{characterId}/items/{entryId}/attributes` | `characters.update` |
| `set_character_item_quantity` | `PUT /api/campaigns/{campaignId}/characters/{characterId}/items/{entryId}/quantity` | `characters.update` |
| `delete_character_item` | `DELETE /api/campaigns/{campaignId}/characters/{characterId}/items/{entryId}?expectedRevision=` | `characters.delete` |
| `list_character_skills` | `GET /api/campaigns/{campaignId}/characters/{characterId}/skills` | `characters.read` |
| `get_character_skill` | `GET /api/campaigns/{campaignId}/characters/{characterId}/skills/{entryId}` | `characters.read` |
| `add_character_skill` | `POST /api/campaigns/{campaignId}/characters/{characterId}/skills` | `characters.create` |
| `get_character_skill_addition` | `GET /api/campaigns/{campaignId}/characters/{characterId}/skills/additions/{requestId}` | `characters.read` |
| `replace_character_skill_attributes` | `PUT /api/campaigns/{campaignId}/characters/{characterId}/skills/{entryId}/attributes` | `characters.update` |
| `delete_character_skill` | `DELETE /api/campaigns/{campaignId}/characters/{characterId}/skills/{entryId}?expectedRevision=` | `characters.delete` |

Both add tools require explicit `request_id`, `catalog_entry_id`, and `attributes` (send `[]` when empty). Attribute entries use `id`, `attribute_id`, `edit_level` (`Definition` or `Character`), and `value_json`; each value is parsed and sent as native JSON. Returned effective and explicit attributes expose their native `value` as compact JSON text in `value_json`, preserving numeric precision without guessing a type from arbitrary attribute strings.

For item add, `quantity` is optional and supplied as a decimal string. Skill add has no quantity input. Item quantity writes also take a decimal string. Decimal quantities are encoded as native JSON decimal numbers, never binary floats or quoted strings; the Campaign Service decides representability and applies its existing validation. In item records and responses, quantity is exposed as a string; skill quantity remains `null`.

Record `metadataRevision` governs quantity updates and deletion. `localContentRevision` governs complete attribute replacement and must be positive; stackable item local revision zero is not accepted by that tool and remains subject to service validation. `definitionContentRevision` and `localContentRevision` are separate from the record metadata revision.

An item add may return `200` when the service applies the request to an existing stack, or `201` for a new record; skill add creates a record and returns `201`. If the result is unknown, check the matching `get_character_item_addition` or `get_character_skill_addition` with the original `request_id`. Do not retry with the same or a new ID until the receipt establishes the outcome. Deleting a record does not delete its definition, receipt, or Mongo content. No standalone catalog, private-definition creation (`POST .../create`), item effects, or skill effects are exposed.

## System templates, views, formulas, and rules

The fourth iteration adds 21 campaign system-definition tools. Every operation requires an explicit positive int32 `campaign_id`. A campaign has one canonical template: there is no template ID, creation, or deletion tool. No presentation configuration, catalog, or permission tools are included.

| Tool | Gateway operation | PAT grant |
|---|---|---|
| `get_template_metadata` | `GET /api/campaigns/{campaignId}/system/template` | `system.read` |
| `rename_template` | `PUT /api/campaigns/{campaignId}/system/template` | `system.update` |
| `get_template_content` | `GET /api/campaigns/{campaignId}/system/template/content` | `system.read` |
| `replace_template_content` | `PUT /api/campaigns/{campaignId}/system/template/content` | `system.update` |
| `get_template_virtual_fields` | `GET /api/campaigns/{campaignId}/system/template/virtual-fields` | `system.read` |
| `replace_template_virtual_fields` | `PUT /api/campaigns/{campaignId}/system/template/virtual-fields` | `system.update` |
| `list_views` | `GET /api/campaigns/{campaignId}/system/views` | `system.read` |
| `get_view` | `GET /api/campaigns/{campaignId}/system/views/{viewId}` | `system.read` |
| `create_view` | `POST /api/campaigns/{campaignId}/system/views` | `system.create` |
| `rename_view` | `PUT /api/campaigns/{campaignId}/system/views/{viewId}` | `system.update` |
| `delete_view` | `DELETE /api/campaigns/{campaignId}/system/views/{viewId}?expectedRevision=` | `system.delete` |
| `get_view_content` | `GET /api/campaigns/{campaignId}/system/views/{viewId}/content` | `system.read` |
| `replace_view_content` | `PUT /api/campaigns/{campaignId}/system/views/{viewId}/content` | `system.update` |
| `get_view_sources` | `GET /api/campaigns/{campaignId}/system/views/{viewId}/sources?characterId=` | `system.read` and `characters.read` |
| `list_formulas` | `GET /api/campaigns/{campaignId}/system/formulas` | `system.read` |
| `get_formula` | `GET /api/campaigns/{campaignId}/system/formulas/{formulaId}` | `system.read` |
| `create_formula` | `POST /api/campaigns/{campaignId}/system/formulas` | `system.create` |
| `rename_formula` | `PUT /api/campaigns/{campaignId}/system/formulas/{formulaId}` | `system.update` |
| `delete_formula` | `DELETE /api/campaigns/{campaignId}/system/formulas/{formulaId}?expectedRevision=` | `system.delete` |
| `get_formula_content` | `GET /api/campaigns/{campaignId}/system/formulas/{formulaId}/content` | `system.read` |
| `replace_formula_content` | `PUT /api/campaigns/{campaignId}/system/formulas/{formulaId}/content` | `system.update` |

Rules use the fixed `/api/campaigns/{campaignId}/system/materials/rules` resource and preserve the backend DTO's `kind: "rules"`:

| Tool | Gateway operation | PAT grant |
|---|---|---|
| `list_system_rules` | `GET .../rules?search=` | `system.read` |
| `get_system_rule` | `GET .../rules/{ruleId}` | `system.read` |
| `create_system_rule` | `POST .../rules` | `system.create` |
| `replace_system_rule_metadata` | `PUT .../rules/{ruleId}` | `system.update` |
| `patch_system_rule_metadata` | Read then `PUT` metadata | `system.read` and `system.update` |
| `get_system_rule_body` / `replace_system_rule_body` | `GET` / `PUT .../rules/{ruleId}/body` | `system.read` / `system.update` |
| `delete_system_rule` | `DELETE .../rules/{ruleId}?expectedRevision=` | `system.delete` |
| `get_system_rule_secrets` / `replace_system_rule_secrets` | `GET` / `PUT .../rules/{ruleId}/secrets` | `system.read` / `system.update` |
| `delete_system_rule_secrets` | `DELETE .../rules/{ruleId}/secrets?expectedVersion=` | `system.delete` |

Rule creation starts unpublished. Publish via metadata replacement with `is_published=true` and the current `metadataRevision`. Body versions are SHA-256 values independent from metadata revisions. Rule secrets additionally require campaign-administrator access in Campaign Service.

Revision values are decimal strings in MCP inputs and outputs. Metadata revisions and view/formula content revisions start at `1`; template content and virtual-field replacements share one `contentRevision`, where `0` is valid for an uninitialized template and the first successful replacement advances it. Full replacement tools send the supplied revision directly without a preliminary GET or automatic conflict retry.

`replace_template_content` sends `description` and the complete active `base_fields` array; the service preserves virtual fields. Each base field requires `key`, `title`, `description`, `value_type`, `value_json`, and `options`; `id` is optional for a new field. Choice options use `option_key` and `title`. Supported value types are `Integer`, `Number`, `String`, `Boolean`, `SingleChoice`, and `MultiChoice`. `value_json` is parsed as native JSON, retaining int64 precision (including integral decimal spellings); backend validation applies the type and option rules. Returned Integer defaults are decimal strings and Number defaults are native doubles; other field properties are preserved.

`replace_template_virtual_fields` replaces the complete template virtual-field set while preserving base fields and description. It uses the same shared template content revision. Formula and virtual-field bindings use the backend's `VirtualFieldInput` contract and returned IDs.

Views use the campaign service's current recursive `ViewNode` shape: ordered roots and children are typed `layout` or `widget` nodes with `node_key`, `title`, `params_json`, and required `children`. Widgets also require `sources` and `format`; each source has `kind` (`base` or `virtual`) and `field_id`. Params are opaque native JSON: supply them as JSON text in `params_json`; numeric precision is retained, and returned params use the same JSON-text representation. The service validates node keys and source IDs. This is the current layout/widget API, not a unified Layout model. These tools do not configure presentation defaults or render views.

`get_view_sources` requires an explicit `character_id` and both read grants. It returns the backend projection and observed `viewContentRevision`, character `contentRevision`, `templateContentRevision`, and formula revisions. Projected source values are returned as `value_json` containing exact native JSON text; null values and diagnostics are preserved, and no source type is guessed.

Formula creation requires explicit `request_id`, `name`, `expression`, and `parameters`; the request UUID becomes the formula ID. Formula content replacement requires the complete expression and parameter array. Backend parser, binding, and calculation rules remain authoritative.

`delete_view` and `delete_formula` pass backend dependency refusals through as errors. A view may be in use by presentation defaults; a formula may be referenced by template or custom virtual fields. Remove those references through their supported service operations before deletion. Unknown write outcomes are not retried; recovery for a known view or formula uses `get_view` or `get_formula`, respectively.

## Local development container

The local Compose workflow below is for development from the repository checkout. For portable image deployment without Python, uv, or source code on the target host, see [Portable MCP deployment](../../deploy/mcp/README.md).

Run commands from the repository root. Create a local PAT secret file without placing a real token in the repository:

```sh
mkdir -p apps/tdn-mcp/secrets
read -rsp "Local TDN PAT: " TDN_PAT_VALUE
printf '\n'
printf '%s' "$TDN_PAT_VALUE" > apps/tdn-mcp/secrets/tdn_pat
unset TDN_PAT_VALUE
chmod 600 apps/tdn-mcp/secrets/tdn_pat
cp apps/tdn-mcp/.env.example apps/tdn-mcp/.env
```

Edit `apps/tdn-mcp/.env` and set `TDN_GATEWAY_URL` to the Gateway's HTTPS URL reachable **from inside the container**. For a Gateway running on the host, use a host address that resolves and routes from Docker; `localhost` inside this container refers to the MCP container itself. The CA chain must be trusted by Python's TLS configuration. Do not disable certificate verification.

On Linux, set the Compose process UID/GID to the owner of the secret file so the non-root process can read the read-only file-backed secret:

```sh
export MCP_UID="$(id -u)"
export MCP_GID="$(id -g)"
```

Build and start only this service:

```sh
docker compose -f apps/tdn-mcp/compose.yaml build
docker compose -f apps/tdn-mcp/compose.yaml up
```

Connect any MCP Streamable HTTP client or MCP Inspector to:

```text
http://127.0.0.1:8000/mcp
```

The listener binds to `0.0.0.0` in the container, while Compose publishes it only on host loopback. SDK Host and Origin validation is enabled. Defaults allow localhost, IPv4 loopback, and IPv6 loopback hosts/origins with arbitrary ports; `MCP_ALLOWED_HOSTS` and `MCP_ALLOWED_ORIGINS` configure these lists as comma-separated values. This endpoint does not add a separate local authentication mechanism.

`TDN_PAT` and `TDN_PAT_FILE` are mutually exclusive; Compose supplies only the read-only secret file at `/run/secrets/tdn_pat`. `TDN_REQUEST_TIMEOUT_SECONDS` defaults to 30. `MCP_HOST` defaults to `0.0.0.0`, and `MCP_PORT` defaults to `8000`. The MCP server does not contact the Gateway during startup.

## Error handling and safe retries

Tool results provide `structuredContent` and an equivalent JSON text block. Gateway errors retain their HTTP status and safe application code/message. Gateway access errors such as invalid credentials, insufficient scope, hidden/not-found resources, conflicts, and service-unavailable responses are errors, never successful data.

There are no automatic retries. If a write reports `outcome: "unknown"`, do not immediately repeat it. For a known material UUID, use `get_world_material` if the PAT has read permission; secrets writes must be checked with `get_world_material_secrets`. For system rules, check metadata/create with `get_system_rule`, body writes with `get_system_rule_body`, and secrets writes with `get_system_rule_secrets`. For an item/skill add, use its matching receipt lookup with the original `request_id`; for template, view, or formula content writes, use the matching content read tool. Metadata writes can be checked with `get_template_metadata`, `get_view`, or `get_formula`. A `404` does not prove that the original write is safe to repeat. Create uses `request_id` as its resource identity. For a connection failure before a response, the result does not claim that a write did or did not happen.

## Local Python environment

The project targets Python 3.13 and uses the app-local `.venv` managed by uv. The lockfile is `uv.lock`; install the locked application and development dependencies locally with `uv sync --frozen`. No system Python packages are modified by this workflow.

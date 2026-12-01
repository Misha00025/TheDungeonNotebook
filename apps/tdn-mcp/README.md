# TDN MCP

This standalone local container exposes campaign discovery, world-material, and character tools through the official MCP Streamable HTTP transport. It is a single-user local service; it has no database, local content cache, current-campaign state, resources, prompts, batch jobs, or approval workflow. Tool availability is static. The Gateway enforces the configured PAT's grants on every API request.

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
| `delete_world_material` | `DELETE /api/campaigns/{campaignId}/world/{kind}/{id}?expectedRevision=` | `world.delete` |

Supported `kind` values are `locations`, `organizations`, and `lore`. All world tools require an explicit positive int32 `campaign_id`. Create requires an explicit non-zero UUID `request_id`; the Gateway contract uses this UUID as the created resource ID and starts publication as false.

Metadata revisions are int64 values exposed to MCP clients as decimal strings. The write request converts these strings to JSON integers for the Gateway. Body `bodyVersion`/`expectedVersion` is a separate opaque lowercase SHA-256 string for the UTF-8 Markdown body; it must not be substituted for a metadata revision. Metadata and body are changed independently.

## Characters and sheets

The second iteration adds 16 character tools. Every operation requires an explicit positive int32 `campaign_id`; character and field IDs are non-zero UUIDs.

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
| `set_character_base_value` | `PUT /api/campaigns/{campaignId}/characters/{characterId}/base-values/{fieldId}` | `characters.update` |
| `reset_character_base_value` | `DELETE /api/campaigns/{campaignId}/characters/{characterId}/base-values/{fieldId}?expectedRevision=` | `characters.delete` |
| `get_character_virtual_fields` | `GET /api/campaigns/{campaignId}/characters/{characterId}/custom-virtual-fields` | `characters.read` |
| `replace_character_virtual_fields` | `PUT /api/campaigns/{campaignId}/characters/{characterId}/custom-virtual-fields` | `characters.update` |
| `get_character_virtual_overrides` | `GET /api/campaigns/{campaignId}/characters/{characterId}/virtual-overrides` | `characters.read` |
| `set_character_virtual_override` | `PUT /api/campaigns/{campaignId}/characters/{characterId}/virtual-overrides/{virtualFieldId}` | `characters.update` |
| `reset_character_virtual_override` | `DELETE /api/campaigns/{campaignId}/characters/{characterId}/virtual-overrides/{virtualFieldId}?expectedRevision=` | `characters.delete` |

Character creation requires a non-zero `request_id`, which becomes the character UUID. `importance` is optional; omit it to use the campaign service's configured default. Available values are `Background`, `Secondary`, and `Key`. The service creates an empty character sheet and does not copy template defaults into stored values.

To create and populate a character, first use `create_character`, then `get_character_sheet` to read active field IDs, effective values, and the character `contentRevision`. Use `set_character_base_value` with a field ID from that sheet and its `contentRevision` as `expected_revision`; read the effective result with `get_character_sheet` or calculated virtual results with `get_computed_character_sheet`. The campaign template, base-field definitions, and formulas themselves are not editable through this iteration's tools; manage them through the existing TDN interface until later MCP iterations add those operations.

`set_character_base_value` accepts JSON text to preserve native JSON type distinctions and int64 precision. For example, pass `value_json="9223372036854775807"` for an integer, `value_json="true"` for a boolean, or `value_json="\"Mira\""` for a JSON string. Do not wrap numeric JSON text in additional JSON quotes. JSON `null` and non-finite numbers are rejected; the service determines the field type and validates the value.

Character `metadataRevision` governs metadata replacement, patch, and deletion. Character sheet `contentRevision` governs description, base values, custom virtual fields, and overrides. `templateContentRevision` is a separate campaign-template revision; formula `contentRevision` values in a computed-sheet response identify the observed revisions of individual formulas. Revisions and `typeRevision` are exposed as decimal strings; Integer effective/base values and Integer computed virtual values are also strings, while Number values remain native doubles. These values must not be interchanged.

`patch_character_metadata` requires both read and update grants because it reads the current metadata before replacing it; `replace_character_metadata` requires only update and does not perform that read. A patch preserves omitted fields, rejects explicit nulls, checks the supplied revision, and does not retry conflicts. A read-only PAT does not gain access to write tools by their static visibility.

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

There are no automatic retries. If a write reports `outcome: "unknown"`, do not immediately repeat it. For a known material UUID, use `get_world_material` if the PAT has read permission; a `404` does not prove that the original write is safe to repeat. Create uses `request_id` as its resource identity. For a connection failure before a response, the result does not claim that a write did or did not happen.

## Local Python environment

The project targets Python 3.13 and uses the app-local `.venv` managed by uv. The lockfile is `uv.lock`; install the locked application and development dependencies locally with `uv sync --frozen`. No system Python packages are modified by this workflow.

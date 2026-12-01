# TDN MCP

This standalone local container exposes campaign discovery and world-material tools through the official MCP Streamable HTTP transport. It is a single-user local service; it has no database, local content cache, current-campaign state, resources, prompts, batch jobs, or approval workflow. Tool availability is static. The Gateway enforces the configured PAT's grants on every API request.

The current iteration contains nine tools:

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

## Local container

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

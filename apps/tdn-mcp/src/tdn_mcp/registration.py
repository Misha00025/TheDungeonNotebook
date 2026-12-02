from contextlib import asynccontextmanager
from typing import Any

from mcp.server import MCPServer
from mcp.server.transport_security import TransportSecuritySettings

from tdn_mcp.config import Settings
from tdn_mcp.gateway import GatewayClient
from tdn_mcp.tools.character_catalog import register_character_catalog_tools
from tdn_mcp.tools.characters import register_character_tools
from tdn_mcp.tools.definitions import register_definition_tools
from tdn_mcp.tools.discovery import register_discovery_tools
from tdn_mcp.tools.world import register_world_tools
from tdn_mcp.tools.rules import register_rule_tools
from tdn_mcp.tools.standalone_catalog import register_standalone_catalog_tools


def create_server(settings: Settings) -> MCPServer[Any]:
    @asynccontextmanager
    async def lifespan(_: MCPServer[Any]):
        gateway = GatewayClient(settings)
        try:
            yield {"gateway": gateway}
        finally:
            await gateway.close()

    server = MCPServer(
        name="tdn-mcp",
        title="The Dungeon Notebook MCP",
        description="Local MCP access to campaigns and campaign world materials through API Gateway.",
        version="0.1.0",
        lifespan=lifespan,
        log_level="WARNING",
    )
    register_discovery_tools(server)
    register_world_tools(server)
    register_character_tools(server)
    register_character_catalog_tools(server)
    register_definition_tools(server)
    register_rule_tools(server)
    register_standalone_catalog_tools(server)
    return server


def create_app(settings: Settings):
    security = TransportSecuritySettings(
        enable_dns_rebinding_protection=True,
        allowed_hosts=list(settings.allowed_hosts),
        allowed_origins=list(settings.allowed_origins),
    )
    return create_server(settings).streamable_http_app(
        streamable_http_path="/mcp",
        json_response=True,
        stateless_http=True,
        transport_security=security,
        host=settings.mcp_host,
    )

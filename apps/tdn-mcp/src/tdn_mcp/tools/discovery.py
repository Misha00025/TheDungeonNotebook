from typing import Any

from mcp.server.mcpserver.context import Context
from mcp_types import CallToolResult

from tdn_mcp.tools.world import _call


def register_discovery_tools(server: Any) -> None:
    @server.tool(
        name="list_campaigns",
        description="Discover campaigns available to the configured PAT. Gateway applies account and campaign access rules.",
        structured_output=False,
    )
    async def list_campaigns(ctx: Context = None) -> CallToolResult:
        return await _call(ctx, "GET", "/api/campaigns", expected="array")

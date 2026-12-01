import json
from typing import Any

from mcp_types import CallToolResult, TextContent


def success_result(status: int, data: Any) -> CallToolResult:
    envelope = {"ok": True, "httpStatus": status, "data": data}
    return CallToolResult(
        content=[TextContent(type="text", text=json.dumps(envelope, ensure_ascii=False, separators=(",", ":")))],
        structured_content=envelope,
        is_error=False,
    )


def error_result(
    code: str,
    message: str,
    status: int | None,
    resource_id: str | None = None,
    request_id: str | None = None,
    outcome_unknown: bool = False,
    read_tool_name: str = "get_world_material",
    recovery_instruction: str | None = None,
) -> CallToolResult:
    error: dict[str, Any] = {"code": code, "message": message}
    if status is not None:
        error["httpStatus"] = status
    if resource_id:
        error["resourceId"] = resource_id
    if request_id:
        error["requestId"] = request_id
    if outcome_unknown:
        error["outcome"] = "unknown"
        identity = resource_id or request_id
        if recovery_instruction:
            error["message"] = f"{message} {recovery_instruction}"
        elif identity:
            error["message"] = (
                f"{message} Check known resource UUID {identity} with {read_tool_name} if read access is available; "
                "a 404 does not prove that retrying is safe."
            )
        else:
            error["message"] = f"{message} Do not retry until the outcome has been independently established."
    envelope = {"ok": False, "error": error}
    return CallToolResult(
        content=[TextContent(type="text", text=json.dumps(envelope, ensure_ascii=False, separators=(",", ":")))],
        structured_content=envelope,
        is_error=True,
    )

import json
import re
from typing import Any

import httpx

from tdn_mcp.config import Settings

_INT64_MAX = 9223372036854775807
_REVISION = re.compile(r"^[0-9]+$")


class GatewayError(Exception):
    def __init__(
        self,
        code: str,
        message: str,
        status: int | None = None,
        resource_id: str | None = None,
        request_id: str | None = None,
        outcome_unknown: bool = False,
    ):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status
        self.resource_id = resource_id
        self.request_id = request_id
        self.outcome_unknown = outcome_unknown


def parse_revision(value: str) -> int:
    if not isinstance(value, str) or not _REVISION.fullmatch(value):
        raise ValueError("Revision must be a decimal string.")
    parsed = int(value)
    if not 1 <= parsed <= _INT64_MAX:
        raise ValueError("Revision is outside the int64 range.")
    return parsed


def normalize_revisions(value: Any) -> Any:
    if isinstance(value, list):
        return [normalize_revisions(item) for item in value]
    if isinstance(value, dict):
        normalized = {key: normalize_revisions(item) for key, item in value.items()}
        for key in ("metadataRevision",):
            if key in normalized:
                revision = normalized[key]
                if type(revision) is not int or not 1 <= revision <= _INT64_MAX:
                    raise ValueError("Gateway returned an invalid int64 revision.")
                normalized[key] = str(revision)
        return normalized
    return value


def _safe_problem(payload: Any, secret: str) -> tuple[str, str, str | None, str | None]:
    if not isinstance(payload, dict):
        return "gateway_error", "Gateway returned an unsuccessful response.", None, None
    detail = payload.get("detail")
    problem = detail if isinstance(detail, dict) else payload
    if isinstance(problem, dict) and isinstance(problem.get("error"), dict):
        problem = problem["error"]
    code = problem.get("code") or problem.get("error") if isinstance(problem, dict) else None
    message = problem.get("message") or problem.get("title") if isinstance(problem, dict) else None
    resource_id = problem.get("resourceId") if isinstance(problem, dict) else None
    request_id = problem.get("requestId") if isinstance(problem, dict) else None
    if not isinstance(code, str) or secret in code or not re.fullmatch(r"[A-Za-z0-9_.-]{1,100}", code):
        code = "gateway_error"
    if not isinstance(message, str) or secret in message or not message.strip() or len(message) > 500:
        message = "Gateway returned an unsuccessful response."
    if not isinstance(resource_id, str) or secret in resource_id:
        resource_id = None
    if not isinstance(request_id, str) or secret in request_id:
        request_id = None
    return code, message, resource_id, request_id


class GatewayClient:
    def __init__(self, settings: Settings):
        self._settings = settings
        self._client = httpx.AsyncClient(
            timeout=httpx.Timeout(settings.request_timeout_seconds),
            follow_redirects=False,
            headers={"Authorization": f"Bearer {settings.pat}", "Accept": "application/json"},
            transport=httpx.AsyncHTTPTransport(verify=True, retries=0),
        )

    async def close(self) -> None:
        await self._client.aclose()

    async def request(
        self,
        method: str,
        path: str,
        *,
        params: dict[str, Any] | None = None,
        json_body: dict[str, Any] | None = None,
        write: bool = False,
        request_id: str | None = None,
    ) -> tuple[int, Any]:
        try:
            response = await self._client.request(
                method,
                f"{self._settings.gateway_url}{path}",
                params=params,
                json=json_body,
            )
        except httpx.ConnectError:
            raise GatewayError("gateway_connection_failed", "Could not connect to Gateway.", request_id=request_id) from None
        except httpx.ConnectTimeout:
            raise GatewayError("gateway_connection_timeout", "The connection to Gateway timed out.", request_id=request_id) from None
        except httpx.PoolTimeout:
            raise GatewayError("gateway_connection_unavailable", "No Gateway connection became available.", request_id=request_id) from None
        except (httpx.TimeoutException, httpx.ReadError, httpx.RemoteProtocolError):
            raise GatewayError(
                "gateway_response_unavailable",
                "Gateway response was not received.",
                request_id=request_id,
                outcome_unknown=write,
            ) from None
        except httpx.WriteError:
            raise GatewayError(
                "gateway_response_unavailable",
                "The Gateway request connection failed while sending data.",
                request_id=request_id,
                outcome_unknown=write,
            ) from None
        except httpx.HTTPError:
            raise GatewayError("gateway_request_failed", "The Gateway request failed.", request_id=request_id) from None

        if not 200 <= response.status_code < 300:
            try:
                payload = response.json()
            except (json.JSONDecodeError, ValueError):
                payload = None
            code, message, resource_id, response_request_id = _safe_problem(payload, self._settings.pat)
            is_unknown = code.endswith("_outcome_unknown")
            raise GatewayError(
                code,
                message,
                response.status_code,
                resource_id,
                response_request_id or request_id,
                is_unknown,
            )

        if response.status_code == 204:
            return response.status_code, None
        try:
            payload = response.json()
            return response.status_code, normalize_revisions(payload)
        except (json.JSONDecodeError, ValueError, UnicodeDecodeError):
            raise GatewayError(
                "invalid_gateway_response",
                "Gateway returned an invalid response.",
                response.status_code,
                request_id=request_id,
                outcome_unknown=write,
            ) from None

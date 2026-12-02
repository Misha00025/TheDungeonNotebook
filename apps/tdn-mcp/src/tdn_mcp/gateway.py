import math
import re
from decimal import Decimal
from typing import Any

import httpx
import simplejson as json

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


def parse_revision(value: str, *, allow_zero: bool = False) -> int:
    if not isinstance(value, str) or not _REVISION.fullmatch(value):
        raise ValueError("Revision must be a decimal string.")
    parsed = int(value)
    if not (0 if allow_zero else 1) <= parsed <= _INT64_MAX:
        raise ValueError("Revision is outside the int64 range.")
    return parsed


def _revision_string(value: Any, minimum: int) -> str:
    if isinstance(value, str):
        if not re.fullmatch(r"[0-9]+", value):
            raise ValueError("Gateway returned an invalid revision.")
        parsed = int(value)
        if not minimum <= parsed <= _INT64_MAX:
            raise ValueError("Gateway returned an invalid revision.")
        return value
    if isinstance(value, Decimal):
        if not value.is_finite() or value != value.to_integral_value():
            raise ValueError("Gateway returned an invalid revision.")
        value = int(value)
    if type(value) is not int or not minimum <= value <= _INT64_MAX:
        raise ValueError("Gateway returned an invalid revision.")
    return str(value)


def _normalize_node_revisions(node: dict[str, Any]) -> dict[str, Any]:
    result = dict(node)
    for key in ("metadataRevision",):
        if key in result:
            result[key] = _revision_string(result[key], 1)
    if "contentRevision" in result:
        template_empty_revision = (
            result["contentRevision"] == 0
            and isinstance(result.get("virtualFields"), list)
            and "resourceId" not in result
            or isinstance(result.get("data"), dict)
            and isinstance(result["data"].get("baseFields"), list)
        )
        catalog_empty_revision = (
            isinstance(result.get("data"), dict)
            and isinstance(result["data"].get("definitions"), list)
            or isinstance(result.get("data"), dict)
            and isinstance(result["data"].get("groups"), list)
            or isinstance(result.get("groups"), list)
        )
        result["contentRevision"] = _revision_string(
            result["contentRevision"],
            0 if template_empty_revision or catalog_empty_revision else 1,
        )
    if "templateContentRevision" in result:
        result["templateContentRevision"] = _revision_string(result["templateContentRevision"], 0)
    if "viewContentRevision" in result:
        result["viewContentRevision"] = _revision_string(result["viewContentRevision"], 1)
    return result


def _integer_value(value: Any) -> str:
    if isinstance(value, Decimal):
        if not value.is_finite() or value != value.to_integral_value():
            raise ValueError("Gateway returned an invalid Integer value.")
        value = int(value)
    if type(value) is not int or not -(2**63) <= value <= _INT64_MAX:
        raise ValueError("Gateway returned an invalid Integer value.")
    return str(value)


def _number_value(value: Any) -> float:
    if type(value) not in (int, float, Decimal):
        raise ValueError("Gateway returned an invalid Number value.")
    result = float(value)
    if not math.isfinite(result):
        raise ValueError("Gateway returned an invalid Number value.")
    return result


def _normalize_base_field(field: Any) -> Any:
    if not isinstance(field, dict):
        return field
    result = dict(field)
    if "typeRevision" in result:
        result["typeRevision"] = _revision_string(result["typeRevision"], 1)
    for key in ("value", "effectiveValue"):
        if key in result:
            if result.get("valueType") == "Integer":
                result[key] = _integer_value(result[key])
            elif result.get("valueType") == "Number":
                result[key] = _number_value(result[key])
    return result


def _normalize_view_nodes(nodes: Any) -> Any:
    if not isinstance(nodes, list):
        return nodes
    normalized = []
    for node in nodes:
        if not isinstance(node, dict):
            normalized.append(node)
            continue
        item = dict(node)
        if "params" in item:
            item["params_json"] = json.dumps(
                item.pop("params"),
                use_decimal=True,
                allow_nan=False,
                separators=(",", ":"),
            )
        if "children" in item:
            item["children"] = _normalize_view_nodes(item["children"])
        normalized.append(item)
    return normalized


def _normalize_view_source_projections(widgets: Any) -> Any:
    if not isinstance(widgets, list):
        return widgets
    normalized_widgets = []
    for widget in widgets:
        if not isinstance(widget, dict) or not isinstance(widget.get("sources"), list):
            normalized_widgets.append(widget)
            continue
        normalized_widget = dict(widget)
        normalized_sources = []
        for source in widget["sources"]:
            if not isinstance(source, dict) or "value" not in source:
                normalized_sources.append(source)
                continue
            normalized_source = dict(source)
            normalized_source["value_json"] = json.dumps(
                normalized_source.pop("value"),
                use_decimal=True,
                allow_nan=False,
                separators=(",", ":"),
            )
            normalized_sources.append(normalized_source)
        normalized_widget["sources"] = normalized_sources
        normalized_widgets.append(normalized_widget)
    return normalized_widgets


def _normalize_virtual_result(field: Any) -> Any:
    if not isinstance(field, dict) or field.get("value") is None:
        return field
    result = dict(field)
    if result.get("resultType") == "Integer":
        result["value"] = _integer_value(result["value"])
    elif result.get("resultType") == "Number":
        result["value"] = _number_value(result["value"])
    return result


def _normalize_catalog_attributes(attributes: Any) -> Any:
    if not isinstance(attributes, list):
        return attributes
    normalized = []
    for attribute in attributes:
        if not isinstance(attribute, dict) or "value" not in attribute:
            normalized.append(attribute)
            continue
        item = dict(attribute)
        item["value_json"] = json.dumps(
            item.pop("value"),
            use_decimal=True,
            allow_nan=False,
            separators=(",", ":"),
        )
        normalized.append(item)
    return normalized


def _normalize_catalog_envelope(envelope: Any) -> Any:
    if not isinstance(envelope, dict) or not all(
        isinstance(envelope.get(key), dict) for key in ("record", "definition")
    ):
        return envelope
    result = dict(envelope)
    record = _normalize_node_revisions(result["record"])
    if "quantity" in record and record["quantity"] is not None:
        quantity = record["quantity"]
        if not isinstance(quantity, Decimal):
            quantity = Decimal(str(quantity))
        if not quantity.is_finite():
            raise ValueError("Gateway returned an invalid catalog quantity.")
        record["quantity"] = str(quantity)
    result["record"] = record
    result["definition"] = _normalize_node_revisions(result["definition"])
    for key in ("definitionContentRevision", "localContentRevision"):
        if key in result:
            result[key] = _revision_string(result[key], 0)
    for key in ("effectiveAttributes", "explicitAttributes"):
        if key in result:
            result[key] = _normalize_catalog_attributes(result[key])
    return result


def _normalize_catalog_condition(condition: Any) -> Any:
    if not isinstance(condition, dict):
        return condition
    result = dict(condition)
    if "value" in result:
        result["value_json"] = json.dumps(
            result.pop("value"),
            use_decimal=True,
            allow_nan=False,
            separators=(",", ":"),
        )
    if isinstance(result.get("children"), list):
        result["children"] = [
            _normalize_catalog_condition(child) for child in result["children"]
        ]
    return result


def _normalize_catalog_group(group: Any) -> Any:
    if not isinstance(group, dict):
        return group
    result = dict(group)
    if "condition" in result:
        result["condition"] = _normalize_catalog_condition(result["condition"])
    return result


def normalize_revisions(value: Any) -> Any:
    if isinstance(value, list):
        if all(isinstance(item, dict) and "record" in item and "definition" in item for item in value):
            return [_normalize_catalog_envelope(item) for item in value]
        return [_normalize_node_revisions(item) if isinstance(item, dict) else item for item in value]
    if not isinstance(value, dict):
        return value
    result = _normalize_node_revisions(value)
    if isinstance(result.get("entry"), dict):
        result["entry"] = _normalize_catalog_envelope(result["entry"])
    elif "record" in result and "definition" in result:
        result = _normalize_catalog_envelope(result)
    if isinstance(result.get("material"), dict):
        result["material"] = _normalize_node_revisions(result["material"])
    if isinstance(result.get("entry"), dict):
        result["entry"] = _normalize_node_revisions(result["entry"])
    if isinstance(result.get("content"), dict):
        content = _normalize_node_revisions(result["content"])
        if isinstance(content.get("data"), dict) and isinstance(content["data"].get("attributes"), list):
            content["data"] = dict(content["data"])
            content["data"]["attributes"] = _normalize_catalog_attributes(content["data"]["attributes"])
        result["content"] = content
    if (
        isinstance(result.get("data"), dict)
        and isinstance(result["data"].get("attributes"), list)
        and "resourceId" in result
    ):
        result["data"] = dict(result["data"])
        result["data"]["attributes"] = _normalize_catalog_attributes(result["data"]["attributes"])
    if isinstance(result.get("data"), dict) and isinstance(result["data"].get("groups"), list):
        result["data"] = dict(result["data"])
        result["data"]["groups"] = [
            _normalize_catalog_group(group) for group in result["data"]["groups"]
        ]
    if isinstance(result.get("configurationRevision"), (str, int, Decimal)):
        result["configurationRevision"] = _revision_string(result["configurationRevision"], 0)
    if isinstance(result.get("baseFields"), list):
        result["baseFields"] = [_normalize_base_field(field) for field in result["baseFields"]]
    data = result.get("data")
    if isinstance(data, dict):
        data = dict(data)
        if isinstance(data.get("baseFields"), list):
            data["baseFields"] = [_normalize_base_field(field) for field in data["baseFields"]]
        if isinstance(data.get("roots"), list):
            data["roots"] = _normalize_view_nodes(data["roots"])
        result["data"] = data
    if isinstance(result.get("virtualFields"), list) and "formulaContentRevisions" in result:
        result["virtualFields"] = [_normalize_virtual_result(field) for field in result["virtualFields"]]
    formula_revisions = result.get("formulaContentRevisions")
    if isinstance(formula_revisions, list):
        result["formulaContentRevisions"] = [
            {**revision, "contentRevision": _revision_string(revision["contentRevision"], 1)}
            if isinstance(revision, dict) and "contentRevision" in revision
            else revision
            for revision in formula_revisions
        ]
    if isinstance(result.get("widgets"), list) and "viewContentRevision" in result:
        result["widgets"] = _normalize_view_source_projections(result["widgets"])
    return result


def _reject_json_constant(_: str) -> Any:
    raise ValueError("Invalid JSON numeric constant.")


def decode_json_value(value: str, *, allow_null: bool = False) -> Any:
    parsed = json.loads(value, parse_float=Decimal, parse_constant=_reject_json_constant)

    def convert(item: Any) -> Any:
        if isinstance(item, Decimal):
            if not item.is_finite():
                raise ValueError("JSON numbers must be finite.")
            if item.is_zero():
                return 0
            if item.adjusted() > 308:
                raise ValueError("JSON numbers must be finite doubles.")
            if item == item.to_integral_value():
                return int(item)
            number = float(item)
            if not math.isfinite(number):
                raise ValueError("JSON numbers must be finite.")
            return number
        if isinstance(item, list):
            return [convert(element) for element in item]
        if isinstance(item, dict):
            return {key: convert(element) for key, element in item.items()}
        return item

    if parsed is None and not allow_null:
        raise ValueError("JSON null is not a character field value.")
    return convert(parsed)


def decode_native_json(value: str) -> Any:
    return json.loads(value, use_decimal=True, allow_nan=False)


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
            content = None
            headers = None
            if json_body is not None:
                content = json.dumps(json_body, use_decimal=True, allow_nan=False).encode("utf-8")
                headers = {"Content-Type": "application/json"}
            response = await self._client.request(
                method,
                f"{self._settings.gateway_url}{path}",
                params=params,
                content=content,
                headers=headers,
            )
        except (TypeError, ValueError, OverflowError):
            raise GatewayError("invalid_request", "The request body could not be encoded as JSON.", request_id=request_id) from None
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
                payload = json.loads(response.content, use_decimal=True, allow_nan=False)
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
            payload = json.loads(
                response.content,
                use_decimal=True,
                allow_nan=False,
            )
            return response.status_code, normalize_revisions(payload)
        except (json.JSONDecodeError, ValueError, UnicodeDecodeError):
            raise GatewayError(
                "invalid_gateway_response",
                "Gateway returned an invalid response.",
                response.status_code,
                request_id=request_id,
                outcome_unknown=write,
            ) from None

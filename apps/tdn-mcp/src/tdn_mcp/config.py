import os
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlsplit


class ConfigurationError(ValueError):
    pass


@dataclass(frozen=True)
class Settings:
    gateway_url: str
    pat: str
    request_timeout_seconds: float
    mcp_host: str
    mcp_port: int
    allowed_hosts: tuple[str, ...]
    allowed_origins: tuple[str, ...]


def _csv(value: str, default: tuple[str, ...]) -> tuple[str, ...]:
    result = tuple(part.strip() for part in value.split(",") if part.strip())
    return result or default


def load_settings(environ: dict[str, str] | None = None) -> Settings:
    values = os.environ if environ is None else environ
    gateway_url = values.get("TDN_GATEWAY_URL", "").strip()
    try:
        parsed_url = urlsplit(gateway_url)
        hostname = parsed_url.hostname
        parsed_url.port
    except ValueError as exc:
        raise ConfigurationError("TDN_GATEWAY_URL is invalid.") from exc
    if (
        parsed_url.scheme.lower() != "https"
        or not hostname
        or parsed_url.username is not None
        or parsed_url.password is not None
        or "?" in gateway_url
        or "#" in gateway_url
    ):
        raise ConfigurationError("TDN_GATEWAY_URL must be an HTTPS URL without credentials, query, or fragment.")

    pat = values.get("TDN_PAT")
    pat_file = values.get("TDN_PAT_FILE")
    if bool(pat) == bool(pat_file):
        raise ConfigurationError("Set exactly one of TDN_PAT or TDN_PAT_FILE.")
    if pat_file:
        try:
            pat = Path(pat_file).read_text(encoding="utf-8").rstrip("\r\n")
        except OSError as exc:
            raise ConfigurationError("TDN_PAT_FILE could not be read.") from exc
    if not pat or pat.strip() != pat or "\n" in pat or "\r" in pat:
        raise ConfigurationError("The configured PAT must be a non-empty single-line value.")

    try:
        timeout = float(values.get("TDN_REQUEST_TIMEOUT_SECONDS", "30"))
    except ValueError as exc:
        raise ConfigurationError("TDN_REQUEST_TIMEOUT_SECONDS must be a positive number.") from exc
    if not 0 < timeout < float("inf"):
        raise ConfigurationError("TDN_REQUEST_TIMEOUT_SECONDS must be a positive finite number.")

    try:
        port = int(values.get("MCP_PORT", "8000"))
    except ValueError as exc:
        raise ConfigurationError("MCP_PORT must be an integer from 1 to 65535.") from exc
    if not 1 <= port <= 65535:
        raise ConfigurationError("MCP_PORT must be an integer from 1 to 65535.")
    mcp_host = values.get("MCP_HOST", "0.0.0.0").strip()
    if not mcp_host:
        raise ConfigurationError("MCP_HOST must be non-empty.")

    return Settings(
        gateway_url=gateway_url.rstrip("/"),
        pat=pat,
        request_timeout_seconds=timeout,
        mcp_host=mcp_host,
        mcp_port=port,
        allowed_hosts=_csv(
            values.get("MCP_ALLOWED_HOSTS", "localhost:*,127.0.0.1:*,[::1]:*"),
            ("localhost:*", "127.0.0.1:*", "[::1]:*"),
        ),
        allowed_origins=_csv(
            values.get("MCP_ALLOWED_ORIGINS", "http://localhost:*,http://127.0.0.1:*,http://[::1]:*"),
            ("http://localhost:*", "http://127.0.0.1:*", "http://[::1]:*"),
        ),
    )

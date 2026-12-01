import logging

import uvicorn

from tdn_mcp.config import ConfigurationError, load_settings
from tdn_mcp.registration import create_app


def main() -> None:
    logging.basicConfig(level=logging.WARNING)
    try:
        settings = load_settings()
    except ConfigurationError as exc:
        raise SystemExit(str(exc)) from None
    uvicorn.run(create_app(settings), host=settings.mcp_host, port=settings.mcp_port, log_level="warning")


if __name__ == "__main__":
    main()

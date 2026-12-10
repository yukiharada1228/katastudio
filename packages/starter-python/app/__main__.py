"""`uv run python -m app`: serve the compute service on 127.0.0.1 (local only; see app/settings.py)."""

from __future__ import annotations

import uvicorn

from app.settings import Settings


def main() -> None:
    settings = Settings.from_env()
    uvicorn.run("app.main:app", host=settings.host, port=settings.port, log_level="info", server_header=False)


if __name__ == "__main__":
    main()

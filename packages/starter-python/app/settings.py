"""Settings of the compute service, read from the environment once at startup.

The service is compute only (ADR-009, DB-12): it has no database, so there is deliberately no setting for a
database URL, DSN, driver, host or credential. `tests/test_db_free.py` fails if one is added.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, fields
from typing import Mapping

ENV_PREFIX = "KATA_COMPUTE_"

# Defaults. The TypeScript side (E11-02, E11-03) owns retries, jobs and persistence. Limits that are part of the
# contract (e.g. the maximum number of values) live in app/models.py so that they appear in openapi.json.
DEFAULT_MAX_BODY_BYTES = 1_048_576  # 1 MiB
DEFAULT_HOST = "127.0.0.1"  # local only: the service is called by the app's own TypeScript server
DEFAULT_PORT = 8001


@dataclass(frozen=True)
class Settings:
    max_body_bytes: int = DEFAULT_MAX_BODY_BYTES
    host: str = DEFAULT_HOST
    port: int = DEFAULT_PORT

    @staticmethod
    def env_names() -> list[str]:
        """Every environment variable the service reads (used by the no-DB test)."""
        return [ENV_PREFIX + f.name.upper() for f in fields(Settings)]

    @classmethod
    def from_env(cls, env: Mapping[str, str] | None = None) -> "Settings":
        env = os.environ if env is None else env
        values: dict[str, object] = {}
        for f in fields(cls):
            raw = env.get(ENV_PREFIX + f.name.upper())
            if raw is None:
                continue
            values[f.name] = _parse_positive_int(f.name, raw) if f.type in ("int", int) else raw
        return cls(**values)  # type: ignore[arg-type]


def _parse_positive_int(name: str, raw: str) -> int:
    try:
        value = int(raw)
    except ValueError as exc:
        raise ValueError(f"{ENV_PREFIX}{name.upper()} must be an integer, got {raw!r}") from exc
    if value <= 0:
        raise ValueError(f"{ENV_PREFIX}{name.upper()} must be positive, got {value}")
    return value

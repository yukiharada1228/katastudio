"""Temporary files and in-process caches are allowed (edge case): they are not a database."""

import importlib
import json
import tempfile
from functools import lru_cache


@lru_cache(maxsize=128)
def factorial(n: int) -> int:
    return 1 if n <= 1 else n * factorial(n - 1)


def round_trip(payload: dict[str, object]) -> dict[str, object]:
    with tempfile.TemporaryDirectory() as tmp, open(f"{tmp}/payload.json", "w+", encoding="utf-8") as f:
        json.dump(payload, f)
        f.seek(0)
        return json.load(f)


def codec():
    return importlib.import_module("json")

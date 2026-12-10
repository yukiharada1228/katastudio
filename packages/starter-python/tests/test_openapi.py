"""openapi.json is committed and must match the code (ADR-009; E11-01-AT02)."""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
from pathlib import Path

from scripts.export_openapi import OPENAPI_PATH, ROOT, diff, render


def test_committed_openapi_matches_the_code() -> None:
    committed = OPENAPI_PATH.read_text(encoding="utf-8")
    assert diff(committed, render()) == [], "openapi.json is stale: run `uv run python scripts/export_openapi.py`"


def test_output_is_deterministic_and_independent_of_the_environment(monkeypatch) -> None:
    first = render()
    monkeypatch.setenv("KATA_COMPUTE_MAX_BODY_BYTES", "12345")
    monkeypatch.setenv("KATA_COMPUTE_PORT", "9999")
    assert render() == first
    assert first.endswith("}\n") and not first.endswith("\n\n")
    assert "\r" not in first
    # keys are sorted at every level
    def check_sorted(node: object) -> None:
        if isinstance(node, dict):
            assert list(node) == sorted(node)
            for v in node.values():
                check_sorted(v)
        elif isinstance(node, list):
            for v in node:
                check_sorted(v)
    check_sorted(json.loads(first))


def test_contract_content() -> None:
    doc = json.loads(OPENAPI_PATH.read_text(encoding="utf-8"))
    assert doc["openapi"].startswith("3.1.")
    assert set(doc["paths"]) == {"/healthz", "/v1/summary"}
    op = doc["paths"]["/v1/summary"]["post"]
    assert op["operationId"] == "summarize"
    assert set(op["responses"]) == {"200", "413", "422", "500"}
    for status in ("413", "422", "500"):
        assert op["responses"][status]["content"]["application/json"]["schema"] == {"$ref": "#/components/schemas/ErrorResponse"}
    values = doc["components"]["schemas"]["SummaryRequest"]["properties"]["values"]
    assert (values["minItems"], values["maxItems"]) == (1, 10000)
    # FastAPI's default 422 body is replaced by the service's own error shape
    assert "HTTPValidationError" not in doc["components"]["schemas"]
    assert "servers" not in doc  # no host baked into the contract


def _copy_service(tmp_path: Path) -> Path:
    dest = tmp_path / "service"
    for name in ("app", "scripts"):
        shutil.copytree(ROOT / name, dest / name, ignore=shutil.ignore_patterns("__pycache__"))
    shutil.copy2(OPENAPI_PATH, dest / "openapi.json")
    return dest


def _check(service: Path) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, "scripts/export_openapi.py", "--check"], cwd=service, capture_output=True, text=True, timeout=60
    )


def test_check_passes_on_an_unchanged_copy(tmp_path: Path) -> None:
    result = _check(_copy_service(tmp_path))
    assert result.returncode == 0, result.stderr


def test_check_fails_when_a_model_changes_without_regenerating(tmp_path: Path) -> None:
    service = _copy_service(tmp_path)
    models = service / "app" / "models.py"
    source = models.read_text(encoding="utf-8")
    changed = source.replace("    stdev: float = Field(ge=0)\n", "    stdev: float = Field(ge=0)\n    median: float\n")
    assert changed != source
    models.write_text(changed, encoding="utf-8")
    result = _check(service)
    assert result.returncode == 1
    assert "openapi.json is out of date" in result.stderr
    assert "median" in result.stderr


def test_check_fails_when_the_committed_file_is_missing(tmp_path: Path) -> None:
    service = _copy_service(tmp_path)
    (service / "openapi.json").unlink()
    assert _check(service).returncode == 1

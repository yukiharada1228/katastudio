"""Compute only: no database package, import or setting, and no LLM SDK (ADR-009, DB-12; E11-01-AT03)."""

from __future__ import annotations

from pathlib import Path

import pytest

from app.settings import Settings
from scripts.check_no_db import (
    ROOT,
    check,
    db_like_setting_names,
    declared_packages,
    forbidden_imports,
    forbidden_packages,
    locked_packages,
)


def test_the_template_has_no_database_package_import_or_setting() -> None:
    assert check() == []


def test_lockfile_is_read() -> None:
    names = locked_packages((ROOT / "uv.lock").read_text(encoding="utf-8"))
    assert {"fastapi", "pydantic", "uvicorn", "pytest", "httpx2"} <= set(names)


def test_settings_have_no_database_keys() -> None:
    names = Settings.env_names()
    assert names == ["KATA_COMPUTE_MAX_BODY_BYTES", "KATA_COMPUTE_HOST", "KATA_COMPUTE_PORT"]
    assert db_like_setting_names(names) == []


def test_only_settings_reads_the_environment() -> None:
    readers = sorted(
        p.relative_to(ROOT).as_posix()
        for p in (ROOT / "app").rglob("*.py")
        if "os.environ" in p.read_text(encoding="utf-8") or "getenv" in p.read_text(encoding="utf-8")
    )
    assert readers == ["app/settings.py"]


def test_no_env_file_is_shipped() -> None:
    assert sorted(p.name for p in ROOT.glob(".env*")) == []


# --- negative cases: the checker itself catches what it claims to catch ------------------------------------------


@pytest.mark.parametrize(
    "source",
    [
        "import sqlite3\n",
        "import dbm.gnu\n",
        "from sqlalchemy.orm import Session\n",
        "from alembic import op\n",
        "import psycopg as pg\n",
        "import importlib\nimportlib.import_module('asyncpg')\n",
        "from importlib import import_module\nimport_module('pymysql.cursors')\n",
        "__import__('redis')\n",
        "def f():\n    import aiosqlite\n",
        "from google import genai\n",
        "import openai\n",
    ],
)
def test_forbidden_imports_are_detected(source: str) -> None:
    assert forbidden_imports(source) != []


@pytest.mark.parametrize(
    "source",
    ["import statistics\n", "from app.models import SummaryRequest\n", "import sqlite_free_name\n", "from . import sqlite3\n", "x = 'import sqlite3'\n"],
)
def test_allowed_imports_pass(source: str) -> None:
    assert forbidden_imports(source) == []


def test_forbidden_locked_packages_are_detected() -> None:
    lock = '''version = 1
[[package]]
name = "fastapi"
version = "1"
[[package]]
name = "SQLAlchemy"
version = "2"
[[package]]
name = "psycopg2_binary"
version = "2"
[[package]]
name = "langchain-openai"
version = "1"
'''
    assert forbidden_packages(locked_packages(lock)) == ["langchain-openai", "psycopg2-binary", "sqlalchemy"]


def test_forbidden_declared_packages_are_detected() -> None:
    pyproject = '''[project]
dependencies = ["fastapi==1", "alembic>=1.0", "asyncpg ; python_version>'3'"]
[dependency-groups]
dev = ["pytest", "aiosqlite[x]==1", {include-group = "other"}]
'''
    assert forbidden_packages(declared_packages(pyproject)) == ["aiosqlite", "alembic", "asyncpg"]


@pytest.mark.parametrize("name", ["DATABASE_URL", "KATA_COMPUTE_DB_URL", "PG_DSN", "PGPASSWORD", "MYSQL_HOST", "REDIS_URL", "CLOUDFLARE_D1_TOKEN", "KATA_COMPUTE_D1", "TURSO_AUTH_TOKEN"])
def test_database_like_setting_names_are_detected(name: str) -> None:
    assert db_like_setting_names([name]) == [name]


def test_checker_fails_on_a_template_with_a_db_dependency(tmp_path: Path) -> None:
    import shutil

    copy = tmp_path / "service"
    for name in ("app", "scripts", "tests"):
        shutil.copytree(ROOT / name, copy / name, ignore=shutil.ignore_patterns("__pycache__"))
    for name in ("uv.lock", "pyproject.toml"):
        shutil.copy2(ROOT / name, copy / name)
    (copy / "app" / "store.py").write_text("import sqlite3\n", encoding="utf-8")
    with (copy / "uv.lock").open("a", encoding="utf-8") as f:
        f.write('\n[[package]]\nname = "sqlalchemy"\nversion = "2.0.0"\nsource = { registry = "https://pypi.org/simple" }\n')
    findings = check(copy)
    assert "uv.lock: forbidden package sqlalchemy" in findings
    assert "app/store.py:1: sqlite3" in findings

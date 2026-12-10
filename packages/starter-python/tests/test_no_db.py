"""Compute only: no database package, import or setting, and no LLM SDK (ADR-009, DB-12; E11-01-AT03)."""

from __future__ import annotations

import shutil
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
    python_sources,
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
        "import _dbm\n",
        "import _gdbm\n",
        "from _sqlite3 import connect\n",
        # aliases and keyword arguments of the import functions
        "from importlib import import_module as im\nim('sqlite3')\n",
        "import importlib\nimportlib.import_module(name='sqlite3')\n",
        "import importlib as il\nil.import_module('dbm.gnu')\n",
        "import importlib\nload = importlib.import_module\nload('sqlite3')\n",
        "from importlib import import_module as im\nload = im\nload(name='psycopg')\n",
        "from builtins import __import__ as imp\nimp('sqlite3')\n",
        "import builtins\nbuiltins.__import__(name='shelve')\n",
        "import importlib\nimportlib.__import__('sqlite3')\n",
        # constant names that are not a single literal
        "import importlib\nimportlib.import_module('sql' + 'ite3')\n",
        "__import__(f'sqlite3')\n",
    ],
)
def test_forbidden_imports_are_detected(source: str) -> None:
    assert forbidden_imports(source) != []


@pytest.mark.parametrize(
    "source",
    [
        "import statistics\n",
        "from app.models import SummaryRequest\n",
        "import sqlite_free_name\n",
        "from . import sqlite3\n",
        "x = 'import sqlite3'\n",
        "import importlib\nimportlib.import_module('json')\n",
        "from importlib import import_module as im\nim(name='statistics')\n",
        "def f(sqlite3):\n    return sqlite3('x')\n",
    ],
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


def _copy_template(tmp_path: Path) -> Path:
    copy = tmp_path / "service"
    for name in ("app", "scripts", "tests"):
        shutil.copytree(ROOT / name, copy / name, ignore=shutil.ignore_patterns("__pycache__"))
    for name in ("uv.lock", "pyproject.toml"):
        shutil.copy2(ROOT / name, copy / name)
    return copy


def test_checker_fails_on_a_template_with_a_db_dependency(tmp_path: Path) -> None:
    copy = _copy_template(tmp_path)
    (copy / "app" / "store.py").write_text("import sqlite3\n", encoding="utf-8")
    with (copy / "uv.lock").open("a", encoding="utf-8") as f:
        f.write('\n[[package]]\nname = "sqlalchemy"\nversion = "2.0.0"\nsource = { registry = "https://pypi.org/simple" }\n')
    findings = check(copy)
    assert "uv.lock: forbidden package sqlalchemy" in findings
    assert "app/store.py:1: sqlite3" in findings


@pytest.mark.parametrize(
    ("path", "source"),
    [
        ("worker.py", "import sqlite3\n"),
        ("lib/db.py", "import sqlite3\n"),
        ("jobs/nightly/run.py", "from importlib import import_module as im\nim('sqlite3')\n"),
        ("docs/example.py", "import importlib\nimportlib.import_module(name='_gdbm')\n"),
    ],
)
def test_every_python_file_outside_the_venv_is_checked(tmp_path: Path, path: str, source: str) -> None:
    copy = _copy_template(tmp_path)
    assert check(copy) == []
    target = copy / path
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(source, encoding="utf-8")
    findings = check(copy)
    assert len(findings) == 1 and findings[0].startswith(f"{path}:"), findings


def test_the_virtual_environment_is_not_checked(tmp_path: Path) -> None:
    copy = _copy_template(tmp_path)
    site = copy / ".venv" / "lib" / "python3.14" / "site-packages" / "somepkg"
    site.mkdir(parents=True)
    (site / "__init__.py").write_text("import sqlite3\n", encoding="utf-8")
    assert check(copy) == []


def test_sources_include_the_whole_project() -> None:
    sources = {p.relative_to(ROOT).as_posix() for p in python_sources()}
    assert {"app/compute.py", "scripts/check_no_db.py", "tests/test_no_db.py"} <= sources
    assert not any(s.startswith(".venv/") for s in sources)

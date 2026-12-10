"""DB-free: no database package, import, connection information, binding or setting, and no LLM SDK
(ADR-009, ADR-019, DB-12; E11-01-AT03, E29-03)."""

from __future__ import annotations

import json
import shutil
from pathlib import Path

import pytest

from app.settings import Settings
from scripts.check_db_free import (
    ROOT,
    check,
    config_findings,
    db_like_setting_names,
    declared_packages,
    forbidden_imports,
    forbidden_packages,
    locked_packages,
    main,
    python_findings,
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
        # module aliases and keyword arguments of the import functions
        "import importlib\nimportlib.import_module(name='sqlite3')\n",
        "import importlib as il\nil.import_module('dbm.gnu')\n",
        "import builtins\nbuiltins.__import__(name='shelve')\n",
        "import importlib\nimportlib.__import__('sqlite3')\n",
        "from importlib import *\nimport_module('sqlite3')\n",
        # relative names resolved against a constant package
        "import importlib\nimportlib.import_module('.dbapi2', 'sqlite3')\n",
        "from importlib import import_module\nimport_module('.connect', package='psycopg')\n",
        "import importlib.util\nimportlib.util.find_spec('.gnu', 'dbm')\n",
        # other standard-library loaders that take a module name
        "import runpy\nrunpy.run_module('sqlite3')\n",
        "import runpy\nrunpy.run_module(mod_name='shelve')\n",
        "import pkgutil\npkgutil.resolve_name('sqlite3:connect')\n",
        "import pkgutil\npkgutil.get_loader('psycopg')\n",
        "import importlib.util\nimportlib.util.find_spec('sqlite3')\n",
        # constant names that are not a single literal
        "import importlib\nimportlib.import_module('sql' + 'ite3')\n",
        "__import__(f'sqlite3')\n",
    ],
)
def test_forbidden_imports_are_detected(source: str) -> None:
    findings = forbidden_imports(source)
    assert findings and all("forbidden import" in f for f in findings), findings


@pytest.mark.parametrize(
    "source",
    [
        "import statistics\n",
        "from app.models import SummaryRequest\n",
        "import sqlite_free_name\n",
        "from . import sqlite3\n",
        "x = 'import sqlite3'\n",
        "import importlib\nimportlib.import_module('json')\n",
        "from importlib import import_module\nimport_module(name='statistics')\n",
        "import importlib\nimportlib.import_module('.compute', 'app')\n",
        "__import__('json', globals(), None, [], 0)\n",
        "import runpy\nrunpy.run_module('app.compute')\n",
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
    assert any(f.startswith("uv.lock:") and f.endswith(": forbidden package sqlalchemy") for f in findings), findings
    assert "app/store.py:1: forbidden import sqlite3" in findings


@pytest.mark.parametrize(
    ("path", "source"),
    [
        ("worker.py", "import sqlite3\n"),
        ("lib/db.py", "import sqlite3\n"),
        ("jobs/nightly/run.py", "from importlib import import_module\nimport_module('sqlite3')\n"),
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
    assert {"app/compute.py", "scripts/check_db_free.py", "tests/test_db_free.py"} <= sources
    assert not any(s.startswith(".venv/") for s in sources)


# --- E29-03: fixtures under tests/fixtures/python-db-policy (golden expected.json) -------------------------------

FIXTURES = ROOT.parent.parent / "tests" / "fixtures" / "python-db-policy"
EXPECTED: dict[str, list[str]] = json.loads((FIXTURES / "expected.json").read_text(encoding="utf-8"))


def test_every_fixture_case_has_a_golden() -> None:
    cases = sorted(p.relative_to(FIXTURES).as_posix() for p in FIXTURES.glob("*/*") if p.is_dir())
    assert cases == sorted(EXPECTED)
    assert all(EXPECTED[c] == [] for c in cases if c.startswith("positive/"))
    assert all(EXPECTED[c] != [] for c in cases if c.startswith("negative/"))


@pytest.mark.parametrize("case", sorted(EXPECTED))
def test_fixture_findings_match_the_golden(case: str) -> None:
    assert check(FIXTURES / case) == EXPECTED[case]


@pytest.mark.parametrize("case", sorted(EXPECTED))
def test_cli_exit_status(case: str, capsys: pytest.CaptureFixture[str]) -> None:
    assert main([str(FIXTURES / case)]) == (0 if case.startswith("positive/") else 1)
    err = capsys.readouterr().err
    for finding in EXPECTED[case]:
        assert finding in err


def test_at01_sqlalchemy_sqlite3_psycopg_are_reported_with_file_and_line() -> None:
    """E29-03-AT01."""
    findings = check(FIXTURES / "negative" / "forbidden-imports")
    assert "app/orm.py:1: forbidden import sqlalchemy.orm" in findings
    assert "app/local_store.py:3: forbidden import sqlite3" in findings
    assert "app/pg.py:2: forbidden import psycopg" in findings


def test_at02_unresolvable_dynamic_import_is_reported_and_fails() -> None:
    """E29-03-AT02."""
    findings = check(FIXTURES / "negative" / "dynamic-import")
    assert findings and all("unresolved dynamic import" in f for f in findings)
    assert main([str(FIXTURES / "negative" / "dynamic-import")]) == 1


def test_at03_the_template_has_no_error() -> None:
    """E29-03-AT03: the template's own Python service."""
    assert check() == []
    assert main([]) == 0


@pytest.mark.parametrize(
    "source",
    [
        "import importlib\nimportlib.import_module(name)\n",
        "import importlib\nimportlib.import_module(name='sql' + suffix)\n",
        "__import__(f'{x}')\n",
        "import importlib\nmods = map(importlib.import_module, names)\n",
        "from importlib import import_module\nhandlers = {'load': import_module}\n",
        "import importlib\nf = getattr(importlib, 'import_module')\n",
        # any rebinding of an import function: it could be called under that name in another file
        "import importlib\nload = importlib.import_module\n",
        "import importlib\nclass Loader:\n    imp = importlib.import_module\n",
        "from importlib import import_module as im\nim('json')\n",
        "from builtins import __import__ as imp\n",
        "from app.loaders import import_module as load\n",
        "import importlib\ndef f(load=importlib.import_module):\n    return load\n",
        # bare name after a star import
        "from importlib import *\nimport_module(n)\n",
        # relative names whose package is not a constant, and relative __import__ with caller-chosen globals
        "import importlib\nimportlib.import_module('.dbapi2', package=pkg)\n",
        "import importlib\nimportlib.import_module('.dbapi2')\n",
        "__import__('dbapi2', {'__package__': 'sqlite3'}, None, [], 1)\n",
        "__import__('dbapi2', level=lvl)\n",
        "import importlib\nimportlib.import_module(*args)\n",
        # loaders that take a spec, a loader or a path, and other routes to an import function
        "import importlib.util as u\nm = u.module_from_spec(spec)\n",
        "spec.loader.exec_module(m)\n",
        "import importlib.util\nimportlib.util.spec_from_file_location('m', path)\n",
        "import runpy\nrunpy.run_path(path)\n",
        "import runpy\nrunpy.run_module(name)\n",
        "import pkgutil\npkgutil.resolve_name(target)\n",
        "import builtins\nbuiltins.__dict__['__import__']('json')\n",
    ],
)
def test_unresolved_imports_are_reported(source: str) -> None:
    findings = forbidden_imports(source)
    assert findings and all("unresolved dynamic import" in f for f in findings), findings


def test_an_import_function_aliased_in_another_file_fails_the_project(tmp_path: Path) -> None:
    """A rebinding in one file is reported even when the call is in another file."""
    copy = _copy_template(tmp_path)
    (copy / "app" / "loaders.py").write_text("import importlib\nload = importlib.import_module\n", encoding="utf-8")
    (copy / "app" / "plugin.py").write_text("from app.loaders import load\nload('sqlite3')\n", encoding="utf-8")
    assert check(copy) == ["app/loaders.py:2: unresolved dynamic import (import function used as a value)"]


def test_syntax_error_is_reported_as_not_parsed() -> None:
    assert python_findings("def f(:\n", "x.py") == ["x.py:1: not parsed (syntax error); the file is not verified"]
    assert python_findings("x = 1\0\n", "y.py") != []


def test_non_utf8_python_is_reported_as_not_parsed(tmp_path: Path) -> None:
    copy = _copy_template(tmp_path)
    (copy / "app" / "latin.py").write_bytes(b"x = '\xe9'\n")
    assert check(copy) == ["app/latin.py:1: not parsed (not UTF-8); the file is not verified"]


@pytest.mark.parametrize("name", ["uv.lock", "pyproject.toml"])
def test_missing_dependency_files_fail(tmp_path: Path, name: str) -> None:
    copy = _copy_template(tmp_path)
    (copy / name).unlink()
    assert check(copy) == [f"{name}:1: missing; dependencies are not verified"]


@pytest.mark.parametrize(
    ("filename", "text"),
    [
        ("compose.yaml", "services:\n  app:\n    image: python:3.14-slim\n    environment:\n      LOG_LEVEL: info\n"),
        ("Dockerfile", "FROM python:3.14-slim\nENV KATA_COMPUTE_PORT 8001\nARG PYTHON_VERSION\n"),
        ("config.yaml", "description: stores nothing; SQL is the TypeScript side's job\nsqlite_free: true\n"),
        ("wrangler.toml", 'name = "proxy"\n[vars]\nKATA_COMPUTE_URL = "http://127.0.0.1:8001"\n'),
        ("app.json", '{"hosts": ["https://example.invalid/data"], "cache": {"kind": "memory"}}\n'),
        (".env.example", "# DATABASE_URL is intentionally absent\nKATA_COMPUTE_HOST=127.0.0.1\n"),
    ],
)
def test_allowed_config_passes(filename: str, text: str) -> None:
    assert config_findings(text, filename) == []


@pytest.mark.parametrize(
    ("filename", "text", "kind"),
    [
        ("compose.override.yml", "services:\n  db:\n    image: mariadb:11\n", "database image mariadb"),
        ("Dockerfile.db", "FROM --platform=linux/amd64 postgis/postgis:17\n", "database image postgis"),
        ("Dockerfile", "ENV MYSQL_HOST db\n", "database-like environment variable MYSQL_HOST"),
        ("wrangler.toml", "[env.staging]\nd1_databases = [{ binding = 'X' }]\n", "database binding d1_databases"),
        ("wrangler.toml", "[vars]\nDATABASE_URL = 'x'\n", "database-like environment variable DATABASE_URL"),
        ("settings.ini", "[db]\nurl = jdbc:mysql:" + "//db.example.invalid/app\n", "connection string"),
        ("app.json", '{"url": "redis' + 's://cache.example.invalid:6380"}\n', "connection string"),
    ],
)
def test_forbidden_config_is_detected(filename: str, text: str, kind: str) -> None:
    findings = config_findings(text, filename)
    assert any(f.endswith(": " + kind) for f in findings), findings


def test_findings_do_not_print_the_value() -> None:
    secret_like = "postgresql" + "://user:not-a-real-password@db.example.invalid/app"
    findings = config_findings(f"DATABASE_URL={secret_like}\n", "a.env") + python_findings(f"X = {secret_like!r}\n", "a.py")
    assert findings and not any("not-a-real-password" in f or "example.invalid" in f for f in findings)


def test_python_environment_reads_are_checked() -> None:
    src = (
        "import os\nfrom os import environ, getenv\na = os.environ.get('PGPASSWORD')\n"
        "b = getenv('KATA_D1_ID')\nc = environ.setdefault('LOG', '1')\n"
    )
    assert python_findings(src, "s.py") == [
        "s.py:3: database-like environment variable PGPASSWORD",
        "s.py:4: database-like environment variable KATA_D1_ID",
    ]


def test_requirements_files_are_checked(tmp_path: Path) -> None:
    copy = _copy_template(tmp_path)
    (copy / "requirements-dev.txt").write_text("-r requirements.txt\npytest==9.2.0\nPyMySQL==1.1.2\n", encoding="utf-8")
    assert check(copy) == ["requirements-dev.txt:3: forbidden dependency pymysql"]


def test_build_system_and_uv_dev_dependencies_are_checked() -> None:
    pyproject = '[build-system]\nrequires = ["duckdb"]\n[tool.uv]\ndev-dependencies = ["peewee==3"]\n'
    assert forbidden_packages(declared_packages(pyproject)) == ["duckdb", "peewee"]

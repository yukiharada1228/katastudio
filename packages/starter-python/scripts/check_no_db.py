"""Check that the compute service stays compute only (ADR-009, DB-12): no database package and no LLM SDK.

Looks at three places:
  1. uv.lock and pyproject.toml: no locked or declared package is a database driver, ORM or LLM SDK;
  2. the Python sources: no `import`/`from ... import` of such a module, and no `importlib.import_module("...")`
     or `__import__("...")` with a literal name (other dynamic imports are not resolved: this is a static check,
     not run-time isolation; the full import checker is E29-03);
  3. the settings: no environment variable name that looks like a database URL, DSN or credential.

    uv run python scripts/check_no_db.py   # exit 1 and list the findings if any
"""

from __future__ import annotations

import ast
import re
import sys
import tomllib
from collections.abc import Iterable
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# Distribution names (PEP 503 normalized). Database drivers, ORMs, migration tools and DB clients.
FORBIDDEN_DB_PACKAGES = frozenset(
    {
        "sqlalchemy", "alembic", "sqlmodel", "flask-sqlalchemy", "databases", "peewee", "pony", "tortoise-orm",
        "ormar", "piccolo", "django", "psycopg", "psycopg-binary", "psycopg-c", "psycopg-pool", "psycopg2",
        "psycopg2-binary", "asyncpg", "pg8000", "aiopg", "aiosqlite", "apsw", "sqlite-utils", "pysqlite3",
        "pysqlite3-binary", "libsql", "libsql-client", "libsql-experimental", "pymysql", "mysqlclient",
        "mysql-connector-python", "aiomysql", "asyncmy", "pymongo", "motor", "mongoengine", "beanie", "redis",
        "aioredis", "duckdb", "cassandra-driver", "pyodbc", "cx-oracle", "oracledb", "pymssql", "boto3",
        "google-cloud-firestore", "supabase", "firebase-admin", "cloudflare",
    }
)

# LLM SDKs (scripts/ci/check-forbidden-deps.ts, ADR-050): the template must not ship one.
FORBIDDEN_LLM_PACKAGES = frozenset(
    {
        "anthropic", "claude-agent-sdk", "claude-code-sdk", "openai", "google-generativeai", "google-genai",
        "mistralai", "cohere", "groq", "litellm", "langchain", "langchain-core", "llama-index",
    }
)

# Top-level module names. sqlite3, dbm and shelve are in the standard library, so only the import check sees them.
FORBIDDEN_MODULES = frozenset(
    {
        "sqlite3", "_sqlite3", "dbm", "shelve", "sqlalchemy", "alembic", "sqlmodel", "flask_sqlalchemy",
        "databases", "peewee", "pony", "tortoise", "ormar", "piccolo", "django", "psycopg", "psycopg_pool",
        "psycopg2", "asyncpg", "pg8000", "aiopg", "aiosqlite", "apsw", "sqlite_utils", "pysqlite3", "libsql",
        "libsql_client", "libsql_experimental", "pymysql", "MySQLdb", "mysql", "aiomysql", "asyncmy", "pymongo",
        "motor", "mongoengine", "beanie", "redis", "aioredis", "duckdb", "cassandra", "pyodbc", "cx_Oracle",
        "oracledb", "pymssql", "boto3", "botocore", "supabase", "firebase_admin", "cloudflare",
        # LLM SDKs
        "anthropic", "claude_agent_sdk", "claude_code_sdk", "openai", "mistralai", "cohere", "groq", "litellm",
        "langchain", "langchain_core", "llama_index",
    }
)
FORBIDDEN_DOTTED = ("google.generativeai", "google.genai", "google.cloud.firestore")

# Setting / environment names that would carry a database location or credential.
DB_SETTING_NAME = re.compile(
    r"(DATABASE|(^|_)DB(_|$)|DSN|SQL|POSTGRES|PG(HOST|USER|PASSWORD|DATABASE)|MYSQL|MONGO|REDIS|(^|_)D1(_|$)|"
    r"CONNECTION_STRING|CONN_STR|HYPERDRIVE|SUPABASE|TURSO|LIBSQL)",
    re.IGNORECASE,
)

SOURCE_DIRS = ("app", "scripts", "tests")


def normalize(name: str) -> str:
    return re.sub(r"[-_.]+", "-", name).lower()


def locked_packages(lock_text: str) -> list[str]:
    return [normalize(p["name"]) for p in tomllib.loads(lock_text).get("package", [])]


def declared_packages(pyproject_text: str) -> list[str]:
    data = tomllib.loads(pyproject_text)
    specs = list(data.get("project", {}).get("dependencies", []))
    for group in data.get("dependency-groups", {}).values():
        specs += [s for s in group if isinstance(s, str)]
    for group in data.get("project", {}).get("optional-dependencies", {}).values():
        specs += list(group)
    return [normalize(re.split(r"[\s\[<>=!~;@]", s, maxsplit=1)[0]) for s in specs]


def forbidden_packages(names: Iterable[str]) -> list[str]:
    bad = FORBIDDEN_DB_PACKAGES | FORBIDDEN_LLM_PACKAGES
    return sorted({n for n in names if n in bad or n.startswith(("langchain-", "llama-index-"))})


def _forbidden_module(name: str) -> bool:
    return name.split(".")[0] in FORBIDDEN_MODULES or any(name == d or name.startswith(d + ".") for d in FORBIDDEN_DOTTED)


def forbidden_imports(source: str, filename: str = "<source>") -> list[str]:
    """`file:line: module` for every import of a forbidden module (static imports and literal dynamic imports)."""
    found: list[str] = []
    for node in ast.walk(ast.parse(source, filename)):
        names: list[str] = []
        if isinstance(node, ast.Import):
            names = [a.name for a in node.names]
        elif isinstance(node, ast.ImportFrom) and node.level == 0 and node.module:
            names = [node.module] + [f"{node.module}.{a.name}" for a in node.names]
        elif isinstance(node, ast.Call) and node.args and isinstance(node.args[0], ast.Constant) and isinstance(node.args[0].value, str):
            func = node.func
            callee = func.attr if isinstance(func, ast.Attribute) else func.id if isinstance(func, ast.Name) else ""
            if callee in ("import_module", "__import__"):
                names = [node.args[0].value]
        for name in names:
            if _forbidden_module(name):
                found.append(f"{filename}:{node.lineno}: {name}")
                break
    return found


def db_like_setting_names(names: Iterable[str]) -> list[str]:
    return sorted(n for n in names if DB_SETTING_NAME.search(n))


def python_sources(root: Path = ROOT) -> list[Path]:
    return sorted(p for d in SOURCE_DIRS for p in (root / d).rglob("*.py") if ".venv" not in p.parts)


def check(root: Path = ROOT) -> list[str]:
    findings: list[str] = []
    for pkg in forbidden_packages(locked_packages((root / "uv.lock").read_text(encoding="utf-8"))):
        findings.append(f"uv.lock: forbidden package {pkg}")
    for pkg in forbidden_packages(declared_packages((root / "pyproject.toml").read_text(encoding="utf-8"))):
        findings.append(f"pyproject.toml: forbidden dependency {pkg}")
    for path in python_sources(root):
        findings += forbidden_imports(path.read_text(encoding="utf-8"), path.relative_to(root).as_posix())
    sys.path.insert(0, str(root))
    try:
        from app.settings import Settings
    finally:
        sys.path.remove(str(root))
    for name in db_like_setting_names(Settings.env_names()):
        findings.append(f"app/settings.py: database-like setting {name}")
    return findings


def main() -> int:
    findings = check()
    if findings:
        print("compute-only check failed (ADR-009, DB-12):", file=sys.stderr)
        print("\n".join(findings), file=sys.stderr)
        return 1
    print("compute-only check passed: no database or LLM package, import or setting")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

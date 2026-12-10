"""DB-free check of a Python compute service (ADR-009, ADR-019, DB-12): no database package, import, connection
information or binding, and no LLM SDK.

Looks at the project root (this template by default) and every file under it except `.venv`, caches and `.git`:
  1. dependencies: `uv.lock` (required), `pyproject.toml` (required; `[project]` dependencies and optional
     dependencies, `[dependency-groups]`, `[tool.uv] dev-dependencies`, `[build-system] requires`) and any
     `requirements*.txt` / `requirements*.in`: no database driver, ORM, migration tool, DB client or LLM SDK;
  2. every `*.py`: no `import` / `from ... import` of such a module and no call of a function that imports a
     module by name (`import_module`, `__import__`, `importlib.util.find_spec`, `find_loader`, `pkgutil.get_loader`,
     `pkgutil.resolve_name`, `runpy.run_module`), reached through any module or object (`importlib.`, `il.`,
     `builtins.`, a bare name after `from importlib import *`), whose module name is a constant string naming such a
     module (literals joined with `+` and f-strings without placeholders count as constants; a relative name such
     as `.dbapi2` is resolved against a constant `package`). Import functions are followed by their own name only,
     so anything else is reported as unresolved and fails the check, because the module cannot be known
     statically: a non-constant module name or package, a relative `__import__` (level > 0), unpacked arguments,
     an import function bound to another name (`f = importlib.import_module`, a class attribute, a default
     argument, `from importlib import import_module as im`, which another file could import and call), passed as
     a value, or reached through `getattr` or a subscript, and any use of a loader that takes a spec, loader or
     path (`module_from_spec`, `exec_module`, `spec_from_file_location`, `runpy.run_path`, ...). A file that does
     not parse is reported as not parsed and also fails;
  3. connection information: in `*.py`, string constants that are database URLs / DSNs and `os.environ` /
     `os.getenv` reads of database-like names; in env files (`.env*`, `*.env`), container definitions
     (`Dockerfile*`, `Containerfile*`, compose files) and config files (`*.toml`, `*.json`, `*.jsonc`, `*.yaml`,
     `*.yml`, `*.ini`, `*.cfg`, `*.conf`), database URLs / DSNs, database-like variable names (upper case), and
     database images (`FROM postgres`, `image: redis:7`);
  4. bindings: wrangler-style storage bindings (`d1_databases`, `hyperdrive`, `kv_namespaces`, `r2_buckets`,
     `durable_objects`, `vectorize`) in any config file, including `[env.*]` sections;
  5. for this template only: the names that `app.settings.Settings` reads from the environment.

Findings never print the matched value (a URL may carry a credential), only the file, the line and the kind.
This is a static check, not run-time isolation: code that builds a module name or a DSN at run time, or reaches
an import function through `exec`/`eval`, a computed attribute, `sys.modules`, `ctypes` or a C extension, is not
resolved (see the README).

    uv run python scripts/check_db_free.py          # check this template; exit 1 and list the findings if any
    uv run python scripts/check_db_free.py DIR      # check another service directory (step 5 is skipped)
"""

from __future__ import annotations

import ast
import re
import sys
import tomllib
from collections.abc import Iterable, Iterator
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
        "sqlite3", "_sqlite3", "dbm", "_dbm", "_gdbm", "shelve", "sqlalchemy", "alembic", "sqlmodel", "flask_sqlalchemy",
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

# Database URLs (`postgresql+psycopg://`, `mongodb+srv://`, `jdbc:mysql://`, ...), libpq keyword DSNs
# (`host=... dbname=...`) and ADO.NET / ODBC connection strings (`Server=...;Database=...`).
DSN = re.compile(
    r"(?<![A-Za-z0-9])(?:jdbc:)?(?:postgres(?:ql)?|pgsql|mysql|mariadb|sqlite3?|mongodb(?:\+srv)?|rediss?|valkey|"
    r"mssql|sqlserver|oracle|cockroach(?:db)?|libsql|clickhouse|cassandra|couchdb|neo4j|d1)(?:\+[A-Za-z0-9_]+)?://"
    r"|(?<![A-Za-z0-9_])dbname\s*=\s*\S"
    r"|(?:Server|Data Source|Host)\s*=[^;]*;[^\n]*(?:Database|Initial Catalog)\s*=",
    re.IGNORECASE,
)

# Wrangler-style storage bindings (wrangler.toml / wrangler.json[c] and the same keys in other config files).
BINDING_KEYS = ("d1_databases", "hyperdrive", "kv_namespaces", "r2_buckets", "durable_objects", "vectorize")
BINDING = re.compile(r"(?<![A-Za-z0-9_])[\"']?(" + "|".join(BINDING_KEYS) + r")[\"']?\s*(?:[=:\]]|\.)")

# Database server images in a container definition (`FROM postgres:17`, `image: docker.io/library/redis`).
DB_IMAGE = re.compile(
    r"(?:^\s*FROM\s+(?:--\S+\s+)*|(?<![A-Za-z0-9_])image\s*[:=]\s*)[\"']?(?:[\w.-]+(?::\d+)?/)*"
    r"(postgres|postgis|timescaledb|mysql|mariadb|percona|mongo|redis|valkey|keydb|cockroach|couchdb|cassandra|"
    r"scylla|neo4j|clickhouse-server|influxdb|surrealdb|libsql-server|sqld|supabase|mssql-server)"
    r"(?=[:@\s\"']|$)",
    re.IGNORECASE,
)

# `KEY=...`, `export KEY=...`, `KEY: ...`, `- KEY=...`, `"KEY": ...`, `KEY = ...`. Upper case only: lower-case keys
# in TOML / YAML / JSON are configuration of tools, not environment variables. Dockerfile `ENV` / `ARG` lines are
# read separately (`ENV A=1 B=2`, `ENV A 1`, `ARG A`).
ENV_KEY = re.compile(r"^\s*(?:-\s*)?(?:export\s+)?[\"']?([A-Z][A-Z0-9_]*)[\"']?\s*[=:]")
DOCKER_ENV = re.compile(r"^\s*(?:ENV|ARG)\s+(.*)$")
DOCKER_ENV_NAME = re.compile(r"(?:^|\s)([A-Za-z_][A-Za-z0-9_]*)(?==|\s|$)")

SKIP_DIRS = frozenset({".venv", ".git", "__pycache__", ".pytest_cache", ".ruff_cache", ".mypy_cache", "node_modules"})
CONFIG_SUFFIXES = frozenset({".toml", ".json", ".jsonc", ".json5", ".yaml", ".yml", ".ini", ".cfg", ".conf"})


def normalize(name: str) -> str:
    return re.sub(r"[-_.]+", "-", name).lower()


def _requirement_name(spec: str) -> str:
    return normalize(re.split(r"[\s\[<>=!~;@(]", spec.strip(), maxsplit=1)[0])


def locked_packages(lock_text: str) -> list[str]:
    return [normalize(p["name"]) for p in tomllib.loads(lock_text).get("package", [])]


def declared_packages(pyproject_text: str) -> list[str]:
    data = tomllib.loads(pyproject_text)
    project = data.get("project", {})
    specs = list(project.get("dependencies", []))
    for group in project.get("optional-dependencies", {}).values():
        specs += list(group)
    for group in data.get("dependency-groups", {}).values():
        specs += [s for s in group if isinstance(s, str)]
    specs += list(data.get("tool", {}).get("uv", {}).get("dev-dependencies", []))
    specs += list(data.get("build-system", {}).get("requires", []))
    return [_requirement_name(s) for s in specs]


def requirements_packages(text: str) -> list[tuple[int, str]]:
    """(line, name) of every requirement in a requirements file (options, comments and blank lines skipped)."""
    out: list[tuple[int, str]] = []
    for lineno, line in enumerate(text.splitlines(), 1):
        line = line.split(" #", 1)[0].strip()
        if line and not line.startswith(("#", "-")):
            out.append((lineno, _requirement_name(line)))
    return out


def is_forbidden_package(name: str) -> bool:
    return name in FORBIDDEN_DB_PACKAGES or name in FORBIDDEN_LLM_PACKAGES or name.startswith(("langchain-", "llama-index-"))


def forbidden_packages(names: Iterable[str]) -> list[str]:
    return sorted({n for n in names if is_forbidden_package(n)})


def _line_of_package(text: str, name: str, *, lock: bool) -> int:
    """The first line that declares `name`: `name = "..."` in uv.lock, a quoted requirement in pyproject.toml."""
    pattern = re.compile(r'^name\s*=\s*"([^"]+)"') if lock else re.compile(r"[\"']([^\"']+)[\"']")
    for lineno, line in enumerate(text.splitlines(), 1):
        for m in pattern.finditer(line):
            if _requirement_name(m.group(1)) == name:
                return lineno
    return 1


def _forbidden_module(name: str) -> bool:
    return name.split(".")[0] in FORBIDDEN_MODULES or any(name == d or name.startswith(d + ".") for d in FORBIDDEN_DOTTED)


# Functions that import (or locate) a module by name; the module name is the first argument or one of
# `_NAME_KEYWORDS`. `importlib.import_module`, `importlib.util.find_spec` and `importlib.util.resolve_name` take a
# `package` (second argument) that a relative name (`.dbapi2`) is resolved against.
_IMPORT_FUNCTIONS = frozenset(
    {"import_module", "__import__", "find_spec", "find_loader", "get_loader", "run_module", "resolve_name"}
)
_PACKAGE_FUNCTIONS = frozenset({"import_module", "find_spec", "resolve_name"})
_NAME_KEYWORDS = ("name", "fullname", "mod_name", "module_or_name")
# Loaders that take a spec, a loader or a path instead of a module name (`importlib.util.module_from_spec`,
# `loader.exec_module`, `spec_from_file_location`, `runpy.run_path`, ...): the module cannot be known statically,
# so any use is unresolved.
_LOADER_FUNCTIONS = frozenset(
    {
        "module_from_spec", "exec_module", "load_module", "spec_from_file_location", "spec_from_loader",
        "run_path", "load_source", "load_dynamic", "load_package", "find_module",
    }
)
_DYNAMIC_FUNCTIONS = _IMPORT_FUNCTIONS | _LOADER_FUNCTIONS


def _constant_string(node: ast.expr | None) -> str | None:
    """The value of a string literal, of literals joined with `+`, or of an f-string without placeholders."""
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return node.value
    if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Add):
        left, right = _constant_string(node.left), _constant_string(node.right)
        return None if left is None or right is None else left + right
    if isinstance(node, ast.JoinedStr):
        parts = [_constant_string(v) for v in node.values]
        return None if any(p is None for p in parts) else "".join(p for p in parts if p is not None)
    return None


def _function_name(func: ast.expr) -> str | None:
    """`f` for `f(...)` and `x.y.f(...)`. Import functions are recognized by their own name only, whatever module
    or object they are reached through (`importlib.import_module`, `il.import_module`, `self.import_module`, a bare
    `import_module` after `from importlib import *` or after a re-export from another project file)."""
    if isinstance(func, ast.Name):
        return func.id
    if isinstance(func, ast.Attribute):
        return func.attr
    return None


def _argument(node: ast.Call, index: int, keywords: Iterable[str]) -> tuple[bool, ast.expr | None]:
    """(present, value) of a positional-or-keyword argument."""
    if len(node.args) > index:
        return True, node.args[index]
    for k in node.keywords:
        if k.arg in keywords:
            return True, k.value
    return False, None


def _imported_module_name(node: ast.Call, function: str) -> tuple[str | None, str]:
    """The absolute module name a call of an import function loads, or (None, reason) when it is not constant."""
    if any(isinstance(a, ast.Starred) for a in node.args) or any(k.arg is None for k in node.keywords):
        return None, "arguments are unpacked"
    _, name_node = _argument(node, 0, _NAME_KEYWORDS)
    name = _constant_string(name_node)
    if name is None:
        return None, "module name is not a constant string"
    if function == "__import__":
        # `__import__(name, globals, locals, fromlist, level)`: a level > 0 resolves `name` against the package in
        # the `globals` argument, which the caller can set to anything (`{"__package__": "sqlite3"}`).
        present, level = _argument(node, 4, ("level",))
        if present and not (isinstance(level, ast.Constant) and level.value == 0):
            return None, "relative __import__: level is not 0"
    if function == "resolve_name":
        name = name.split(":", 1)[0]  # pkgutil.resolve_name("pkg.mod:attr")
    if name.startswith("."):
        if function not in _PACKAGE_FUNCTIONS:
            return None, "relative module name"
        _, package_node = _argument(node, 1, ("package",))
        package = _constant_string(package_node)
        if not package:
            return None, "relative module name without a constant package"
        dots = len(name) - len(name.lstrip("."))
        base = package.rsplit(".", dots - 1)
        if len(base) < dots:
            return None, "relative module name beyond the top-level package"
        rest = name[dots:]
        name = f"{base[0]}.{rest}" if rest else base[0]
    return name, ""


def _is_environ(node: ast.expr) -> bool:
    return (isinstance(node, ast.Attribute) and node.attr in ("environ", "environb")) or (
        isinstance(node, ast.Name) and node.id in ("environ", "environb")
    )


def _environment_name(node: ast.AST) -> str | None:
    """The constant name read by `os.environ[...]`, `os.environ.get(...)` (`setdefault`, `pop`) or `os.getenv(...)`."""
    if isinstance(node, ast.Subscript) and _is_environ(node.value):
        return _constant_string(node.slice)
    if isinstance(node, ast.Call) and node.args:
        func = node.func
        if isinstance(func, ast.Attribute) and func.attr in ("get", "setdefault", "pop") and _is_environ(func.value):
            return _constant_string(node.args[0])
        if (isinstance(func, ast.Attribute) and func.attr in ("getenv", "getenvb")) or (
            isinstance(func, ast.Name) and func.id in ("getenv", "getenvb")
        ):
            return _constant_string(node.args[0])
    return None


def python_findings(source: str, filename: str = "<source>") -> list[str]:
    """Findings of one Python file: forbidden imports, unresolved imports, connection strings and DB settings."""
    try:
        tree = ast.parse(source, filename)
    except SyntaxError as exc:
        return [f"{filename}:{exc.lineno or 1}: not parsed (syntax error); the file is not verified"]
    except ValueError:  # e.g. a null byte
        return [f"{filename}:1: not parsed (invalid source); the file is not verified"]
    found: list[str] = []
    # Function nodes that are called directly (`f(...)`): the only resolved use of an import function.
    called = {id(node.func) for node in ast.walk(tree) if isinstance(node, ast.Call)}
    for node in ast.walk(tree):
        line = getattr(node, "lineno", 1)
        names: list[str] = []
        if isinstance(node, ast.Import):
            names = [a.name for a in node.names]
            # `import importlib.util as u` is fine; an import function cannot be bound by `import`.
        elif isinstance(node, ast.ImportFrom):
            if node.level == 0 and node.module:
                names = [node.module] + [f"{node.module}.{a.name}" for a in node.names]
            if any(a.name in _DYNAMIC_FUNCTIONS and a.asname not in (None, a.name) for a in node.names):
                # A renamed import function (`as im`) could be re-exported and called under a name this check
                # does not know in another file; only the function's own name is followed.
                found.append(f"{filename}:{line}: unresolved dynamic import (import function imported under another name)")
        elif isinstance(node, ast.Call) and _function_name(node.func) in _LOADER_FUNCTIONS:
            found.append(f"{filename}:{line}: unresolved dynamic import (loader called with a spec, loader or path)")
        elif isinstance(node, ast.Call) and (function := _function_name(node.func)) in _IMPORT_FUNCTIONS:
            name, reason = _imported_module_name(node, function)
            if name is None:
                found.append(f"{filename}:{line}: unresolved dynamic import ({reason})")
            else:
                names = [name]
        elif (
            isinstance(node, (ast.Name, ast.Attribute))
            and isinstance(node.ctx, ast.Load)
            and _function_name(node) in _DYNAMIC_FUNCTIONS
            and id(node) not in called
        ):
            # Assigned to a name or attribute, stored in a container, passed as an argument, returned, ...
            found.append(f"{filename}:{line}: unresolved dynamic import (import function used as a value)")
        elif (
            isinstance(node, ast.Call)
            and isinstance(node.func, ast.Name)
            and node.func.id == "getattr"
            and len(node.args) >= 2
            and _constant_string(node.args[1]) in _DYNAMIC_FUNCTIONS
        ):
            found.append(f"{filename}:{line}: unresolved dynamic import (import function reached through getattr)")
        elif isinstance(node, ast.Subscript) and _constant_string(node.slice) in _DYNAMIC_FUNCTIONS:
            found.append(f"{filename}:{line}: unresolved dynamic import (import function reached through a subscript)")
        for name in names:
            if _forbidden_module(name):
                found.append(f"{filename}:{line}: forbidden import {name}")
                break
        if isinstance(node, ast.Constant) and isinstance(node.value, str) and DSN.search(node.value):
            found.append(f"{filename}:{line}: connection string")
        env = _environment_name(node)
        if env is not None and DB_SETTING_NAME.search(env):
            found.append(f"{filename}:{line}: database-like environment variable {env}")
    return sorted(set(found), key=_finding_order)


def forbidden_imports(source: str, filename: str = "<source>") -> list[str]:
    """Import findings only (forbidden and unresolved imports, unparsed file) of one Python source."""
    return [f for f in python_findings(source, filename) if "import" in f.split(": ", 1)[1] or "not parsed" in f]


def _is_env_file(name: str) -> bool:
    return name.startswith(".env") or name.endswith(".env") or name == ".envrc"


def _is_container_file(name: str) -> bool:
    lower = name.lower()
    return (
        lower.startswith(("dockerfile", "containerfile"))
        or lower.endswith((".dockerfile", ".containerfile"))
        or (re.match(r"^(docker-)?compose([.-].*)?\.ya?ml$", lower) is not None)
    )


def is_config_file(path: Path) -> bool:
    name = path.name
    if name == "uv.lock":
        return False
    return _is_env_file(name) or _is_container_file(name) or path.suffix.lower() in CONFIG_SUFFIXES


def config_findings(text: str, filename: str) -> list[str]:
    """Findings of one env / container / config file: connection strings, DB-like variables, images, bindings."""
    found: list[str] = []
    for lineno, line in enumerate(text.splitlines(), 1):
        if line.lstrip().startswith(("#", "//", ";")):
            continue
        if DSN.search(line):
            found.append(f"{filename}:{lineno}: connection string")
        m = ENV_KEY.match(line)
        d = DOCKER_ENV.match(line)
        keys = [m.group(1)] if m else []
        if d:
            rest = d.group(1)
            keys += DOCKER_ENV_NAME.findall(rest) if "=" in rest else DOCKER_ENV_NAME.findall(rest)[:1]
        for key in dict.fromkeys(keys):
            if DB_SETTING_NAME.search(key):
                found.append(f"{filename}:{lineno}: database-like environment variable {key}")
        for b in BINDING.finditer(line):
            found.append(f"{filename}:{lineno}: database binding {b.group(1)}")
        im = DB_IMAGE.search(line)
        if im:
            found.append(f"{filename}:{lineno}: database image {im.group(1).lower()}")
    return found


def db_like_setting_names(names: Iterable[str]) -> list[str]:
    return sorted(n for n in names if DB_SETTING_NAME.search(n))


def project_files(root: Path = ROOT) -> list[Path]:
    """Every file under the root, except the virtual environment, VCS metadata and caches."""
    return sorted(
        p for p in root.rglob("*") if p.is_file() and not SKIP_DIRS.intersection(p.relative_to(root).parts[:-1])
    )


def python_sources(root: Path = ROOT) -> list[Path]:
    """Every `*.py` under the project root, except the virtual environment `.venv` (installed packages) and caches."""
    return [p for p in project_files(root) if p.suffix == ".py"]


def _read(path: Path) -> str | None:
    try:
        return path.read_text(encoding="utf-8")
    except UnicodeDecodeError:
        return None


def _dependency_findings(root: Path) -> Iterator[str]:
    for name, lock in (("uv.lock", True), ("pyproject.toml", False)):
        path = root / name
        if not path.is_file():
            yield f"{name}:1: missing; dependencies are not verified"
            continue
        text = path.read_text(encoding="utf-8")
        try:
            names = locked_packages(text) if lock else declared_packages(text)
        except (tomllib.TOMLDecodeError, KeyError, TypeError, AttributeError):
            yield f"{name}:1: not parsed; dependencies are not verified"
            continue
        for pkg in forbidden_packages(names):
            what = "forbidden package" if lock else "forbidden dependency"
            yield f"{name}:{_line_of_package(text, pkg, lock=lock)}: {what} {pkg}"


def _finding_order(finding: str) -> tuple[str, int, str]:
    m = re.match(r"^(.*?):(\d+): (.*)$", finding)
    return (m.group(1), int(m.group(2)), m.group(3)) if m else (finding, 0, "")


def check(root: Path = ROOT, *, settings: bool | None = None) -> list[str]:
    """All findings under `root`, sorted by file and line. `settings` (default: only for this template) also checks
    the names `app.settings.Settings` reads; it imports that module, so it is off for other directories."""
    root = root.resolve()
    findings = list(_dependency_findings(root))
    for path in project_files(root):
        rel = path.relative_to(root).as_posix()
        if path.suffix == ".py":
            text = _read(path)
            findings += [f"{rel}:1: not parsed (not UTF-8); the file is not verified"] if text is None else python_findings(text, rel)
        elif re.match(r"^requirements.*\.(txt|in)$", path.name):
            for lineno, pkg in requirements_packages(path.read_text(encoding="utf-8", errors="replace")):
                if is_forbidden_package(pkg):
                    findings.append(f"{rel}:{lineno}: forbidden dependency {pkg}")
        elif is_config_file(path):
            text = _read(path)
            findings += [f"{rel}:1: not parsed (not UTF-8); the file is not verified"] if text is None else config_findings(text, rel)
    if settings if settings is not None else root == ROOT:
        sys.path.insert(0, str(root))
        try:
            from app.settings import Settings
        finally:
            sys.path.remove(str(root))
        for name in db_like_setting_names(Settings.env_names()):
            findings.append(f"app/settings.py:1: database-like setting {name}")
    return sorted(set(findings), key=_finding_order)


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if len(args) > 1 or (args and args[0].startswith("-")):
        print("usage: check_db_free.py [DIR]", file=sys.stderr)
        return 2
    root = Path(args[0]) if args else ROOT
    if not root.is_dir():
        print(f"not a directory: {root}", file=sys.stderr)
        return 2
    findings = check(root)
    if findings:
        print(f"DB-free check failed (ADR-009, DB-12): {len(findings)} finding(s)", file=sys.stderr)
        print("\n".join(findings), file=sys.stderr)
        return 1
    print("DB-free check passed: no database or LLM package, import, connection information, binding or setting")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

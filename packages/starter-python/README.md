# kata-compute (optional Python compute service template)

The optional Python service of a KataStudio app (ADR-009, design doc §6.1). It is **compute only**: it receives
input that the app's TypeScript server has already authorized, returns a result defined by Pydantic models, and
keeps nothing. Business rules, authentication, jobs and persistence stay on the TypeScript side, which validates
the result against `openapi.json` before it stores anything.

It runs on your own PC next to the app (`127.0.0.1`); nothing is hosted. An app without Python
(`packages/starter`) is complete on its own; this service is added only when needed.

## What it must not have

- no database driver, ORM or migration tool (SQLAlchemy, Alembic, `sqlite3`, psycopg, …), no DB binding and no
  DB URL or credential in its settings (DB-12);
- no LLM SDK (ADR-050);
- no Studio credential, management endpoint or Studio session.

`scripts/check_db_free.py` (also run by the tests and CI) checks every file under this directory except `.venv` and
caches:

- dependencies: `uv.lock` and `pyproject.toml` (both required) and any `requirements*.txt`;
- imports of every `*.py`: `import`, `from ... import`, and calls of `import_module`, `__import__`, `find_spec`,
  `find_loader`, `pkgutil.get_loader` / `resolve_name` and `runpy.run_module` (through any module alias or a star
  import, with `name=`, a relative name resolved against a constant `package`) whose module name is a constant
  string. Import functions are followed by their own name only: a non-constant module name or package, a relative
  `__import__`, an import function bound to another name (assignment, class attribute, `import ... as`), passed as
  a value or reached through `getattr` / a subscript, and any use of a spec/path loader (`module_from_spec`,
  `exec_module`, `spec_from_file_location`, `runpy.run_path`) are reported as **unresolved** and fail the check;
  so does a file that does not parse;
- connection information: database URLs / DSNs and database-like variable names in `*.py` (`os.getenv`,
  `os.environ`), env files (`.env*`, `*.env`), `Dockerfile` / compose files and config files (TOML, JSON, YAML,
  INI), and database images (`image: postgres:17`);
- bindings: wrangler-style `d1_databases`, `hyperdrive`, `kv_namespaces`, `r2_buckets`, `durable_objects`,
  `vectorize`;
- the names `app.settings.Settings` reads from the environment.

Findings give the file, the line and the kind, never the matched value. It is a static check, not run-time
isolation: a module name or a DSN built at run time, `exec` / `eval`, computed attributes, `sys.modules`, `ctypes`
and C extensions, and lower-case config keys are not resolved.
Pass a directory to check another service (`uv run python scripts/check_db_free.py path/to/service`; the settings
step is skipped there because it imports code). Fixtures: `tests/fixtures/python-db-policy/` at the repository root.

## Commands

Requires [uv](https://docs.astral.sh/uv/) (CI uses 0.13.10). uv installs the Python in `.python-version` if needed.

```sh
uv sync --frozen                                  # install exactly what uv.lock pins
uv run pytest                                     # tests
uv run python -m app                              # serve on http://127.0.0.1:8001
uv run python scripts/export_openapi.py           # regenerate openapi.json after changing a model or endpoint
uv run python scripts/export_openapi.py --check   # fail if openapi.json is stale (CI)
uv run python scripts/check_db_free.py            # DB-free check (exit 1 with file:line findings)
```

Settings (environment): `KATA_COMPUTE_HOST` (default `127.0.0.1`), `KATA_COMPUTE_PORT` (default `8001`),
`KATA_COMPUTE_MAX_BODY_BYTES` (default 1 MiB).

## Contract

`openapi.json` is generated from the code and committed, because FastAPI only produces it at run time; the
Analyzer and the TypeScript contract checks read the committed file. The output is deterministic (sorted keys).
Change a model or an endpoint, then regenerate it in the same commit; the tests and CI fail otherwise.

| Endpoint | |
|---|---|
| `GET /healthz` | `{"status": "ok"}` |
| `POST /v1/summary` | `{"values": [number, …]}` (1 to 10000 finite numbers) → `count`, `mean`, `min`, `max`, `stdev` (population) |

Every error has one shape, `{"error": {"code", "message", "details"}}`:

| Status | `code` | When |
|---|---|---|
| 413 | `payload_too_large` | the body exceeds `KATA_COMPUTE_MAX_BODY_BYTES` (checked before the app reads it, also for chunked bodies) |
| 422 | `validation_error` | the input does not match the contract (`details` has `loc`, `msg`, `type`; the input is not echoed) |
| 422 | `computation_error` | valid input whose result cannot be represented (e.g. overflow); the sample scales by a power of two before summing and squaring, so finite input does not overflow |
| 500 | `internal_error` | an unexpected exception; no stack trace or message is returned |

The TypeScript side (E11-02, `packages/starter/test/fixtures/compute/`) calls it through a client generated from
`openapi.json`, on loopback only, with a 5 s deadline per request, and checks every response against the contract
before it stores anything. Cancellation and long-running jobs are E11-03.

## Dependencies

Pinned exactly in `pyproject.toml` and locked in `uv.lock`; `[tool.uv] exclude-newer` keeps transitive versions
to releases at least two weeks old at locking time. Versions and sources are recorded in ADR-009.

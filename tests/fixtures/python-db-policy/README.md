# tests/fixtures/python-db-policy/

Fixtures of the Python DB-free check (`packages/starter-python/scripts/check_db_free.py`, E29-03, ADR-009, DB-12).
Each case is a small service directory with its own `pyproject.toml` and `uv.lock`; the checker runs on it as
`uv run python scripts/check_db_free.py <case>` (from `packages/starter-python`).

| Case | What it has | Expected |
|---|---|---|
| `positive/compute-service` | standard-library computation (`statistics`, `math`, `decimal`, `fractions`), a temporary file and an `lru_cache`, a constant `importlib.import_module("json")`, non-DB settings in `.env.example`, `Dockerfile`, `compose.yaml`, `wrangler.jsonc` (no storage binding), `config.toml` | no finding |
| `negative/forbidden-imports` | `sqlalchemy`, `sqlite3`, `psycopg`, `il.import_module("asyncpg")` through a module alias, a relative `import_module(".dbapi2", package="sqlite3")`, `shelve`, `dbm.gnu` | one finding per file and line |
| `negative/dynamic-import` | `import_module(name)`, `__import__(f"{prefix}...")`, `import_module` used as a value and through `getattr`; `load = importlib.import_module` and a class attribute alias (`app/loaders.py`) called from another file (`app/uses_alias.py`), a bare `import_module(name)` after `from importlib import *`, `spec_from_file_location` / `module_from_spec` / `exec_module`, `runpy.run_module(name)` | unresolved (fails; the cross-file call is caught at the rebinding) |
| `negative/syntax-error` | a file that does not parse | not parsed (fails) |
| `negative/connection-info` | database URLs / DSNs and DB-like variables in `.env.example`, `*.env`, YAML, JSON, `Dockerfile`, `compose.yaml` and Python (`os.getenv`, `os.environ[...]`, a URL constant); database images in `compose.yaml` | connection string, variable, image |
| `negative/bindings` | wrangler-style `d1_databases`, `hyperdrive`, `kv_namespaces` (in `[env.*]`), `r2_buckets`, `durable_objects`, `vectorize` | database binding |
| `negative/dependencies` | forbidden packages in `pyproject.toml` (dependencies, optional, dependency group), `uv.lock` and `requirements.txt` | forbidden dependency / package |

`expected.json` is the golden list of findings per case. `packages/starter-python/tests/test_db_free.py` compares
the checker output with it, and CI (`starter-python` job) runs the checker on each case and requires exit 0 for
`positive/*` and exit 1 for `negative/*`. Change a fixture, then update `expected.json` in the same commit.

All hosts are under `example.invalid` and no value is a credential. `.env` itself is ignored by git, so the env
cases use `.env.example` and `deploy/production.env`.

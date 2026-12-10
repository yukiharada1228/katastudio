"""Write the service's OpenAPI document to openapi.json, or check that the committed file is current.

FastAPI only produces its OpenAPI document at run time, so the document is generated here and committed; the
Analyzer and the TypeScript contract checks read the committed file (ADR-009). The output is deterministic: keys
sorted, two-space indent, UTF-8, one trailing newline, and independent of the environment (default settings).

    uv run python scripts/export_openapi.py           # regenerate openapi.json
    uv run python scripts/export_openapi.py --check   # exit 1 if openapi.json differs from the code (CI)
"""

from __future__ import annotations

import argparse
import difflib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.main import create_app  # noqa: E402
from app.settings import Settings  # noqa: E402

OPENAPI_PATH = ROOT / "openapi.json"


def render() -> str:
    document = create_app(Settings()).openapi()
    return json.dumps(document, indent=2, sort_keys=True, ensure_ascii=False) + "\n"


def diff(committed: str, generated: str, limit: int = 80) -> list[str]:
    """Unified diff lines from the committed file to the generated one (empty when they match)."""
    lines = list(difflib.unified_diff(committed.splitlines(), generated.splitlines(), "openapi.json (committed)", "openapi.json (from code)", lineterm=""))
    return lines[:limit] + ([f"... {len(lines) - limit} more lines"] if len(lines) > limit else [])


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--check", action="store_true", help="fail if openapi.json is not up to date")
    parser.add_argument("--output", type=Path, default=OPENAPI_PATH)
    args = parser.parse_args(argv)
    generated = render()
    if args.check:
        committed = args.output.read_text(encoding="utf-8") if args.output.exists() else ""
        changes = diff(committed, generated)
        if changes:
            print("openapi.json is out of date with the code. Run: uv run python scripts/export_openapi.py", file=sys.stderr)
            print("\n".join(changes), file=sys.stderr)
            return 1
        print("openapi.json is up to date")
        return 0
    args.output.write_text(generated, encoding="utf-8", newline="\n")
    print(f"wrote {args.output.name}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

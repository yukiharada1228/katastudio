"""Import extraction helper of @katastudio/analyzer-python (E16-02, ADR-009, ADR-052).

Run by the analyzer as `python -I -S -B -X utf8 extract_imports.py` with a JSON request on stdin:
    {"files": [{"path": "<project-relative path>", "data": "<base64 of the file bytes>"}]}
and writes one JSON object to stdout:
    {"version": [major, minor, micro], "stdlib": [...sys.stdlib_module_names...], "files": [...]}

Only `ast.parse` is used: the analyzed code is never imported, compiled to bytecode, or executed, and this script
reads no file itself (the analyzer reads the bytes and passes them in, so symlinks and the project root are the
analyzer's concern). Syntax errors are reported by position and exception class only: CPython's message can quote
source text, so it is not passed on. Columns are 1-based UTF-16 code units, like the TypeScript analyzers.
"""

from __future__ import annotations

import ast
import base64
import json
import sys

IMPORTLIB_FUNCTIONS = {"import_module", "__import__"}
DYNAMIC_ATTRIBUTE_CALLS = {
    ("importlib", "import_module"): "importlib.import_module",
    ("importlib", "__import__"): "importlib.__import__",
    ("runpy", "run_module"): "runpy.run_module",
    ("runpy", "run_path"): "runpy.run_path",
    ("util", "spec_from_file_location"): "importlib.util.spec_from_file_location",
}


class _Lines:
    """Converts CPython's UTF-8 byte offsets to 1-based UTF-16 columns."""

    def __init__(self, data: bytes) -> None:
        self.lines = data.splitlines(keepends=False)

    def column(self, line: int | None, byte_offset: int | None) -> int:
        if line is None or byte_offset is None or line < 1 or line > len(self.lines):
            return 1
        prefix = self.lines[line - 1][:byte_offset].decode("utf-8", errors="replace")
        return len(prefix.encode("utf-16-le")) // 2 + 1


def _range(lines: _Lines, node: ast.AST) -> dict[str, int]:
    start_line = getattr(node, "lineno", 1)
    end_line = getattr(node, "end_lineno", None) or start_line
    return {
        "startLine": start_line,
        "startColumn": lines.column(start_line, getattr(node, "col_offset", 0)),
        "endLine": end_line,
        "endColumn": lines.column(end_line, getattr(node, "end_col_offset", None)),
    }


def _is_type_checking(test: ast.expr) -> bool:
    if isinstance(test, ast.Name):
        return test.id == "TYPE_CHECKING"
    if isinstance(test, ast.Attribute):
        return test.attr == "TYPE_CHECKING" and isinstance(test.value, ast.Name) and test.value.id in {"typing", "typing_extensions"}
    return False


class _Collector(ast.NodeVisitor):
    def __init__(self, lines: _Lines) -> None:
        self.lines = lines
        self.imports: list[dict[str, object]] = []
        self.dynamic: list[dict[str, object]] = []
        self.type_checking = 0
        # local names bound to the dynamic-import functions (`from importlib import import_module as im`) and to the
        # modules (`import importlib as il`), collected in source order; a later rebinding is not tracked (guess-free:
        # a call is reported only when its callee is one of these names)
        self.function_aliases: dict[str, str] = {"__import__": "__import__"}
        self.module_aliases: dict[str, str] = {}

    def visit_If(self, node: ast.If) -> None:
        self.visit(node.test)
        if _is_type_checking(node.test):
            self.type_checking += 1
            for stmt in node.body:
                self.visit(stmt)
            self.type_checking -= 1
        else:
            for stmt in node.body:
                self.visit(stmt)
        for stmt in node.orelse:
            self.visit(stmt)

    def visit_Import(self, node: ast.Import) -> None:
        for alias in node.names:
            self.imports.append(
                {"kind": "import", "module": alias.name, "level": 0, "names": [], "typeOnly": self.type_checking > 0, "range": _range(self.lines, node)}
            )
            top = alias.name.split(".")[0]
            if alias.asname is None:
                self.module_aliases[top] = top
            elif alias.name in {"importlib", "runpy", "importlib.util"}:
                self.module_aliases[alias.asname] = alias.name.split(".")[-1] if alias.name == "importlib.util" else alias.name

    def visit_ImportFrom(self, node: ast.ImportFrom) -> None:
        self.imports.append(
            {
                "kind": "from",
                "module": node.module,
                "level": node.level or 0,
                "names": [a.name for a in node.names],
                "typeOnly": self.type_checking > 0,
                "range": _range(self.lines, node),
            }
        )
        if (node.level or 0) == 0 and node.module == "importlib":
            for a in node.names:
                if a.name in IMPORTLIB_FUNCTIONS:
                    self.function_aliases[a.asname or a.name] = f"importlib.{a.name}"
                elif a.name == "util":
                    self.module_aliases[a.asname or a.name] = "util"
        if (node.level or 0) == 0 and node.module == "importlib.util":
            for a in node.names:
                if a.name == "spec_from_file_location":
                    self.function_aliases[a.asname or a.name] = "importlib.util.spec_from_file_location"
        if (node.level or 0) == 0 and node.module == "runpy":
            for a in node.names:
                if a.name in {"run_module", "run_path"}:
                    self.function_aliases[a.asname or a.name] = f"runpy.{a.name}"

    def visit_Call(self, node: ast.Call) -> None:
        callee: str | None = None
        f = node.func
        if isinstance(f, ast.Name) and f.id in self.function_aliases:
            callee = self.function_aliases[f.id]
        elif isinstance(f, ast.Attribute):
            base = f.value
            if isinstance(base, ast.Name):
                module = self.module_aliases.get(base.id)
                if module is not None:
                    callee = DYNAMIC_ATTRIBUTE_CALLS.get((module.split(".")[-1], f.attr))
            elif isinstance(base, ast.Attribute) and isinstance(base.value, ast.Name) and base.attr == "util":
                if self.module_aliases.get(base.value.id) == "importlib":
                    callee = DYNAMIC_ATTRIBUTE_CALLS.get(("util", f.attr))
        if callee is not None:
            literal: str | None = None
            first = node.args[0] if node.args else None
            if first is None:
                for kw in node.keywords:
                    if kw.arg == "name":
                        first = kw.value
            if isinstance(first, ast.Constant) and isinstance(first.value, str):
                literal = first.value
            self.dynamic.append({"callee": callee, "literal": literal, "typeOnly": self.type_checking > 0, "range": _range(self.lines, node)})
        self.generic_visit(node)


def analyze(path: str, data: bytes) -> dict[str, object]:
    lines = _Lines(data)
    try:
        tree = ast.parse(data, filename=path, mode="exec", type_comments=False)
    except SyntaxError as exc:  # includes IndentationError, TabError and undecodable source
        line = exc.lineno if isinstance(exc.lineno, int) and exc.lineno >= 1 else 1
        return {"path": path, "ok": False, "error": {"kind": type(exc).__name__, "line": line}}
    except (ValueError, RecursionError, MemoryError) as exc:  # NUL bytes, too deeply nested
        return {"path": path, "ok": False, "error": {"kind": type(exc).__name__, "line": 1}}
    collector = _Collector(lines)
    collector.visit(tree)
    return {"path": path, "ok": True, "imports": collector.imports, "dynamic": collector.dynamic}


def main() -> None:
    request = json.load(sys.stdin)
    files = [analyze(f["path"], base64.b64decode(f["data"], validate=True)) for f in request["files"]]
    out = {"version": list(sys.version_info[:3]), "stdlib": sorted(sys.stdlib_module_names), "files": files}
    sys.stdout.write(json.dumps(out, ensure_ascii=True, sort_keys=True, separators=(",", ":")))
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()

"""E09-03 AT02: list every Drizzle `sql` tag use in VideoQ source files (read-only).

Usage (from spikes/e09-03):
  python3 -I tools/sql_inventory.py <videoq-checkout> list  <file>...   # occurrences as JSON lines
  python3 -I tools/sql_inventory.py <videoq-checkout> count <dir>...    # per-directory totals

An occurrence is one of:
  - a tagged template  `sql` + optional type argument + backtick   (sql`...`, sql<number>`...`)
  - a helper call      `sql.raw(` `sql.join(` `sql.identifier(` `sql.param(` `sql.placeholder(` `sql.empty(`
`sql` inside a string, comment or another identifier (e.g. `toSQL`, `materializedCtesSQL`) is not counted.
The template text is extracted with a small scanner that follows nested `${...}` and inner templates.
"""
import json
import os
import re
import sys

TAG = re.compile(r"(?<![\w.$])sql(\s*<)?")
HELPER = re.compile(r"(?<![\w.$])sql\.(raw|join|identifier|param|placeholder|empty)\(")


def strip_comments_and_strings(src):
    """Replace comments and plain string literals with spaces (keep offsets); keep templates."""
    out = list(src)
    i, n = 0, len(src)
    while i < n:
        c = src[i]
        if src.startswith("//", i):
            j = src.find("\n", i)
            j = n if j < 0 else j
            for k in range(i, j):
                out[k] = " "
            i = j
        elif src.startswith("/*", i):
            j = src.find("*/", i + 2)
            j = n if j < 0 else j + 2
            for k in range(i, j):
                if src[k] != "\n":
                    out[k] = " "
            i = j
        elif c in "'\"":
            j = i + 1
            while j < n and src[j] != c:
                j += 2 if src[j] == "\\" else 1
            for k in range(i + 1, min(j, n)):
                out[k] = " "
            i = j + 1
        elif c == "`":
            i = skip_template(src, i)
        else:
            i += 1
    return "".join(out)


def skip_template(src, i):
    """i at opening backtick; return index after the closing backtick."""
    n = len(src)
    j = i + 1
    while j < n:
        if src[j] == "\\":
            j += 2
            continue
        if src[j] == "`":
            return j + 1
        if src.startswith("${", j):
            j = skip_expr(src, j + 2)
            continue
        j += 1
    return n


def skip_expr(src, j):
    depth, n = 1, len(src)
    while j < n and depth:
        c = src[j]
        if c == "`":
            j = skip_template(src, j)
            continue
        if c in "'\"":
            k = j + 1
            while k < n and src[k] != c:
                k += 2 if src[k] == "\\" else 1
            j = k + 1
            continue
        if c == "{":
            depth += 1
        elif c == "}":
            depth -= 1
        j += 1
    return j


def type_arg_end(src, i):
    """i at '<'; return index after the matching '>' (nested generics)."""
    depth, j = 0, i
    while j < len(src):
        if src[j] == "<":
            depth += 1
        elif src[j] == ">":
            depth -= 1
            if depth == 0:
                return j + 1
        elif src[j] in "`;\n" and depth == 1 and src[j] != "\n":
            return -1
        j += 1
    return -1


def occurrences(path):
    src = open(path, encoding="utf-8").read()
    clean = strip_comments_and_strings(src)
    found = []
    for m in TAG.finditer(clean):
        j = m.end()
        if m.group(1):
            j = type_arg_end(clean, m.start(1) + m.group(1).index("<"))
            if j < 0:
                continue
        while j < len(clean) and clean[j] in " \t":
            j += 1
        if j < len(clean) and src[j] == "`":
            end = skip_template(src, j)
            found.append((m.start(), "tag", src[m.start():end]))
    for m in HELPER.finditer(clean):
        found.append((m.start(), "helper:" + m.group(1), src[m.start():m.end() + 60].split("\n")[0]))
    found.sort()
    for off, kind, text in found:
        yield {"line": src.count("\n", 0, off) + 1, "kind": kind, "text": " ".join(text.split())[:240]}


def main():
    root, mode, targets = sys.argv[1], sys.argv[2], sys.argv[3:]
    if mode == "list":
        for rel in targets:
            for occ in occurrences(os.path.join(root, rel)):
                print(json.dumps({"file": rel, **occ}, ensure_ascii=False))
    elif mode == "count":
        for rel in targets:
            total, files, with_sql = 0, 0, 0
            for dirpath, _, names in os.walk(os.path.join(root, rel)):
                for name in sorted(names):
                    if not name.endswith((".ts", ".tsx")) or name.endswith(".d.ts"):
                        continue
                    files += 1
                    k = sum(1 for _ in occurrences(os.path.join(dirpath, name)))
                    total += k
                    with_sql += 1 if k else 0
            print(json.dumps({"dir": rel, "occurrences": total, "files_with_sql": with_sql, "ts_files": files}))


if __name__ == "__main__":
    main()

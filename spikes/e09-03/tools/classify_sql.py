"""E09-03 AT02: classify Drizzle `sql` tag uses (read-only on the VideoQ checkout).

Usage (from spikes/e09-03):
  python3 -I tools/classify_sql.py <videoq-checkout>

Writes results/sql-classification.json:
  - "manual": every occurrence in the extraction-target D1 repositories and helpers (core/optional rows of
    the E09-01 inventory), classified by reading the code (rules below, one decision per occurrence).
  - "heuristic_d1": all occurrences in apps/api/src/persistence/d1 (whole D1 adapter), bucketed by
    text rules only. This is an estimate, not a reading of the code.
  - "totals": occurrence counts per directory, for comparison with the research note.

Classes:
  replaceable  Drizzle 1.0.0-rc.6 has a builder/operator for it (eq, and, or, not, isNull, gte, inArray,
               count, $count), or the wrapper adds nothing (the value is already SQL / a column).
  expression   a SQL function or expression with no builder (strftime, julianday, CASE, COALESCE, CAST,
               json_extract, instr), or a bound literal in an INSERT ... SELECT projection. Legitimate
               inside an approved helper (ADR-019); the surrounding statement stays a typed builder.
  hard         the builder cannot express the structure: table-valued json_each() in FROM and its
               columns, JSON aggregation/rewrites, MATERIALIZED CTEs, statement-state functions (changes()).
  postgres     PostgreSQL-only logic in a split file; removed by the split (not part of the D1 path).
"""
import json
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from sql_inventory import occurrences  # noqa: E402

TARGETS = [
    "apps/api/src/persistence/d1/admin-user-repository.ts",
    "apps/api/src/persistence/d1/auth.ts",
    "apps/api/src/persistence/d1/billing-repository.ts",
    "apps/api/src/persistence/d1/credential-repository.ts",
    "apps/api/src/persistence/d1/idempotency-retention-repository.ts",
    "apps/api/src/persistence/d1/user-repository.ts",
    "apps/api/src/persistence/d1/user-secrets.ts",
    "apps/api/src/persistence/admin-policy-sql.ts",
    "apps/api/src/persistence/billing-policy-sql.ts",
    "apps/api/src/db/d1/query-builders.ts",
    "apps/api/src/db/materialized-cte.ts",
    "apps/api/src/db/sql-like.ts",
]

# (file basename, line, text prefix) -> (class, note). Text prefix disambiguates several uses on one line.
R, E, H, P = "replaceable", "expression", "hard", "postgres"
MANUAL = [
    ("admin-user-repository.ts", 57, "sql<number>`${billingAccountAvailable", R, "wrapper only re-types an SQL value; return SQL<number> from the helper"),
    ("admin-user-repository.ts", 57, "sql`COALESCE(", E, "COALESCE"),
    ("admin-user-repository.ts", 57, "sql`${users.banExpires} IS NULL", R, "isNull(users.banExpires)"),
    ("admin-user-repository.ts", 57, "sql`julianday(${users", E, "julianday()"),
    ("admin-user-repository.ts", 57, "sql`julianday('now')", E, "julianday('now'): DB clock (alternative: bind an app-side timestamp)"),
    ("admin-user-repository.ts", 150, "", E, "julianday() comparison"),
    ("admin-user-repository.ts", 154, "", E, "coalesce"),
    ("admin-user-repository.ts", 156, "", E, "julianday()"),
    ("admin-user-repository.ts", 157, "", E, "julianday('now')"),
    ("admin-user-repository.ts", 175, "", R, "authority is already SQL: select({ allowed: authority })"),
    ("admin-user-repository.ts", 188, "", R, "JS boolean as SQL literal: add the DELETE to the batch only when is_active === false"),
    ("admin-user-repository.ts", 239, "", E, "strftime now (alternative: app clock)"),
    ("admin-user-repository.ts", 256, "", E, "string literal in INSERT ... SELECT projection"),
    ("admin-user-repository.ts", 257, "", E, "bound value in INSERT ... SELECT projection"),
    ("admin-user-repository.ts", 258, "", E, "bound value in INSERT ... SELECT projection"),
    ("admin-user-repository.ts", 274, "", H, "CASE over json_type/json_extract validating a JSON payload inside SQL"),
    ("admin-user-repository.ts", 356, "", E, "bound value as CASE branch"),
    ("admin-user-repository.ts", 357, "", E, "bound value as CASE branch"),
    ("admin-user-repository.ts", 358, "", E, "bound value as CASE branch"),
    ("admin-user-repository.ts", 366, "", E, "strftime now (alternative: app clock)"),
    ("billing-repository.ts", 20, "", E, "COALESCE"),
    ("billing-repository.ts", 21, "", R, "isNull(users.banExpires)"),
    ("billing-repository.ts", 22, "", E, "julianday()"),
    ("billing-repository.ts", 23, "", E, "julianday('now')"),
    ("billing-repository.ts", 47, "", E, "CAST"),
    ("billing-repository.ts", 61, "", E, "coalesce (keep existing value)"),
    ("billing-repository.ts", 62, "", E, "strftime now"),
    ("billing-repository.ts", 91, "", E, "bound value as CASE branch"),
    ("billing-repository.ts", 92, "", R, "column already SQLWrapper: widen the helper type"),
    ("billing-repository.ts", 97, "", E, "bound value as CASE branch"),
    ("billing-repository.ts", 98, "", R, "column already SQLWrapper: widen the helper type"),
    ("billing-repository.ts", 103, "", E, "bound value as CASE branch"),
    ("billing-repository.ts", 104, "", R, "column already SQLWrapper: widen the helper type"),
    ("billing-repository.ts", 109, "", E, "bound value as CASE branch"),
    ("billing-repository.ts", 110, "", R, "column already SQLWrapper: widen the helper type"),
    ("billing-repository.ts", 115, "", E, "bound value as CASE branch"),
    ("billing-repository.ts", 116, "", R, "column already SQLWrapper: widen the helper type"),
    ("billing-repository.ts", 123, "", E, "CAST(revision AS TEXT) compare-and-set"),
    ("billing-repository.ts", 134, "", E, "bound value in INSERT ... SELECT projection"),
    ("billing-repository.ts", 135, "", E, "bound value in INSERT ... SELECT projection"),
    ("billing-repository.ts", 147, "", E, "strftime now"),
    ("billing-repository.ts", 149, "", H, "changes()=1 depends on the previous statement of the batch (connection state)"),
    ("credential-repository.ts", 17, "", E, "julianday() comparison"),
    ("credential-repository.ts", 50, "", H, "CASE over json_type normalising a JSON array in SQL"),
    ("credential-repository.ts", 54, "", H, "json_each() column `value`"),
    ("credential-repository.ts", 55, "", H, "json_each() column `type`"),
    ("credential-repository.ts", 59, "", H, "json_each() table-valued function in FROM"),
    ("credential-repository.ts", 61, "", H, "json_each() table-valued function in FROM"),
    ("credential-repository.ts", 66, "", H, "json_group_array aggregation with per-type JSON rebuild"),
    ("credential-repository.ts", 73, "", H, "json_set rewrite of a JSON column"),
    ("credential-repository.ts", 95, "", E, "julianday() comparison"),
    ("credential-repository.ts", 106, "", E, "bound value in INSERT ... SELECT projection"),
    ("credential-repository.ts", 107, "", E, "string literal in INSERT ... SELECT projection"),
    ("credential-repository.ts", 108, "", E, "bound value in INSERT ... SELECT projection"),
    ("credential-repository.ts", 109, "", E, "bound value in INSERT ... SELECT projection"),
    ("credential-repository.ts", 119, "", E, "julianday() comparison"),
    ("credential-repository.ts", 120, "", E, "json_extract() = value"),
    ("credential-repository.ts", 121, "", E, "json_extract() = value"),
    ("idempotency-retention-repository.ts", 20, "", E, "julianday() arithmetic"),
    ("user-repository.ts", 16, "", R, "correlated count subquery: db.$count(videos, eq(videos.userId, users.id))"),
    ("user-repository.ts", 17, "", R, "count()"),
    ("user-repository.ts", 20, "", E, "CASE WHEN strftime(...)"),
    ("user-repository.ts", 22, "", E, "strftime start of next month"),
    ("admin-policy-sql.ts", 5, "", P, "PostgreSQL ANY(string_to_array())"),
    ("admin-policy-sql.ts", 8, "", E, "instr() role token match"),
    ("admin-policy-sql.ts", 15, "", R, "not()"),
    ("admin-policy-sql.ts", 18, "sql`${status} IN", R, "inArray(status, allowed)"),
    ("admin-policy-sql.ts", 18, "sql.join", R, "part of the IN list -> inArray"),
    ("admin-policy-sql.ts", 18, "sql`${value}`", R, "part of the IN list -> inArray"),
    ("admin-policy-sql.ts", 18, "sql`,`", R, "part of the IN list -> inArray"),
    ("admin-policy-sql.ts", 19, "", R, "eq()"),
    ("admin-policy-sql.ts", 20, "", R, "and()"),
    ("admin-policy-sql.ts", 21, "", E, "CASE WHEN"),
    ("billing-policy-sql.ts", 10, "", R, "eq()"),
    ("billing-policy-sql.ts", 11, "", E, "CASE WHEN"),
    ("billing-policy-sql.ts", 14, "", R, "and()"),
    ("billing-policy-sql.ts", 15, "", R, "or()"),
    ("billing-policy-sql.ts", 16, "", R, "not()"),
    ("billing-policy-sql.ts", 17, "", R, "gte()"),
    ("query-builders.ts", 32, "", E, "helper: alias an arbitrary projection (INSERT ... SELECT)"),
    ("query-builders.ts", 37, "", E, "helper: NULL for an omitted column"),
    ("query-builders.ts", 38, "sql`", E, "helper: default value as SQL"),
    ("query-builders.ts", 38, "sql.param", E, "helper: bind with the column's encoder"),
    ("query-builders.ts", 96, "sql`", E, "helper: bound value"),
    ("query-builders.ts", 96, "sql.param", E, "helper: bind with the column's encoder"),
    ("materialized-cte.ts", 9, "sql`WITH", H, "MATERIALIZED CTE (no builder option)"),
    ("materialized-cte.ts", 9, "sql.join", H, "MATERIALIZED CTE list"),
    ("materialized-cte.ts", 12, "sql`", H, "MATERIALIZED CTE item"),
    ("materialized-cte.ts", 12, "sql.identifier", H, "CTE name"),
    ("materialized-cte.ts", 14, "", H, "CTE separator"),
]

HARD_RE = re.compile(r"json_each|json_tree|json_group_array|json_group_object|json_set|json_insert|json_replace|json_remove|json_patch|MATERIALIZED|\bWITH\b|RECURSIVE|changes\(\)|VALUES\s*\(|UNION|sql\.raw|sql\.identifier|^sql`(value|key|type|atom)`$", re.I)
REPL_RE = re.compile(r"^sql(<[^`]*>)?`\s*\(?\s*(\$\{[^}]*\}\s*(=|<>|!=|>=|<=|>|<|IS NULL|IS NOT NULL|AND|OR)\s*(\$\{[^}]*\})?|NOT\s*\(\$\{[^}]*\}\)|count\(\*\))\s*\)?\s*`$", re.I)
WRAP_RE = re.compile(r"^sql(<[^`]*>)?`\$\{[^`]*\}`$")


def heuristic(text):
    if HARD_RE.search(text):
        return H
    if REPL_RE.match(text):
        return R
    if WRAP_RE.match(text):
        return "single-value wrapper"
    return E


def main():
    root = sys.argv[1]
    commit = subprocess.run(["git", "-C", root, "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip()
    manual, unused = [], list(MANUAL)
    for rel in TARGETS:
        base = os.path.basename(rel)
        for occ in occurrences(os.path.join(root, rel)):
            match = next((m for m in unused if m[0] == base and m[1] == occ["line"] and occ["text"].startswith(m[2])), None)
            if match is None:
                raise SystemExit(f"unclassified: {rel}:{occ['line']} {occ['text'][:80]}")
            unused.remove(match)
            manual.append({"file": rel, "line": occ["line"], "kind": occ["kind"], "text": occ["text"][:160], "class": match[3], "note": match[4]})
    if unused:
        raise SystemExit(f"manual entries without an occurrence: {unused}")
    heur = []
    d1 = os.path.join(root, "apps/api/src/persistence/d1")
    for name in sorted(os.listdir(d1)):
        if name.endswith(".ts"):
            for occ in occurrences(os.path.join(d1, name)):
                heur.append(heuristic(occ["text"]))
    count = lambda xs: {k: xs.count(k) for k in sorted(set(xs))}
    # How well the text rules agree with the manual reading, on the manual set (D1 files only).
    pairs = [(heuristic(m["text"]), m["class"]) for m in manual if m["class"] != P]
    agreement = {
        "compared": len(pairs),
        "same_class": sum(1 for h, c in pairs if h == c),
        "wrapper_split": count([c for h, c in pairs if h == "single-value wrapper"]),
        "mismatch_other": count([f"{h}->{c}" for h, c in pairs if h != c and h != "single-value wrapper"]),
    }
    totals = {}
    for rel in ["apps/api/src", "apps/api/src/persistence/d1", "apps/api/src/persistence/postgres", "apps/api/src/db"]:
        n = files = 0
        for dirpath, _, names in os.walk(os.path.join(root, rel)):
            for name in names:
                if name.endswith((".ts", ".tsx")) and not name.endswith(".d.ts"):
                    k = sum(1 for _ in occurrences(os.path.join(dirpath, name)))
                    n += k
                    files += 1 if k else 0
        totals[rel] = {"occurrences": n, "files_with_sql": files}
    out = {
        "source": {"repository": "https://github.com/videoq-jp/videoq", "commit": commit},
        "counting_rule": "tools/sql_inventory.py: sql`...`, sql<T>`...`, sql.raw|join|identifier|param|placeholder|empty( ; comments and strings excluded",
        "totals": totals,
        "manual": {"files": TARGETS, "counts": count([m["class"] for m in manual]), "total": len(manual), "occurrences": manual},
        "heuristic_d1": {"method": "text rules in classify_sql.py (HARD_RE, REPL_RE, WRAP_RE); estimate only", "counts": count(heur), "total": len(heur), "agreement_on_manual_set": agreement},
    }
    os.makedirs(os.path.join(HERE, "..", "results"), exist_ok=True)
    with open(os.path.join(HERE, "..", "results", "sql-classification.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print(json.dumps({"totals": totals, "manual": out["manual"]["counts"], "manual_total": len(manual), "heuristic_d1": out["heuristic_d1"]["counts"], "agreement": agreement}, indent=1))


if __name__ == "__main__":
    main()

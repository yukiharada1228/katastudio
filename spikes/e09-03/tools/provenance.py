"""E09-03: write PROVENANCE.json for every file under app/ (read-only on the VideoQ checkout).

Usage (from spikes/e09-03):
  python3 -I tools/provenance.py <videoq-checkout> <katastudio-root>

Each file under app/ is one of:
  verbatim  byte-identical copy of the VideoQ file at the same path (sha256 equal)
  split     copy of the VideoQ file at the same path with parts removed or adapted (`changes` says what)
  new       written for this spike (KataStudio); the first line says so and why VideoQ's file was not copied
Copied files (verbatim / split) must be core or optional in the E09-01 inventory, and their non-author
check must be clean (no non-author commit and no surviving non-author line, inventory section 8), and
their history must carry no AI-tool Co-authored-by trailer (safe-side rule; inventory section 8.3).
"""
import hashlib
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SPIKE = os.path.dirname(HERE)
APP = os.path.join(SPIKE, "app")

SPLIT_CHANGES = {
    "apps/api/src/db/d1/query-builders.ts": "Drizzle 1.0.0-rc.6 adaptation (the row is core/whole; no part removed): `SQLiteSyncDialect` -> `SQLiteDialect` (not exported by 1.0 rc), `T[\"$inferInsert\"]` -> `InferInsertModel<T>` (SQLiteTable has no $inferInsert in 1.0 rc types)",
    "apps/api/src/db/schema/sqlite/better-auth.ts": "kept session/account/verification; removed apikey, jwks (optional), deviceCode, oauth* (excluded, MCP); `users` now imported from the new ./users instead of excluded ./modern",
    "apps/api/src/db/schema/sqlite/index.ts": "re-exports only users (new), better-auth, mutation-receipts; business tables removed",
    "apps/api/src/persistence/d1/auth.ts": "removed oauth-grant repository (excluded), apikey/jwks/oauth* adapter tables and usernameExists (username plugin, optional); createAuthWithPersistence comes from the new lib/spike-auth.ts",
    "apps/api/src/integrations/account-credentials.ts": "repository wired to the extracted D1 user-secrets repository instead of excluded repositories/user-repository; encrypt from the new lib/user-secret-crypto.ts (secret-encryption.ts has non-author lines)",
    "apps/api/src/trpc/handlers/account.ts": "kept searchApiKeyStatus/saveSearchApiKey/deleteSearchApiKey; removed me (excluded account-summary chain), integrationApiKeys and connectedApps (excluded repositories)",
    "packages/trpc/src/inputs/account.ts": "kept the three search-API-key procedures",
    "packages/trpc/src/routers/account.ts": "kept the three search-API-key procedures",
    "apps/api/test/persistence/d1-fixture.ts": "removed workflow, R2, beforeMigration and HTTPS options; migration loader reads drizzle-kit 1.0 rc folders (migrations/<ts>_<name>/migration.sql) instead of flat drizzle-d1/*.sql",
}


def sha(path):
    with open(path, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


def inventory_row(inv, rel):
    best = None
    for p in inv["paths"]:
        pp = p["path"]
        if rel == pp or (pp.endswith("/") and rel.startswith(pp)):
            if best is None or len(pp) > len(best["path"]):
                best = p
    return best


def main():
    videoq, kata = sys.argv[1], sys.argv[2]
    inv = json.load(open(os.path.join(kata, "tests/fixtures/videoq-inventory.json"), encoding="utf-8"))
    commit = subprocess.run(["git", "-C", videoq, "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip()
    if commit != inv["source"]["commit"]:
        raise SystemExit(f"VideoQ checkout is at {commit}, inventory is for {inv['source']['commit']}")
    c = inv["contributors"]
    dirty = {f for g in c["non_author_commits"] for cm in g["commits"] for f in cm["files"]}
    dirty |= {x["file"] for x in c["blame"]["files_with_non_author_lines"]}
    coauth = {}
    for t in c["co_author_trailers"]:
        for f in t["files"]:
            coauth.setdefault(f, []).append(t["name"])
    entries = []
    for dirpath, _, names in os.walk(APP):
        for name in sorted(names):
            local = os.path.join(dirpath, name)
            rel = os.path.relpath(local, APP)
            src = os.path.join(videoq, rel)
            first = open(local, encoding="utf-8").readline()
            e = {"path": f"app/{rel}", "local_sha256": sha(local)}
            if first.startswith("// NEW (KataStudio, E09-03)"):
                e["mode"] = "new"
            else:
                row = inventory_row(inv, rel)
                if not os.path.exists(src) or row is None:
                    raise SystemExit(f"{rel}: not new and not in VideoQ")
                if row["classification"] not in ("core", "optional"):
                    raise SystemExit(f"{rel}: inventory class {row['classification']}")
                if rel in dirty:
                    raise SystemExit(f"{rel}: non-author check is not clean")
                if rel in coauth:
                    # Safe-side rule (inventory section 8.3 is pending the owner's decision): files whose
                    # history carries an AI-tool Co-authored-by trailer are not copied either.
                    raise SystemExit(f"{rel}: has Co-authored-by trailer(s) {sorted(set(coauth[rel]))}; write it as new instead")
                same = sha(src) == e["local_sha256"]
                if not same and rel not in SPLIT_CHANGES:
                    raise SystemExit(f"{rel}: differs from VideoQ but no split change is recorded")
                e.update({
                    "mode": "verbatim" if same else "split",
                    "source": {"repository": "videoq-jp/videoq", "commit": commit, "path": rel, "sha256": sha(src)},
                    "inventory": {"row": row["path"], "classification": row["classification"], "extraction": row["extraction"], "reason": row["reason"]},
                    "non_author_check": "clean",
                    "coauthored_by_trailers": sorted(set(coauth.get(rel, []))),
                })
                if not same:
                    e["changes"] = SPLIT_CHANGES[rel]
            entries.append(e)
    entries.sort(key=lambda e: e["path"])
    out = {
        "issue": "E09-03",
        "source": {"repository": "https://github.com/videoq-jp/videoq", "commit": commit},
        "license_note": "Copied parts are the author's own VideoQ code, which the author permitted to be provided under MIT (docs/legal/third-party-licenses.md 2.1, ADR-049). Files with non-author commits or lines (E09-01 inventory section 8) were not copied.",
        "counts": {m: sum(1 for e in entries if e["mode"] == m) for m in ("verbatim", "split", "new")},
        "files": entries,
    }
    with open(os.path.join(SPIKE, "PROVENANCE.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print(json.dumps(out["counts"]))


if __name__ == "__main__":
    main()

// `node scripts/check-dependencies.mjs` (npm run deps:check, E38-04, ADR-031): unapproved-dependency check of the app.
//
// Compares package.json and package-lock.json of the app (and of its npm workspaces, if it declares any) with
// dependency-allowlist.json. A quality rule of the template (design §26.6), not a security boundary: anything that
// can run code in the project can also edit these files. Offline, no dependency: it runs before `npm ci`.
//
// Rejected (exit 1, one line per finding, naming the dependency):
//   forbidden      a package of the allowlist's "forbidden" list (another router, another state library, the old UI,
//                  ...) as a direct dependency, an override or an npm alias target. No exception can allow it: the
//                  list changes only through ADR-031.
//   unlisted       a direct dependency that is not in "packages" (and not an internal workspace package)
//   excluded       a direct dependency that the allowlist "excluded" (parts of the source app the template does not take)
//   version        a declaration other than the exact allowlisted version (no ranges; `npm:<alias_of>@<version>`
//                  for an npm alias)
//   section        dependencies / devDependencies / optionalDependencies / peerDependencies other than the allowlisted
//                  dependency_type. npm 7+ installs the root's (and each workspace's) peerDependencies like direct
//                  dependencies, so peers get every check here; no allowlisted package has dependency_type
//                  peerDependencies, so a declared peer fails ([section], [unlisted] or [forbidden]) unless excepted
//   override       an "overrides" entry that the allowlist does not inherit or add, or with another value
//   lockfile       the lockfile is missing, not lockfileVersion 2/3, out of date with package.json, or installs a
//                  direct dependency at another version (or another package behind an alias)
//   peer           a "peer_constraints" pair present in the lockfile whose installed peer does not satisfy the range
//                  the lockfile records for the package (npm's nested lookup)
//   exception      an exception that is expired (after its "expires" day), malformed, or names a forbidden package
// An exception ("exceptions": name, version, dependency_type, reason, approver, expires YYYY-MM-DD, valid through
// that day in UTC, the same format as the audit exceptions of ADR-048) allows one declaration that would otherwise be
// unlisted, excluded, a version or a section mismatch, or an unapproved override. An exception that matches nothing
// is reported as a notice, not a failure.
// Exit 2: usage error, or an allowlist / package.json / lockfile that cannot be read (a corrupted allowlist never passes).
//
// Ideas shared with the repository's own checks (not imported: the app is its own project and ships without them):
// npm's nested node_modules lookup and the alias parsing of scripts/ci/lockfile.ts and check-forbidden-deps.ts, the
// exception format of scripts/ci/audit-deps.ts. scripts/framework/check_starter_allowlist.py (repository only) checks
// the allowlist itself against the pinned source app; this script checks the app against the allowlist.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

/**
 * @typedef {{ name: string, version: string, dependency_type: string, alias_of?: string }} AllowedPackage
 * @typedef {{ name: string, reason: string }} ForbiddenEntry
 * @typedef {{ name: string, version: string, dependency_type: string, reason: string, approver: string, expires: string, issue?: string }} DependencyException
 * @typedef {{ key: string, value: string, decision?: string }} OverrideRule
 * @typedef {{ package: string, peer: string }} PeerConstraint
 * @typedef {{
 *   packages: AllowedPackage[],
 *   excluded: { name: string, reason: string }[],
 *   forbidden: ForbiddenEntry[],
 *   exceptions: DependencyException[],
 *   overrides: OverrideRule[],
 *   peer_constraints: PeerConstraint[],
 * }} Allowlist
 * @typedef {{ name?: string, version?: string, link?: boolean, resolved?: string, peerDependencies?: Record<string, string>, dependencies?: Record<string, string>, devDependencies?: Record<string, string>, optionalDependencies?: Record<string, string>, peerDependenciesMeta?: Record<string, { optional?: boolean }> }} LockEntry
 * @typedef {{ lockfileVersion?: number, packages?: Record<string, LockEntry> }} Lockfile
 * @typedef {{ name?: string, workspaces?: unknown, dependencies?: Record<string, string>, devDependencies?: Record<string, string>, optionalDependencies?: Record<string, string>, peerDependencies?: Record<string, string>, peerDependenciesMeta?: Record<string, { optional?: boolean }>, overrides?: Record<string, unknown> }} Manifest
 * @typedef {{ kind: string, name: string, where: string, message: string }} Finding
 * @typedef {{ findings: Finding[], notices: string[], checked: number }} CheckResult
 */

// peerDependencies count as direct dependencies: npm 7 and later installs the project's own peers.
export const SECTIONS = /** @type {const} */ (["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]);
const EXCEPTION_TYPES = new Set([...SECTIONS, "overrides"]);
const EXACT = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;

export class AllowlistError extends Error {}

// ---------------------------------------------------------------------------------------------------------------
// allowlist

/**
 * Reads and validates the parts of the allowlist this check uses. Throws AllowlistError on anything malformed.
 * @param {unknown} raw
 * @returns {Allowlist}
 */
export function parseAllowlist(raw) {
  /** @type {string[]} */
  const errors = [];
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new AllowlistError("the allowlist is not a JSON object");
  const al = /** @type {Record<string, unknown>} */ (raw);
  /** @param {string} key */
  const list = (key) => {
    const v = al[key] ?? (key === "exceptions" || key === "forbidden" ? [] : undefined);
    if (!Array.isArray(v)) {
      errors.push(`"${key}" must be an array`);
      return [];
    }
    const items = /** @type {unknown[]} */ (v);
    return /** @type {Record<string, unknown>[]} */ (items.filter((x) => typeof x === "object" && x !== null));
  };
  /** @param {Record<string, unknown>} o @param {string} k */
  const str = (o, k) => (typeof o[k] === "string" && /** @type {string} */ (o[k]).trim() !== "" ? /** @type {string} */ (o[k]) : undefined);

  const packages = list("packages").map((p, i) => {
    const name = str(p, "name"), version = str(p, "version"), type = str(p, "dependency_type");
    if (!name || !version || !type) errors.push(`packages[${i}] needs name, version and dependency_type`);
    else if (!EXACT.test(version)) errors.push(`packages[${i}] ${name}: version ${version} is not an exact version`);
    else if (!EXCEPTION_TYPES.has(type)) errors.push(`packages[${i}] ${name}: unknown dependency_type ${type}`);
    const alias = str(p, "alias_of");
    return { name: name ?? "", version: version ?? "", dependency_type: type ?? "", ...(alias ? { alias_of: alias } : {}) };
  });
  const names = packages.map((p) => p.name);
  const dup = names.filter((n, i) => names.indexOf(n) !== i);
  if (dup.length) errors.push(`packages lists ${[...new Set(dup)].join(", ")} more than once`);

  const excluded = list("excluded").map((p, i) => {
    const name = str(p, "name");
    if (!name) errors.push(`excluded[${i}] needs a name`);
    return { name: name ?? "", reason: str(p, "reason") ?? "" };
  });
  const forbidden = list("forbidden").map((p, i) => {
    const name = str(p, "name"), reason = str(p, "reason");
    if (!name || !reason) errors.push(`forbidden[${i}] needs name and reason`);
    else if (name.indexOf("*") !== -1 && name.indexOf("*") !== name.length - 1) errors.push(`forbidden[${i}] ${name}: "*" is allowed only at the end`);
    return { name: name ?? "", reason: reason ?? "" };
  });
  const exceptions = list("exceptions").map((e, i) => {
    const ex = {
      name: str(e, "name") ?? "",
      version: str(e, "version") ?? "",
      dependency_type: str(e, "dependency_type") ?? "",
      reason: str(e, "reason") ?? "",
      approver: str(e, "approver") ?? "",
      expires: str(e, "expires") ?? "",
      ...(str(e, "issue") ? { issue: str(e, "issue") } : {}),
    };
    const where = `exceptions[${i}]${ex.name ? ` ${ex.name}` : ""}`;
    if (!ex.name || !ex.version || !ex.reason || !ex.approver || !ex.expires)
      errors.push(`${where} needs name, version, dependency_type, reason, approver and expires`);
    if (ex.dependency_type && !EXCEPTION_TYPES.has(ex.dependency_type)) errors.push(`${where}: dependency_type must be one of ${[...EXCEPTION_TYPES].join(", ")}`);
    if (ex.expires && !validDay(ex.expires)) errors.push(`${where}: expires must be a date YYYY-MM-DD`);
    if (EMAIL.test(ex.approver)) errors.push(`${where}: approver must be a role or account name, not an email address`);
    return ex;
  });

  const ov = al.overrides;
  // "overrides" groups its rules by origin (inherited from the source app, added for the template); the origin does
  // not matter here, only "decision": "inherit" or no decision allows the override, any other decision drops it.
  /** @type {OverrideRule[]} */
  const overrides = [];
  if (typeof ov !== "object" || ov === null || Array.isArray(ov)) errors.push('"overrides" must be an object');
  else {
    for (const [k, v] of Object.entries(ov)) {
      if (!Array.isArray(v)) { errors.push(`overrides.${k} must be an array`); continue; }
      for (const [i, o] of /** @type {unknown[]} */ (v).entries()) {
        const r = /** @type {Record<string, unknown>} */ (o ?? {});
        const key = str(r, "key"), value = str(r, "value");
        if (!key || !value) errors.push(`overrides.${k}[${i}] needs key and value`);
        else overrides.push({ key, value, ...(str(r, "decision") ? { decision: str(r, "decision") } : {}) });
      }
    }
  }
  const peer_constraints = list("peer_constraints").map((p, i) => {
    const pkg = str(p, "package"), peer = str(p, "peer");
    if (!pkg || !peer) errors.push(`peer_constraints[${i}] needs package and peer`);
    return { package: pkg ?? "", peer: peer ?? "" };
  });
  if (errors.length) throw new AllowlistError(errors.join("; "));
  return { packages, excluded, forbidden, exceptions, overrides, peer_constraints };
}

/** @param {string} day */
function validDay(day) {
  if (!DAY.test(day)) return false;
  const d = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day;
}

/** @param {Allowlist} al @param {string} name */
export function forbiddenEntry(al, name) {
  return al.forbidden.find((f) => (f.name.endsWith("*") ? name.startsWith(f.name.slice(0, -1)) : name === f.name));
}

/** The package an npm alias installs (`npm:@typescript/typescript6@6.0.2` -> name and version). */
export function parseAlias(/** @type {string} */ spec) {
  const m = /^npm:((?:@[^/@]+\/)?[^@]+)(?:@(.*))?$/.exec(spec);
  return m ? { name: m[1] ?? "", range: m[2] ?? "" } : undefined;
}

/** True for a dependency on a package of the same project (`file:`, `link:`, `workspace:`, or a workspace name). */
function internalSpec(/** @type {string} */ spec) {
  return /^(?:file|link|workspace):/.test(spec);
}

// ---------------------------------------------------------------------------------------------------------------
// semver ranges (the subset npm writes in peerDependencies: x-ranges, ^ ~ > >= < <= =, hyphen ranges, ||)

/** @typedef {{ major: number, minor: number, patch: number, pre: (string|number)[] }} SemVer */

/** @param {string} v @returns {SemVer | undefined} */
export function parseVersion(v) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(v.trim());
  if (!m) return undefined;
  const pre = m[4] ? m[4].split(".").map((x) => (/^\d+$/.test(x) ? Number(x) : x)) : [];
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]), pre };
}

/** @param {SemVer} a @param {SemVer} b */
function compare(a, b) {
  for (const k of /** @type {const} */ (["major", "minor", "patch"])) if (a[k] !== b[k]) return a[k] < b[k] ? -1 : 1;
  if (!a.pre.length || !b.pre.length) return a.pre.length === b.pre.length ? 0 : a.pre.length ? -1 : 1;
  for (let i = 0; i < Math.max(a.pre.length, b.pre.length); i++) {
    const x = a.pre[i], y = b.pre[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    if (x === y) continue;
    if (typeof x === "number" && typeof y === "number") return x < y ? -1 : 1;
    if (typeof x === "number") return -1;
    if (typeof y === "number") return 1;
    return x < y ? -1 : 1;
  }
  return 0;
}

/**
 * A partial version (`5`, `5.9`, `5.9.x`, `*`) as [major, minor, patch] with undefined for a wildcard.
 * @param {string} s
 */
function partial(s) {
  if (s === "" || s === "*" || s === "x" || s === "X") return { parts: [undefined, undefined, undefined], pre: [] };
  const m = /^v?(\d+|[xX*])(?:\.(\d+|[xX*]))?(?:\.(\d+|[xX*]))?(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(s);
  if (!m) return undefined;
  const n = (/** @type {string | undefined} */ x) => (x === undefined || /^[xX*]$/.test(x) ? undefined : Number(x));
  const parts = [n(m[1]), n(m[2]), n(m[3])];
  // a wildcard makes every later part a wildcard
  for (let i = 1; i < 3; i++) if (parts[i - 1] === undefined) parts[i] = undefined;
  return { parts, pre: m[4] ? m[4].split(".").map((x) => (/^\d+$/.test(x) ? Number(x) : x)) : [] };
}

/** @typedef {{ op: string, v: SemVer }} Comparator */

/** @param {number} a @param {number} b @param {number} c @param {(string|number)[]} [pre] @returns {SemVer} */
const sv = (a, b, c, pre = []) => ({ major: a, minor: b, patch: c, pre });

/**
 * One comparator token as comparators (an x-range or ^/~ becomes a lower and an upper bound).
 * @param {string} op @param {string} body @returns {Comparator[] | undefined}
 */
function expand(op, body) {
  const p = partial(body);
  if (!p) return undefined;
  const [M, m, pt] = p.parts;
  if (M === undefined) return op === "<" || op === ">" ? [{ op: "<", v: sv(0, 0, 0, [0]) }] : [];
  const lo = sv(M, m ?? 0, pt ?? 0, p.pre);
  const full = m !== undefined && pt !== undefined;
  const nextUp = m === undefined ? sv(M + 1, 0, 0, [0]) : sv(M, m + 1, 0, [0]);
  switch (op) {
    case "^": {
      const up = M > 0 || m === undefined ? sv(M + 1, 0, 0, [0]) : (m ?? 0) > 0 || pt === undefined ? sv(0, (m ?? 0) + 1, 0, [0]) : sv(0, 0, (pt ?? 0) + 1, [0]);
      return [{ op: ">=", v: lo }, { op: "<", v: up }];
    }
    case "~":
      return [{ op: ">=", v: lo }, { op: "<", v: nextUp }];
    case "":
    case "=":
      return full ? [{ op: "=", v: lo }] : [{ op: ">=", v: lo }, { op: "<", v: nextUp }];
    case ">=":
      return [{ op: ">=", v: lo }];
    case "<":
      return [{ op: "<", v: lo }];
    case ">":
      return full ? [{ op: ">", v: lo }] : [{ op: ">=", v: nextUp }];
    case "<=":
      return full ? [{ op: "<=", v: lo }] : [{ op: "<", v: nextUp }];
    default:
      return undefined;
  }
}

/**
 * Whether `version` satisfies the npm `range`; undefined when the range uses syntax this subset does not read.
 * A prerelease version matches only a comparator set that names a prerelease of the same major.minor.patch (npm).
 * @param {string} version @param {string} range @returns {boolean | undefined}
 */
export function satisfies(version, range) {
  const v = parseVersion(version);
  if (!v) return undefined;
  let unknown = false;
  for (const alt of range.split("||")) {
    const text = alt.trim().replace(/(\^|~|>=|<=|>|<|=)\s+/g, "$1");
    /** @type {Comparator[]} */
    const set = [];
    const hyphen = /^(\S+)\s+-\s+(\S+)$/.exec(text);
    if (hyphen) {
      const a = expand(">=", hyphen[1] ?? ""), b = expand("<=", hyphen[2] ?? "");
      if (!a || !b) { unknown = true; continue; }
      set.push(...a, ...b);
    } else {
      let bad = false;
      for (const tok of text.split(/\s+/).filter(Boolean)) {
        const m = /^(\^|~|>=|<=|>|<|=)?(.*)$/.exec(tok);
        const c = expand(m?.[1] ?? "", m?.[2] ?? "");
        if (!c) { bad = true; break; }
        set.push(...c);
      }
      if (bad) { unknown = true; continue; }
    }
    const ok = set.every(({ op, v: b }) => {
      const r = compare(v, b);
      return op === "=" ? r === 0 : op === ">=" ? r >= 0 : op === ">" ? r > 0 : op === "<" ? r < 0 : r <= 0;
    });
    const preOk = !v.pre.length || set.some(({ v: b }) => b.pre.length > 0 && !(b.pre.length === 1 && b.pre[0] === 0) && b.major === v.major && b.minor === v.minor && b.patch === v.patch);
    if (ok && preOk) return true;
  }
  return unknown ? undefined : false;
}

// ---------------------------------------------------------------------------------------------------------------
// lockfile

/** npm's lookup of `dep` required from the lockfile entry at `from` (nearest node_modules first). */
export function resolveInLock(/** @type {Lockfile} */ lock, /** @type {string} */ from, /** @type {string} */ dep) {
  const pk = lock.packages ?? {};
  let base = from;
  for (;;) {
    const candidate = `${base ? `${base}/` : ""}node_modules/${dep}`;
    if (pk[candidate]) return candidate;
    if (!base) return undefined;
    const i = base.lastIndexOf("/node_modules/");
    base = i >= 0 ? base.slice(0, i) : "";
  }
}

/** @param {Record<string, unknown>} overrides @param {string} [prefix] @returns {{ key: string, value: unknown }[]} */
function flattenOverrides(overrides, prefix = "") {
  /** @type {{ key: string, value: unknown }[]} */
  const out = [];
  for (const [k, v] of Object.entries(overrides)) {
    const key = prefix ? `${prefix} > ${k}` : k;
    if (typeof v === "object" && v !== null && !Array.isArray(v)) {
      const { ".": self, ...rest } = /** @type {Record<string, unknown>} */ (v);
      if (self !== undefined) out.push({ key, value: self });
      out.push(...flattenOverrides(rest, key));
    } else out.push({ key, value: v });
  }
  return out;
}

/** `ws@8` -> `ws`, `@vitest/browser` -> `@vitest/browser`, `miniflare > sharp` -> `sharp`. */
function overrideTarget(/** @type {string} */ key) {
  const last = key.split(" > ").pop() ?? key;
  return last.replace(/(?<=.)@.*$/, "");
}

// ---------------------------------------------------------------------------------------------------------------
// the check

/**
 * @param {{
 *   allowlist: Allowlist,
 *   manifests: { where: string, manifest: Manifest }[],
 *   lockfile: Lockfile | undefined,
 *   today: string,
 * }} input  manifests[0] is the root package.json; the others are its npm workspaces
 * @returns {CheckResult}
 */
export function checkDependencies({ allowlist: al, manifests, lockfile, today }) {
  /** @type {Finding[]} */
  const findings = [];
  /** @type {string[]} */
  const notices = [];
  /** @param {string} kind @param {string} name @param {string} where @param {string} message */
  const report = (kind, name, where, message) => findings.push({ kind, name, where, message });
  const allowed = new Map(al.packages.map((p) => [p.name, p]));
  const excluded = new Map(al.excluded.map((p) => [p.name, p]));
  const internal = new Set(manifests.map((m) => m.manifest.name).filter((n) => typeof n === "string"));
  /** @type {Set<DependencyException>} */
  const used = new Set();

  // exceptions: expired or naming a forbidden package
  const active = al.exceptions.filter((e) => {
    const f = forbiddenEntry(al, e.name);
    if (f) { report("exception", e.name, "dependency-allowlist.json", `names a forbidden package (${f.reason}); forbidden packages cannot be excepted (change ADR-031 instead)`); return false; }
    if (e.expires < today) { report("exception", e.name, "dependency-allowlist.json", `expired on ${e.expires} (reason: ${e.reason}; approver: ${e.approver}). Remove the dependency, or renew the exception with a new review`); return false; }
    return true;
  });
  /** @param {string} name @param {string} version @param {string} type */
  const excepted = (name, version, type) => {
    const e = active.find((x) => x.name === name && x.version === version && x.dependency_type === type);
    if (e) used.add(e);
    return e;
  };

  let checked = 0;
  for (const { where, manifest } of manifests) {
    for (const section of SECTIONS) {
      for (const [name, spec] of Object.entries(manifest[section] ?? {})) {
        checked++;
        if (typeof spec !== "string") { report("version", name, `${where} ${section}`, "the version is not a string"); continue; }
        const alias = parseAlias(spec);
        const f = forbiddenEntry(al, name) ?? (alias ? forbiddenEntry(al, alias.name) : undefined);
        if (f) { report("forbidden", alias && forbiddenEntry(al, alias.name) ? `${name} (npm:${alias.name})` : name, `${where} ${section}`, `forbidden: ${f.reason}`); continue; }
        if (internalSpec(spec) || (internal.has(name) && !alias)) continue; // a package of this project, not from the registry
        const declared = alias ? alias.range : spec;
        const p = allowed.get(name);
        if (!p) {
          if (excepted(name, declared, section)) continue;
          const x = excluded.get(name);
          if (x) report("excluded", name, `${where} ${section}`, `excluded by the allowlist (${x.reason}). Not approved for the app`);
          else report("unlisted", name, `${where} ${section}`, `${spec} is not in dependency-allowlist.json. Add it through ADR-031 (reason, compatibility, license, tests) or register a dated exception`);
          continue;
        }
        const want = p.alias_of ? `npm:${p.alias_of}@${p.version}` : p.version;
        if (spec !== want) {
          if (!excepted(name, declared, section))
            report("version", name, `${where} ${section}`, `declares ${spec}, the allowlist pins ${want} (exact, no range)`);
          continue;
        }
        if (p.dependency_type !== section && !excepted(name, declared, section))
          report("section", name, `${where} ${section}`, `belongs in ${p.dependency_type} (allowlist dependency_type)`);
      }
    }
  }

  // overrides (root package.json only: npm ignores them in workspaces)
  const root = manifests[0]?.manifest ?? {};
  const rootDeps = { ...root.dependencies, ...root.devDependencies, ...root.optionalDependencies };
  const kept = new Map(al.overrides.filter((o) => (o.decision ?? "inherit") === "inherit").map((o) => [o.key, o]));
  const dropped = new Map(al.overrides.filter((o) => (o.decision ?? "inherit") !== "inherit").map((o) => [o.key, o]));
  for (const { key, value } of flattenOverrides(root.overrides ?? {})) {
    const target = overrideTarget(key);
    const val = typeof value === "string" ? value : JSON.stringify(value);
    const alias = typeof value === "string" ? parseAlias(value) : undefined;
    const f = forbiddenEntry(al, target) ?? (alias ? forbiddenEntry(al, alias.name) : undefined);
    if (f) { report("forbidden", key, "package.json overrides", `forbidden: ${f.reason}`); continue; }
    if (excepted(key, val, "overrides")) continue;
    const pinned = allowed.get(target);
    if (pinned?.dependency_type === "overrides" && key === target && val === pinned.version) continue;
    const rule = kept.get(key);
    if (!rule) {
      report("override", key, "package.json overrides", dropped.has(key) ? `the allowlist does not take this override (decision: ${dropped.get(key)?.decision})` : `${val} is not an override of the allowlist`);
      continue;
    }
    if (val === rule.value) continue;
    // "$<name>" pins the override to the app's own direct dependency (npm requires it to be one), which this check
    // already holds to the exact allowlisted version; it must still fall inside the inherited range.
    if (val === `$${target}` && typeof rootDeps[target] === "string") {
      const own = allowed.get(target);
      const ok = own ? satisfies(own.version, rule.value) : undefined;
      if (ok !== false || rule.value === `$${target}`) continue;
      report("override", key, "package.json overrides", `$${target} is ${own?.version ?? "?"}, outside the inherited ${rule.value}`);
      continue;
    }
    report("override", key, "package.json overrides", `value ${val}, the allowlist has ${rule.value}`);
  }

  // lockfile
  if (!lockfile) report("lockfile", "package-lock.json", "package-lock.json", "missing: commit the lockfile (npm install --ignore-scripts)");
  else if (![2, 3].includes(lockfile.lockfileVersion ?? 0) || typeof lockfile.packages !== "object" || lockfile.packages === null)
    report("lockfile", "package-lock.json", "package-lock.json", `lockfileVersion ${String(lockfile.lockfileVersion)} without "packages": regenerate it with npm 7 or later`);
  else {
    const pk = lockfile.packages;
    const top = pk[""] ?? {};
    for (const section of SECTIONS) {
      const a = JSON.stringify(Object.entries(/** @type {Record<string, string>} */ (root[/** @type {keyof Manifest} */ (section)] ?? {})).sort());
      const b = JSON.stringify(Object.entries(/** @type {Record<string, string>} */ (top[/** @type {keyof LockEntry} */ (section)] ?? {})).sort());
      if (a !== b) report("lockfile", section, "package-lock.json", `${section} differ from package.json: the lockfile is out of date (npm install --ignore-scripts)`);
    }
    for (const section of SECTIONS) {
      for (const [name, spec] of Object.entries(root[section] ?? {})) {
        if (typeof spec !== "string" || internalSpec(spec) || internal.has(name) || forbiddenEntry(al, name)) continue;
        const e = pk[`node_modules/${name}`];
        if (!e) {
          // npm does not install an optional peer that nothing else needs
          if (!(section === "peerDependencies" && root.peerDependenciesMeta?.[name]?.optional))
            report("lockfile", name, "package-lock.json", "not installed by the lockfile (npm install --ignore-scripts)");
          continue;
        }
        if (e.link) continue;
        const alias = parseAlias(spec);
        const realName = e.name ?? name;
        const wantName = alias ? alias.name : name;
        if (realName !== wantName) report("lockfile", name, "package-lock.json", `installs ${realName}, package.json asks for ${wantName}`);
        const want = alias ? alias.range : spec;
        if (EXACT.test(want) && e.version !== want) report("lockfile", name, "package-lock.json", `installs ${e.version ?? "?"}, package.json pins ${want}`);
        else if (allowed.get(name) && e.version !== allowed.get(name)?.version && !excepted(name, e.version ?? "", section))
          report("lockfile", name, "package-lock.json", `installs ${e.version ?? "?"}, the allowlist pins ${allowed.get(name)?.version ?? "?"}`);
      }
    }
    // peer rules: wherever the lockfile installs the package, its peer must resolve to a version in the recorded range
    for (const pc of al.peer_constraints) {
      for (const [path, e] of Object.entries(pk)) {
        if (!path.endsWith(`node_modules/${pc.package}`) || e.link) continue;
        const range = e.peerDependencies?.[pc.peer];
        if (range === undefined) continue;
        const at = resolveInLock(lockfile, path, pc.peer);
        if (!at) {
          if (!e.peerDependenciesMeta?.[pc.peer]?.optional) report("peer", `${pc.package} -> ${pc.peer}`, path, `peer ${pc.peer} ${range} is not installed`);
          continue;
        }
        const got = pk[at]?.version ?? "";
        const ok = satisfies(got, range);
        if (ok === false) report("peer", `${pc.package} -> ${pc.peer}`, path, `${pc.peer} ${got} (${at}) does not satisfy ${range}`);
        else if (ok === undefined) report("peer", `${pc.package} -> ${pc.peer}`, path, `cannot evaluate the range ${range} for ${got}`);
      }
    }
  }

  for (const e of active)
    if (!used.has(e)) notices.push(`exception ${e.name}@${e.version} (${e.dependency_type}, until ${e.expires}) matches no declaration: remove it`);
  for (const e of used) notices.push(`exception in use: ${e.name}@${e.version} (${e.dependency_type}) until ${e.expires}, approved by ${e.approver}: ${e.reason}`);
  return { findings, notices, checked };
}

// ---------------------------------------------------------------------------------------------------------------
// files

/** @param {string} path */
function readJson(path) {
  return /** @type {unknown} */ (JSON.parse(readFileSync(path, "utf8")));
}

/**
 * The workspace package.json files of a manifest's "workspaces" (`dir/*`, `dir/name`, `!dir/name`).
 * @param {string} dir @param {Manifest} manifest
 */
export function workspaceManifests(dir, manifest) {
  const patterns = Array.isArray(manifest.workspaces) ? manifest.workspaces.filter((x) => typeof x === "string") : [];
  const negated = new Set(patterns.filter((p) => p.startsWith("!")).map((p) => p.slice(1).replace(/\/$/, "")));
  /** @type {string[]} */
  const dirs = [];
  for (const p of patterns.filter((x) => !x.startsWith("!"))) {
    const clean = p.replace(/\/$/, "");
    if (clean.endsWith("/*")) {
      const base = clean.slice(0, -2);
      if (!existsSync(join(dir, base))) continue;
      for (const d of readdirSync(join(dir, base), { withFileTypes: true })) if (d.isDirectory()) dirs.push(`${base}/${d.name}`);
    } else if (!/[*?[\]{}]/.test(clean)) dirs.push(clean);
    else throw new AllowlistError(`workspace pattern ${p} is not supported (use dir/* or dir/name)`);
  }
  return dirs.filter((d) => !negated.has(d) && existsSync(join(dir, d, "package.json"))).sort().map((d) => `${d}/package.json`);
}

/**
 * Reads the project at `dir` and runs the check.
 * @param {{ dir: string, allowlistPath?: string, today?: string }} opts
 */
export function checkProject({ dir, allowlistPath, today }) {
  const alPath = allowlistPath ?? join(dir, "dependency-allowlist.json");
  /** @type {unknown} */
  let raw;
  try {
    raw = readJson(alPath);
  } catch (e) {
    throw new AllowlistError(`cannot read ${alPath}: ${/** @type {Error} */ (e).message}`);
  }
  const allowlist = parseAllowlist(raw);
  /** @param {string} rel */
  const manifest = (rel) => {
    try {
      const m = readJson(join(dir, rel));
      if (typeof m !== "object" || m === null) throw new Error("not a JSON object");
      return /** @type {Manifest} */ (m);
    } catch (e) {
      throw new AllowlistError(`cannot read ${rel}: ${/** @type {Error} */ (e).message}`);
    }
  };
  const root = manifest("package.json");
  const manifests = [{ where: "package.json", manifest: root }, ...workspaceManifests(dir, root).map((rel) => ({ where: rel, manifest: manifest(rel) }))];
  const lockPath = join(dir, "package-lock.json");
  /** @type {Lockfile | undefined} */
  let lockfile;
  if (existsSync(lockPath)) {
    try {
      lockfile = /** @type {Lockfile} */ (readJson(lockPath));
    } catch (e) {
      throw new AllowlistError(`cannot read package-lock.json: ${/** @type {Error} */ (e).message}`);
    }
  }
  return checkDependencies({ allowlist, manifests, lockfile, today: today ?? new Date().toISOString().slice(0, 10) });
}

/** @param {string[]} argv @returns {number} exit code */
export function main(argv, out = process.stdout, err = process.stderr) {
  /** @type {{ dir: string, allowlistPath?: string, today?: string }} */
  const opts = { dir: resolve(dirname(fileURLToPath(import.meta.url)), "..") };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], v = argv[i + 1];
    if ((a === "--dir" || a === "--allowlist" || a === "--today") && v !== undefined) {
      if (a === "--dir") opts.dir = resolve(v);
      else if (a === "--allowlist") opts.allowlistPath = resolve(v);
      else if (!validDay(v)) { err.write(`deps:check: --today needs YYYY-MM-DD, got ${v}\n`); return 2; }
      else opts.today = v;
      i++;
    } else {
      err.write("usage: node scripts/check-dependencies.mjs [--dir <project>] [--allowlist <file>] [--today YYYY-MM-DD]\n");
      return 2;
    }
  }
  /** @type {CheckResult} */
  let result;
  try {
    result = checkProject(opts);
  } catch (e) {
    if (!(e instanceof AllowlistError)) throw e;
    err.write(`deps:check: ${e.message}\n`);
    return 2;
  }
  const rel = relative(process.cwd(), opts.dir) || ".";
  for (const n of result.notices) out.write(`deps:check: notice: ${n}\n`);
  if (result.findings.length) {
    err.write(`deps:check: ${result.findings.length} unapproved dependency finding(s) in ${rel} (dependency-allowlist.json, ADR-031):\n`);
    for (const f of result.findings) err.write(`  - [${f.kind}] ${f.name} (${f.where}): ${f.message}\n`);
    return 1;
  }
  out.write(`deps:check: ${result.checked} direct dependencies of ${rel} match dependency-allowlist.json\n`);
  return 0;
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2));

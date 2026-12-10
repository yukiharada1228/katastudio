// Semantic versions (semver.org 2.0.0, without build metadata as the ADR-023 manifest requires) and the restricted
// range form of `coreCompatibility`: one exact version, `>=A`, or `>=A <B`. Nothing else (`^`, `~`, `x`, `*`, `||`)
// is evaluated, so a range is read the same way by every tool and never widens silently (ADR-023 (2)).

const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?$/;

export interface Semver {
  major: number;
  minor: number;
  patch: number;
  prerelease: (string | number)[];
}

export function parseSemver(s: string): Semver | null {
  const m = SEMVER.exec(s);
  if (!m) return null;
  const nums = [m[1], m[2], m[3]].map(Number);
  if (nums.some((n) => !Number.isSafeInteger(n))) return null;
  return {
    major: nums[0]!,
    minor: nums[1]!,
    patch: nums[2]!,
    prerelease: m[4] === undefined ? [] : m[4].split('.').map((p) => (/^\d+$/.test(p) ? Number(p) : p)),
  };
}

/** Precedence (semver §11). Throws on an invalid version: callers pass versions the contracts already validated. */
export function compareSemver(a: string, b: string): number {
  const x = parseSemver(a), y = parseSemver(b);
  if (!x || !y) throw new RangeError('compareSemver: invalid version');
  for (const k of ['major', 'minor', 'patch'] as const) if (x[k] !== y[k]) return x[k] < y[k] ? -1 : 1;
  // A release has higher precedence than any of its pre-releases.
  if (x.prerelease.length === 0 && y.prerelease.length === 0) return 0;
  if (x.prerelease.length === 0) return 1;
  if (y.prerelease.length === 0) return -1;
  for (let i = 0; i < Math.max(x.prerelease.length, y.prerelease.length); i++) {
    const p = x.prerelease[i], q = y.prerelease[i];
    if (p === undefined) return -1;
    if (q === undefined) return 1;
    if (p === q) continue;
    if (typeof p === 'number' && typeof q === 'number') return p < q ? -1 : 1;
    if (typeof p === 'number') return -1;
    if (typeof q === 'number') return 1;
    return p < q ? -1 : 1;
  }
  return 0;
}

export const isPrerelease = (v: string): boolean => (parseSemver(v)?.prerelease.length ?? 0) > 0;

export type RangeCheck = { ok: true; satisfied: boolean } | { ok: false };

/** Whether `version` is in `range` (`A`, `>=A` or `>=A <B`). `{ ok: false }` for a range outside that form. */
export function satisfies(version: string, range: string): RangeCheck {
  if (parseSemver(version) === null) return { ok: false };
  if (parseSemver(range) !== null) return { ok: true, satisfied: compareSemver(version, range) === 0 };
  const m = /^>=(\S+)(?: <(\S+))?$/.exec(range);
  if (!m || parseSemver(m[1]!) === null || (m[2] !== undefined && parseSemver(m[2]) === null)) return { ok: false };
  const lower = compareSemver(version, m[1]!) >= 0;
  const upper = m[2] === undefined || compareSemver(version, m[2]) < 0;
  return { ok: true, satisfied: lower && upper };
}

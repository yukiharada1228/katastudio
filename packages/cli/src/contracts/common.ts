// Shared field schemas of the kata contracts (ADR-023). Everything here is data only: no I/O.
import { z } from 'zod';

/** Lower-case hex SHA-256 (64 characters), as `sha256sum` prints it. */
export const Sha256Schema = z
  .string()
  .regex(/^[0-9a-f]{64}$/)
  .meta({ description: 'SHA-256 of the exact bytes, 64 lower-case hex characters' });

/** A full Git commit ID (SHA-1, 40 hex). SHA-256 repositories (64 hex) are accepted too. */
export const GitCommitSchema = z
  .string()
  .regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/)
  .meta({ description: 'full Git commit ID (40 or 64 lower-case hex characters)' });

/**
 * Semantic version without build metadata (semver.org 2.0.0). Build metadata (`+...`) is refused because two
 * versions differing only in it have the same precedence, so `name@version` would not identify one release.
 */
export const SEMVER_PATTERN =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?$/;
export const SemverSchema = z
  .string()
  .max(64)
  .regex(SEMVER_PATTERN)
  .meta({ description: 'semantic version (semver 2.0.0) without build metadata' });

/**
 * A version range in the restricted form the CLI evaluates itself: one exact version, or a lower bound
 * (`>=`) optionally followed by an exclusive upper bound (`<`), separated by one space. No `^`, `~`, `x`, `||`
 * or `*`, so that a range is read the same way by every tool and never widens silently.
 */
const V = SEMVER_PATTERN.source.slice(1, -1);
export const VERSION_RANGE_PATTERN = new RegExp(`^(?:${V}|>=${V}(?: <${V})?)$`);
export const VersionRangeSchema = z
  .string()
  .max(140)
  .regex(VERSION_RANGE_PATTERN)
  .meta({ description: 'exact version, ">=A", or ">=A <B" (no ^, ~, x, *, ||)' });

/** Lower-case kebab-case identifier (module names, capability IDs, skill names). */
export const KEBAB_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
export const KebabIdSchema = z.string().min(1).max(64).regex(KEBAB_PATTERN);

/** An npm package name (scoped or not), lower case, no path tricks. */
export const NPM_NAME_PATTERN = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;
export const NpmNameSchema = z.string().min(1).max(214).regex(NPM_NAME_PATTERN);

/** A PyPI distribution name in normalized form (PEP 503: lower case, runs of -_. collapsed to -). */
export const PYPI_NAME_PATTERN = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
export const PypiNameSchema = z.string().min(1).max(100).regex(PYPI_NAME_PATTERN);

/**
 * An exact PyPI version (PEP 440 public version, the common subset: release, optional pre/post/dev). No
 * specifiers (`>=`, `~=`, `==`), so that a manifest pins one version.
 */
export const PEP440_PATTERN = /^\d+(?:\.\d+)*(?:(?:a|b|rc)\d+)?(?:\.post\d+)?(?:\.dev\d+)?$/;
export const Pep440Schema = z.string().min(1).max(64).regex(PEP440_PATTERN);

/**
 * An environment-variable-style secret name, e.g. `BETTER_AUTH_SECRET`. Only the name: the shape has no room for a
 * value (no `=`, no lower case, no spaces), and the containing objects are strict (ADR-025).
 */
export const SECRET_NAME_PATTERN = /^[A-Z][A-Z0-9_]{0,63}$/;
export const SecretNameSchema = z
  .string()
  .regex(SECRET_NAME_PATTERN)
  .meta({ description: 'name of a secret (environment variable style); never its value' });

/** RFC 3339 UTC timestamp with a `Z` suffix, as `Date.prototype.toISOString()` prints it. */
export const UtcTimestampSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/)
  .meta({ description: 'UTC timestamp, RFC 3339 with Z' });

// No C0/C1 control characters, no bidi overrides (display spoofing), no line breaks.
// eslint-disable-next-line no-control-regex
export const SINGLE_LINE_PATTERN = /^[^\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]*$/;
// Same, but line feeds are allowed.
// eslint-disable-next-line no-control-regex
export const MULTI_LINE_PATTERN = /^[^\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]*$/;

/** Short single-line text (summaries, descriptions). */
export const SingleLineTextSchema = z.string().min(1).max(200).regex(SINGLE_LINE_PATTERN);

/** Calls `report` with the index of every item equal to an earlier one. */
export function duplicates<T>(items: readonly T[], report: (index: number) => void): void {
  const seen = new Set<T>();
  items.forEach((x, i) => {
    if (seen.has(x)) report(i);
    seen.add(x);
  });
}

// Contract version and the compatibility rule between results (ADR-014).
//
// - `schemaVersion` is an integer. Any change to what the schemas accept or to the ID rules increments it; there are
//   no "compatible minor" changes, because a reader that silently drops an unknown kind would hide relations.
// - `analyzerVersion` is `<package name>@<semver>` of the analyzer that produced the envelope.
// - Envelopes may be combined (e.g. the TypeScript and the DB analyzer for one view) only when they have the same
//   schemaVersion and revision and every analyzer name appears with a single version. Results produced where the
//   analyzer versions differ (Studio, `kata` CLI, verification) are never mixed: they are treated as results for
//   different revisions.

export const SCHEMA_VERSION = 1 as const;
export const SUPPORTED_SCHEMA_VERSIONS: readonly number[] = [SCHEMA_VERSION];

export const ANALYZER_VERSION =
  /^((?:@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*)@((?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?)$/;

export function parseAnalyzerVersion(s: string): { name: string; version: string } | null {
  const m = ANALYZER_VERSION.exec(s);
  return m?.[1] && m[2] ? { name: m[1], version: m[2] } : null;
}

export interface Generation {
  schemaVersion: number;
  analyzerVersion: string;
  revision: string;
}

export type CombineResult =
  | { ok: true }
  | { ok: false; reason: 'schema-version-mismatch' | 'revision-mismatch' | 'analyzer-version-mismatch' | 'invalid-analyzer-version'; message: string };

/** Whether results may be shown or merged together. Returns the first reason they may not. */
export function checkCombinable(results: readonly Generation[]): CombineResult {
  const first = results[0];
  if (!first) return { ok: true };
  const versions = new Map<string, string>();
  for (const r of results) {
    if (r.schemaVersion !== first.schemaVersion)
      return { ok: false, reason: 'schema-version-mismatch', message: `schemaVersion ${r.schemaVersion} != ${first.schemaVersion}` };
    if (r.revision !== first.revision)
      return { ok: false, reason: 'revision-mismatch', message: `revision ${r.revision} != ${first.revision}` };
    const a = parseAnalyzerVersion(r.analyzerVersion);
    if (!a) return { ok: false, reason: 'invalid-analyzer-version', message: `analyzerVersion ${JSON.stringify(r.analyzerVersion)} is not <name>@<semver>` };
    const seen = versions.get(a.name);
    if (seen !== undefined && seen !== a.version)
      return {
        ok: false,
        reason: 'analyzer-version-mismatch',
        message: `${a.name} appears as ${seen} and ${a.version}; results of different analyzer versions belong to different revisions`,
      };
    versions.set(a.name, a.version);
  }
  return { ok: true };
}

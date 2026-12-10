// kata search [query] (design §22.2, E32-05): the official modules of the bundled, self-verified registry
// (ADR-023). A module is available exactly when the registry ships it; the modules the design plans but the registry
// does not ship yet (P1 ai, billing, queue, and any P0 module not bundled yet) are listed as unavailable, so that
// neither a user nor Claude takes them for installable (§22.7). Reads nothing but the registry; no network.
import { z } from 'zod';
import { GitCommitSchema, KebabIdSchema, SemverSchema, SingleLineTextSchema, VersionRangeSchema } from '../contracts/common.ts';
import { defineCommand } from '../cli/command.ts';
import { MODULE_CATALOG, MODULE_PRIORITIES, type ModulePriority } from '../registry/catalog.ts';

export const QUERY_PATTERN = /^[a-z0-9][a-z0-9 _-]{0,63}$/;

const SearchRowSchema = z
  .strictObject({
    name: KebabIdSchema,
    version: SemverSchema.nullable().meta({ description: 'null when the module is not in the bundled registry' }),
    available: z.boolean(),
    priority: z.enum(MODULE_PRIORITIES).nullable().meta({ description: 'design §22.5 priority; null for a bundled module the catalog does not plan' }),
    summary: SingleLineTextSchema,
    provides: z.array(KebabIdSchema),
    requires: z.array(KebabIdSchema),
    conflicts: z.array(KebabIdSchema),
    coreCompatibility: VersionRangeSchema.nullable(),
    unavailableReason: z.enum(['not-in-bundled-registry']).nullable(),
  })
  .superRefine((r, ctx) => {
    if (r.available !== (r.version !== null) || r.available !== (r.unavailableReason === null) || r.available !== (r.coreCompatibility !== null))
      ctx.addIssue({ code: 'custom', message: 'an available module has a version and core compatibility and no unavailableReason; an unavailable one has none' });
  });

export const SearchDataSchema = z.strictObject({
  registryCommit: GitCommitSchema,
  query: z.string().regex(QUERY_PATTERN).nullable(),
  modules: z.array(SearchRowSchema),
});
export type SearchData = z.infer<typeof SearchDataSchema>;
type SearchRow = SearchData['modules'][number];

const PRIORITY_ORDER = (p: ModulePriority | null) => (p === null ? MODULE_PRIORITIES.length : MODULE_PRIORITIES.indexOf(p));

/** Semver precedence for the core part, then a release before its pre-releases, then the pre-release string. */
function compareVersions(a: string, b: string): number {
  const [ca, pa] = a.split(/-(.*)/s);
  const [cb, pb] = b.split(/-(.*)/s);
  const na = ca!.split('.').map(Number), nb = cb!.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (na[i] !== nb[i]) return na[i]! - nb[i]!;
  if (pa === undefined || pb === undefined) return pa === pb ? 0 : pa === undefined ? -1 : 1;
  return pa < pb ? -1 : pa > pb ? 1 : 0;
}

export const command = defineCommand<SearchData>({
  name: 'search',
  summary: 'List the official modules of the bundled registry and whether each is available',
  description: [
    'Lists the official modules of the registry bundled with this kata CLI. The registry is verified by SHA-256 before every command; nothing is downloaded.',
    'A module is available when the bundled registry ships it. Modules the design plans but this version does not ship (for example the P1 modules ai, billing and queue) are shown as unavailable.',
  ],
  positionals: [{ name: 'query', required: false, description: 'filter by name, summary or provided capability (letters, digits, space, - and _; up to 64 characters; case-insensitive)' }],
  options: {},
  requiresProject: false,
  dataSchema: SearchDataSchema,
  run(context, args) {
    const raw = args.positionals[0];
    const query = raw === undefined ? null : raw.normalize('NFC').trim().toLowerCase();
    if (query !== null && !QUERY_PATTERN.test(query))
      return {
        status: 'invalid-input',
        diagnostics: [{ ruleId: 'kata/invalid-query', severity: 'error', message: 'the query may use letters, digits, space, - and _ only, up to 64 characters' }],
      };

    const catalog = new Map(MODULE_CATALOG.map((c) => [c.name, c]));
    const rows: SearchRow[] = context.registry.modules.map((m) => ({
      name: m.name,
      version: m.version,
      available: true,
      priority: catalog.get(m.name)?.priority ?? null,
      summary: m.manifest.summary,
      provides: m.manifest.provides,
      requires: m.manifest.requires,
      conflicts: m.manifest.conflicts,
      coreCompatibility: m.manifest.coreCompatibility,
      unavailableReason: null,
    }));
    const bundled = new Set(rows.map((r) => r.name));
    for (const c of MODULE_CATALOG)
      if (!bundled.has(c.name))
        rows.push({ name: c.name, version: null, available: false, priority: c.priority, summary: c.summary, provides: [], requires: [], conflicts: [], coreCompatibility: null, unavailableReason: 'not-in-bundled-registry' });

    const matches = (r: SearchRow) => query === null || [r.name, r.summary, ...r.provides].some((s) => s.toLowerCase().includes(query));
    const modules = rows
      .filter(matches)
      .sort((a, b) => PRIORITY_ORDER(a.priority) - PRIORITY_ORDER(b.priority) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) || compareVersions(b.version ?? '0.0.0', a.version ?? '0.0.0'));
    return { status: 'ok', diagnostics: [], data: { registryCommit: context.registry.registryCommit, query, modules } };
  },
  render(result) {
    const d = result.data;
    if (!d) return [];
    const table = d.modules.map((m) => [m.name, m.version ?? '-', m.available ? 'available' : `unavailable (${m.priority ?? '-'}, not in the bundled registry)`, m.summary]);
    const head = ['NAME', 'VERSION', 'STATUS', 'SUMMARY'];
    const widths = head.map((h, i) => Math.max(h.length, ...table.map((r) => r[i]!.length)));
    const line = (r: string[]) => r.map((c, i) => (i === r.length - 1 ? c : c.padEnd(widths[i]!))).join('  ');
    return [`Bundled registry ${d.registryCommit.slice(0, 12)}${d.query === null ? '' : `, query "${d.query}"`}`, line(head), ...table.map(line), ...(table.length === 0 ? ['(no module matches)'] : [])];
  },
});

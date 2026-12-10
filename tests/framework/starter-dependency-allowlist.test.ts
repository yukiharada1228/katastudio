// E38-01 (ADR-031): the starter dependency allowlist is complete, pinned and consistent with the VideoQ inventory.
// The comparison against the VideoQ commit itself (lockfile, imports, overrides, peers, premises) needs an export of
// that commit (scripts/framework/check_starter_allowlist.py) and the license texts need the npm registry
// (scripts/framework/check_starter_licenses.py); this test checks what can be checked without either.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type Cls = 'core' | 'optional' | 'excluded';
interface Declared { manifest: string; section: string; range: string; resolved: string | null }
interface VideoqRecord { declared: Declared[]; lockfile_versions: string[]; licenses: string[]; import_files: number; import_files_extracted: number }
interface Pkg {
  name: string;
  classification: Cls;
  version: string;
  version_basis: string;
  license: string;
  dependency_type: string;
  usage: string;
  reason: string;
  module?: string;
  note?: string;
  alias_of?: string;
  videoq?: VideoqRecord;
  license_text?: { files: string[]; recognised: string[]; status: string };
  license_approval?: 'pending-owner';
}
interface Allowlist {
  schema_version: number;
  issue: string;
  adr: string;
  source: { repository: string; commit: string; lockfile_sha256: string; inventory: string };
  policy: { pinning: string; unlisted_direct_dependency: string; excluded_direct_dependency: string; version_mismatch: string; allowed_direct_licenses: string[]; licenses_pending_owner: Record<string, string>; license_scope: string };
  packages: Pkg[];
  workspace_packages: { name: string; classification: Cls; videoq: VideoqRecord }[];
  excluded: { name: string; reason: string; videoq: VideoqRecord; non_import_uses?: { kind: string; manifest?: string; script?: string; files: string[] }[]; on_extraction?: string }[];
  pending: { name: string; adr: string; reason: string }[];
  overrides: { videoq: { key: string; value: string; in_starter_closure: boolean; decision: string; reason: string }[]; added: { key: string; value: string; reason: string }[] };
  peer_constraints: { package: string; peer: string; videoq_range: string }[];
  multiple_versions: { name: string; videoq: { root: string; declared: Record<string, string> }; handling: string }[];
  closure: { packages: number; licenses: Record<string, number>; not_permissive: Record<string, string[]> };
  closure_license_notes: Record<string, string>;
  design_diffs: { id: string; design: string; status: string; videoq: string; handling: string; packages?: string[] }[];
}
interface InventoryDep { name: string; classification: Cls | 'undetermined'; declared: Declared[]; lockfile_versions: string[] }
interface Inventory { source: { commit: string }; dependencies: InventoryDep[] }

const PATH = 'packages/starter/dependency-allowlist.json';
const raw = readFileSync(PATH, 'utf8');
const al = JSON.parse(raw) as Allowlist;
const inv = JSON.parse(readFileSync('tests/fixtures/videoq-inventory.json', 'utf8')) as Inventory;
const adrs = readFileSync('planning/src/adrs.txt', 'utf8');
const adrBlock = (id: string) => {
  const start = adrs.indexOf(`# ${id} |`);
  const next = adrs.indexOf('\n# ADR-', start + 1);
  return adrs.slice(start, next === -1 ? undefined : next);
};
const adr031 = adrBlock('ADR-031');
const accepted = (id: string) => /^STATUS accepted$/m.test(adrBlock(id));
const EXACT = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
const byName = new Map(al.packages.map((p) => [p.name, p]));
// versions declared by the excluded VideoQ workspaces (apps/docs, apps/demo-video) do not bind the starter
const starterDeclared = (v: VideoqRecord) => v.declared.filter((d) => !['apps/docs/package.json', 'apps/demo-video/package.json'].includes(d.manifest));

describe('starter dependency allowlist (E38-01, ADR-031)', () => {
  it('is pinned to the VideoQ commit of the inventory and rejects anything unlisted', () => {
    expect(al.schema_version).toBe(1);
    expect(al.adr).toBe('ADR-031');
    expect(al.source.commit).toBe(inv.source.commit);
    expect(al.source.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(al.source.lockfile_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(al.policy.pinning).toBe('exact');
    expect(al.policy.unlisted_direct_dependency).toBe('reject');
    expect(al.policy.excluded_direct_dependency).toBe('reject');
    expect(al.policy.version_mismatch).toBe('reject');
  });

  it('classifies every VideoQ direct dependency exactly once, as in the inventory (AT01: none unclassified)', () => {
    const fromVideoq = [...al.packages.filter((p) => p.videoq), ...al.workspace_packages, ...al.excluded];
    const names = fromVideoq.map((p) => p.name);
    expect(new Set(names).size).toBe(names.length);
    expect([...names].sort()).toEqual(inv.dependencies.map((d) => d.name).sort());
    for (const d of inv.dependencies) {
      expect(d.classification, d.name).not.toBe('undetermined');
      const inExcluded = al.excluded.some((x) => x.name === d.name);
      expect(inExcluded, d.name).toBe(d.classification === 'excluded');
      const allowed = byName.get(d.name) ?? al.workspace_packages.find((w) => w.name === d.name);
      if (allowed) expect(allowed.classification, d.name).toBe(d.classification);
      const rec = fromVideoq.find((x) => x.name === d.name)?.videoq;
      expect(rec?.declared.map((x) => [x.manifest, x.section, x.range, x.resolved]).sort(), d.name).toEqual(d.declared.map((x) => [x.manifest, x.section, x.range, x.resolved]).sort());
      expect(rec?.lockfile_versions, d.name).toEqual(d.lockfile_versions);
    }
  });

  it('records a resolved version and a license for every dependency (AT01)', () => {
    for (const x of [...al.packages.flatMap((p) => (p.videoq ? [p] : [])), ...al.excluded]) {
      const v = x.videoq as VideoqRecord;
      expect(v.licenses.length, x.name).toBeGreaterThan(0);
      for (const l of v.licenses) expect(l.trim(), x.name).not.toBe('');
      for (const d of v.declared) expect(d.resolved, `${x.name} ${d.manifest}`).toMatch(EXACT);
      expect(Number.isInteger(v.import_files) && v.import_files >= v.import_files_extracted && v.import_files_extracted >= 0, x.name).toBe(true);
    }
    for (const w of al.workspace_packages) for (const d of w.videoq.declared) expect(d.resolved, w.name).toMatch(/^link:packages\//);
  });

  it('pins every allowed package to an exact version: the VideoQ resolution, or an accepted ADR exception with a note', () => {
    for (const p of al.packages) {
      expect(p.version, p.name).toMatch(EXACT);
      expect(p.reason.trim().length, p.name).toBeGreaterThan(3);
      expect(['core', 'optional'], p.name).toContain(p.classification);
      if (p.classification === 'optional') expect(p.module, p.name).toBeTruthy();
      if (p.version_basis === 'videoq-lockfile') {
        const resolved = new Set(starterDeclared(p.videoq as VideoqRecord).map((d) => d.resolved));
        expect([...resolved], p.name).toEqual([p.version]);
        expect(p.videoq?.licenses, p.name).toEqual([p.license]);
      } else {
        expect(p.note, p.name).toBeTruthy();
        if (p.version_basis.startsWith('ADR-')) expect(accepted(p.version_basis), `${p.name} ${p.version_basis}`).toBe(true);
        expect(adr031, p.name).toContain(p.name);
        expect(adr031, p.name).toContain(p.version);
      }
    }
  });

  it('allows only permissive licenses under delegation; anything else waits for the owner (ADR-049, delegation.md)', () => {
    expect([...al.policy.allowed_direct_licenses].sort()).toEqual(['Apache-2.0', 'Apache-2.0 AND MIT', 'ISC', 'MIT', 'MIT OR Apache-2.0']);
    expect(al.policy.license_scope).toContain('所有者');
    for (const p of al.packages) {
      if (al.policy.allowed_direct_licenses.includes(p.license)) expect(p.license_approval, p.name).toBeUndefined();
      else {
        expect(al.policy.licenses_pending_owner[p.license], p.name).toBeTruthy();
        expect(p.license_approval, p.name).toBe('pending-owner');
      }
      expect(['text_matches', 'text_partial', 'no_license_file'], p.name).toContain(p.license_text?.status);
    }
    // the license acceptance is left to the owner in ADR-031 and LICENSING.md
    expect(adr031).toMatch(/^HUM .*ライセンス.*所有者/m);
    expect(readFileSync('LICENSING.md', 'utf8')).toContain('E38-01');
    const closureTotal = Object.values(al.closure.licenses).reduce((a, b) => a + b, 0);
    expect(closureTotal).toBe(al.closure.packages);
    for (const [lic, pkgs] of Object.entries(al.closure.not_permissive)) {
      expect(al.closure_license_notes[lic], lic).toBeTruthy();
      expect(pkgs.length, lic).toBe(al.closure.licenses[lic]);
    }
  });

  it('keeps excluded and pending packages out of the allowed set', () => {
    for (const x of [...al.excluded, ...al.pending]) expect(byName.has(x.name), x.name).toBe(false);
    for (const x of al.pending) expect(accepted(x.adr), x.name).toBe(false);
    for (const x of al.excluded) {
      expect(x.reason.trim().length, x.name).toBeGreaterThan(3);
      // an excluded package run by a core/optional part (bin in a script, tsconfig types, ...) says how extraction drops it
      if (x.non_import_uses?.length) expect(x.on_extraction?.trim().length, x.name).toBeGreaterThan(3);
    }
    expect(al.excluded.find((x) => x.name === 'tsx')?.non_import_uses?.map((u) => u.script).sort()).toEqual(['dev:prototype', 'use-case:run']);
  });

  it('keeps exact peers, overrides and multiple versions consistent with the pinned versions', () => {
    for (const c of al.peer_constraints) {
      expect(byName.has(c.package), c.package).toBe(true);
      // an exact peer range (e.g. @trpc/client -> @trpc/server 11.32.2) must equal the pinned version of the peer
      if (EXACT.test(c.videoq_range)) expect(byName.get(c.peer)?.version, `${c.package} -> ${c.peer}`).toBe(c.videoq_range);
    }
    expect(byName.get('@better-auth/core')?.version).toBe(byName.get('better-auth')?.version);
    expect(byName.get('@better-auth/drizzle-adapter')?.version).toBe(byName.get('better-auth')?.version);
    for (const o of al.overrides.videoq) {
      expect(['inherit', 'drop'], o.key).toContain(o.decision);
      expect(o.reason.trim().length, o.key).toBeGreaterThan(3);
      if (o.decision === 'inherit') expect(o.in_starter_closure, o.key).toBe(true);
    }
    for (const o of al.overrides.added) expect(byName.get(o.key)?.version, o.key).toBe(o.value);
    for (const m of al.multiple_versions) {
      const p = byName.get(m.name);
      expect(p, m.name).toBeDefined();
      // one version per package in the starter: the workspace version of VideoQ, unless an accepted ADR set another
      if (p?.version_basis === 'videoq-lockfile') expect(Object.values(m.videoq.declared), m.name).toContain(p.version);
      expect(m.videoq.root, m.name).not.toBe(p?.version);
      expect(m.handling.trim().length, m.name).toBeGreaterThan(3);
    }
  });

  it('records every difference from the design premises in ADR-031 (AT02)', () => {
    expect(adr031).toMatch(/^STATUS accepted$/m);
    expect(adr031).toMatch(/^DEC 2026-12-10/m);
    expect(adr031).toContain('委任に基づく決定（docs/planning/delegation.md）');
    const ids = al.design_diffs.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const d of al.design_diffs) {
      expect(['differs', 'matches'], d.id).toContain(d.status);
      expect(adr031, d.id).toMatch(new RegExp(`\\b${d.id} `));
      for (const s of [d.design, d.videoq, d.handling]) expect(s.trim().length, d.id).toBeGreaterThan(3);
    }
    // the D01 version differences are listed package by package
    for (const n of al.design_diffs.find((d) => d.id === 'D01')?.packages ?? []) expect(adr031, n).toContain(n);
    // the four design premises named by the issue are checked against VideoQ
    for (const id of ['D08', 'D09', 'D10', 'D11']) expect(al.design_diffs.some((d) => d.id === id), id).toBe(true);
  });

  it('contains no e-mail address, UUID or secret canary (security)', () => {
    for (const [name, text] of [[PATH, raw], ['ADR-031', adr031]] as const) {
      expect(text, name).not.toMatch(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z0-9.-]*[A-Za-z]{2,}/);
      expect(text, name).not.toMatch(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i);
      expect(text, name).not.toMatch(/KATA_CANARY_/);
      expect(text, name).not.toMatch(/noreply/);
    }
  });
});

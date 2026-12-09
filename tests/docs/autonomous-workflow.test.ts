// E03-02: the workflow rules and templates stay consistent with the scripts they describe.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(p, 'utf8');
const doc = read('docs/development/autonomous-workflow.md');
const contributing = read('CONTRIBUTING.md');
const prTemplate = read('.github/PULL_REQUEST_TEMPLATE.md');
const issueTemplate = read('.github/ISSUE_TEMPLATE/sub-issue.md');
const adrTemplate = read('docs/adr/TEMPLATE.md');
const scripts = Object.keys((JSON.parse(read('package.json')) as { scripts: Record<string, string> }).scripts);
const issues = new Map((JSON.parse(read('planning/issues.json')) as { id: string }[]).map((x) => [x.id, x]));
const docs = { doc, contributing, prTemplate, issueTemplate, adrTemplate };

/** Flags a planning tool accepts: argparse declarations or literal argv checks, e.g. '--dry-run'. */
const flagsOf = (file: string) => new Set([...read(file).matchAll(/['"](--[a-z][a-z-]*)['"]/g)].map((m) => m[1]));
const headings = (md: string) => [...md.matchAll(/^## (.+)$/gm)].map((m) => (m[1] ?? '').trim());

describe('autonomous workflow (docs/development/autonomous-workflow.md)', () => {
  it('uses only existing python tools and their declared flags (AT01: commands are runnable)', () => {
    const calls = [...doc.matchAll(/python3 (?:-I )?(planning\/[\w/.-]+\.py)((?: --?[a-z-]+)*)/g)];
    expect(calls.length).toBeGreaterThan(5);
    for (const [, file = '', rest = ''] of calls) {
      expect(existsSync(file), file).toBe(true);
      const declared = flagsOf(file);
      for (const f of rest.trim().split(/\s+/).filter((x) => x.startsWith('--'))) expect(declared.has(f), `${file} ${f}`).toBe(true);
    }
  });

  it('uses only existing npm scripts', () => {
    const used = new Set([...Object.values(docs).join('\n').matchAll(/npm run ([\w:-]+)/g)].map((m) => m[1]));
    expect(used.size).toBeGreaterThan(0);
    for (const s of used) expect(scripts, s).toContain(s);
  });

  it('dispatches plan.yml only with modes it accepts', () => {
    const options = /options: \[([^\]]+)\]/.exec(read('.github/workflows/plan.yml'))?.[1]?.split(',').map((s) => s.trim()) ?? [];
    const modes = [...doc.matchAll(/gh workflow run plan\.yml -f mode=([\w-]+)/g)].map((m) => m[1]);
    expect(modes.length).toBeGreaterThan(0);
    for (const m of modes) expect(options).toContain(m);
  });

  it('names the CI job that the develop ruleset requires', () => {
    expect(read('.github/workflows/ci.yml')).toMatch(/^ {2}checks:\n {4}name: checks$/m);
    expect(doc).toContain('必須チェック `checks`');
  });

  it('covers every step from worktree to PR with commands (AT01)', () => {
    for (const s of ['git worktree add -b issue/<ID>', 'npm ci --ignore-scripts', 'npm run check', 'git push -u origin issue/<ID>', 'gh pr create --base develop', 'Closes #']) {
      expect(doc, s).toContain(s);
    }
  });

  it('states when exclusive issues must not run together and how the merge order is chosen (AT02)', () => {
    const sec = doc.slice(doc.indexOf('## 5.'), doc.indexOf('## 6.'));
    for (const s of ['execution:exclusive', 'shared_files', 'conflict_groups', '同時に実装しない', 'topological_order', 'git rebase origin/develop']) expect(sec, s).toContain(s);
  });

  it('describes the stale status label case, the review send-back and the no-go rule', () => {
    expect(doc).toMatch(/statusラベルが未更新のとき[\s\S]*sync_status\.py --dry-run/);
    expect(doc).toMatch(/Critical／High の指摘が1件でもあれば差し戻す/);
    expect(doc).toMatch(/outcome:no-go[\s\S]*status:blocked/);
  });

  it('references only existing issue IDs', () => {
    const ids = [...Object.values(docs).join('\n').matchAll(/\bE\d{2}-(?:[A-Z]\d{2}|\d{2})\b/g)].map((m) => m[0]);
    expect(ids.filter((id) => !issues.has(id))).toEqual([]);
  });
});

describe('templates', () => {
  it('issue template has the same headings, in order, as the generated sub-issue body', () => {
    const src = read('planning/tools/plan_lib.py');
    const body = src.slice(src.indexOf('def render_issue'), src.indexOf('def render_epic'));
    const generated = [...body.matchAll(/'## ([^\\']+)\\n/g)].map((m) => (m[1] ?? '').trim());
    expect(generated.length).toBeGreaterThan(10);
    expect(headings(issueTemplate)).toEqual(generated);
  });

  it('PR template has the required sections', () => {
    expect(prTemplate.startsWith('Closes #')).toBe(true);
    const h = headings(prTemplate);
    for (const s of ['内部ID', 'Acceptance Criteria の結果', 'Required Evidence', 'レビュー担当', '未検証事項・残余リスク']) expect(h, s).toContain(s);
  });

  it('states which rule wins when the generated issue body still asks for human approval', () => {
    const sec = doc.slice(doc.indexOf('### Issue本文の「人間の承認」との優先順位'), doc.indexOf('## 2.'));
    expect(sec.length).toBeGreaterThan(0);
    // The note quotes the stale rules; fail if their wording in the plan sources changes so the note is re-checked.
    expect(read('planning/src/build.py')).toContain('type:adr・type:security・risk:critical／highのIssueは人間のレビュー承認が必須');
    expect(read('planning/tools/plan_lib.py')).toContain('（人間の承認を得て accepted にする）');
    expect(read('planning/validate-plan.py')).toContain('adr/security/critical issue must require human approval');
    for (const s of ['人間のレビュー承認が必須', '人間の承認を得て accepted にする', 'execution:human-required', '`delegation.md` を優先', '委任された判断', '所有者に残す判断']) expect(sec, s).toContain(s);
    expect(prTemplate).toContain('autonomous-workflow.md §1');
    expect(adrTemplate).toContain('autonomous-workflow.md` §1');
  });

  it('ADR template lists the states and the build.py keys', () => {
    for (const s of ['proposed', 'accepted', 'superseded', 'deferred']) expect(adrTemplate).toContain(`\`${s}\``);
    const keys = /m2 = \{('CTX'[^}]+)\}/.exec(read('planning/src/build.py'))?.[1]?.match(/'([A-Z]+)':/g)?.map((k) => k.slice(1, -2)) ?? [];
    expect(keys.length).toBeGreaterThan(10);
    for (const k of keys) expect(adrTemplate).toMatch(new RegExp(`^${k} `, 'm'));
  });
});

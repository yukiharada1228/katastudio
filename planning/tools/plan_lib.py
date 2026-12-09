#!/usr/bin/env python3
"""Shared helpers: load the machine-readable plan and render GitHub issue bodies deterministically.
Python standard library only. The JSON files in planning/ are the single source of truth.
"""
import json, pathlib, re, collections, hashlib

PLAN_DIR = pathlib.Path(__file__).resolve().parent.parent
MARKER = 'kata-plan-id'


def read(name):
    return json.loads((PLAN_DIR / name).read_text())


def load_plan():
    p = {n: read(f'{n}.json') for n in ('requirements', 'epics', 'issues', 'dependencies', 'milestones', 'acceptance-tests', 'labels', 'adr-index')}
    p['R'] = {x['id']: x for x in p['requirements']}
    p['E'] = {x['id']: x for x in p['epics']}
    p['I'] = {x['id']: x for x in p['issues']}
    p['M'] = {x['id']: x for x in p['milestones']}
    p['A'] = {x['id']: x for x in p['adr-index']}
    blocks = collections.defaultdict(list)
    for d in p['dependencies']:
        blocks[d['blocking']].append(d['blocked'])
    p['blocks'] = blocks
    return p


def topo_order(I):
    ind = {k: len(x['depends_on']) for k, x in I.items()}
    adj = collections.defaultdict(list)
    for k, x in I.items():
        for a in x['depends_on']:
            adj[a].append(k)
    q = collections.deque(sorted(k for k, v in ind.items() if v == 0))
    order = []
    while q:
        k = q.popleft()
        order.append(k)
        for b in sorted(adj[k]):
            ind[b] -= 1
            if ind[b] == 0:
                q.append(b)
    if len(order) != len(I):
        raise SystemExit('cycle detected: ' + ','.join(sorted(k for k, v in ind.items() if v)))
    return order


_MENTION = re.compile(r'(?<![\w`/.-])@([A-Za-z0-9][A-Za-z0-9_.-]*(?:/[A-Za-z0-9_.-]+)?)')


def safe(text):
    """Prevent accidental GitHub @mentions (npm scopes etc.) by wrapping them in backticks outside code spans."""
    out = []
    for i, seg in enumerate(re.split(r'(`[^`\n]*`)', text)):
        out.append(seg if i % 2 else _MENTION.sub(r'`@\1`', seg))
    return ''.join(out)


def _ul(items, empty='- （該当なし）'):
    return '\n'.join(f'- {x}' for x in items) if items else empty


def issue_title(x):
    return f"[{x['id']}] {x['title']}"


def epic_title(e):
    return f"[{e['id']}] Epic: {e['title']}"


def milestone_title(m):
    return f"{m['id']}: {m['title']}"


def _ref(iid, nums):
    n = nums.get(iid)
    return f'#{n} ({iid})' if n else f'{iid}'


def render_issue(x, plan, nums):
    """nums: internal id -> GitHub issue number (may be partial)."""
    I, R, E = plan['I'], plan['R'], plan['E']
    ex = x['execution']
    deps = x['depends_on']
    blocks = sorted(plan['blocks'].get(x['id'], []))
    L = []
    L.append(f"<!-- {MARKER}: {x['id']} -->")
    L.append(f"> 内部ID `{x['id']}` ／ Epic {_ref(x['epic'], nums)} ／ Milestone `{x['milestone']}` ／ Priority `{x['priority']}` ／ Type `{x['type']}` ／ Risk `{x['risk']}`")
    if x.get('status') == 'done':
        L.append(f"> **完了**{('（' + x['delivered_by'] + '）') if x.get('delivered_by') else ''}{('、結論: ' + x['outcome_final']) if x.get('outcome_final') else ''}")
    if x.get('status') == 'deferred':
        L.append(f"> **対象外（not planned）**: {x['deferred_reason']}。2026-12-09、ローカル実行を本線とする決定（ADR-050、docs/planning/fallback-analysis.md）により保留した。削除はしない。ホスト提供を再検討する場合はADR-001を改めて決定してから再開する。")
    if x.get('local_adaptation'):
        L.append(f"> **ローカル実行版での読み替え（ADR-050）**: {x['local_adaptation']}。以下の本文にホスト提供（Sandbox、gateway、Googleログイン、マルチテナント）を前提とする記述が残る場合は、着手時にこの読み替えに沿って本文を改訂してから実装する。")
    L.append('> この本文は `planning/issues.json` から生成される。編集は計画JSONを更新して `planning/tools/github_sync.py` で反映する。')
    L.append('')
    L.append('## Summary\n\n' + x['summary'])
    L.append('## Background\n\n' + (x.get('background') or E[x['epic']]['background']))
    L.append('## Requirement IDs\n\n' + '\n'.join(f"- `{r}` ({R[r]['priority']}) {R[r]['title']} — 受入: {R[r]['acceptance']}" for r in x['requirements']))
    refs = list(x['design_refs']) + [f"{a} {plan['A'][a]['title']}（docs/adr/{a}.md）" for a in x['adr_refs'] if a in plan['A']]
    refs += [f"{a} {plan['A'][a]['title']}（参考。このIssueは当該ADRの決定を前提としない／決定への入力となる。docs/adr/{a}.md）" for a in x.get('adr_related', []) if a in plan['A']]
    L.append('## Design References\n\n' + _ul([f'設計書 docs/architecture/katastudio-design-v0.10.md {r}' if r.startswith('§') else r for r in refs]))
    L.append('## Scope\n\n' + _ul(x['scope']))
    L.append('## Out of Scope\n\n' + _ul(x['out_of_scope']))
    L.append('## Technical Design\n\n' + _ul(x['technical_design']) + ('\n\n調査で確認した事実・制約:\n' + _ul(x['research_notes']) if x.get('research_notes') else ''))
    L.append('## Expected Files / Packages\n\n計画時点の候補であり、現時点でこれらのファイルは存在しない（実装時に確定する）。\n\n' + _ul([f'`{f}`' if ' ' not in f else f for f in x['expected_files']]))
    d = ['**Blocked by（着手前に完了が必要）**', _ul([f"{_ref(a, nums)} {I[a]['title']}" for a in deps], '- なし（依存Issueなし）'), '',
         '**Blocks（このIssueの完了を待つ。番号はGitHubネイティブの「Blocking」表示を参照）**', _ul([f"`{b}` {I[b]['title']}" for b in blocks], '- なし')]
    if x['pre_start_decisions']:
        d += ['', '**人間の判断・承認が必要な事項（「完了時」と書かれたもの以外は着手前に必要）**', _ul(x['pre_start_decisions'])]
    if x.get('decides_adrs'):
        d += ['', '**このIssueで決定するADR**: ' + '、'.join(x['decides_adrs']) + '（docs/planning/delegation.md の分担に従って承認し、accepted にする）']
    d += ['', '依存の正本はGitHubネイティブのIssue依存関係（blocked by）および `planning/dependencies.json`。親Epicとの親子関係は実装依存ではない。']
    L.append('## Dependencies\n\n' + '\n'.join(d))
    L.append('## Acceptance Criteria\n\n' + '\n'.join(
        f"- [ ] **{t['id']}** Given {t['given']} / When {t['when']} / Then {t['then']}" for t in x['acceptance_tests']))
    tp = x['test_plan']
    names = [('normal', 'Normal cases'), ('edge', 'Edge cases'), ('failure', 'Failure cases'), ('security', 'Security cases'), ('regression', 'Regression cases')]
    L.append('## Test Plan\n\n' + '\n'.join(f'**{label}**\n' + _ul(tp[k]) + '\n' for k, label in names).rstrip())
    L.append('## Architecture Constraints\n\n' + _ul(x['architecture_constraints']))
    L.append('## Security Considerations\n\n' + _ul(x['security_considerations']))
    L.append('## Rollback / Recovery\n\n' + _ul(x['rollback']))
    L.append('## Required Evidence\n\n' + _ul(x['evidence_required']))
    mode = {'parallelizable': '並列実行可（専用worktreeで他Issueと同時に実装可能）', 'exclusive': '排他（共有ファイルを広く変更するため、同じ共有ファイルに触れるIssueと同時に実装しない。mergeは直列）'}[ex['mode']]
    e = [f'- 実行モード: {mode}', f"- 人間の作業・承認: {'必要（execution:human-required）' if ex['human_required'] else '不要（レビュー承認を除く）'}",
         '- 変更するパッケージ（conflict group。同じgroupのIssueは並列実装できるが、mergeは直列にしてrebaseする）: ' + ('、'.join(f'`{s}`' for s in ex.get('conflict_groups', [])) or 'なし（文書・検証のみ）'),
         '- 競合しやすい共有ファイル: ' + ('、'.join(f'`{s}`' for s in ex['shared_files']) if ex['shared_files'] else 'なし（このIssue専用のパスのみ）'),
         '- 独立レビューの観点:', _ul(ex['review_focus']) if ex['review_focus'] else '- Acceptance CriteriaとSecurity Considerationsの充足']
    if x['type'] in ('spike', 'adr'):
        e.append('- 結論ラベル: 閉じる際に `outcome:go`／`outcome:conditional`／`outcome:no-go` を付ける。`outcome:no-go` の場合、後続Issueは着手可能にしない')
    L.append('## Execution Notes（自律実装向け）\n\n' + '\n'.join(e))
    L.append('## Definition of Done\n\n' + '\n'.join(f'- [ ] {t}' for t in x['definition_of_done']))
    return safe('\n\n'.join(L).strip() + '\n')


def render_epic(e, plan, nums):
    I, R = plan['I'], plan['R']
    L = [f"<!-- {MARKER}: {e['id']} -->",
         f"> Epic ID `{e['id']}` ／ Priority `{e['priority']}` ／ 完了Milestone `{e['milestone']}`",
         '> Parent Issue（論理的な開発単位）。Sub-issueはGitHubネイティブのsub-issueとして紐付く。親子関係は実装依存関係ではない。本文は `planning/epics.json` から生成される。']
    nd = sum(1 for k in e['issue_ids'] if I[k].get('status') == 'deferred')
    if nd:
        L.append(f"> **対象外を含む**: {len(e['issue_ids'])}件中{nd}件のSub-issueは、ローカル実行を本線とする決定（ADR-050）により対象外（not planned）として保留している。" + ('このEpicは全体が対象外。' if e.get('status') == 'deferred' else ''))
    L.append('')
    L.append('## 背景・目的\n\n' + e['background'])
    L.append('## 対応する要求ID\n\n' + '\n'.join(f"- `{r}` ({R[r]['priority']}) {R[r]['title']}" for r in e['requirements']))
    refs = [f'設計書 docs/architecture/katastudio-design-v0.10.md {r}' if r.startswith('§') else r for r in e['design_refs']]
    refs += [f"{a} {plan['A'][a]['title']}（docs/adr/{a}.md）" for a in e['adr_refs'] if a in plan['A']]
    L.append('## 設計書の参照箇所\n\n' + _ul(refs))
    L.append('## 実装範囲\n\n' + _ul(e['scope']))
    L.append('## 対象外\n\n' + _ul(e['out_of_scope']))
    rows = ['| Sub-issue | Milestone | Priority | Type | タイトル |', '|---|---|---|---|---|']
    for k in e['issue_ids']:
        x = I[k]
        rows.append(f"| {_ref(k, nums)} | {x['milestone']} | {x['priority']} | {x['type']} | {('（対象外）' if x.get('status') == 'deferred' else '') + x['title']} |")
    L.append('## Sub-issue一覧\n\n' + '\n'.join(rows))
    L.append('## 他Epicとの関係\n\n' + _ul(e['relations']))
    L.append('## 完了条件\n\n' + '\n'.join(f'- [ ] {c}' for c in e['completion'] + ['上記の全Sub-issueがDefinition of Doneを満たしてCloseされている']))
    return safe('\n\n'.join(L).strip() + '\n')


def body_hash(body):
    return hashlib.sha256(body.encode()).hexdigest()[:16]

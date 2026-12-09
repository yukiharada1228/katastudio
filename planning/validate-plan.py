#!/usr/bin/env python3
"""KataStudio plan validator (structural only; no implementation, security or runtime verification).

  python3 planning/validate-plan.py            # validate, print report JSON, exit 1 on failure
  python3 planning/validate-plan.py --write    # also write validation-report.json, execution-plan.json, docs/planning/dag.md

PASS means the machine-readable plan is structurally consistent. It does NOT mean that the product is
implemented, that any acceptance test has been run, or that any security property has been verified.
Python standard library only.
"""
import json, collections, pathlib, re, sys

p = pathlib.Path(__file__).resolve().parent
root = p.parent
errors = []


def read(n):
    return json.loads((p / n).read_text())


def check(cond, *msg):
    if not cond:
        errors.append(' '.join(str(m) for m in msg))
    return cond


def index(rows, what):
    out = {}
    for row in rows:
        check(row['id'] not in out, f'duplicate {what} id', row['id'])
        out[row['id']] = row
    return out


reqs, epics, issues, miles, tests = (read(f'{n}.json') for n in ('requirements', 'epics', 'issues', 'milestones', 'acceptance-tests'))
labels, risks, adrs, gates = (read(f'{n}.json') for n in ('labels', 'risks', 'adr-index', 'release-gates'))
r, e, i, m, t = index(reqs, 'requirement'), index(epics, 'epic'), index(issues, 'issue'), index(miles, 'milestone'), index(tests, 'acceptance-test')
A, RK, G = index(adrs, 'adr'), index(risks, 'risk'), index(gates, 'gate')
label_names = {l['name'] for l in labels}
check(len(label_names) == len(labels), 'duplicate label name')
MS = lambda k: int(k[1:])
PR = lambda k: int(k[1:])

# ---- 1. baseline preservation (v0.10 requirements / epics / sub-issue IDs must not disappear or change meaning)
bp = p / 'baseline-v0.10'
b_req = json.loads((bp / 'requirements.json').read_text())
b_iss = json.loads((bp / 'issues.json').read_text())
b_epi = json.loads((bp / 'epics.json').read_text())
for x in b_req:
    if check(x['id'] in r, 'baseline requirement lost', x['id']):
        for f in ('priority', 'title', 'acceptance'):
            check(r[x['id']][f] == x[f], 'baseline requirement changed', x['id'], f)
for x in b_iss:
    if check(x['id'] in i, 'baseline sub-issue id lost', x['id']):
        lost = set(x['requirements']) - set(i[x['id']]['requirements']) - {q for y in issues if x['id'] in y.get('split_from', []) for q in y['requirements']}
        check(not lost, 'baseline issue requirement dropped without a split successor', x['id'], sorted(lost))
for x in b_epi:
    check(x['id'] in e, 'baseline epic lost', x['id'])

# ---- 2. design document consistency (requirement table, ADR ids, CLI commands)
design = (root / 'docs' / 'architecture' / 'katastudio-design-v0.10.md').read_text()
doc_reqs = {mm.group(1): (mm.group(2), mm.group(3).strip(), mm.group(4).strip())
            for mm in re.finditer(r'^\| ([A-Z]+-\d+) \| (P\d) \| (.*?) \| (.*?) \|$', design, re.M)}
for k, (pri, title, acc) in doc_reqs.items():
    if check(k in r, 'design requirement missing from requirements.json', k):
        check(r[k]['priority'] == pri and r[k]['title'] == title and r[k]['acceptance'] == acc, 'design/JSON requirement mismatch', k)
for k in b_req:
    check(k['id'] in doc_reqs, 'baseline requirement not in design table', k['id'])
doc_adrs = set()
sec = design[design.index('## 17. 未決事項・ADR候補'):design.index('## 18. 参照情報')] + design[design.index('### 29.15 ADRとレビュー追跡'):design.index('### 29.16')]
for mm in re.finditer(r'ADR-(\d{3})', sec):
    doc_adrs.add(f'ADR-{mm.group(1)}')
nums = sorted(int(x[4:]) for x in doc_adrs)
doc_adrs |= {f'ADR-{n:03d}' for n in range(1, 49)}  # ADR-049+ are additions from research/review
for k in sorted(doc_adrs):
    check(k in A, 'design ADR candidate missing from adr-index.json', k)

# ---- 3. issues: parent, milestone, template completeness, traceability
VAGUE = re.compile(r'適切に(実装|動作|処理)|正常に動(く|作)|問題なく|ちゃんと|うまく動')
LIST_FIELDS = ('scope', 'out_of_scope', 'technical_design', 'expected_files', 'security_considerations', 'rollback', 'definition_of_done', 'evidence_required', 'architecture_constraints', 'design_refs')
for k, x in i.items():
    check(x['epic'] in e and k in e[x['epic']]['issue_ids'], 'issue without parent epic', k)
    check(x['milestone'] in m and k in m[x['milestone']]['issue_ids'], 'issue without milestone', k)
    check(x['requirements'] and x['acceptance'] and x['acceptance_tests'], 'issue without requirement/acceptance', k)
    check(len(x['depends_on']) == len(set(x['depends_on'])), 'duplicate dependency', k)
    check(x.get('summary') and x.get('title'), 'issue without summary/title', k)
    check(x['status'] in ('planned', 'done', 'deferred'), 'unknown issue status', k)
    if x['status'] == 'deferred':
        check(x.get('deferred_reason'), 'deferred issue needs a reason', k)
    if x['type'] in ('spike', 'adr') and x['status'] == 'done':
        check(x.get('outcome_final') in ('go', 'conditional', 'no-go'), 'closed spike/adr needs outcome_final', k)
    for f in LIST_FIELDS:
        check(x.get(f), f'issue template section empty: {f}', k)
    for c in ('normal', 'edge', 'failure', 'security', 'regression'):
        check(x['test_plan'].get(c), f'test plan category empty: {c}', k)
    check(x['execution'].get('review_focus'), 'issue without independent review focus', k)
    check(x['execution']['mode'] in ('parallelizable', 'exclusive'), 'bad execution mode', k)
    if x['execution']['mode'] == 'exclusive':
        check(x['execution']['shared_files'], 'exclusive issue must name the shared files it contends on', k)
    for a in x['depends_on']:
        if check(a in i and a != k, 'dependency on unknown issue', a, '->', k):
            check(MS(i[a]['milestone']) <= MS(x['milestone']), 'milestone inversion', a, '->', k)
            check(PR(i[a]['priority']) <= PR(x['priority']), 'priority inversion', a, '->', k)
    for a in x['requirements']:
        check(a in r and k in r[a]['issue_ids'], 'requirement trace broken', a, k)
    for a in x['acceptance_tests']:
        check(a['id'] in t and all(t[a['id']].get(f) == a[f] for f in ('given', 'when', 'then', 'status')), 'acceptance test not registered', a['id'])
        check(a['given'] and a['when'] and a['then'], 'acceptance test incomplete', a['id'])
        check(not VAGUE.search(a['then']), 'vague acceptance criterion', a['id'], a['then'])
    for a in x.get('adr_refs', []) + x.get('adr_related', []):
        check(a in A, 'unknown ADR reference', k, a)
    if x['type'] in ('adr', 'security') or x['risk'] == 'critical':
        check(x['execution']['human_required'], 'adr/security/critical issue must require human approval', k)
    if x['type'] in ('spike', 'adr'):
        check(x.get('outcome') in ('pending', 'go', 'conditional', 'no-go'), 'spike/adr issue needs an outcome field', k)
    for a in x.get('split_from', []):
        check(a in {y['id'] for y in b_iss}, 'split_from is not a baseline issue', k, a)
    # labels
    L = x['labels']
    check(set(L) <= label_names, 'issue uses undefined label', k, sorted(set(L) - label_names))
    for grp, lo, hi in (('priority:', 1, 1), ('type:', 1, 1), ('risk:', 1, 1), ('status:', 0 if x['status'] == 'done' else 1, 0 if x['status'] == 'done' else 1), ('area:', 1, 4), ('outcome:', 0, 1)):
        n = sum(1 for l in L if l.startswith(grp))
        check(lo <= n <= hi, f'label group {grp} count {n}', k)
    check(sum(1 for l in L if l in ('execution:parallelizable', 'execution:exclusive')) == 1, 'execution mode label', k)
    check(f"priority:{x['priority']}" in L and f"type:{x['type']}" in L and f"risk:{x['risk']}" in L, 'label/field mismatch', k)
    check(('execution:human-required' in L) == bool(x['execution']['human_required']), 'human-required label mismatch', k)

DEF = {k for k, x in i.items() if x['status'] == 'deferred'}
for k, x in r.items():
    check(x['acceptance'], 'requirement without acceptance', k)
    check(x.get('scope') in ('active', 'deferred'), 'requirement scope must be active or deferred', k)
    if x.get('scope') == 'deferred':
        check(x.get('deferred_reason'), 'deferred requirement needs a reason', k)
    else:
        check([a for a in x['issue_ids'] if a not in DEF], 'active requirement owned only by deferred issues', k)
    check(set(x['issue_ids']) == {a for a, y in i.items() if k in y['requirements']}, 'requirement reverse trace', k)
    check(f'{k}-AT' in t and t[f'{k}-AT']['then'] == x['acceptance'], 'requirement acceptance test missing', k)
    if x['priority'] == 'P0' and x.get('scope') != 'deferred':
        check(any(i[a]['priority'] == 'P0' for a in x['issue_ids'] if a in i and a not in DEF), 'P0 requirement without active P0 owner', k)
for k, x in e.items():
    check(set(x['issue_ids']) == {a for a, y in i.items() if y['epic'] == k}, 'epic reverse', k)
    check(x['issue_ids'], 'epic without sub-issue', k)
    sts = {i[a]['status'] for a in x['issue_ids'] if a in i}
    want_st = 'done' if sts == {'done'} else ('deferred' if sts <= {'done', 'deferred'} else 'open')
    check(x.get('status') == want_st, 'epic status must follow its sub-issues', k, x.get('status'), want_st)
    check(len(x['issue_ids']) <= 100, 'epic exceeds GitHub limit of 100 sub-issues', k)
    for f in ('background', 'scope', 'out_of_scope', 'relations', 'completion', 'design_refs'):
        check(x.get(f), f'epic section empty: {f}', k)
    check(set(x['labels']) <= label_names and 'type:epic' in x['labels'], 'epic labels', k)
for k, x in m.items():
    check(set(x['issue_ids']) == {a for a, y in i.items() if y['milestone'] == k}, 'milestone reverse', k)
    for f in ('purpose', 'scope', 'out_of_scope', 'completion_criteria', 'risks', 'release_criteria'):
        check(x.get(f), f'milestone field empty: {f}', k)
    for rk in x['risks']:
        check(rk in RK, 'milestone references unknown risk', k, rk)
check(all(x['status'] == 'not_run' for x in t.values()), 'acceptance test status must be not_run in the planning baseline')

# ---- 4. DAG
edges = [(x['blocking'], x['blocked']) for x in read('dependencies.json')]
check(len(edges) == len(set(edges)), 'duplicate edges')
check(set(edges) == {(a, k) for k, x in i.items() for a in x['depends_on']}, 'dependencies.json != issues.depends_on')
ind = {k: len(x['depends_on']) for k, x in i.items()}
adj = collections.defaultdict(list)
for a, b in edges:
    adj[a].append(b)
q = collections.deque(sorted(k for k, v in ind.items() if v == 0))
order, depth, prev = [], {}, {}
while q:
    k = q.popleft()
    order.append(k)
    ds = [a for a in i[k]['depends_on'] if a in depth]
    best = max(ds, key=lambda a: depth[a], default=None)
    depth[k] = 1 + (depth[best] if best else 0)
    prev[k] = best
    for b in sorted(adj[k]):
        ind[b] -= 1
        if ind[b] == 0:
            q.append(b)
acyclic = check(len(order) == len(i), 'cycle detected among', sorted(k for k, v in ind.items() if v)[:20])
if not acyclic:
    print(json.dumps({'status': 'FAIL', 'errors': errors}, ensure_ascii=False, indent=2))
    sys.exit(1)
# a deferred issue is treated as satisfied, so paths through it do not count as ordering
anc = {}
for k in order:
    s = set()
    for d in i[k]['depends_on']:
        s |= {d} | (anc[d] if d not in DEF else set())
    anc[k] = s
redundant = [(d, k) for k in order for d in i[k]['depends_on'] if any(d in anc[o] for o in i[k]['depends_on'] if o != d and o not in DEF)]
check(not redundant, 'transitively redundant (unnecessary) edges', redundant[:10])

# status labels must reflect the real dependency state
# a closed spike/ADR with outcome no-go (or without an outcome) does not unblock its successors
# (decision/handling issues, i.e. type adr/documentation, may start on a no-go result because they process it)
closed = {k for k, x in i.items() if x['status'] == 'done'}
done = {k for k in closed if i[k].get('outcome_final', 'go') in ('go', 'conditional')} | DEF
closed |= DEF
for k, x in i.items():
    if x['status'] == 'done':
        continue
    if x['status'] == 'deferred':
        check(x['plan_state'] == 'deferred' and 'status:deferred' in x['labels'], 'deferred issue must carry status:deferred', k)
        continue
    start_pre = [q for q in x['pre_start_decisions'] if not q.startswith('完了時')]
    satisfied = closed if x['type'] in ('adr', 'documentation') else done
    state = 'blocked' if set(x['depends_on']) - satisfied else ('needs-decision' if start_pre else 'ready')
    check(x['plan_state'] == state and f'status:{state}' in x['labels'], 'status label diverges from dependency state', k, x['plan_state'], state)

# ---- 5. release gates
GATE = 'E44-02'
pre = anc[GATE] | {GATE}
p0 = {k for k, x in i.items() if x['priority'] == 'P0' and k not in DEF}
post_gate_p0 = set(G['G-R4'].get('post_gate_p0_issues', []))
check(p0 - post_gate_p0 <= pre, 'P0 issues not gated by the external release gate', sorted(p0 - post_gate_p0 - pre))
for k in post_gate_p0:
    check(GATE in anc[k], 'post-gate P0 issue must follow the release gate', k)
for k, x in r.items():
    if x['priority'] == 'P0' and x.get('scope') != 'deferred':
        check((set(x['issue_ids']) - DEF) & pre, 'P0 requirement not connected to the release gate', k)
check(all(i[k]['priority'] == 'P0' for k in pre), 'P1/P2 issue blocks the external release gate', sorted(k for k in pre if i[k]['priority'] != 'P0'))
for g in gates:
    for k in g.get('required_issues', []):
        check(k not in DEF or g.get('status') == 'deferred', 'gate requires a deferred issue', g['id'], k)
for g in gates:
    for k in g.get('required_issues', []):
        check(k in i, 'gate references unknown issue', g['id'], k)
    if g.get('status') == 'deferred':
        check(g.get('deferred_reason'), 'deferred gate needs a reason', g['id'])
        continue
    if g.get('gate_issue'):
        gi = g['gate_issue']
        if check(gi in i, 'gate issue unknown', g['id']):
            miss = [k for k in g.get('required_issues', []) if k != gi and k not in anc[gi]]
            check(not miss, 'gate issue does not depend on its required issues', g['id'], miss[:10])
    for k in g.get('required_requirements', []):
        check(k in r, 'gate references unknown requirement', g['id'], k)
# every milestone stage gate must wait for all P0 issues of its milestone
for k, x in m.items():
    gi = x.get('gate_issue')
    if gi:
        if check(gi in i, 'milestone gate issue unknown', k):
            miss = [a for a in x['issue_ids'] if i[a]['priority'] == 'P0' and a not in DEF and a != gi and a not in anc[gi] and a not in post_gate_p0 and GATE not in anc.get(a, set())]
            check(not miss, 'milestone gate does not wait for its P0 issues', k, miss[:10])
# security verification must precede external release
sec_issues = {k for k, x in i.items() if x['priority'] == 'P0' and k not in DEF and (x['type'] == 'security' or 'area:security' in x['labels'])}
check(sec_issues - post_gate_p0 <= pre, 'security issues not required before external release', sorted(sec_issues - pre))
# spikes must block something (otherwise their result cannot gate the design)
for k, x in i.items():
    if x['type'] == 'spike':
        check(adj.get(k), 'spike blocks nothing', k)

# ---- 6. ADR index / risks / CLI coverage
for k, a in A.items():
    for f in ('context', 'options', 'criteria', 'recommendation', 'risks', 'verification', 'owner_issues'):
        check(a.get(f), f'ADR field empty: {f}', k)
    for o in a['owner_issues']:
        check(o in i, 'ADR owner issue unknown', k, o)
    for q_ in a.get('requirements', []):
        check(q_ in r, 'ADR references unknown requirement', k, q_)
    check(a.get('decision_issue') == a['owner_issues'][0], 'ADR decision issue must be the first owner', k)
for k, x in i.items():
    for a in x.get('adr_refs', []):
        dz = A[a]['decision_issue']
        check(dz == k or dz in anc[k], 'binding ADR reference without its decision issue as ancestor', k, a)
for k, x in RK.items():
    for o in x.get('mitigation_issues', []):
        check(o in i, 'risk references unknown issue', k, o)
    check(x.get('severity') in ('critical', 'high', 'medium', 'low'), 'risk severity', k)
cli = read('cli-coverage.json')
REQUIRED_CLI = ['kata init', 'kata inspect --json', 'kata search --json', 'kata list --json', 'kata add auth', 'kata add storage', 'kata add python',
                'kata add ai', 'kata add billing', 'kata add queue', 'kata generate domain', 'kata generate use-case', 'kata generate repository',
                'kata generate router', 'kata check --json', 'kata graph --json', 'kata doctor --json']
for c in REQUIRED_CLI:
    if check(c in cli and cli[c], 'CLI command without owner issue', c):
        for o in cli[c]:
            check(o in i, 'CLI coverage references unknown issue', c, o)

# ---- 7. github mapping (only when registration has happened)
mp = p / 'github-mapping.json'
mapping_state = 'not registered'
if mp.exists():
    gm = json.loads(mp.read_text())
    if gm.get('issues'):
        mapping_state = 'registered'
        check(set(gm['issues']) == set(i), 'github-mapping issues != plan issues', sorted(set(i) ^ set(gm['issues']))[:10])
        check(set(gm['epics']) == set(e), 'github-mapping epics != plan epics', sorted(set(e) ^ set(gm['epics']))[:10])
        numbers = [v['number'] for b in ('issues', 'epics') for v in gm[b].values()]
        check(len(numbers) == len(set(numbers)), 'duplicate GitHub issue numbers in mapping')
        if gm.get('native_dependency_links') is not None and gm.get('verification'):
            check(sorted(map(tuple, gm['native_dependency_links'])) == sorted(edges), 'native dependency links != dependencies.json')
            check(sorted(map(tuple, gm['native_sub_issue_links'])) == sorted((x['epic'], k) for k, x in i.items()), 'native sub-issue links != epics')

# ---- derived execution plan
waves = collections.defaultdict(list)
for k in order:
    waves[depth[k]].append(k)
path = []
k = GATE
while k:
    path.append(k)
    k = prev[k]
longest_any = max(order, key=lambda z: depth[z])
ready = [k for k in order if i[k]['plan_state'] == 'ready']
needs_decision = [k for k in order if i[k]['plan_state'] == 'needs-decision']
per_ms = {}
for mk, x in m.items():
    ids = set(x['issue_ids'])
    ext = sorted({a for k2 in ids for a in i[k2]['depends_on'] if a not in ids})
    per_ms[mk] = {'issues': len(ids), 'P0': sum(1 for a in ids if i[a]['priority'] == 'P0'), 'gate_issue': x.get('gate_issue'),
                  'direct_dependencies_on_earlier_milestones': ext,
                  'entry_issues': sorted(a for a in ids if not (set(i[a]['depends_on']) & ids))}
exec_plan = {
    'generated_from': 'planning/issues.json + planning/dependencies.json (python3 planning/validate-plan.py --write)',
    'note': '構造上の順序のみ。工数・期間は含まない。最長依存鎖はノード数であり時間ベースのクリティカルパスではない（未検証の技術課題を含むため時間見積を確定値として扱わない）。',
    'topological_order': order,
    'parallel_waves': [{'wave': w, 'issues': waves[w]} for w in sorted(waves)],
    'initial_ready': ready,
    'initial_needs_decision': needs_decision,
    'human_required': sorted(k for k, x in i.items() if x['execution']['human_required']),
    'exclusive': sorted(k for k, x in i.items() if x['execution']['mode'] == 'exclusive'),
    'longest_chain_to_release_gate': path[::-1],
    'longest_chain_overall_end': longest_any,
    'milestones': per_ms,
    'autonomous_flow': ['Ready Issueの取得（status:ready かつ blocked-by が全てClosed）', '専用Git Worktreeの作成', '実装・テスト', 'Pull Requestの作成', '独立レビュー', '修正・再検証', 'CI成功', '直列Merge', 'Issue完了', '新たに依存が解消されたIssueのstatusラベル更新と開始'],
}
report = {
    'status': 'PASS (structural only)' if not errors else 'FAIL',
    'errors': errors,
    'requirements': len(r), 'baseline_requirements_preserved': len(b_req), 'epics': len(e), 'issues': len(i), 'edges': len(edges),
    'acceptance_tests': len(t), 'labels': len(labels), 'adrs': len(A), 'risks': len(RK), 'milestones': len(m), 'release_gates': len(G),
    'priorities': dict(collections.Counter(x['priority'] for x in r.values())),
    'issue_priorities': dict(collections.Counter(x['priority'] for x in i.values())),
    'issue_types': dict(collections.Counter(x['type'] for x in i.values())),
    'milestone_issue_counts': {k: len(v['issue_ids']) for k, v in m.items()},
    'p0_gate_ancestors_including_gate': len(pre),
    'post_gate_p0_issues': sorted(post_gate_p0),
    'initial_ready': ready, 'initial_needs_decision': needs_decision,
    'parallel_wave_count': len(waves), 'max_wave_width': max(len(v) for v in waves.values()),
    'longest_dependency_chain_to_R4_in_nodes': len(path), 'longest_chain_example': path[::-1],
    'github_mapping': mapping_state,
    'checks': ['requirement id uniqueness', 'baseline v0.10 requirements preserved verbatim', 'baseline epic and sub-issue ids preserved', 'design table == requirements.json',
               'all 48 design ADR candidates indexed', 'binding ADR references have their decision issue as an ancestor', 'adr/security/critical issues require human approval', 'closed spikes/ADRs with outcome no-go do not unblock successors', 'epic/sub-issue id uniqueness', 'every requirement has owner issues and acceptance', 'every sub-issue has a parent epic and milestone',
               'issue template completeness (all sections, 5 test categories, review focus)', 'no vague acceptance wording', 'no unknown/self/duplicate dependencies', 'acyclic',
               'no transitively redundant edges', 'no priority inversion', 'no milestone inversion', 'all P0 issues and requirements gated by E44-02', 'no P1/P2 in the release-gate ancestry',
               'security issues precede external release', 'every spike blocks a successor', 'stage gates wait for their P0 issues', 'labels defined and consistent with fields',
               'status labels equal the computed dependency state', 'ADR/risk/gate references resolve', 'all required kata commands have owner issues', 'github mapping consistency (when registered)'],
    'limitations': 'Structural validation only. No external specification verification, no runtime tests, no security verification, no durations. All acceptance tests are not_run. Longest chain is structural, not a time-based critical path.',
}
if '--write' in sys.argv and not errors:
    (root / 'docs' / 'planning').mkdir(parents=True, exist_ok=True)
    (p / 'validation-report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    (p / 'execution-plan.json').write_text(json.dumps(exec_plan, ensure_ascii=False, indent=1) + '\n')
    # Mermaid DAG (per milestone subgraphs)
    out = ['# Issue依存関係DAG', '', '`python3 planning/validate-plan.py --write` により planning/*.json から生成。手編集しない。', '',
           f"- Sub-issue: {len(i)} ／ 依存辺: {len(edges)} ／ 並列wave数: {len(waves)} ／ R4ゲートまでの最長依存鎖: {len(path)}ノード（時間ではない）", '',
           '## 全体DAG（Milestone別）', '', '```mermaid', 'flowchart LR']
    for mk in sorted(m):
        out.append(f'  subgraph {mk}["{mk} {m[mk]["title"]}"]')
        for k2 in m[mk]['issue_ids']:
            shape = ('{{"%s"}}' if i[k2]['type'] == 'spike' else '(["%s"])' if i[k2]['type'] == 'adr' else '["%s"]') % k2
            out.append(f'    {k2.replace("-", "_")}{shape}')
        out.append('  end')
    for a, b in edges:
        out.append(f'  {a.replace("-", "_")} --> {b.replace("-", "_")}')
    out += ['```', '', '凡例: 六角形=Spike、角丸=ADR、矩形=その他。矢印は blocking → blocked。', '', '## R4公開ゲートまでの最長依存鎖', '', '```mermaid', 'flowchart LR']
    for a, b in zip(path[::-1], path[::-1][1:]):
        out.append(f'  {a.replace("-", "_")}["{a}"] --> {b.replace("-", "_")}["{b}"]')
    out += ['```', '', '## Topological Sort', '', ' → '.join(order), '', '## 並列実行可能なIssue群（wave: 同じwave内は相互に依存しない）', '']
    for w in sorted(waves):
        out.append(f'- **Wave {w}** ({len(waves[w])}): ' + ', '.join(waves[w]))
    out += ['', '## 初期Ready Issue', '', ', '.join(ready) or 'なし', '', '## 着手前に人間の判断が必要（needs-decision）', '', ', '.join(needs_decision) or 'なし', '',
            '## リリースごとの必須依存関係', '']
    for mk in sorted(m):
        v = per_ms[mk]
        out += [f'### {mk} {m[mk]["title"]}', '', f"- Issue数: {v['issues']}（P0: {v['P0']}） ／ 段階ゲートIssue: {v['gate_issue']}",
                f"- 先行Milestoneへの直接依存: {', '.join(v['direct_dependencies_on_earlier_milestones']) or 'なし'}",
                f"- Milestone内の入口Issue: {', '.join(v['entry_issues'])}", '']
    out += ['## Issue依存関係一覧（blocking → blocked）', '', '| blocking | blocked |', '|---|---|'] + [f'| {a} | {b} |' for a, b in edges]
    (root / 'docs' / 'planning' / 'dag.md').write_text('\n'.join(out) + '\n')
print(json.dumps(report, ensure_ascii=False, indent=2))
sys.exit(1 if errors else 0)

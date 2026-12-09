#!/usr/bin/env python3
"""Generate human-readable docs from planning/*.json (do not edit the outputs by hand)."""
import json, pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import plan_lib as pl
root = pl.PLAN_DIR.parent
P = pl.load_plan()
risks = pl.read('risks.json'); gates = pl.read('release-gates.json'); cli = pl.read('cli-coverage.json')
GEN = '> `python3 planning/tools/gen_docs.py` により planning/*.json から生成。手編集しない。\n'
def w(path, text):
    f = root / path; f.parent.mkdir(parents=True, exist_ok=True); f.write_text(pl.safe(text.rstrip() + '\n'))
ul = lambda xs: '\n'.join(f'- {x}' for x in xs) if xs else '- （なし）'
# ADRs
idx = ['# ADR索引', '', GEN, '状態が proposed のADRは候補であり、承認済みではない。決定は担当Issueで行い、人間の承認者・承認日を記録して accepted にする。', '',
       '| ADR | タイトル | 状態 | 決定を担当するIssue | 関連要求 |', '|---|---|---|---|---|']
for a in P['adr-index']:
    idx.append(f"| [{a['id']}]({a['id']}.md) | {a['title']} | {a['status']} | {', '.join(a['owner_issues'])} | {', '.join(a['requirements'])} |")
    w(f"docs/adr/{a['id']}.md", '\n\n'.join([f"# {a['id']} {a['title']}", GEN, f"- 状態: **{a['status']}**{'（未承認の候補）' if a['status']=='proposed' else ''}{('（対象外: ' + a['deferred_reason'] + '）') if a['status']=='deferred' else ''}\n- 決定を担当するIssue: {', '.join(a['owner_issues'])}\n- 関連要求: {', '.join(a['requirements']) or '—'}\n- 関連ADR: {', '.join(a['related_adrs']) or '—'}\n- 参照しているIssue: {', '.join(a['referenced_by_issues']) or '—'}",
        '## 背景\n\n' + a['context'], '## 選択肢\n\n' + ul(a['options']), '## 判断基準\n\n' + ul(a['criteria']),
        ('## 推奨案（未決定）' if a['status']=='proposed' else '## 推奨案') + '\n\n' + a['recommendation'], '## リスク\n\n' + ul(a['risks']), '## 検証方法\n\n' + ul(a['verification']),
        '## 調査で確認した事実\n\n' + ul(a['research_findings']), '## 人間の承認が必要な事項\n\n' + (a['human_approval'] or '担当Issueのレビュー承認'),
        '## 決定\n\n' + (a.get('decision') or '未決定。担当Issueの完了時に、決定内容・承認者・承認日をここへ追記する。')]))
w('docs/adr/README.md', '\n'.join(idx))
# traceability
t = ['# 要求トレーサビリティ', '', GEN, f"要求 {len(P['requirements'])} 件。受入試験は全て not_run（未実施）。", '', '範囲が「対象外」の要求は、ローカル実行を本線とする決定（ADR-050）によりホスト提供専用として保留したもの（削除はしない。docs/planning/fallback-analysis.md）。', '', '| 要求ID | 優先 | 範囲 | 要求 | 受入条件 | 担当Sub-issue |', '|---|---|---|---|---|---|']
for r in P['requirements']:
    t.append(f"| {r['id']} | {r['priority']} | {'対象外' if r.get('scope') == 'deferred' else '有効'} | {r['title']} | {r['acceptance']} | {', '.join(r['issue_ids'])} |")
t += ['', '## CLIコマンドの担当Issue', '', '| コマンド | 担当Sub-issue |', '|---|---|'] + [f'| `{k}` | {", ".join(v)} |' for k, v in cli.items()]
w('docs/requirements/traceability.md', '\n'.join(t))
# milestones
m = ['# Milestoneとリリースゲート', '', GEN]
for x in P['milestones']:
    m += [f"## {x['id']} {x['title']}", '', f"- 提供範囲: {x['audience']}", f"- 外部提供: {'可（ゲート通過後）' if x['external_release_allowed'] else '不可'}", f"- 段階ゲートIssue: {x['gate_issue'] or '機能別'}",
          f"- 依存Milestone: {', '.join(x['depends_on_milestones']) or 'なし'}", '', '**目的**', '', x['purpose'], '', '**対象範囲**', '', ul(x['scope']), '', '**対象外**', '', ul(x['out_of_scope']), '',
          '**完了条件**', '', ul(x['completion_criteria']), '', '**リリース判定基準**', '', ul(x['release_criteria']), '', '**リスク**', '', ul(f"{k} {next(r['title'] for r in risks if r['id']==k)}" for k in x['risks']), '',
          f"**必須Issue（{len(x['issue_ids'])}件）**", '', ', '.join(x['issue_ids']), '']
m += ['## リリースゲート', '']
for g in gates:
    m += [f"### {g['id']} {g['title']}{'（対象外）' if g.get('status') == 'deferred' else ''}", ''] + ([f"- 対象外: {g['deferred_reason']}"] if g.get('status') == 'deferred' else []) + [f"- 判定Issue: {g.get('gate_issue') or '機能別承認'}", '- 条件:', ul(g['conditions']), '- No-Go:', ul(g.get('no_go', [])), f"- 必須Issue: {', '.join(g.get('required_issues', []))}", '']
w('docs/planning/milestones.md', '\n'.join(m))
# issue index
nums = {}
mp = pl.PLAN_DIR / 'github-mapping.json'
if mp.exists():
    gm = json.loads(mp.read_text()); nums = {k: v['number'] for b in ('epics', 'issues') for k, v in gm.get(b, {}).items()}
ref = lambda k: f"{k} (#{nums[k]})" if k in nums else k
i = ['# Parent Issue・Sub-issue一覧', '', GEN]
for e in P['epics']:
    i += [f"## {ref(e['id'])} {e['title']}", '', f"優先 {e['priority']} ／ 完了Milestone {e['milestone']} ／ 要求: {', '.join(e['requirements'])}", '',
          '| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |', '|---|---|---|---|---|---|---|---|---|']
    for k in e['issue_ids']:
        x = P['I'][k]
        ex = x['execution']['mode'][:4] + ('+human' if x['execution']['human_required'] else '')
        i.append(f"| {ref(k)} | {x['milestone']} | {x['priority']} | {x['type']} | {x['risk']} | {ex} | {x['plan_state']} | {x['title']} | {', '.join(x['depends_on']) or '—'} |")
    i.append('')
w('docs/planning/issues-index.md', '\n'.join(i))
w('docs/planning/labels.md', '\n'.join(['# Label設計', '', GEN, '`status:*` は依存関係と着手前の人間判断から計算する（validatorが乖離を拒否）。GitHubネイティブ依存（blocked by）が正本。', '', '| Label | 分類 | 説明 |', '|---|---|---|'] + [f"| `{l['name']}` | {l['group']} | {l['description']} |" for l in P['labels']]))
w('docs/planning/risks.md', '\n'.join(['# リスク台帳', '', GEN, '| ID | 重大度 | リスク | 説明 | 対応Issue | Milestone |', '|---|---|---|---|---|---|'] + [f"| {r['id']} | {r['severity']} | {r['title']} | {r['description']} | {', '.join(r['mitigation_issues'])} | {', '.join(r['milestones'])} |" for r in risks]))
hum = [x for x in P['issues'] if x['execution']['human_required'] and x['status'] != 'deferred']  # deferred issues are listed in docs/planning/fallback-analysis.md
w('docs/planning/human-decisions.md', '\n'.join(['# 人間の判断・承認・作業が必要なIssue', '', GEN, '| Issue | MS | タイトル | 必要な判断・承認 |', '|---|---|---|---|'] + [f"| {ref(x['id'])} | {x['milestone']} | {x['title']} | {'<br>'.join(x['pre_start_decisions']) or '完了時に人間の作業・承認が必要（本文参照）'} |" for x in hum]))
print('docs generated')

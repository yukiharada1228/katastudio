#!/usr/bin/env python3
"""Authoring DSL -> planning/*.json builder (one-way). JSON in planning/ is canonical after build.
Usage: python3 -I build.py <repo_root>
"""
import json, sys, re, pathlib, collections, datetime

SRC = pathlib.Path(__file__).resolve().parent
ROOT = pathlib.Path(sys.argv[1]).resolve()
PL = ROOT / 'planning'
BASE = PL / 'baseline-v0.10'

def jload(p): return json.loads(pathlib.Path(p).read_text())
def jdump(p, o): pathlib.Path(p).write_text(json.dumps(o, ensure_ascii=False, indent=1) + '\n')

ISSUE_KEYS = {
    'T': 'title', 'S': 'summary', 'B': 'background',
}
LIST_KEYS = {
    '+': 'scope', '-': 'out_of_scope', '>': 'technical_design', 'F': 'expected_files',
    'TN': ('test_plan', 'normal'), 'TE': ('test_plan', 'edge'), 'TF': ('test_plan', 'failure'),
    'TS': ('test_plan', 'security'), 'TR': ('test_plan', 'regression'),
    'C': 'architecture_constraints', 'K': 'security_considerations', 'RB': 'rollback',
    'V': 'evidence_extra', 'SF': 'shared_files', 'RV': 'review_focus', 'PRE': 'pre_start_decisions',
    'DOD': 'dod_extra', 'REF': 'design_refs', 'NOTE': 'research_notes',
}
CSV_KEYS = {'R': 'requirements', 'D': 'depends_on', 'ADR': 'adr_refs', 'FROM': 'split_from'}

def parse_issues(text, fname):
    issues = []; cur = None
    for ln, raw in enumerate(text.splitlines(), 1):
        line = raw.rstrip()
        if not line.strip() or line.startswith('//'):
            continue
        if line.startswith('## '):
            parts = [p.strip() for p in line[3:].split('|')]
            assert len(parts) == 7, (fname, ln, line)
            iid, ms, pri, typ, areas, risk, ex = parts
            exs = ex.split()
            cur = {'id': iid, 'epic': iid.split('-')[0], 'milestone': ms, 'priority': pri, 'type': typ,
                   'areas': [a.strip() for a in areas.split(',')], 'risk': risk,
                   'execution': {'mode': {'par': 'parallelizable', 'excl': 'exclusive'}[exs[0]],
                                 'human_required': 'human' in exs[1:]},
                   'requirements': [], 'depends_on': [], 'adr_refs': [], 'split_from': [],
                   'test_plan': {k: [] for k in ('normal', 'edge', 'failure', 'security', 'regression')},
                   'acceptance_tests': [], '_src': f'{fname}:{ln}'}
            for v in LIST_KEYS.values():
                if isinstance(v, str): cur[v] = []
            issues.append(cur); continue
        assert cur is not None, (fname, ln)
        m = re.match(r'^(\S+)\s+(.*)$', line)
        assert m, (fname, ln, line)
        k, v = m.group(1), m.group(2).strip()
        if k in ISSUE_KEYS:
            assert ISSUE_KEYS[k] not in cur, (fname, ln, 'dup', k)
            cur[ISSUE_KEYS[k]] = v
        elif k in CSV_KEYS:
            cur[CSV_KEYS[k]] += [x.strip() for x in v.split(',') if x.strip()]
        elif k == 'A':
            g = [x.strip() for x in v.split(' | ')]
            assert len(g) == 3, (fname, ln, 'A needs given | when | then', line)
            n = len(cur['acceptance_tests']) + 1
            cur['acceptance_tests'].append({'id': f"{cur['id']}-AT{n:02d}", 'given': g[0], 'when': g[1], 'then': g[2], 'status': 'not_run'})
        elif k in LIST_KEYS:
            t = LIST_KEYS[k]
            if isinstance(t, tuple): cur[t[0]][t[1]].append(v)
            elif t == 'shared_files': cur[t] += [s.strip() for s in v.split(',') if s.strip()]
            else: cur[t].append(v)
        else:
            raise AssertionError((fname, ln, 'unknown key', k))
    return issues

def parse_epics(text):
    epics = []; cur = None
    m2 = {'B': 'background', '+': 'scope', '-': 'out_of_scope', 'REL': 'relations', 'DONE': 'completion', 'REF': 'design_refs'}
    for ln, raw in enumerate(text.splitlines(), 1):
        line = raw.rstrip()
        if not line.strip() or line.startswith('//'): continue
        if line.startswith('# '):
            iid, title, areas = [p.strip() for p in line[2:].split('|')]
            cur = {'id': iid, 'title': title, 'areas': [a.strip() for a in areas.split(',')], 'background': '',
                   'scope': [], 'out_of_scope': [], 'relations': [], 'completion': [], 'design_refs': []}
            epics.append(cur); continue
        k, v = line.split(None, 1)
        f = m2[k]
        if f == 'background': cur[f] = (cur[f] + ' ' + v).strip()
        else: cur[f].append(v.strip())
    return epics

def parse_adrs(text):
    adrs = []; cur = None
    m2 = {'CTX': 'context', 'OPT': 'options', 'CRIT': 'criteria', 'REC': 'recommendation', 'RISK': 'risks', 'VER': 'verification',
          'OWN': 'owner_issues', 'REQ': 'requirements', 'REL': 'related_adrs', 'HUM': 'human_approval', 'FIND': 'research_findings', 'STATUS': 'status', 'DEC': 'decision'}
    for ln, raw in enumerate(text.splitlines(), 1):
        line = raw.rstrip()
        if not line.strip() or line.startswith('//'): continue
        if line.startswith('# '):
            iid, title = [p.strip() for p in line[2:].split('|', 1)]
            cur = {'id': iid, 'title': title, 'status': 'proposed', 'context': '', 'options': [], 'criteria': [], 'recommendation': '',
                   'risks': [], 'verification': [], 'owner_issues': [], 'requirements': [], 'related_adrs': [], 'human_approval': '', 'research_findings': []}
            adrs.append(cur); continue
        k, v = line.split(None, 1)
        f = m2[k]; v = v.strip()
        if f == 'status': cur[f] = v
        elif f == 'decision': cur[f] = v
        elif f in ('context', 'recommendation', 'human_approval'): cur[f] = (cur[f] + ' ' + v).strip()
        elif f in ('owner_issues', 'requirements', 'related_adrs'): cur[f] += [x.strip() for x in v.split(',') if x.strip()]
        else: cur[f].append(v)
    return adrs

# ---------- defaults ----------
EVIDENCE_BASE = ['commit SHA', '固定版・環境', '実行コマンドと秘密除去済み結果', '負例試験', '残余リスク・未達事項']
DOD_BASE = [
    'Acceptance Criteriaの全項目を、記載したGiven/When/Thenのとおり実行し結果をPRに添付した（未実行の項目を成功と記録しない）',
    'Test Planの5分類（Normal/Edge/Failure/Security/Regression）の各項目が自動テストまたは記録済み手順として存在し、CIが成功している',
    'Required Evidenceを秘密除去のうえPRまたはdocs/配下に保存した',
    '実装者と別のレビュー担当がReview Focusに沿ってレビューし、Critical/High指摘が解消されている（type:adr・type:security・risk:critical／highのIssueの完了承認は docs/planning/delegation.md の分担に従う。技術的な判断は別のレビュー担当〔別エージェント可〕の確認のうえ実装担当が決めて所有者へ報告し、所有者に残す判断は所有者が承認する）',
    '自Issueの受入試験定義（planning/acceptance-tests.json）を実装PRで変更していない（変更が必要な場合は別PRで人間の承認を得る）',
    'Technical DesignがScope以上の具体性を持たない場合、実装の最初のコミットで設計メモ（データ構造・インターフェース・失敗時の挙動）をPRに追加し、レビューを受けてから実装した',
    'planning/*.json・関連ADR・設計書との差異がある場合は同じPRで更新し、`python3 planning/validate-plan.py` がPASSする',
    '利用者向け文言・CLI・パスに旧仮称（公開コマンドとしての `studio`）が残っていない（設計書§30）',
]
DOD_TYPE = {
    'spike': ['着手時に合否基準（成立とみなす観測事実・数値）を docs/spikes/<ID>.md の冒頭へ記載し、レビューを受けてから実測した',
              'Spikeの結論（成立／条件付き成立／不成立）と根拠の実測ログを docs/spikes/ に記録し、未検証事項を明記した',
              'Issueを閉じる際に結論ラベル（outcome:go／outcome:conditional／outcome:no-go）を付けた',
              '結果により影響を受ける後続IssueとADRを更新した（不成立の場合は代替案ADRを起票し、該当する後続Issueをblockedのままにする）',
              '検証用に作成した課金リソースを停止・削除し、発生費用の概算を記録した'],
    'adr': ['ADRを docs/adr/ に背景・選択肢・判断基準・決定・リスク・検証方法つきで記録し、人間の承認者と承認日を記載した',
            'planning/adr-index.json のstatusを更新した', 'Issueを閉じる際に結論ラベル（outcome:go／outcome:conditional／outcome:no-go）を付けた'],
    'test': ['試験は自分の隔離テスト環境のみで実行し、実秘密・実個人情報を使用していない', '失敗した試験は原因分類と再試験結果を記録した',
             '試験・レビューで判明した修正のうち本Issueの範囲を超えるものは、修正Issueとして計画JSONへ追加し、対応する段階ゲートIssueの前提に加えた'],
    'security': ['負例試験（攻撃シナリオ）が自動化され、防御が無効化されるとテストが失敗することを確認した', '残余リスクを docs/security/ に記録した'],
    'documentation': ['文書内の事実に一次資料（URL・取得日またはcommit SHA）を付した'],
    'feature': [], 'refactor': ['外部から観測できる挙動が変わらないことを既存テストで示した'],
}
ARCH_AREA = {
    'framework': '生成アプリ（Framework）はStudio SaaSの認証・API・Sandboxなしで install/build/test できること（設計書§1, §22.1）',
    'cli': 'CLIは `--json` 指定時stdoutに機械可読JSONのみを出力し、Studio管理APIに依存しない（§22.2）。公開コマンド名は `kata`（§30）',
    'registry': 'モジュールはソース配置方式。任意URL・外部manifest・任意shell hookをP0で受け付けない（§22.3）',
    'analyzer': '解析は対象コードをimport/実行せず静的に行い、同一入力から同一出力（決定的）。解析不能はunknown/partialとして表現し推測で補わない（§10, §29.10）',
    'frontend': 'サーバ状態はTanStack Query＋tRPCに集約し、ブラウザからDB・サーバ秘密・具象Repositoryへ依存しない（§26.3）',
    'backend': 'Domainは純粋、ApplicationはPort経由、具象結合はcomposition rootのみ（§6の許可表）',
    'database': '通常の永続化はDrizzle ORM経由。生SQL・直接driver呼出は承認済み例外のみ。`drizzle-kit push` と起動時自動DDLは禁止（§9.1.1）',
    'python': 'Pythonは計算専用。業務DB・DB binding・資格情報・ORM（SQLAlchemy/Alembic/sqlite3）を持たない（§6.1, DB-12）',
    'auth': 'KataStudio（Google）・Claude Code（本人のCLI認証）・生成アプリの3認証境界を混在させない。認可はサーバ由来session user IDで判定（§8.1）',
    'sandbox': 'Sandboxは未信頼。管理DB・R2・Cloudflareアカウント・Studio sessionの資格情報を渡さない（§4, §29.1）',
    'agent': 'Claude Codeは未改変の公式バイナリ。Studioは資格情報を収集・仲介・保存しない。独自エージェント/独自OAuthを作らない（§8, §29.1）',
    'ide': 'code-serverの内部UIは改変しない。IDE originはStudio/Previewと分離する（§29.4）',
    'security': '非root・UID・同一Sandbox内の別プロセスを隔離境界とみなさない。成立しない場合は外部提供No-Go（§29.1）',
    'verification': '検証結果の信頼の根は管理プレーン。利用者が編集可能な設定・自己申告JSON・runnerのstdoutを信頼しない（§29.3）',
    'skills': 'engineering-video-skillsは固定commitの全件を無改変で搭載し、Studio固有Skillは別名前空間（§11）',
    'design-system': 'UIはAstryxを唯一の標準デザインシステムとし、旧デジタル庁DS・shadcn/uiを導入しない。studio-uiとstarter-uiを分離（§28, §29.11）',
    'infrastructure': '課金リソースの作成・本番デプロイは人間の承認後のみ。版はlockfile/digestで固定する',
    'observability': '運用ログ・メトリクスに端末内容・ソースコード・資格情報を含めない（§12）',
    'legal': '規約・ライセンスの結論を推測で確定しない。一次資料と人間の承認記録を根拠とし、未確認の場合は外部提供を停止する（§8, LEG-01）',
    'ux': '初心者に予備知識を要求せず、説明は固定文言とする。埋め込みClaude Code・code-serverのUIは改変しない（§1, §3）',
    'planning': 'planning/*.jsonを計画の正本とし、判定は証跡に基づく。未達の必須要件がある状態で次段階・外部提供へ進まない（§29.6, §29.7）',
}

K_AREA = {
    'sandbox': 'Sandbox内の全プロセス・ファイル・通知を未信頼として扱い、管理資格情報を環境変数・ファイル・ログのいずれにも置かない',
    'auth': 'クライアント指定のowner ID・project IDを信用せず、非所有者には存在を漏らさない統一応答を返す',
    'agent': '実Claude資格情報を試験fixture・ログ・snapshot・CI成果物に含めない（模擬秘密のみ使用）。PTY出力を録画・永続化しない',
    'cli': '入力名・パスを正規化しpath traversal・symlink・予約名を拒否する。秘密の値をstdout・stderr・journalに出さない',
    'registry': '秘密の値をmanifest・lock・Gitに含めない。addだけで外部リソース作成・課金・本番DB変更を行わない',
    'database': '本番・管理DBの資格情報をSandboxと生成アプリに渡さない。DB操作はパラメータ化されたDrizzle API経由とする',
    'analyzer': '対象コードをimport/evalしない。graph attributesに任意HTML・実行可能コードを含めず、ソース参照は相対パスのみ',
    'frontend': '秘密をURL・Referer・localStorageに残さない。iframe・postMessageは設計書§29.4に従いorigin・source・schemaを検証する',
    'python': 'PythonサービスにDB binding・管理API資格情報・広域ストレージ資格情報を付与しない',
    'skills': '上流由来ファイルの秘密混入・symlink・path traversalを検査し、付属スクリプトは実行前に権限・依存・外部通信を監査する',
    'design-system': '第三者パッケージのinstall scriptとCLIのファイル書込範囲を固定版で確認し、Studio管理ファイルの無断書換えを防ぐ',
    'infrastructure': 'CIのsecretをfork PRへ渡さない。課金リソースの作成権限・本番デプロイ権限をCIと自律エージェントに与えない',
    'observability': 'メトリクス・ログに端末内容・ソースコード・資格情報・個人情報を含めない',
    'security': '試験は自分の隔離環境でのみ実行し、実秘密の代わりに模擬秘密（canary値）を使用する',
    'verification': '検証環境にClaude・本番・管理の秘密を持たせず、runnerの出力を信頼の根にしない',
    'legal': '調査記録に個人情報・非公開の契約内容・照会先担当者の個人名を含めない',
    'backend': '入力はZodで検証し、内部stacktraceと秘密をエラー応答に含めない。副作用のある操作をGETで実行しない',
    'ide': 'IDEの高い権限（ターミナル・FS）をPreview originへ渡さない。IDE状態・拡張設定をsnapshot対象にしない',
    'ux': 'ユーザー試験は本人同意のもとで行い、記録は匿名化し最小限にする',
    'planning': '計画ファイル・Issue本文に秘密・個人情報を含めない',
    'framework': '生成物にStudioの資格情報・管理APIエンドポイント・Studio session依存を埋め込まない',
}
RB_TYPE = {
    'spike': ['検証用のブランチと一時リソース（Sandbox/DO/D1/R2/DNS設定）を破棄し、未採択の試作を本体コードへ残さない', '不成立の場合は結論を記録し、代替案ADRを起票して後続Issueをblockedのまま維持する'],
    'adr': ['ADRは追記式とする。決定を覆す場合は新しいADRでsupersedeし、影響する計画JSONとIssueを同じPRで更新する'],
    'feature': ['PR単位でrevertできること。revert手順と影響範囲（データ・設定・生成物）をPRに記載する'],
    'refactor': ['PR単位でrevertできること。抽出元との差分を記録し、挙動差が出た場合は抽出前の実装へ戻す'],
    'security': ['PR単位でrevertできること。ただし防御を外すrevertは同等の代替防御が有効であることを確認してから行う'],
    'test': ['試験で作成したアカウント・project・Sandbox・R2/D1データを削除し、削除結果を記録する', '試験が環境を破損した場合は隔離テスト環境を再作成する（本番・他者の環境には触れない）'],
    'documentation': ['文書はGit履歴でrevert可能。誤りが判明した場合は訂正履歴を残し、参照しているIssue・ADRを更新する'],
}
RV_TYPE = {
    'spike': ['結論が実測ログに裏付けられているか（推測と確認済み事実の区別）', '不成立・未検証事項が隠されていないか、後続Issue・ADRへ反映されているか'],
    'feature': ['Acceptance Criteriaの各項目が自動テストで検証されているか', 'Architecture Constraints（依存方向・信頼境界）への違反がないか'],
    'refactor': ['抽出・移動の前後で挙動が同一であることを示すテストがあるか', '除外対象（業務固有コード・旧UI・秘密）が混入していないか'],
    'security': ['負例テストが、防御を無効化した場合に実際に失敗するか', '残余リスクの記載が妥当で、成立しない場合のNo-Go条件が明記されているか'],
    'test': ['実環境での実測とモックによる試験が区別して記録されているか', '失敗・未実行を成功として記録していないか'],
    'adr': ['選択肢の比較が判断基準に対して公平で、根拠（Spike結果・一次資料）が示されているか', '人間の承認者・承認日の記録があるか'],
    'documentation': ['各事実に一次資料の参照（URL・取得日またはcommit SHA）があるか', '推測と確認済み事実が区別されているか'],
}
TP_TYPE = {
    'documentation': {'normal': ['記載した各事実に一次資料の参照（URL・取得日またはcommit SHA）があることをレビューで確認する'],
                      'edge': ['資料間で記載が矛盾する場合に両方を記録し、未確定として扱っている'],
                      'failure': ['一次資料を取得できない・回答が得られない項目を「未確認」と記録し、該当する後続のブロックを維持している']},
    'adr': {'normal': ['ADRに背景・選択肢・判断基準・決定・リスク・検証方法が揃い、決定がSpike結果または一次資料に紐づく'],
            'edge': ['選択肢がいずれも基準を満たさない場合に「不成立」として代替案と影響Issueを記録している'],
            'failure': ['人間の承認が得られない間はstatusをproposedのままとし、後続Issueがblocked/needs-decisionのまま維持される']},
}
TR_DEFAULT = {
    'code': '既存のCI全ジョブ（install/typecheck/lint/test/build）が成功し、既存fixtureのgolden出力が意図せず変化しない',
    'doc': '`python3 planning/validate-plan.py` がPASSし、既存のIssue・ADR・設計書との矛盾が生じていない',
}
TS_DEFAULT = '秘密の模擬値（canary）と個人情報が、成果物・ログ・コミット・Issue/PR本文に含まれないことを検査する'


def toposort(issues):
    ind = {k: len(x['depends_on']) for k, x in issues.items()}
    adj = collections.defaultdict(list)
    for k, x in issues.items():
        for a in x['depends_on']: adj[a].append(k)
    q = collections.deque(sorted(k for k, v in ind.items() if v == 0)); order = []
    while q:
        k = q.popleft(); order.append(k)
        for b in sorted(adj[k]):
            ind[b] -= 1
            if ind[b] == 0: q.append(b)
    assert len(order) == len(issues), ('cycle', sorted(k for k, v in ind.items() if v))
    return order

STATUS = json.loads((SRC / 'status.json').read_text()) if (SRC / 'status.json').exists() else {}
SCOPE = json.loads((SRC / 'scope.json').read_text()) if (SRC / 'scope.json').exists() else {'defer': {}, 'adapt': {}, 'req_defer': {}}
for _k in SCOPE['defer']:
    assert STATUS.get(_k, {}).get('status') != 'done', ('deferred issue already done', _k)
    STATUS[_k] = {'status': 'deferred', 'reason': SCOPE['defer'][_k]}

def main():
    reqs = jload(BASE / 'requirements.json')
    add = SRC / 'requirements-add.json'
    if add.exists(): reqs += jload(add)
    req = {r['id']: r for r in reqs}
    base_issue_ids = [x['id'] for x in jload(BASE / 'issues.json')]

    issues = []
    for f in sorted(SRC.glob('issues-*.txt')):
        issues += parse_issues(f.read_text(), f.name)
    ids = [x['id'] for x in issues]
    dup = [k for k, c in collections.Counter(ids).items() if c > 1]
    assert not dup, ('duplicate issue', dup)
    I = {x['id']: x for x in issues}
    missing = [k for k in base_issue_ids if k not in I]
    assert not missing, ('baseline issue lost', missing)
    epics = parse_epics((SRC / 'epics.txt').read_text())
    E = {e['id']: e for e in epics}
    adrs = parse_adrs((SRC / 'adrs.txt').read_text()) if (SRC / 'adrs.txt').exists() else []
    A = {a['id']: a for a in adrs}

    # validate refs
    for x in issues:
        assert x['epic'] in E, ('epic', x['id'])
        assert 'title' in x and 'summary' in x, ('title/summary', x['id'])
        for r in x['requirements']: assert r in req, ('req', x['id'], r)
        for d in x['depends_on']: assert d in I and d != x['id'], ('dep', x['id'], d)
        for a in x['adr_refs']: assert not adrs or a in A, ('adr', x['id'], a)
        for s in x['split_from']: assert s in base_issue_ids, ('split_from', x['id'], s)
        assert x['requirements'], ('no req', x['id'])
        assert x['acceptance_tests'], ('no AT', x['id'])
    order = toposort(I)
    DEF = set(SCOPE['defer'])
    # an issue that depended on a deferred issue inherits the nearest non-deferred ancestors of it,
    # so that ordering through the deferred node is not lost
    def live_near(d, seen=None):
        out = set()
        for a in I[d]['depends_on']:
            out |= ({a} if a not in DEF else live_near(a))
        return out
    bypass = []
    for k in order:
        if k in DEF: continue
        for d in list(I[k]['depends_on']):
            if d in DEF:
                for a in sorted(live_near(d)):
                    if a not in I[k]['depends_on'] and a != k:
                        I[k]['depends_on'].append(a); bypass.append([a, k, d])
    # live issues that reached a stage gate only through deferred issues are attached to the gate directly
    def live_anc():
        an = {}
        for k in order:
            st = set()
            for d in I[k]['depends_on']: st |= {d} | (an[d] if d not in DEF else set())
            an[k] = st
        return an
    ms_src = jload(SRC / 'milestones.json'); gates_src = jload(SRC / 'release-gates.json')
    GATE = 'E44-02'
    for _ in range(3):
        an = live_anc(); added = 0
        for g in gates_src:
            gi = g.get('gate_issue')
            if g.get('status') == 'deferred' or not gi or gi in DEF: continue
            for a in g.get('required_issues', []):
                if a != gi and a not in an[gi] and a not in I[gi]['depends_on']:
                    I[gi]['depends_on'].append(a); bypass.append([a, gi, 'gate']); added += 1
        for m in ms_src:
            gi = m.get('gate_issue')
            if not gi: continue
            for x in issues:
                a = x['id']
                if x['milestone'] != m['id'] or a == gi or a in DEF or x['priority'] != 'P0': continue
                if a in an[gi] or GATE in an[a] or gi in an[a]: continue
                I[gi]['depends_on'].append(a); bypass.append([a, gi, 'milestone-gate']); added += 1
        if not added: break
    order = toposort(I)
    jdump(SRC / '_bypass_edges.json', bypass)

    # transitive reduction (paths through deferred issues do not count: a deferred issue is treated as satisfied)
    anc = {}
    for k in order:
        s = set()
        for d in I[k]['depends_on']: s |= {d} | (anc[d] if d not in DEF else set())
        anc[k] = s
    # full ancestry (through deferred issues too): used for edges that touch a deferred issue, so that
    # the deferral does not add new links to or from deferred issues
    ancf = {}
    for k in order:
        s = set()
        for d in I[k]['depends_on']: s |= {d} | ancf[d]
        ancf[k] = s
    removed = []
    for k in order:
        ds = I[k]['depends_on']
        def redundant(d):
            if k in DEF or d in DEF:
                return any(d in ancf[o] for o in ds if o != d)
            return any(d in anc[o] for o in ds if o != d and o not in DEF)
        keep = [d for d in ds if not redundant(d)]
        for d in ds:
            if d not in keep: removed.append([d, k])
        I[k]['depends_on'] = sorted(set(keep), key=order.index)

    anc = {}
    for k in order:
        st = set()
        for d in I[k]['depends_on']: st |= {d} | (anc[d] if d not in DEF else set())
        anc[k] = st
    # ADR binding: an ADR reference is binding only when its decision issue is this issue or an ancestor
    decision = {a['id']: a['owner_issues'][0] for a in adrs}
    demoted = []
    for x in issues:
        bind, rel = [], []
        for a in x['adr_refs']:
            (bind if (decision.get(a) == x['id'] or decision.get(a) in anc[x['id']]) else rel).append(a)
        if rel: demoted.append([x['id'], rel])
        x['adr_refs'], x['adr_related'] = bind, rel
        x['decides_adrs'] = [a for a in bind if decision[a] == x['id']]
    for a in adrs:
        a['decision_issue'] = a['owner_issues'][0]
    jdump(SRC / '_demoted_adr_refs.json', demoted)
    # finalize issue records
    for x in issues:
        if x['type'] in ('adr', 'security') or x['risk'] == 'critical': x['execution']['human_required'] = True
        if x['type'] in ('spike', 'adr'): x['outcome'] = 'pending'
        groups = sorted({'/'.join(f.split('/')[:2]) for f in x['expected_files'] if '/' in f and not f.startswith(('docs/', 'spikes/', 'tests/'))})
        x['execution']['conflict_groups'] = groups
        x['acceptance'] = [t['then'] for t in x['acceptance_tests']]
        x['acceptance_requirement_ids'] = list(x['requirements'])
        x['requirement_acceptance_refs'] = [f'{r}-AT' for r in x['requirements']]
        ad = SCOPE['adapt'].get(x['id'])
        if ad:
            if ad.get('title'): x['title'] = ad['title']
            x['local_adaptation'] = ad['note']
        if x['id'] in DEF: x['deferred_reason'] = SCOPE['defer'][x['id']]
        st = STATUS.get(x['id'], {})
        x['status'] = st.get('status', 'planned')
        if 'outcome' in st: x['outcome_final'] = st['outcome']
        if st.get('pr'): x['delivered_by'] = st['pr']
        x['evidence_required'] = EVIDENCE_BASE + x.pop('evidence_extra')
        x['definition_of_done'] = DOD_BASE + DOD_TYPE[x['type']] + x.pop('dod_extra')
        arch = [ARCH_AREA[a] for a in x['areas'] if a in ARCH_AREA]
        x['architecture_constraints'] = x['architecture_constraints'] + [a for a in arch if a not in x['architecture_constraints']]
        ks = [K_AREA[a] for a in x['areas'] if a in K_AREA]
        x['security_considerations'] = x['security_considerations'] + [k for k in ks if k not in x['security_considerations']]
        if not x['rollback']: x['rollback'] = list(RB_TYPE[x['type']])
        tp = x['test_plan']
        for cat, items in TP_TYPE.get(x['type'], {}).items():
            if not tp[cat]: tp[cat] = list(items)
        if not tp['security']: tp['security'] = [TS_DEFAULT]
        if not tp['regression']: tp['regression'] = [TR_DEFAULT['doc' if x['type'] in ('documentation', 'adr', 'spike') else 'code']]
        for cat in ('normal', 'edge', 'failure'):
            assert tp[cat], ('test plan missing', x['id'], cat)
        sib = [y['id'] for y in issues if y['epic'] == x['epic'] and y['id'] != x['id']]
        x['out_of_scope'] = x['out_of_scope'] + ([f"同じEpicの他Sub-issueの成果物（{', '.join(sib)}）"] if sib else []) + ['本番デプロイ、承認のない課金リソースの作成、外部ユーザーへの提供']
        x['technical_design'] = x['technical_design'] + ['Scopeに無い設計判断が必要になった場合は、実装前に参照ADR（' + ('、'.join(x['adr_refs']) or '該当なし（拘束的に参照するADRなし）') + '）へ追記しレビューを受ける。未承認（proposed）のADRに依存する判断を実装で先取りしない',
                                 '成果物はExpected Files / Packagesの範囲に限定し、他パッケージの公開契約を変更する場合は同じPRで契約テストを更新する']
        for f in ('scope', 'out_of_scope', 'technical_design', 'expected_files', 'design_refs'):
            assert x[f], ('missing section', x['id'], f)
        x['execution']['shared_files'] = x.pop('shared_files')
        x['execution']['review_focus'] = x.pop('review_focus') + RV_TYPE[x['type']]
        if x['pre_start_decisions']: x['execution']['human_required'] = True
        start_pre = [q for q in x['pre_start_decisions'] if not q.startswith('完了時')]
        done_ok = {k for k, s in STATUS.items() if s.get('status') == 'done' and s.get('outcome', 'go') in ('go', 'conditional')}
        done_ok |= DEF
        done_any = {k for k, s in STATUS.items() if s.get('status') == 'done'} | DEF
        sat = done_any if x['type'] in ('adr', 'documentation') else done_ok
        if x['status'] == 'done': x['plan_state'] = 'done'
        elif x['status'] == 'deferred': x['plan_state'] = 'deferred'
        else: x['plan_state'] = 'blocked' if set(x['depends_on']) - sat else ('needs-decision' if start_pre else 'ready')
        labels = [f"priority:{x['priority']}", f"type:{x['type']}"] + [f'area:{a}' for a in x['areas']]
        labels.append(f"execution:{x['execution']['mode']}")
        if x['execution']['human_required']: labels.append('execution:human-required')
        labels += [f"risk:{x['risk']}"] + ([f"status:{x['plan_state']}"] if x['plan_state'] != 'done' else []) + ['plan:managed']
        if x.get('outcome_final'): labels.append(f"outcome:{x['outcome_final']}")
        x['labels'] = labels
        x.pop('_src')
    # requirement back-refs
    for r in reqs:
        r['issue_ids'] = [x['id'] for x in issues if r['id'] in x['requirements']]
        if r['id'] in SCOPE['req_defer']:
            r['scope'] = 'deferred'; r['deferred_reason'] = SCOPE['req_defer'][r['id']]
        else:
            r['scope'] = 'active'
            assert [k for k in r['issue_ids'] if k not in DEF], ('active requirement without active issue', r['id'])
    # epics
    for e in epics:
        e['issue_ids'] = [x['id'] for x in issues if x['epic'] == e['id']]
        assert e['issue_ids'], ('empty epic', e['id'])
        e['requirements'] = sorted({r for x in issues if x['epic'] == e['id'] for r in x['requirements']})
        ch = [I[k] for k in e['issue_ids']]
        e['priority'] = min(c['priority'] for c in ch)
        e['milestone'] = max(c['milestone'] for c in ch if c['priority'] == e['priority'])
        e['adr_refs'] = sorted({a for c in ch for a in c['adr_refs']})
        e['labels'] = [f"priority:{e['priority']}", 'type:epic'] + [f'area:{a}' for a in e['areas']] + ['plan:managed']
        sts = {c['status'] for c in ch}
        e['status'] = 'done' if sts == {'done'} else ('deferred' if sts <= {'done', 'deferred'} else 'open')
    # acceptance tests
    tests = []
    for r in reqs:
        tests.append({'id': f"{r['id']}-AT", 'requirement_id': r['id'], 'then': r['acceptance'], 'issue_ids': r['issue_ids'], 'status': 'not_run'})
    for x in issues:
        for t in x['acceptance_tests']:
            tests.append(dict(t, issue_id=x['id']))
    deps = [{'blocking': d, 'blocked': x['id']} for x in issues for d in x['depends_on']]
    # milestones
    ms = jload(SRC / 'milestones.json')
    for m in ms:
        m['issue_ids'] = [x['id'] for x in issues if x['milestone'] == m['id']]
    for a in adrs:
        if a['status'] == 'proposed' and all(o in DEF for o in a['owner_issues']):
            a['status'] = 'deferred'; a['deferred_reason'] = '決定を担当するIssueが全て対象外（ローカル実行を本線とする決定、ADR-050）'
        a['referenced_by_issues'] = [x['id'] for x in issues if a['id'] in x['adr_refs']]
        for o in a['owner_issues']: assert o in I, ('adr owner', a['id'], o)

    jdump(PL / 'requirements.json', reqs)
    jdump(PL / 'epics.json', epics)
    jdump(PL / 'issues.json', issues)
    jdump(PL / 'dependencies.json', deps)
    jdump(PL / 'milestones.json', ms)
    jdump(PL / 'acceptance-tests.json', tests)
    if adrs: jdump(PL / 'adr-index.json', adrs)
    for name in ('labels', 'risks', 'release-gates', 'cli-coverage'):
        p = SRC / f'{name}.json'
        if p.exists(): jdump(PL / f'{name}.json', jload(p))
    jdump(SRC / '_removed_edges.json', removed)
    print(json.dumps({'requirements': len(reqs), 'epics': len(epics), 'issues': len(issues), 'edges': len(deps),
                      'tests': len(tests), 'adrs': len(adrs), 'transitively_redundant_edges_removed': len(removed),
                      'ready': [x['id'] for x in issues if x['plan_state'] == 'ready'],
                      'needs_decision': [x['id'] for x in issues if x['plan_state'] == 'needs-decision'],
                      'deferred': len(DEF), 'bypass_edges': len(bypass)}, ensure_ascii=False))

main()

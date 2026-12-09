import json, sys, pathlib
ROOT=sys.argv[1]
S=json.load(open(pathlib.Path(__file__).resolve().parent/'scope.json'))
I={x['id']:x for x in json.load(open(ROOT+'/planning/issues.json'))}
E={e['id']:e for e in json.load(open(ROOT+'/planning/epics.json'))}
R={r['id']:r for r in json.load(open(ROOT+'/planning/requirements.json'))}
gm=json.load(open(ROOT+'/planning/github-mapping.json')); num={k:v['number'] for b in('issues','epics') for k,v in gm[b].items()}
ref=lambda k: f"{k}（#{num[k]}）" if k in num else k
L=['# ローカル実行への計画改訂（影響分析）','','- 作成: E44-07（#'+str(num['E44-07'])+'）、2026-12-09','- 決定: ADR-050（ローカル実行を本線とする提供形態）、ADR-001の改訂','- 機械可読の正本: `planning/issues.json` の `status: deferred`／`local_adaptation`、`planning/requirements.json` の `scope`。この文書の一覧はそこから作成した。','',
'## 1. 決定の要旨','',
'2026-12-09、所有者は次のとおり決めた。','',
'- KataStudioは、運営者が第三者のClaude Codeや利用者のコードを動かすサービス（ホスト提供）としては提供しない。',
'- 利用者は自分のPCにKataStudioを導入する。Claude Codeは利用者が公式手順で導入・ログインし、自分の契約で使う。',
'- Studioは利用者のPCの127.0.0.1で動くWeb UIとローカルサーバである。Claude Codeを同梱・自動インストールせず、資格情報を読まない・記録しない。認証方式を制限する設定を入れない。外部へ送信しない（テレメトリを持たない）。サブスクリプションで認証したClaude Codeを非対話で反復実行しない。',
'- 生成したアプリの公開は、利用者自身のCloudflareアカウントへ、利用者の承認のもとで行う（E25-01、P1）。','',
'経緯: ホスト提供は、Anthropicの公式文書に依拠すれば可能と読めるが、資格情報の中継・保存（台帳 C-1、C-2）と、Cloudflare上で第三者のコードを動かすことの再販・プロキシ該当性（Cloudflare台帳 CF-3、CF-5）、public beta依存（CF-2）、VideoQと共有するアカウントの停止リスク（CF-6）にグレーが残った。所有者は「できれば白で行きたい」とし、Agent SDKはサブスクリプションの枠では他者向けの製品に使えないこと（公式文書）を確認したうえで、利用場所は「自分のPCだけで十分」と決めた。運営者のAPIキーで提供する形（Lovable型）は、Claudeの利用料を運営者が負担する課金事業になるため採らない。','',
'## 2. 体験の変化','',
'| 項目 | ホスト提供（改訂前） | ローカル実行（改訂後） |','|---|---|---|',
'| 起動 | ブラウザでログイン | PCでStudioを起動し、ブラウザでlocalhostを開く（コマンド名はE01-05で確定） |',
'| ログイン | Googleログイン | なし（起動ごとの秘密トークンで、そのPCの利用者だけが使える。E19-01） |',
'| Claude Code | 運営者のSandboxで動き、利用者がログイン | 利用者のPCに利用者が導入・ログインし、Studioの端末で利用者が起動する |',
'| コード編集 | code-server（ブラウザ内IDE） | 利用者自身のエディタ（「エディタで開く」） |',
'| Preview | 運営者の中継・別ドメイン | localhostのdevサーバ（Studioとは別のホスト名・ポート） |',
'| 保存・復元 | Cloudflare上のsnapshot | PC上のGitチェックポイントとローカルbackup |',
'| 費用 | 運営者がCloudflareに支払う | 利用者のClaude契約のみ（公開する場合は利用者のCloudflare） |','',
'## 3. 対象外（deferred）にしたSub-issue','',
'削除はせず、GitHubでは「not planned」として閉じ、`status:deferred` ラベルを付ける。対象外のIssueに依存していたIssueは、その手前の（対象外でない）Issueに直接依存するよう張り替えた（`planning/dependencies.json` に反映済み。既存の依存は削除していない）。','',
'| Sub-issue | タイトル | 理由 |','|---|---|---|']
for k in sorted(S['defer']): L.append(f"| {ref(k)} | {I[k]['title']} | {S['defer'][k]} |")
L+=['','全体が対象外になったEpic: '+'、'.join(ref(k)+' '+E[k]['title'] for k in sorted(E) if E[k].get('status')=='deferred'),'',
'## 4. 読み替えて継続するSub-issue','','本文にホスト提供を前提とした記述が残るものは、着手時に読み替えに沿って本文を改訂してから実装する（GitHubの本文冒頭にも表示する）。判断の場になる段階ゲート（E44-05、E44-06）、脅威モデル（E40-08）、localhostの防御（E19-01）は、本文を改訂済み。新規Issueは作らず、ローカル版で新たに必要になる作業（localhostの防御、ローカルのプロセス管理、Claude Codeの導入案内）はこれらの読み替えで吸収した。','',
'localhostの防御（E19-01）はR1に前倒しし、端末を提供するIssue（E06-02、E19-02、E19-03）と中間セキュリティレビュー（E23-04）がこれに依存するようにした。','','| Sub-issue | 現在のタイトル | 読み替え |','|---|---|---|']
for k in sorted(S['adapt']): L.append(f"| {ref(k)} | {I[k]['title']} | {S['adapt'][k]['note']} |")
L+=['','上記以外のSub-issue（VideoQ抽出、Clean Architecture、Python計算、Skills、kata CLI・モジュール・生成CLI、Drizzle・migration・ORM検査、解析、可視化UI、Astryx、品質基盤など）は、もともとローカルで成立する内容のため、そのまま継続する。','',
'## 5. 対象外にした要求（人間の判断）','','要求は削除しない。次の要求はホスト提供専用のため「対象外」とした。公開判定（G-R4）は対象外の要求を条件に含めない。この一覧は、所有者がローカル実行を選んだ決定（2026-12-09）から導いたもので、所有者は2026-12-09にこの17件の一覧を確認し、対象外とすることを承認した（発言: 「OK」）。','','| 要求 | 優先 | 内容 | 理由 |','|---|---|---|---|']
for k in sorted(S['req_defer'], key=lambda z: list(R).index(z)): L.append(f"| {k} | {R[k]['priority']} | {R[k]['title']} | {S['req_defer'][k]} |")
own=sorted({(r,k) for k,x in I.items() if x['status']!='deferred' for r in x['requirements'] if r in S['req_defer']})
L+=['','対象外の要求を、対象外でないSub-issueも担当している場合（例: '+'、'.join(f"{k}→{r}" for r,k in own[:8])+'）は、そのSub-issueの中で当該要求に関する部分だけを対象外とする。','',
'読み替えて有効のまま残す主な要求: AG-01（Claude Codeは未改変。利用者が導入した版を表示する）、AG-02（Studioは資格情報を収集・仲介しない）、SB-02（ローカルの開発環境の起動・停止・再開）、SB-04（ローカルの保存・復元）、SB-05（端末とPreviewの接続をlocalhostの防御で保護）、SEC-01（Studioが資格情報を読まない、Claude Codeの公式sandbox設定）、SEC-04（localhostのorigin分離）、AG-07（検証済み表示の偽装防止。Studio側に固定した検査器で判定）、UX-06（Claude Codeの導入・ログイン案内）、LEG-01（ライセンス・名称）。','',
'## 6. 規約・ライセンスへの影響','',
'以下は条項を当てはめた読みで、法的結論ではない。Anthropic・Cloudflareの確認も得ていない。',
'',
'- Anthropic: KataStudioはClaude Codeを同梱・インストールせず、ログインを提供せず、資格情報を読まず、通信を中継しない。このため、ホスト提供の条件（Commercial Termsへの同意、資格情報の収集・保存・仲介の禁止）が想定する形には当たらないと読む（台帳 L-1）。ただし、利用者のClaude Codeと組み合わせて使う第三者製品について公式文書に直接の記述は無く、読みは未確認である。公開判定（E44-02）の時点で原文を再確認する（NG-15）。サブスクリプションでの自動実行の制限（台帳 U-2）に合わせ、Claude Codeを非対話で反復実行する機能は持たない（L-2）。名称の使い方（T-1、NG-07）と利用者への告知（G-1、G-3、G-4）は引き続き必要で、E42-02で扱う。',
'- Cloudflare: 運営者がCloudflare上で第三者のコードを動かさないため、再販・プロキシ・beta・アカウント停止の論点（CF-2〜CF-8）は、KataStudioの提供については生じない。VideoQのアカウントへの波及も無くなる。生成アプリを公開する場合は、利用者自身のアカウントと契約で行う。',
'- ライセンス: Studio本体はPolyForm Noncommercialのまま（利用者は非商用であれば自分のPCで使える）。生成アプリに入るものはMIT（ADR-049）。','',
'## 7. 残るリスク','',
'- 利用者の導入負担（Node.js、Git、Claude Codeの導入）。初回体験（E30-04）と案内（E42-02）で下げる。',
'- localhostで動くサーバへの、他サイトからの攻撃（CSRF、DNS rebinding、WebSocket）。E19-01（R1）、E40-03、E19-04で防ぐ。',
'- Claude Codeが生成したコードは利用者のPCで動く。Claude Codeの公式sandbox・permissionsの推奨設定（E06-03、E40-01）で緩和するが、最終的な責任は利用者にある旨を案内する（E42-02）。',
'- 端末のPTY（node-pty等のネイティブモジュール）の導入失敗。E06-02、E19-03で代替（利用者自身の端末でClaude Codeを使う）を用意する。',
'- 規約上の読み（L-1）が将来の改訂や公式の解釈で変わること。','',
'## 8. 再検討の条件','',
'ホスト提供を再検討する場合は、対象外のIssueを再開する前にADR-001を改めて決定する。その際は、Anthropicの書面での確認、Cloudflareの書面での確認、専用アカウントの用意を前提とする。']
open(ROOT+'/docs/planning/fallback-analysis.md','w').write('\n'.join(L)+'\n')

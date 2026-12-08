# 08 要求の網羅性レビュー（意味上の網羅性）

日付: 2026-12-09　観点: 要求102件の受入条件が、担当Sub-issueの受入条件（acceptance_tests）で実際に満たされるか

## 結論

- 判定: **充足 85件／部分的 17件／不足 0件**（P0は95件中 充足82・部分的13、P1/P2は7件中 充足3・部分的4）。
- 担当Issueが受入条件に全く触れていない要求は無かった。ただし「部分的」のうち AG-02・SEC-02・SEC-04 は外部提供の可否に直結する条件が実装IssueのATから抜けている。
- 維持すべき決定のうち「独自エージェントなし／独自OAuth・Agent SDK流用なし」だけは、機械的に検査するIssueが1件も無い（全Issueの本文検索で、定型の architecture_constraints 以外に該当0件）。
- 充足と判定したものも、条件は「ATが書かれたとおりの意味で実行されれば」である。E19-04・E31-01・E07-02 の中心ATは「負例シナリオ一式」「越境マトリクス」「負例9種」と中身を外部参照しており、当該Issueの technical_design は定型文のみで列挙が無い。

## 1. レビュー範囲と読んだもの

読んだもの:
- `planning/requirements.json` 全102件（title・acceptance・issue_ids）。
- `planning/issues.json` 全199件の acceptance_tests（574件）の when／then を、要求ごとに担当Issueを並べて通読（`work8/dump.txt`）。given・scope・test_plan まで読んだのは約65件（判定に影響するもの）。
- 設計書 `docs/architecture/katastudio-design-v0.10.md` の第3〜13節、22節、24節、26節、28節、29節、30節の本文。
- `planning/acceptance-tests.json` の構造（要求単位AT 102件＋Issue単位AT 574件）、`planning/release-gates.json` 全文。
- 設計書の具体的要件約110語について、全Issueの AT／test_plan／その他フィールド別のキーワード出現を機械集計。

読んでいないもの・確認していないこと:
- 残り約135件のIssueの given・scope・test_plan・technical_design の全文（when／then のみで判定）。
- `docs/planning/research/01〜10`、`design-refinements.md`、`docs/adr/`、`adr-index.json`、`risks.json`、`dependencies.json`、`execution-plan.json`、`validate-plan.py`。ADR側に列挙がある可能性（例: ADR-036に負例シナリオ一覧）は未確認。
- 設計書の第14〜21節、23、25、27節。
- キーワード集計は表記ゆれを拾い切れない。「ATに無い」は「検索語と通読で見つからなかった」の意味。

判定基準: 充足＝担当IssueのATを全て満たせば要求の受入条件が成立する。部分的＝受入条件の一部が test_plan／scope にしか無い、またはATが不成立でも合格できる書き方。不足＝担当IssueのATが受入条件に触れていない。test_plan は Definition of Done で実施が求められるが、Given/When/Then と合否が定義されていないためATと同等には扱っていない。

## 2. 指摘一覧

| ID | 重大度 | 対象 | 問題 | 推奨する修正 |
|---|---|---|---|---|
| COV-R01 | High | AG-02, SEC-02／E07-02, E06-03, E40-02 | 「Claudeの全認証方法を制限せず」「全公式認証方式の互換性…を実環境で証明」が、実装段階で検証されない。E40-02（R0 Spike）のATは「方式ごとの必要通信先が台帳に記録されている」、E06-03-AT4は「認証方式を制限するキーを検索する→存在しない」、実装であるE07-02-AT1の許可先は「Anthropic API、npm registry」のみ。E07-02の許可リストがBedrock／Vertex／Foundry／APIキー経路を塞いでも全ATが通る。設計書§8は「既存認証方式をすべて維持」を提供条件としており、塞いだまま外部提供すると規約条件に反する | E07-02にATを追加: 「Given E40-02の台帳にある各認証方式／When 実装済みegress構成下で運営者アカウントまたは到達性試験で認証に必要な全通信先へ接続する／Then 全方式で必要通信が許可される。試験できない方式は未確認として列挙しG-R4のNo-Go条件に載る」。E23-01のシナリオにも方式別の確認を加える |
| COV-R02 | High | SEC-04, TENANT-01／E19-04, E19-02, E31-01, E05-G03 | SEC-04の受入条件は「Cookie、CSRF、WebSocket、ポート横取り、別テナントの負例を拒否」。CSRFはE40-03・E05-G01の test_plan のみ、ポート横取りはE40-03-AT4（Spike。「拒否される、または対策不能である事実が記録されている」で合格可）とE19-02の scope のみで、実装IssueのATに無い。E19-04-AT1は「負例シナリオ一式を3ブラウザで実行する」だが一式の中身がIssue内に無く、technical_design は「実装方式はScopeの各項目と参照ADR（ADR-036）の決定に従う」の定型文。E31-01の「越境マトリクス」も同様。CSP／frame-ancestors／Permissions-Policy／postMessage検証（§29.4）はE19-02・E19-00の scope と test_plan のみ | E19-04のscopeとATにシナリオを列挙する（管理APIへのCSRF、Preview→IDE／管理API、HMR/WSのOrigin偽装、登録ポートの横取り、redirect、失効セッション、別project、任意ポート、XSSからのtop navigation）。E19-02にATを追加: 「登録済みポートを別プロセスがlistenし直した状態で中継を要求→拒否」「IDE／Preview応答にCSP・frame-ancestors・Permissions-Policyが付与されている」。E31-01のATにFS・DB・port・認証・snapshotの5軸を明記 |
| COV-R03 | High | UX-06／E42-02, G-R3, E23-02, E01-06 | E42-02（R3、G-R3の required_issues）は「初見の参加者（3名以上）」が「ログインから最初の自然言語指示まで」を行い、TP-normalは「案内から公式認証を完了できる」。運営外の第三者が自分のClaude資格情報をStudio上で使うことになるが、独立セキュリティレビューE23-02はR4で、E42-02の依存（E28-02, E30-04, E37-05）にE01-04・E01-06・E19-04・E31-01が無い。§29.6は「R3はテストアカウントのみ」「R4は…承認後に限り外部提供」。参加者が運営者アカウントを使うなら「初見利用者がClaude認証を理解できる」を測れない（参加者が誰のアカウントを使うかはIssueに記載が無く、ここは推測を含む） | E42-02を二段に分ける。(a) R3: 運営者が用意したアカウントで、認証直前までの理解度と承認UXを試験。(b) 本人Claude認証を含む試験はE23-03の後（G-R4判定の入力）に移し、依存にE01-04・E01-06・E23-02を追加。G-R3の required_issues は(a)に差し替える。どちらを採るかを pre_start_decisions に明記 |
| COV-R04 | High | 維持決定「独自エージェントなし」「独自OAuth・Agent SDK流用なし」「独自チャットAPIなし」／E03-04, E38-04, E03-01 | 全199件の scope・AT・test_plan に、この決定を検査する項目が無い（`Agent SDK｜独自エージェント｜独自チャット｜anthropic-ai` は定型の architecture_constraints 以外で0件）。E38-04の禁止依存リストは「TanStack Router、Zustand、shadcn/ui、デジタル庁DS等」でフロントエンド依存のみ。199件を自律エージェントが実装する計画で、control-apiやstudio-webにAnthropic SDKやLLM呼び出しが入っても落ちる検査が無い。「AIの推測を事実として表示しない」も、表示側のAT（E20-06, E14-01, E16-03）はあるが、Studio／AnalyzerがLLMを呼ばないことの検査は無い | E03-04（依存衛生）にStudioモノレポ用の禁止依存を追加し、ATを足す: 「`@anthropic-ai/sdk`、Claude Agent SDK、他LLM SDKを apps/・packages/（module-registry/ai を除く）に追加したPR→CIが失敗」「control-api・studio-web・analyzerのソースにAnthropicのAPI／OAuthエンドポイントへの参照がある→失敗」。E03-01の命名検査と同じジョブに置く。CLIについても同様（§22.1「CLIは独自AIを持たず」） |
| COV-R05 | Medium | 独立レビューIssue E29-06, E31-05, E34-03, E37-05, E38-05 と対象要求36件 | これらのATは「各要求に対応する証跡があり、未達は明記されている」「Critical／Highが0件」。未達を明記すれば合格でき、未達が何件でもCloseできる。G-R1〜R3の条件は「全P0 Sub-issueがClose」なので、未達を抱えたままゲートを通過し得る。止めるのはG-R4（E44-02-AT2）だけで、発見が最終段になる | ATを「P0要求の受入条件に未達が0件、または未達ごとに再オープンしたIssue IDがあり当該マイルストーンのゲート資料に載っている」に変更 |
| COV-R06 | Medium | DB-09／E29-02-AT2, E29-06-AT2 | 要求は「SQL文字列・sqlタグによる回避を負例fixtureで検出しCIが失敗する」。E29-02-AT2は「検出される、または検出不能として限界一覧に記載されている」。alias・再export・ラッパー経由を1件も検出できなくても合格する。§9.1.1は「代表的回避を負例化」を求める | E29-02-AT2を「alias・再export・別名import・computed accessの各負例は検出される。ラッパー関数経由など型解決で追えないものだけを限界一覧に載せ、その一覧はADR-019の承認対象とする」に分割 |
| COV-R07 | Medium | TENANT-03／E31-04 | 受入条件は「起動・編集・保存・停止・復元を測定し隔離・quota・予算を検証」。E31-04のATは「段階ごとの測定値と成功率が記録されている」「越境と上限超過が0件」。編集・停止がシナリオに明示されず、予算（§13「quota到達とglobal kill switchの実地確認」）のATが無い。AT2の「目標未達」の目標値（§13の起動p95 90秒など）もIssueに無い | E31-04のATに追加: 「各段階で起動・編集（PTYとIDE）・保存・停止・復元を実行し、起動p95・成功率を事前に定めた閾値と比較する」「30人段階でhard stopとkill switchを作動させ、全workspaceの停止までの時間を記録する」。閾値は pre_start_decisions に置く |
| COV-R08 | Medium | §13 非機能目標／E17-01, E13-03, E02-05 | 「解析: 100 TSファイル程度でp95 2秒以内、超過時は部分結果」「起動: p95 90秒以内」を測るATがどこにも無い（`p95` はE02-01・E02-05・E31-04の scope のみ、解析の2秒はE13-03の本文のみ）。E17-01-AT3は上限超過でpartialになることだけを確認 | E17-01にAT「100 TSファイルのfixtureで解析時間を20回測り、p95と目標との差を記録する。未達なら目標変更のADRを起票」を追加。起動p95はCOV-R07の修正で吸収 |
| COV-R09 | Medium | AG-04, §11.1／E12-03, E12-01 | 受入条件の「出典欠落をCIで検出」がATに無い（E12-03のATは欠落・改変・正常の3件）。scopeには「LICENSE削除、重複ID」の負例、symlink・path traversal・余剰の検査があるが合否が未定義。§11.1「Skill付属スクリプトは実行前に権限・依存・外部通信を監査する」は、更新時のE12-05（TP-security）にしか無く、初回搭載分を監査するIssueが無い | E12-03にAT追加: 「LICENSEまたはmanifestの出典・upstreamCommitを削除→失敗」「重複ID・余剰Skill・symlinkを含む配布集合→それぞれ失敗」。E12-01のscopeとATに「固定commitに含まれる実行可能ファイルの一覧と、権限・依存・外部通信の監査記録がある」を追加 |
| COV-R10 | Medium | §7 端末要件／E19-03 | 「UTF-8、日本語IME、Ctrl-Cを検証」のうちIMEは、実装IssueE19-03では TP-edge「IME変換中のキー入力、絵文字」のみ。E02-01-AT3（Spike）は「文字化け・重複なく入力される、または不具合の再現手順が記録されている」で不具合があっても合格。E39-07-AT2はフォームのIMEで端末ではない。利用者は日本語で指示を打つので、ここが壊れると主機能が使えない | E19-03にAT追加: 「日本語IMEで変換・確定した文字列をClaude CodeのTUIへ入力→重複・欠落・文字化けなく届く（Chromium／Firefox／Safariごとに記録）」。E02-01で不具合が出た場合の対処IssueをE19-03の依存に明記 |
| COV-R11 | Medium | 要求単位AT 102件／acceptance-tests.json, E23-01 | 要求単位AT（例 `UX-01-AT`）は then が要求の受入条件の写しで、given・when・手順が無い。E23-01-AT1は「要求IDごとに pass／fail／not_run が記録されている」。要求単位ATをpassとする規則（担当Issue ATが全てpassなら自動でpassなのか、固定release候補で再実行するのか）が未定義。前者なら本レビューの「部分的」17件が自動でpassになる | E23-01のscopeに判定規則を明記: 「要求単位ATは固定release候補上で再実行した証跡がある場合のみpass。担当Issue ATの集計では代用しない」。部分的17件は本表の不足内容を要求単位ATの手順に写す |
| COV-R12 | Medium | 監査（§8.1, §9 audit_events, G-R4「監査手順がある」）／E04-03, E22-03, E41-03 | 監査記録を確認するATはE36-03-AT3（偽証跡の拒否）とE41-04-AT1（清掃job）の2件だけ。E04-03は scope に「監査イベント…のD1保存」があるがATに無い。start／stop／export／restore／delete／kill switch／運営者アクセスで監査が残ることの確認が無い（kill switchはE22-04のTP-normal）。「運用管理者アクセスは最小権限・監査付き」はE22-03の scope（手順書）のみ | E04-03にAT追加: 「副作用のある各procedureを実行→actor・project・action・result・requestIdの監査行が1件残り、秘密を含まない」。E22-03にAT追加: 「運営者が管理DB／R2へアクセス→監査記録が残る。権限外の操作は拒否」。OPS-04向けにE41-03へ「停止・削除の要求と完了が監査に残る」を追加 |
| COV-R13 | Medium | 「drizzle-kit push禁止」「起動時自動DDL禁止」／E26-02, E26-01, E29-05 | E26-02-AT3は「`drizzle-kit push` の利用を検索する→0件」で、その時点のstarterに無いことの確認。scopeに「使わないことの検査」はあるが、利用者やClaude Codeが後から package.json script に push を足した場合にCIが落ちる負例ATが無い。Studio管理DB（E26-01）には同種の検査が無い | E26-02に負例AT: 「scriptまたはソースに `drizzle-kit push`／起動時のmigrate呼出を追加→`db:check`（または db:policy）が失敗」。E29-05のATで control-api 側にも同じruleIdが適用されることを確認 |
| COV-R14 | Medium | §8 ZIP bomb・展開制限／E08-02 | ZIP bomb・path traversal対策はE08-02の scope と TP-security（「細工したアーカイブ（traversal、巨大展開）を復元入力に与えて拒否」）のみ。ATは正常系hash一致・他人404・source-only復元。E41-02の復元経路（R2から別領域へ展開）にも展開サイズ・件数上限のATが無い | E08-02にAT: 「展開後サイズ・件数が上限を超えるアーカイブ、`../` を含むエントリ、symlinkエントリを復元入力に与える→それぞれ拒否され作業ツリーが変化しない」。E41-02にも同じ負例を1件 |
| COV-R15 | Medium | §29.2 egress負例／E07-02 | E07-02-AT2は「負例9種の宛先へ通信する→全て拒否される」。9種の内訳（プライベートIP、リンクローカル、メタデータ、管理ドメイン、他workspace、DNS rebinding、redirect、IPv6、トンネル）はE40-02の scope にあり、E07-02側のATには無い。DNS rebinding・IPv6・redirectはE40-02でも TP-edge「試行する」止まりで、Spikeで拒否できなかった場合の扱いがE07-02に伝わらない | E07-02-AT2に9種を列挙し、「E40-06で残余リスクとして受容した種別は除外理由つきで明示する」を追加 |
| COV-R16 | Low | MOD-03／E32-03 | 「同時追加を排他」がTP-edge（2プロセス同時の `kata add` が排他され1つだけ成功）のみ | TP-edgeをATへ昇格 |
| COV-R17 | Low | OPS-02, OPS-04／E22-02, E41-03 | OPS-02の「失敗」メトリクス（起動成功率・強制停止・保存失敗）がATに無い。OPS-04のアカウント「停止」（削除なし）のATが無い | E22-02-AT1に失敗系メトリクスを追加。E41-03に「停止されたアカウント→session・ticket・WSが失効し再ログインできない。データは保持」を追加 |
| COV-R18 | Low | ARC-05／E10-01, E36-02 | 「採択した規則をtemplate／CLI／Analyzer／CI／Skillsに同じ版で適用」（§29.9）を確認するATが無い | E34-01（版整合検査）のATに rules.json の規則版を加える |
| COV-R19 | Low | FE-02, FE-05, UX-05／E38-02, E38-07, E18-04 | FE-02の「ルート遷移」、FE-05の「更新時の明示承認」、UX-05の「起動待ち・停止中→再開」がATに無い | 各IssueにATを1件ずつ追加 |
| COV-R20 | Low | P1要求 DP-01, DB-05, MOD-08, SHARE-01／E25-01, E25-02, E34-04, E43-02 | いずれもATが拒否系中心で、成功系（デプロイ成功、staging経由の適用、diffの3-way表示、履歴）や共有の最大24時間・アクセス上限・再発行がTPまたはscopeのみ | R5着手前の精緻化で補う。R4までの判定には影響しない |
| COV-R21 | Low | 名目上の割当 | 要求が requirements に入っているがATがその受入条件に触れないIssue: QA-01←E03-01〜04、OPS-01←E03-03・E04-01、SB-01←E02-05・E06-01、ED-01←E06-01、AG-04←E01-02、UX-04／AN-06←E20-01、AG-05←E37-06、FE-05←E03-04・E39-08。前提作業としては妥当だが、traceability上は「担当」に見える | requirements を「実現」と「前提」に分けるか、traceability.md に区別を注記 |

## 3. 設計書の具体的要件・設計上の決定の検査有無

| 項目 | ATにあるか | 所在 |
|---|---|---|
| 端末のCtrl-C | あり | E19-03-AT3、E02-01-AT1 |
| 端末の日本語IME・UTF-8 | 実装側はTPのみ | E19-03 TP-edge（COV-R10） |
| ZIP bomb・展開制限 | TPのみ | E08-02 TP-security（COV-R14） |
| snapshotのsymlink追跡禁止 | あり | E08-01-AT1 |
| kata add／generateのsymlink・path traversal | TPのみ | E32-02, E32-04, E32-06, E35-02 |
| DNS rebinding・redirect・IPv6・トンネル | 参照のみ | E07-02-AT2「負例9種」（COV-R15） |
| 30人段階負荷 | あり（内容が薄い） | E31-04（COV-R07） |
| Skill ID集合の完全一致 | あり | E12-03-AT1/3、E34-00-AT1、E30-01-AT2 |
| 旧仮称 `studio` の残存検査 | あり | E03-01-AT3（CI）、E12-04-AT3、E34-00-AT3 |
| 5タブ固定・仕組みタブなし | あり | E18-03-AT2「5タブのみが存在」 |
| Python同期30秒 | あり | E11-03-AT1 |
| 共有URL期限 | 期限切れ・失効のみ | E43-02-AT1（COV-R20） |
| kill switch | あり | E22-04-AT1/3、E22-03-AT1（演習） |
| 監査 | 2件のみ | E36-03-AT3、E41-04-AT1（COV-R12） |
| 未改変Claude Code | あり | E06-01-AT2/3（署名・checksum）、E06-03-AT4 |
| 独自エージェント・独自OAuth・Agent SDK禁止 | **無い** | COV-R04 |
| デジタル庁DS非継承 | あり | E09-02-AT2、E39-03-AT2、E39-04-AT2 |
| Pythonから業務DB直接アクセス禁止 | あり | E29-03-AT1/2、E11-01-AT3、E11-02-AT3 |
| SQLAlchemy／Alembic非搭載 | あり（alembicはscopeのみ） | E29-03-AT1（sqlalchemy・sqlite3・psycopg）、E11-01 scope |
| drizzle-kit push禁止 | 検索0件のみ | E26-02-AT3（COV-R13） |
| AI推測を事実表示しない | 表示側はあり | E20-06-AT3、E14-01-AT2、E16-03-AT2/3、E42-01-AT2。LLM非依存の検査は無い（COV-R04） |
| 生SQL原則禁止・例外管理 | あり | E29-02, E29-04, E29-05 |
| 接続チケットの一回使用・漏えい検査 | あり | E05-G05-AT1〜4 |
| CSP・frame-ancestors・Permissions-Policy | scopeのみ | E19-02, E40-03（COV-R02） |
| 解析p95 2秒・起動p95 90秒 | 無い | COV-R08 |
| Skill付属スクリプトの監査（初回） | 無い | COV-R09 |
| Hook再帰防止 | scopeのみ | E37-01, E37-03（上限3回はE37-03-AT2にあり） |
| 定期保存（RPO 5分） | TPのみ | E41-01 TP-normal、E31-03 TP-edge |
| backfill再実行（§9.1検証条件） | 無い | 該当語0件。本番migration（P1）の範囲 |

## 4. 全102件の判定表

| 要求ID | 優先 | 要求 | 判定 | 不足内容・注記 |
|---|---|---|---|---|
| UX-01 | P0 | アイデアから開始する簡潔なホーム | 充足 | — |
| UX-02 | P0 | 左に未改変Claude Code、右にワークスペース | 充足 | — |
| UX-03 | P0 | アプリ・データ・ビジネス・設計・コードの5タブ | 充足 | — |
| UX-04 | P0 | 段階的開示 | 充足 | — |
| UX-05 | P0 | エラー、起動待ち、空状態、未解析状態 | 部分的 | E18-04のATは障害・空・不明のみ。「起動待ち（進捗）」「停止中→再開」はscope記載のみでATなし（初期化進捗はE30-04-AT2にあるが再開時の起動待ちは無い） |
| AG-01 | P0 | 公式Claude Codeを未改変で実行 | 充足 | — |
| AG-02 | P0 | 利用者本人の正規認証 | 部分的 | 「全認証方法を制限せず」の肯定試験が実装段階に無い。E40-02（R0 Spike）は通信先の記録のみ、E06-03-AT4は設定キーの不在検索のみ、E07-02-AT1の許可先は「Anthropic API、npm registry」だけ。実装後のegress下でAPIキー／Bedrock／Vertex／Foundry等の各方式が通ることを確認するATが無い（COV-R01） |
| AG-03 | P0 | スキルとプロジェクト規約を配布 | 充足 | — |
| SB-01 | P0 | 利用者・プロジェクト単位の隔離 | 充足 | E02-05・E06-01は名目上の割当。実質はE07-01・E31-01 |
| SB-02 | P0 | 起動、停止、再開、削除 | 充足 | 削除の冪等性はE06-04-AT4（削除後の再開拒否）とE04-01の不変条件で間接的に確認 |
| SB-03 | P0 | リソース・時間・通信の制限 | 充足 | — |
| SB-04 | P0 | 永続化・復元・エクスポート | 充足 | — |
| SB-05 | P0 | PTYとプレビューの認証付き中継 | 充足 | — |
| ST-01 | P0 | VideoQから汎用基盤を抽出 | 充足 | — |
| ST-02 | P0 | React/Vite、Hono/tRPC、Zod、Drizzle、D1 | 充足 | — |
| ST-03 | P0 | クリーンアーキテクチャと依存性逆転 | 充足 | — |
| ST-04 | P0 | オプションPython/FastAPI/uv（計算専用・DB非依存） | 充足 | 「Pythonなし」はE09-04とE33-03-AT3、「あり」はE33-03-AT1で確認 |
| ST-05 | P0 | 認証・ストレージ・Pythonの追加機能（初期導入はしない） | 充足 | — |
| ED-01 | P0 | code-serverを同一workspaceに接続 | 充足 | — |
| PR-01 | P0 | Vite/Honoのライブプレビュー | 充足 | 「Studio認証と分離」は担当外のE05-G04-AT3で確認される |
| AN-01 | P0 | コードに基づく解析共通基盤 | 充足 | — |
| AN-02 | P0 | ER図 | 充足 | — |
| AN-03 | P0 | 設計図 | 充足 | — |
| AN-04 | P0 | ビジネス画面 | 充足 | — |
| AN-05 | P1 | PythonとTS間の構造解析 | 充足 | P1。ATは2件で薄いが受入条件には対応 |
| AN-06 | P0 | 根拠コードへの移動 | 充足 | — |
| AN-07 | P0 | 解析失敗の扱い | 充足 | — |
| QA-01 | P0 | 型検査・テスト・設計違反の表示 | 充足 | E03-01〜04・E03-03は名目上の割当（表示には寄与しない）。実質の担当はE21-01・E36-04・E32-11 |
| QA-02 | P0 | Gitチェックポイントと復元 | 充足 | — |
| DP-01 | P1 | 独立した本番デプロイ | 部分的 | P1。E25-01のATは拒否系2件のみ。「明示承認後に利用者所有の環境へ公開」の成功はTP-normalにしか無い |
| OPS-01 | P0 | 利用量と予算管理 | 充足 | E03-03・E04-01は名目上の割当 |
| OPS-02 | P0 | 運用可観測性 | 部分的 | E22-02-AT1は同時稼働数・稼働時間・推定費用のみ。「失敗」メトリクス（起動成功率・強制停止・保存失敗、§12）がATに無い |
| AG-04 | P0 | engineering-video-skills全件の再現可能な搭載 | 部分的 | E12-03のATは欠落・改変・正常の3件。「出典欠落」（LICENSE・provenance欠落）、重複ID、余剰Skill、symlink／path traversal、必須参照欠落の負例はscopeにあるがATに無い（COV-R09） |
| DB-01 | P0 | Studio管理DBのバージョン付きmigration | 充足 | — |
| DB-02 | P0 | 生成アプリのコードファーストmigration | 充足 | — |
| DB-03 | P0 | 破壊的変更の保護 | 充足 | — |
| DB-04 | P0 | DB保存・復元・schema drift検出 | 充足 | — |
| DB-05 | P1 | 本番DBの承認付きmigration | 部分的 | P1。E25-02のATは「承認なしで適用されない」「バックアップ確認なしで停止」の2件。CI・staging・直列化・適用後検査はTPとscopeのみ |
| DB-06 | P0 | migration品質検証 | 充足 | — |
| DB-08 | P0 | 通常の永続化はTypeScriptのDrizzle ORM必須 | 充足 | 管理APIへの適用はE29-05-AT1（control-apiのCI）で確認 |
| DB-09 | P0 | 生SQL・直接DBドライバ利用を原則禁止 | 部分的 | E29-02-AT2が「検出される、または検出不能として限界一覧に記載されている」で、回避パターン（alias・再export・ラッパー）を検出できなくても合格になる。要求は「負例fixtureで検出しCIが失敗する」（COV-R06） |
| DB-10 | P0 | Drizzle依存を永続化境界に限定 | 充足 | — |
| DB-11 | P0 | DBアクセス規約の機械的検証 | 充足 | — |
| DB-12 | P0 | Pythonは計算専用、業務DBの所有者はTypeScriptのみ | 充足 | — |
| DB-13 | P0 | 例外的SQLは明示管理 | 充足 | — |
| AUTH-01 | P0 | StudioはBetter AuthによるGoogleログインを必須とする | 充足 | — |
| AUTH-02 | P0 | ユーザー別プロジェクト所有権 | 充足 | — |
| AUTH-03 | P0 | 全アクセス経路のサーバ側認可 | 充足 | E05-G03-AT1の「認可マトリクスの全経路」はIssue内で作成する成果物。TP-securityにrouter定義との機械照合あり |
| AUTH-04 | P0 | KataStudio・Claude・生成アプリの認証分離 | 充足 | — |
| INIT-01 | P0 | バージョン固定済み標準テンプレートの自動配置 | 充足 | — |
| INIT-02 | P0 | 依存・開発DB・初期migrationの自動準備 | 充足 | — |
| INIT-03 | P0 | 全Skillsの初期配置 | 充足 | — |
| INIT-04 | P0 | 初期Gitコミットと開発環境起動 | 充足 | 「解析の準備」はreadinessの個別記録に含まれる前提（ATに解析の明示は無い） |
| TENANT-01 | P0 | ユーザー・プロジェクト単位の隔離 | 充足 | E31-01-AT1の「越境マトリクス」の内容（FS・DB・port・認証・snapshot）がIssueに列挙されていない（COV-R02に含める） |
| TENANT-02 | P0 | 本人のプロジェクト永続化・復元 | 充足 | — |
| TENANT-03 | P0 | 30人同時利用の段階負荷試験 | 部分的 | E31-04のATは「測定値と成功率が記録」「越境と上限超過が0件」。シナリオに編集・停止が明示されず（scopeは起動p95・保存・復元・費用）、「予算」（hard stop／kill switchの負荷下での実地確認、§13）のATが無い。合否の目標値もATに無い（COV-R07） |
| LEG-01 | P0 | 規約・ライセンス・年齢条件 | 充足 | — |
| MOD-01 | P0 | KataStudio CLIと固定版公式レジストリ | 充足 | — |
| MOD-02 | P0 | 決定的な追加計画・依存解決 | 充足 | — |
| MOD-03 | P0 | ソース配置・安全な冪等導入 | 部分的 | 「同時追加を排他」はE32-03のTP-edge（2プロセス同時のkata add）のみでATに無い。E32-09-AT2はIDEとの並行編集であり、kata add同士の排他ではない |
| MOD-04 | P0 | auth/storage/pythonの公式モジュール | 充足 | — |
| MOD-05 | P0 | 権限・外部契約・秘密の分離 | 充足 | — |
| MOD-06 | P0 | Drizzle・migration・設計規約の統合 | 充足 | — |
| MOD-07 | P1 | ai/billing/queueの公式モジュール | 充足 | — |
| MOD-08 | P1 | モジュール差分・更新・削除 | 部分的 | P1。E34-04のATはupdateの編集保持とremoveの依存拒否のみ。diff（3-way表示）、「履歴を残す」、データを壊す削除の拒否がATに無い |
| MOD-09 | P0 | コード由来の構造更新・AI操作契約 | 充足 | — |
| MOD-10 | P2 | Community/Privateレジストリ | 充足 | — |
| ARC-01 | P0 | 機能生成CLIによる内向き依存の構造生成 | 充足 | — |
| ARC-02 | P0 | レイヤー・モジュール境界の決定的検査 | 充足 | — |
| ARC-03 | P0 | 純粋なDomainと明示的なPort・composition root | 充足 | — |
| ARC-04 | P0 | コード由来の設計可視化と診断 | 充足 | — |
| AG-05 | P0 | Claude Codeが公式CLIを自律的に優先利用 | 充足 | ATは証跡の記録が条件で、成功率の閾値は無い（要求文言どおり） |
| AG-06 | P0 | Hooksによる検査フィードバックと修正ループ | 充足 | — |
| AG-07 | P0 | 検証ゲートの独立性 | 充足 | — |
| AG-08 | P0 | AI自律操作の実受入試験 | 充足 | 同上。9試行の結果記録が条件 |
| FE-01 | P0 | VideoQ由来のフロントエンド標準スタック | 充足 | — |
| FE-02 | P0 | Astryx UIとVideoQ由来の状態管理・ルーティング規約 | 部分的 | 「ルート遷移」のATが無い（E38-06のPlaywright CRUDシナリオに暗黙に含まれるのみ）。「禁止依存を検出する」はE38-02-AT4が検索0件の確認で、負例による検出はFE-04側のE38-04に依存 |
| FE-03 | P0 | VideoQ由来の品質基盤 | 充足 | — |
| FE-04 | P0 | 依存関係の継承と追加統制 | 充足 | — |
| DS-01 | P0 | AstryxをStudioと生成アプリの唯一の標準デザインシステムとする | 充足 | — |
| DS-02 | P0 | テーマ・Vite・Tailwind・アクセシビリティの統合 | 充足 | — |
| DS-03 | P0 | Claude CodeによるAstryx優先利用 | 充足 | 実タスク証跡はE37-04の評価項目「Astryx公式CLIが参照されたか」に依存 |
| DS-04 | P0 | 独立した生成物とテーマ変更 | 充足 | — |
| SEC-01 | P0 | Agent資格情報と任意コードの実行境界 | 充足 | — |
| SEC-02 | P0 | 公式認証とegressポリシー | 部分的 | AG-02と同じ。「全公式認証方式の互換性を実環境で証明」はR0 Spikeの記録に留まり、実装（E07-02）のATに方式別の成功確認が無い。E23-02は範囲が自由記述（COV-R01） |
| SEC-03 | P0 | 独立検証Sandboxと証跡 | 充足 | — |
| SEC-04 | P0 | KataStudio・Preview・IDEのオリジン分離 | 部分的 | 要求が列挙する負例のうちCSRFとポート横取りが実装IssueのATに無い。CSRFはE40-03・E05-G01のTPのみ、ポート横取りはE40-03-AT4（Spike、「対策不能である事実が記録」で合格可）とE19-02のscopeのみ。E19-04は「負例シナリオ一式」とあるだけでシナリオの列挙がどこにも無い。CSP／frame-ancestors／Permissions-PolicyはE19-02のscopeのみ（COV-R02） |
| PER-01 | P0 | モジュール別の整合した保存と復元 | 充足 | — |
| REL-01 | P0 | 段階的リリースと公開ゲート | 充足 | — |
| PLAN-01 | P0 | 機械可読な計画・トレーサビリティ | 充足 | — |
| CLI-01 | P0 | inspectと並行編集・クラッシュ復旧 | 充足 | — |
| ARC-05 | P0 | ドメイン単位構成のADR | 部分的 | E10-01はADR採択まで。「CLI・解析・検査に同じ規則を適用」を確認するATが無い（E36-02-AT1はcheckとgraphの診断一致のみ。template／Skills／CIの規則版一致は未検査） |
| AN-08 | P0 | コード根拠付き画面間関連探索 | 充足 | — |
| AN-09 | P0 | 編集中・部分解析・検証済みの区別 | 充足 | — |
| DS-05 | P0 | Studioと生成アプリのUI分離 | 充足 | — |
| UX-06 | P0 | 初心者向け認証・権限・復旧案内 | 充足 | ATは充足するが、R3で初見参加者がClaude本人認証を行う前提に疑義（COV-R03） |
| SHARE-01 | P1 | 期限付きMVP共有（本番公開と別） | 部分的 | P1。期限切れ・失効・別project・管理経路の拒否はATにある。最大24時間のサーバ強制、アクセス上限、再発行、未承認、quotaはTPまたはscopeのみ |
| OPS-03 | P0 | 資源・費用・保存期間の強制 | 充足 | — |
| OPS-04 | P0 | アカウント停止・削除と保存期間 | 部分的 | E41-03のATは削除のみで、アカウント「停止」（削除を伴わない失効）のATが無い。監査はE41-04-AT1（清掃job）のみで、停止・削除操作そのものの監査記録を確認するATが無い |
| PY-01 | P0 | Python計算の時間・取消契約 | 充足 | — |
| FE-05 | P0 | 固定依存の更新・脆弱性対応 | 部分的 | 「更新時の明示承認」（既存プロジェクトの依存更新を本人承認なしに行わない）のATが無い。E38-07は手順書の実施記録、E03-04は検査の失敗系のみ |
| DB-14 | P0 | DB変更承認の初心者向けUX | 充足 | — |

集計: 充足 85／部分的 17／不足 0。部分的のうちP0は UX-05, AG-02, OPS-02, AG-04, DB-09, TENANT-03, MOD-03, FE-02, FE-05, SEC-02, SEC-04, ARC-05, OPS-04 の13件。

## 5. 前提への疑義

1. **Issue ATの合格を積み上げれば要求が満たされる、という前提。** 中心的なセキュリティATが「一式」「マトリクス」「9種」と外部参照で書かれ、参照先が同じIssue内で作る成果物か未読のADRである。実装者が自分で負例の範囲を決め、自分で全て拒否と報告できる。独立レビュー（E23-02）のATも「指摘が記録され範囲が明記されている」で、範囲の下限が無い。負例の一覧を計画JSON側（各Issueのscope、または共通の tests/security カタログ）に固定しない限り、SEC-04・TENANT-01・SB-01の「充足」は書類上のものにとどまる。
2. **R3までは第三者のClaude資格情報を扱わない、という前提とUX-06の両立。** 初見利用者の理解度試験を本人認証込みで行うなら、独立セキュリティレビュー前に第三者資格情報を扱う（COV-R03）。行わないなら、UX-06のうち「Claude認証を理解できる」はR4判定時点で未検証のまま残る。どちらを取るかは人間の判断が要る。
3. **30人負荷試験が実利用の負荷を表す、という前提。** E31-04のシナリオは起動・保存・復元が中心で、pre_start_decisions は「独立アカウント（実Googleアカウント）の用意」のみ。30のworkspaceでClaude Codeが認証済みで動いている状態を作るには30のClaude契約が要るが、その手当てが計画に無い。Claude Codeを動かさない負荷試験でCPU・RAM・egressの上限を決めると、実提供時に不足する可能性がある（Claude Code稼働時の資源消費は未実測であり推測）。E31-05 TP-edgeの「実ユーザー30人が未検証の場合にその旨が明記」は、この限界を記録するだけで提供上限には反映しない。
4. **「全認証方式を制限しない」と「egress原則deny」の両立を、R0 Spikeだけで確定できるという前提。** 認証方式ごとの通信先はAnthropicやクラウド側の変更で変わる。R0で台帳化しても、R2の実装とR4の提供時点で再確認するATが無い（COV-R01）。E44-02-AT3は規約台帳の再確認であり、通信先の再確認ではない。
5. **spikeの「または記録されている」型ATと後続Issueの関係。** E02-01-AT3（IME）、E40-03-AT3/4（Partitioned Cookie、ポート横取り）は不成立でも合格する。Spikeとしては妥当だが、不成立だった場合に後続の実装Issue（E19-03, E19-02, E05-G05）のATが何を満たせばよいかが定義されていない。E40-06-AT2の「該当する後続Issueの計画が更新されている」に頼っており、IME（E02-01）にはこの受け皿が無い。

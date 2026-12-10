# Milestoneとリリースゲート

> `python3 planning/tools/gen_docs.py` により planning/*.json から生成。手編集しない。

## R0 技術成立性

- 提供範囲: 所有者のみ（所有者のPCとfixture）
- 外部提供: 不可
- 段階ゲートIssue: E44-03
- 依存Milestone: なし

**目的**

外部条件（規約・ライセンス・名称）と、ローカル実行版の前提となる外部仕様（Claude Codeの公式sandbox・permissions・Hooks、localhostのorigin分離、Drizzle/Wrangler、Astryx、VideoQ抽出可能性）を一次資料と実測で確定し、成立しない前提を実装前に発見する（2026-12-09、ADR-050によりローカル実行を本線とする）。

**対象範囲**

- 規約・ライセンス・名称の一次資料調査と人間の判断事項の整理
- モノレポ・CI・ADR運用の最小基盤
- ローカルの安全設定・localhostのorigin分離・Hooks・Skills発見予算・Drizzle×Wrangler・Astryx互換のSpike
- VideoQ固定commitの抽出inventoryとドメイン構成比較ADR
- 機械可読計画とGitHub登録

**対象外**

- プロダクト機能の本実装
- パッケージの公開
- 運営者のサーバでのホスト提供（対象外）
- 本番デプロイ

**完了条件**

- R0の全Sub-issueがClose（対象外のIssueを除く）
- 全R0 SpikeがGo／条件付きGo／No-Goの結論と実測証跡を docs/spikes/ に記録
- SEC-01/SEC-04/AG-02に関するADR-033/034がローカル版としてaccepted、または不成立として代替案ADRが起票され後続がblockedのまま
- R0終了判定（E44-03）で人間がR1着手を承認

**リリース判定基準**

- 公開なし。R1着手判定のみ

**リスク**

- RISK-001 Claude Code第三者ホスティングの規約適合を公式文書の解釈に依拠している（Anthropicの確認なし）
- RISK-002 Claude資格情報を任意コードから保護できない可能性
- RISK-003 egress原則denyとTLS非復号が両立しない可能性
- RISK-004 Sandbox SDK 1.xで自作範囲が大きくbeta依存がある
- RISK-005 年齢条件によりイベント参加者へ提供できない可能性
- RISK-006 MIT対象へ含めるコードに作者以外の寄与・非互換ライセンスの第三者資産が混入する
- RISK-007 DB-09（sqlタグ禁止）とVideoQ実装・Drizzle通常利用の不適合
- RISK-008 Drizzle版選定（0.45系／1.0 RC）による生成物形式の差と再移行
- RISK-009 D1のテーブル再構築でCASCADEによりデータを失う可能性
- RISK-010 別siteのiframeでのIDE・Preview認証がブラウザにより成立しない可能性
- RISK-011 同一コンテナ内でPreviewのコードからIDE・PTYへlocalhost到達できる
- RISK-012 Skill一覧予算の超過で全件が自動発見されない
- RISK-013 TypeScript 7でCompiler APIが利用できずAnalyzerの基盤が不安定
- RISK-014 AstryxがBetaで破壊的変更が多い／CSSレイヤ順の誤りが無警告
- RISK-015 Hooksの失敗・timeoutが既定で素通りし検証ループが強制されない
- RISK-017 Better AuthがGoogleトークンを保存し非保持構成が未検証
- RISK-019 bin名kata・GitHub orgの先行利用
- RISK-022 elkjsのライセンス（EPL-2.0 OR GPL-3.0-or-later）
- RISK-023 Cloudflareの利用条件（beta条項・第三者コード実行）が未確認
- RISK-024 技術設計の詳細が未決定のADRに依存するIssueが多い
- RISK-026 起動p95 90秒・解析p95 2秒の目標が未実測

**必須Issue（45件）**

E01-01, E01-02, E01-03, E01-04, E01-05, E02-01, E02-02, E02-03, E02-04, E02-05, E02-06, E03-01, E03-02, E40-01, E40-02, E40-03, E40-05, E40-06, E40-08, E44-01, E44-03, E09-01, E09-03, E10-01, E10-04, E12-02, E38-01, E39-01, E39-06, E26-03, E26-04, E26-05, E29-07, E37-01, E05-S01, E13-03, E03-05, E01-07, E01-08, E01-09, E44-07, E40-09, E40-10, E08-04, E40-11

## R1 個人開発基盤

- 提供範囲: 所有者のみ
- 外部提供: 不可
- 段階ゲートIssue: E44-04
- 依存Milestone: R0

**目的**

Studioなしで単独利用できる生成アプリのFramework（VideoQ由来の汎用基盤＋Astryx＋Drizzle/D1）、kata CLI・公式モジュール・生成CLI、Python計算専用拡張、全Skills同梱、ローカル開発環境の管理ドメインの核を、ローカルとfixtureで検証可能にする。

**対象範囲**

- VideoQ汎用基盤の抽出とD1移植、Clean Architecture境界
- Drizzle migration基盤・ORM強制検査・危険migration判定
- kata CLI（init/list/search/doctor/inspect/add/generate/check）とmodule engine
- 公式モジュールauth/storage/python
- Python/uv/FastAPI計算専用サービス
- 全Skills同期・manifest・CLAUDE.md
- Astryx starter-ui/studio-ui
- ローカル開発環境の状態機械・Studio管理DB（ローカルSQLite）
- 解析共通グラフ契約

**対象外**

- Studio UIの5タブ統合（R2）
- パッケージの公開

**完了条件**

- R1の全Sub-issueがClose
- 新規cloneした生成アプリがStudioなしで install/typecheck/lint/test/build/db:verify/kata check を通過
- auth/storage/pythonの6順列導入回帰が成功
- R1終了判定（E44-04）を人間が承認

**リリース判定基準**

- 公開なし
- Framework/CLIのnpm公開は名称・ライセンス確認（E01-05）と公開判定（E44-02）の後

**リスク**

- RISK-006 MIT対象へ含めるコードに作者以外の寄与・非互換ライセンスの第三者資産が混入する
- RISK-007 DB-09（sqlタグ禁止）とVideoQ実装・Drizzle通常利用の不適合
- RISK-008 Drizzle版選定（0.45系／1.0 RC）による生成物形式の差と再移行
- RISK-009 D1のテーブル再構築でCASCADEによりデータを失う可能性
- RISK-012 Skill一覧予算の超過で全件が自動発見されない
- RISK-024 技術設計の詳細が未決定のADRに依存するIssueが多い
- RISK-025 同一パッケージを並列に変更するIssueのmerge競合
- RISK-026 起動p95 90秒・解析p95 2秒の目標が未実測

**必須Issue（71件）**

E03-03, E03-04, E44-04, E09-02, E09-04, E10-02, E10-03, E11-01, E11-02, E11-03, E12-01, E12-03, E12-04, E38-02, E38-03, E38-06, E38-04, E39-02, E26-01, E26-02, E26-06, E26-07, E27-01, E27-02, E27-03, E29-01, E29-02, E29-03, E29-04, E29-05, E32-12, E32-01, E32-05, E32-06, E32-07, E32-02, E32-10, E32-03, E32-08, E32-09, E32-11, E32-04, E33-01, E33-02, E33-03, E33-04, E34-00, E35-01, E35-02, E35-05, E35-03, E35-06, E35-04, E37-06, E04-01, E04-02, E04-03, E06-01, E06-02, E06-03, E19-01, E13-01, E13-02, E16-01, E32-13, E32-14, E09-05, E04-04, E06-05, E19-05, E42-03

## R2 ローカルアルファ

- 提供範囲: 所有者のみ（所有者のPC）
- 外部提供: 不可
- 段階ゲートIssue: E44-05
- 依存Milestone: R1

**目的**

Analyzer、Studio UI（5タブ）、ローカルの端末（PTY）・Preview統合、ローカルサーバの防御、ローカルbackupと整合復元、Hooksと自律CLI操作を統合し、所有者のPCで一連の開発体験を成立させる。

**対象範囲**

- Data/Domain/Architecture解析とwatch orchestration
- Studioホーム・split・5タブ・品質/履歴パネル・可視化UI・関連探索
- ローカルの端末・Preview・プロセス管理、localhostの防御
- ローカルbackupと整合復元、Gitチェックポイント
- Studio側に固定した検査器による検証証跡
- Hooks診断ループ、CLAUDE.md自律CLI規則、実Claude自然言語タスク受入
- Astryx統合・a11y・視覚回帰、フロント独立再現

**対象外**

- 他の利用者による試験（R3以降）
- パッケージの公開

**完了条件**

- R2の全Sub-issueがClose（対象外のIssueを除く）
- 所有者のPCでの統合E2E（新規作成→初期化→Claude Codeで変更→プレビュー→図更新→エディタで編集→チェックポイント→backup→復元）が成功
- localhostの負例（他サイト・DNS rebinding・Preview越境）と検証表示の偽装の負例が全て拒否
- R2終了判定（E44-05）を人間が承認

**リリース判定基準**

- 公開なし
- 実Claude認証を用いる試験は所有者本人のアカウントのみ

**リスク**

- RISK-002 Claude資格情報を任意コードから保護できない可能性
- RISK-003 egress原則denyとTLS非復号が両立しない可能性
- RISK-004 Sandbox SDK 1.xで自作範囲が大きくbeta依存がある
- RISK-011 同一コンテナ内でPreviewのコードからIDE・PTYへlocalhost到達できる
- RISK-014 AstryxがBetaで破壊的変更が多い／CSSレイヤ順の誤りが無警告
- RISK-015 Hooksの失敗・timeoutが既定で素通りし検証ループが強制されない
- RISK-016 プラットフォームに費用のハード上限が無い
- RISK-022 elkjsのライセンス（EPL-2.0 OR GPL-3.0-or-later）
- RISK-025 同一パッケージを並列に変更するIssueのmerge競合
- RISK-026 起動p95 90秒・解析p95 2秒の目標が未実測

**必須Issue（64件）**

E44-05, E38-05, E39-03, E39-04, E39-07, E39-05, E28-01, E28-02, E29-08, E29-06, E34-01, E34-02, E34-03, E36-01, E36-02, E36-03, E36-04, E40-04, E40-07, E37-02, E37-03, E37-04, E37-05, E06-04, E07-01, E07-02, E07-03, E08-01, E08-02, E08-03, E41-01, E41-02, E18-01, E18-02, E18-03, E18-04, E19-03, E19-02, E19-00, E22-04, E30-01, E14-01, E14-02, E15-01, E16-03, E17-01, E17-02, E20-01, E20-02, E20-03, E20-04, E20-05, E20-06, E21-01, E21-02, E21-03, E42-01, E20-07, E22-05, E23-04, E30-06, E21-04, E18-05, E07-04

## R3 ローカルベータ

- 提供範囲: 所有者のみ（実際の開発に使う）
- 外部提供: 不可
- 段階ゲートIssue: E44-06
- 依存Milestone: R2

**目的**

初期化の冪等性、初回体験、初心者向け案内、Skills更新、Astryx・i18nを仕上げ、所有者が自分のPCで実際のアプリ開発に使える状態にする（運営者のサーバでのマルチテナント検証は対象外）。

**対象範囲**

- 初期化状態機械・readiness・初回UI（Claude Codeの導入・ログイン案内を含む）
- Skills更新フロー、Astryx・i18n
- 初心者向け導入・権限・復旧UXの形成的ユーザー試験（参加者は各自のPC）
- migration基盤の仕上げ

**対象外**

- マルチテナント・ログイン・quota・運用監視（対象外）
- 共同編集・招待・組織管理（P2）
- 商用デプロイ（R5）

**完了条件**

- R3の全Sub-issueがClose（対象外のIssueを除く）
- INIT-01〜04の受入試験が実機証跡つきで合格
- R3終了判定（E44-06）を人間が承認

**リリース判定基準**

- 公開なし

**リスク**

- RISK-016 プラットフォームに費用のハード上限が無い
- RISK-017 Better AuthがGoogleトークンを保存し非保持構成が未検証
- RISK-020 保持期間の告知とバックアップ層の実消去時期の乖離
- RISK-021 実Google OAuthと30独立アカウントを自動E2Eの合否基準にできない

**必須Issue（30件）**

E01-06, E44-06, E12-05, E38-07, E39-08, E05-G01, E05-G02, E05-G05, E05-G03, E05-G04, E41-03, E41-04, E19-04, E22-01, E22-02, E22-03, E30-02, E30-03, E30-04, E30-05, E31-01, E31-02, E31-03, E31-04, E31-05, E42-02, E26-08, E05-G06, E42-05, E02-07

## R4 配布公開ゲート

- 提供範囲: パッケージを導入する利用者（各自のPCで、各自のClaude契約で使う）
- 外部提供: 可（ゲート通過後）
- 段階ゲートIssue: E44-02
- 依存Milestone: R3

**目的**

全P0の実機証跡、独立セキュリティレビュー、重大指摘の解消、規約・ライセンス・名称の承認を確認し、固定版のKataStudioパッケージを公開してよいかを人間が判定する。

**対象範囲**

- 全P0統合E2E
- 独立セキュリティレビューと指摘修正・再検証
- 公開判定（Go/No-Go）とパッケージ配布の承認

**対象外**

- P1/P2機能
- 運営者のサーバでのホスト提供（対象外）
- イベント試用（対象外）

**完了条件**

- E23系の統合・独立レビューがClose、未解決のCritical/Highがゼロ
- E44-02で固定版・配布物・導入手順を人間が承認

**リリース判定基準**

- planning/release-gates.json のG-R4の全条件を満たす
- 有効な（対象外でない）全P0要求の担当IssueがCloseかつ受入試験がpass（not_run/unknownはNo-Go）
- 規約・ライセンス・名称の人間承認記録がある
- 未達がある場合はパッケージを公開しない

**リスク**

- RISK-001 Claude Code第三者ホスティングの規約適合を公式文書の解釈に依拠している（Anthropicの確認なし）
- RISK-005 年齢条件によりイベント参加者へ提供できない可能性
- RISK-018 独立セキュリティレビューの担当確保
- RISK-023 Cloudflareの利用条件（beta条項・第三者コード実行）が未確認

**必須Issue（6件）**

E44-02, E23-01, E23-02, E23-03, E24-01, E42-04

## R5 機能別拡張

- 提供範囲: 機能別ゲートで承認した範囲
- 外部提供: 可（ゲート通過後）
- 段階ゲートIssue: 機能別
- 依存Milestone: R4（デプロイ）, R1（モジュール拡張はR1のCLI基盤のみに依存し、R4を待たずに開発可能。提供は機能別承認後）

**目的**

P1/P2の拡張（Python横断解析、ai/billing/queueモジュール、モジュールdiff/update/remove、利用者自身のCloudflareへの生成アプリのデプロイと本番migration、第三者registry ADR）を、機能ごとの独立したゲートで提供する（期限付きMVP共有はホスト提供専用のため対象外）。

**対象範囲**

- AN-05 Python/OpenAPI横断解析
- MOD-07 ai/billing/queue
- MOD-08 diff/update/remove
- DP-01/DB-05 利用者自身のCloudflareへのデプロイ・本番migration
- MOD-10 第三者registry ADR

**対象外**

- R4までのP0ゲートの緩和
- 機能別承認のない実課金・本番リソース作成

**完了条件**

- 各機能の担当Sub-issueがCloseし、機能別Go/No-Goを人間が承認

**リリース判定基準**

- planning/release-gates.json の機能別ゲート（G-DEPLOY、G-MOD-P1）を満たす
- P1/P2の未完了機能をUIで利用可能と表示しない

**リスク**

- RISK-010 別siteのiframeでのIDE・Preview認証がブラウザにより成立しない可能性
- RISK-016 プラットフォームに費用のハード上限が無い

**必須Issue（13件）**

E33-05, E33-06, E33-07, E34-04, E34-05, E25-01, E25-02, E43-01, E43-02, E43-03, E16-02, E40-12, E40-13

## リリースゲート

### G-R0 技術成立性の判定

- 判定Issue: E44-03
- 条件:
- R0の全Sub-issueがClose（対象外のIssueを除く）
- 全Spikeに成立／条件付き／不成立の結論と実測証跡がある
- ADR-033・034（ローカル版の信頼境界）・036・041・016・019・049がaccepted、または不成立として代替が記録されている
- 不成立の前提に依存する後続Issueがblockedのままである
- Spike・ADRのIssueは結論ラベル（outcome:go／conditional／no-go）つきでCloseされている
- No-Go:
- SEC-01（ローカルでClaude Codeの資格情報をStudioが読まない・記録しない）またはSEC-04（localhostの防御）が不成立の場合、後続の実装に進まない
- 必須Issue: E01-03, E40-06, E40-03, E10-01, E26-04, E29-07, E13-03, E37-01, E12-02, E26-03, E26-05, E01-07, E01-08, E44-07

### G-R1 個人開発基盤の判定

- 判定Issue: E44-04
- 条件:
- R1の全P0 Sub-issueがClose
- Studioなしの新規cloneで全品質コマンドとkata checkが成功
- 3モジュールの6順列導入回帰が成功
- No-Go:
- （なし）
- 必須Issue: E33-04, E34-00, E32-04, E35-04

### G-R2 ローカルアルファの判定

- 判定Issue: E44-05
- 条件:
- R2の全P0 Sub-issueがClose（対象外のIssueを除く）
- 所有者のPCでの統合E2Eが完走
- localhostの負例（他サイト・DNS rebinding・Preview越境）と検証表示の偽装の負例が全て拒否
- 中間セキュリティレビュー（E23-04）のCritical／Highが解消または修正Issueとして起票されている
- No-Go:
- 負例に1件でも防御失敗がある
- 必須Issue: E36-03, E37-05, E41-02, E23-04, E20-07

### G-R3 ローカルベータの判定

- 判定Issue: E44-06
- 条件:
- R3の全P0 Sub-issueがClose（対象外のIssueを除く）
- INITの受入試験が実機証跡つきで合格
- 所有者が自分のPCで実際の開発に使い、致命的な問題が残っていない
- No-Go:
- localhostの負例に1件でも防御失敗がある
- 必須Issue: E19-04, E42-05

### G-R4 配布公開の判定

- 判定Issue: E44-02
- 条件:
- 有効な（対象外でない）全P0要求の担当IssueがCloseし受入試験がpass（not_run／unknown／failはNo-Go）
- 独立セキュリティレビューの未解決Critical／Highが0件
- 規約・ライセンス・名称の人間承認記録がある（公開判定時点で再確認）
- 固定版のパッケージ（digest・SBOM・LICENSE・NOTICE）と導入手順が承認されている
- 実利用者（各自のPC・各自のClaude契約）による総括ユーザー試験（E42-04）が合格基準を満たす
- Studioが資格情報を読まない・記録しないこと、認証方式を制限しないことが確認されている
- No-Go:
- いずれかの条件が未達
- 必須Issue: E23-03, E44-06, E42-04, E01-03, E01-05

### G-EVENT イベント試用（対象外）

- 対象外: 運営者の環境で参加者に試用させる形を取らないため（ADR-050）
- 判定Issue: E24-01
- 条件:
- G-R4がGo
- 事務局の承認
- 年齢・利用条件・任意参加・代替ツール・終了後消去の確認
- No-Go:
- G-R4がNo-Go
- 必須Issue: E44-02

### G-SHARE 期限付きMVP共有（対象外）

- 対象外: ホスト提供専用の共有実行面のため（ADR-050）
- 判定Issue: E43-03
- 条件:
- G-R4がGo
- SHARE-01の負例が全て拒否
- 機能別の人間承認
- No-Go:
- 未達の場合は本人PCでのデモ
- 必須Issue: E44-02

### G-DEPLOY 利用者自身のCloudflareへのデプロイ・本番migration

- 判定Issue: 機能別承認
- 条件:
- G-R4がGo
- E25-01・E25-02がClose
- 機能別の人間承認
- No-Go:
- （なし）
- 必須Issue: E25-01, E25-02

### G-MOD-P1 P1モジュール（ai／billing／queue／update）

- 判定Issue: 機能別承認
- 条件:
- 各モジュールのローカルfixture受入
- 実サービス有効化は別承認
- No-Go:
- （なし）
- 必須Issue: E33-05, E33-06, E33-07, E34-04

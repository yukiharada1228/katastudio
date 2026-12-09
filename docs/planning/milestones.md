# Milestoneとリリースゲート

> `python3 planning/tools/gen_docs.py` により planning/*.json から生成。手編集しない。

## R0 技術成立性

- 提供範囲: 運営者fixtureのみ（第三者のClaude契約・実ユーザーを扱わない）
- 外部提供: 不可
- 段階ゲートIssue: E44-03
- 依存Milestone: なし

**目的**

外部条件（規約・ライセンス）と、設計の前提となる外部仕様（Claude Code公式認証、Sandbox SDK、資格情報境界、egress、origin分離、Hooks、Drizzle/Wrangler、Astryx、VideoQ抽出可能性）を一次資料と実測で確定し、成立しない前提を実装前に発見する。

**対象範囲**

- 規約・ライセンス・年齢条件の一次資料調査と人間の判断事項の整理
- モノレポ・CI・ADR運用の最小基盤
- Sandbox/PTY/IDE/Preview・資格情報境界・egress・origin・Verification・Hooks・Skills発見予算・Drizzle×Wrangler・Astryx互換のSpike
- VideoQ固定commitの抽出inventoryとドメイン構成比較ADR
- 機械可読計画とGitHub登録

**対象外**

- プロダクト機能の本実装
- 第三者への提供
- 実ユーザーのClaude資格情報を扱う試験
- 本番デプロイ

**完了条件**

- R0の全Sub-issueがClose
- 全R0 SpikeがGo／条件付きGo／No-Goの結論と実測証跡を docs/spikes/ に記録
- SEC-01/SEC-02/SEC-04/AG-02に関するADR-033/034/036/001がaccepted、または不成立として代替案ADRが起票され後続がblockedのまま
- R0終了判定（E44-03）で人間がR1着手を承認

**リリース判定基準**

- 外部提供なし。R1着手判定のみ
- Claude Code第三者ホスティング条件が未確認・不成立の場合、R1以降は運営者fixtureの範囲でのみ継続し、R3の第三者資格情報を扱う作業を開始しない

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

- 提供範囲: 運営者のみ
- 外部提供: 不可
- 段階ゲートIssue: E44-04
- 依存Milestone: R0

**目的**

Studio SaaSなしで単独利用できる生成アプリのFramework（VideoQ由来の汎用基盤＋Astryx＋Drizzle/D1）、kata CLI・公式モジュール・生成CLI、Python計算専用拡張、全Skills同梱、管理ドメインの核を、ローカルとfixtureで検証可能にする。

**対象範囲**

- VideoQ汎用基盤の抽出とD1移植、Clean Architecture境界
- Drizzle migration基盤・ORM強制検査・危険migration判定
- kata CLI（init/list/search/doctor/inspect/add/generate/check）とmodule engine
- 公式モジュールauth/storage/python
- Python/uv/FastAPI計算専用サービス
- 全Skills同期・manifest・CLAUDE.md
- Astryx starter-ui/studio-ui
- 管理状態機械・DO調停・管理DB migration
- Sandbox imageとstarter同梱
- 解析共通グラフ契約

**対象外**

- マルチテナント認証・認可の本実装（R3）
- Studio UIの5タブ統合（R2）
- 外部提供

**完了条件**

- R1の全Sub-issueがClose
- 新規cloneした生成アプリがStudioなしで install/typecheck/lint/test/build/db:verify/kata check を通過
- auth/storage/pythonの6順列導入回帰が成功
- R1終了判定（E44-04）を人間が承認

**リリース判定基準**

- 外部提供なし
- Framework/CLIのOSS公開・npm公開は名称・ライセンス確認（E01-04）と別承認が必要

**リスク**

- RISK-006 MIT対象へ含めるコードに作者以外の寄与・非互換ライセンスの第三者資産が混入する
- RISK-007 DB-09（sqlタグ禁止）とVideoQ実装・Drizzle通常利用の不適合
- RISK-008 Drizzle版選定（0.45系／1.0 RC）による生成物形式の差と再移行
- RISK-009 D1のテーブル再構築でCASCADEによりデータを失う可能性
- RISK-012 Skill一覧予算の超過で全件が自動発見されない
- RISK-024 技術設計の詳細が未決定のADRに依存するIssueが多い
- RISK-025 同一パッケージを並列に変更するIssueのmerge競合
- RISK-026 起動p95 90秒・解析p95 2秒の目標が未実測

**必須Issue（70件）**

E03-03, E03-04, E44-04, E09-02, E09-04, E10-02, E10-03, E11-01, E11-02, E11-03, E12-01, E12-03, E12-04, E38-02, E38-03, E38-06, E38-04, E39-02, E26-01, E26-02, E26-06, E26-07, E27-01, E27-02, E27-03, E29-01, E29-02, E29-03, E29-04, E29-05, E32-12, E32-01, E32-05, E32-06, E32-07, E32-02, E32-10, E32-03, E32-08, E32-09, E32-11, E32-04, E33-01, E33-02, E33-03, E33-04, E34-00, E35-01, E35-02, E35-05, E35-03, E35-06, E35-04, E37-06, E04-01, E04-02, E04-03, E06-01, E06-02, E06-03, E13-01, E13-02, E16-01, E32-13, E32-14, E09-05, E04-04, E06-05, E19-05, E42-03

## R2 内部アルファ

- 提供範囲: 内部検証のみ（運営者アカウント）
- 外部提供: 不可
- 段階ゲートIssue: E44-05
- 依存Milestone: R1

**目的**

Analyzer、Studio UI（5タブ）、実PTY/IDE/Preview統合、選定した実行境界とegress、snapshot/整合復元、独立Verification Plane、Hooksと自律CLI操作を統合し、単一利用者での一連の開発体験を内部で成立させる。

**対象範囲**

- Data/Domain/Architecture解析とwatch orchestration
- Studioホーム・split・5タブ・品質/履歴パネル・可視化UI・関連探索
- 実行境界・egress実装、private snapshot/export、module保存manifestと整合復元
- Verification Sandbox・独立証跡・公開ゲート接続
- Hooks診断ループ、CLAUDE.md自律CLI規則、実Claude自然言語タスク受入
- Astryx統合・a11y・視覚回帰、フロント独立再現

**対象外**

- 実Google OAuth・複数利用者（R3）
- 負荷試験（R3）
- 外部提供

**完了条件**

- R2の全Sub-issueがClose
- 内部E2E（新規作成→起動→本人ログイン→コード変更→プレビュー→図更新→IDE編集→保存→停止→復元→export）が運営者アカウントで成功
- 独立検証の負例（改変・再送・古い結果・偽job）が全て拒否
- R2終了判定（E44-05）を人間が承認

**リリース判定基準**

- 外部提供なし
- 実Claude認証を用いる試験は運営者本人のアカウントのみ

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

## R3 マルチテナント内部検証

- 提供範囲: テストアカウントのみ
- 外部提供: 不可
- 段階ゲートIssue: E44-06
- 依存Milestone: R2

**目的**

Google認証、プロジェクト所有権、全アクセス経路のサーバ側認可、三認証分離、初期化の冪等性、user/global quota、アカウント削除とretention、別端末復元、1→3→10→30人の段階負荷を、複数のテストアカウントで検証する。

**対象範囲**

- Better Auth＋Google OAuth、owner scope、全経路認可、session失効、三認証分離
- 認可proxy・origin・接続チケットの本統合
- 初期化状態機械・readiness・初回UI
- quota・利用量・費用・runbook・kill switch
- アカウント削除・retention・孤児清掃
- 2人×2project隔離試験、別端末整合復元、段階負荷試験、テナント独立レビュー
- 初心者向け認証・権限・復旧UXのユーザー試験

**対象外**

- 承認されていない第三者への提供
- 共同編集・招待・組織管理（P2）
- 商用デプロイ・MVP共有（R5）

**完了条件**

- R3の全Sub-issueがClose
- AUTH-01〜04、INIT-01〜04、TENANT-01〜03、OPS-01〜04の受入試験が実機証跡つきで合格
- 30人段階の未達がある場合は達成済み段階を上限として記録
- R3終了判定（E44-06）を人間が承認

**リリース判定基準**

- 外部提供なし
- 実ユーザー30人が未検証の場合はその旨を明記し、モック負荷を実測と記録しない

**リスク**

- RISK-010 別siteのiframeでのIDE・Preview認証がブラウザにより成立しない可能性
- RISK-016 プラットフォームに費用のハード上限が無い
- RISK-017 Better AuthがGoogleトークンを保存し非保持構成が未検証
- RISK-020 保持期間の告知とバックアップ層の実消去時期の乖離
- RISK-021 実Google OAuthと30独立アカウントを自動E2Eの合否基準にできない

**必須Issue（31件）**

E01-06, E44-06, E12-05, E38-07, E39-08, E05-G01, E05-G02, E05-G05, E05-G03, E05-G04, E41-03, E41-04, E19-01, E19-04, E22-01, E22-02, E22-03, E30-02, E30-03, E30-04, E30-05, E31-01, E31-02, E31-03, E31-04, E31-05, E42-02, E26-08, E05-G06, E42-05, E02-07

## R4 外部提供ゲート

- 提供範囲: 承認した人数に限定
- 外部提供: 可（ゲート通過後）
- 段階ゲートIssue: E44-02
- 依存Milestone: R3

**目的**

全P0の実機証跡、独立セキュリティレビュー、重大指摘の解消、規約・運営承認を確認し、固定release digestに対して提供人数を限定した外部提供の可否を人間が判定する。

**対象範囲**

- 全P0統合E2E
- 独立セキュリティレビューと指摘修正・再検証
- 公開判定（Go/No-Go）と提供人数の承認
- イベント事務局承認・希望者試用（公開ゲート後のみ）

**対象外**

- P1/P2機能
- イベント日程を理由とする要件免除
- 無条件の一般公開

**完了条件**

- E23系の統合・独立レビューがClose、未解決のCritical/Highがゼロ
- E44-02で固定release digest・提供上限・停止runbook・監査を人間が承認
- イベント提供はE24-01の承認後のみ

**リリース判定基準**

- planning/release-gates.json のG-R4の全条件を満たす
- 全P0要求の担当IssueがCloseかつ受入試験がpass（not_run/unknownはNo-Go）
- 規約・ライセンス・年齢条件の人間承認記録がある
- 未達がある場合は外部提供を行わず既存ツールを利用する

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
- 依存Milestone: R4（共有・商用デプロイ）, R1（モジュール拡張はR1のCLI基盤のみに依存し、R4を待たずに開発可能。提供は機能別承認後）

**目的**

P1/P2の拡張（Python横断解析、ai/billing/queueモジュール、モジュールdiff/update/remove、期限付きMVP共有、独立商用デプロイ、第三者registry ADR）を、機能ごとの独立したゲートで提供する。

**対象範囲**

- AN-05 Python/OpenAPI横断解析
- MOD-07 ai/billing/queue
- MOD-08 diff/update/remove
- SHARE-01 期限付きMVP共有
- DP-01/DB-05 独立商用デプロイ・本番migration
- MOD-10 第三者registry ADR

**対象外**

- R4までのP0ゲートの緩和
- 機能別承認のない実課金・本番リソース作成

**完了条件**

- 各機能の担当Sub-issueがCloseし、機能別Go/No-Goを人間が承認

**リリース判定基準**

- planning/release-gates.json の機能別ゲート（G-SHARE、G-DEPLOY、G-MOD-P1）を満たす
- P1/P2の未完了機能をUIで利用可能と表示しない

**リスク**

- RISK-010 別siteのiframeでのIDE・Preview認証がブラウザにより成立しない可能性
- RISK-016 プラットフォームに費用のハード上限が無い

**必須Issue（11件）**

E33-05, E33-06, E33-07, E34-04, E34-05, E25-01, E25-02, E43-01, E43-02, E43-03, E16-02

## リリースゲート

### G-R0 技術成立性の判定

- 判定Issue: E44-03
- 条件:
- R0の全Sub-issueがClose
- 全Spikeに成立／条件付き／不成立の結論と実測証跡がある
- ADR-001・033・034・036・041・016・019・049がaccepted、または不成立として代替が記録されている
- 不成立の前提に依存する後続Issueがblockedのままである
- Spike・ADRのIssueは結論ラベル（outcome:go／conditional／no-go）つきでCloseされている
- No-Go:
- SEC-01またはSEC-02が不成立の場合、第三者のClaude資格情報を扱う作業を開始しない
- Cloudflare利用条件（E01-07）にNo-Go条件が残る間、第三者への提供を前提とする作業に進まない
- ADR-001（Claude Codeホスティング条件）が未決定の間、第三者のClaude資格情報をホスト環境で扱わない
- 必須Issue: E01-03, E40-06, E40-03, E40-05, E10-01, E26-04, E29-07, E13-03, E37-01, E12-02, E05-S01, E26-03, E26-05, E08-04, E40-09, E40-10, E01-07, E01-08, E01-09, E44-07, E40-11

### G-R1 個人開発基盤の判定

- 判定Issue: E44-04
- 条件:
- R1の全P0 Sub-issueがClose
- Studioなしの新規cloneで全品質コマンドとkata checkが成功
- 3モジュールの6順列導入回帰が成功
- No-Go:
- （なし）
- 必須Issue: E33-04, E34-00, E32-04, E35-04

### G-R2 内部アルファの判定

- 判定Issue: E44-05
- 条件:
- R2の全P0 Sub-issueがClose
- 内部E2Eが運営者アカウントで完走
- 実行境界・egress・独立検証の負例が全て拒否
- 中間セキュリティレビュー（E23-04）のCritical／Highが解消または修正Issueとして起票されている
- No-Go:
- 負例に1件でも防御失敗がある
- 必須Issue: E07-01, E07-02, E36-03, E37-05, E41-02, E23-04, E20-07

### G-R3 マルチテナント内部検証の判定

- 判定Issue: E44-06
- 条件:
- R3の全P0 Sub-issueがClose
- AUTH／INIT／TENANT／OPSの受入試験が実機証跡つきで合格
- 到達した同時利用段階が記録されている
- No-Go:
- 越境が1件でも成功
- 第三者のClaude資格情報をR3の環境で扱った（R3の試験は運営者管理のアカウントに限定する）
- 必須Issue: E31-05, E19-04, E22-03, E42-05, E01-06, E05-G06, E26-08

### G-R4 外部提供の公開判定

- 判定Issue: E44-02
- 条件:
- 全P0要求の担当IssueがCloseし受入試験がpass（not_run／unknown／failはNo-Go）
- 独立セキュリティレビューの未解決Critical／Highが0件
- 規約・ライセンス・年齢条件の人間承認記録がある（公開判定時点で再確認）
- 固定release digestと提供人数上限（負荷試験の到達段階以下）が承認されている
- 停止runbookと監査手順がある
- ADR-001がacceptedで、所有者のリスク受容記録があり、docs/legal/no-go-conditions.md の全項目が解消または受容済みである
- 実利用者による総括ユーザー試験（E42-04）が合格基準を満たす
- サインアップの許可リストにより提供人数が強制されている
- Google OAuthの本番準備（E05-G06）が完了している
- 未検証の公式認証方式が残る場合、その扱いが人間により承認されている
- （R4のP0のうちE24-01はイベント固有であり、本ゲートの後に実施する）
- No-Go:
- いずれかの条件が未達
- イベント日程を理由とする条件の免除
- 必須Issue: E23-03, E44-06, E42-04, E01-03, E01-05, E01-06

### G-EVENT イベント試用

- 判定Issue: E24-01
- 条件:
- G-R4がGo
- 事務局の承認
- 年齢・利用条件・任意参加・代替ツール・終了後消去の確認
- No-Go:
- G-R4がNo-Go
- 必須Issue: E44-02

### G-SHARE 期限付きMVP共有

- 判定Issue: E43-03
- 条件:
- G-R4がGo
- SHARE-01の負例が全て拒否
- 機能別の人間承認
- No-Go:
- 未達の場合は本人PCでのデモ
- 必須Issue: E43-02, E44-02

### G-DEPLOY 独立商用デプロイ・本番migration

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

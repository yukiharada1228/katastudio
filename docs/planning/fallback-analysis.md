# ローカル実行への計画改訂（影響分析）

- 作成: E44-07（#99）、2026-12-09
- 決定: ADR-050（ローカル実行を本線とする提供形態）、ADR-001の改訂
- 機械可読の正本: `planning/issues.json` の `status: deferred`／`local_adaptation`、`planning/requirements.json` の `scope`。この文書の一覧はそこから作成した。

## 1. 決定の要旨

2026-12-09、所有者は次のとおり決めた。

- KataStudioは、運営者が第三者のClaude Codeや利用者のコードを動かすサービス（ホスト提供）としては提供しない。
- 利用者は自分のPCにKataStudioを導入する。Claude Codeは利用者が公式手順で導入・ログインし、自分の契約で使う。
- Studioは利用者のPCの127.0.0.1で動くWeb UIとローカルサーバで、Claude Codeを同梱・自動インストールせず、資格情報を読まない・記録しない。認証方式を制限する設定も入れない。
- 生成したアプリの公開は、利用者自身のCloudflareアカウントへ、利用者の承認のもとで行う（E25-01、P1）。

経緯: ホスト提供は、Anthropicの公式文書に依拠すれば可能と読めるが、資格情報の中継・保存（台帳 C-1、C-2）と、Cloudflare上で第三者のコードを動かすことの再販・プロキシ該当性（Cloudflare台帳 CF-3、CF-5）、public beta依存（CF-2）、VideoQと共有するアカウントの停止リスク（CF-6）にグレーが残った。所有者は「できれば白で行きたい」とし、Agent SDKはサブスクリプションの枠では他者向けの製品に使えないこと（公式文書）を確認したうえで、利用場所は「自分のPCだけで十分」と決めた。運営者のAPIキーで提供する形（Lovable型）は、Claudeの利用料を運営者が負担する課金事業になるため採らない。

## 2. 体験の変化

| 項目 | ホスト提供（改訂前） | ローカル実行（改訂後） |
|---|---|---|
| 起動 | ブラウザでログイン | PCで `kata studio`（仮）を起動し、ブラウザで localhost を開く |
| ログイン | Googleログイン | なし（起動ごとの秘密トークンで、そのPCの利用者だけが使える） |
| Claude Code | 運営者のSandboxで動き、利用者がログイン | 利用者のPCに利用者が導入・ログインし、Studioの端末で利用者が起動する |
| コード編集 | code-server（ブラウザ内IDE） | 利用者自身のエディタ（「エディタで開く」） |
| Preview | 運営者の中継・別ドメイン | localhost の devサーバ（Studioとは別のホスト名・ポート） |
| 保存・復元 | Cloudflare上のsnapshot | PC上のGitチェックポイントとローカルbackup |
| 費用 | 運営者がCloudflareに支払う | 利用者のClaude契約のみ（公開する場合は利用者のCloudflare） |

## 3. 対象外（deferred）にしたSub-issue

削除はせず、GitHubでは「not planned」として閉じ、`status:deferred` ラベルを付ける。対象外のIssueに依存していたIssueは、その手前の（対象外でない）Issueに直接依存するよう張り替えた（張り替えた依存は `planning/dependencies.json` に反映済み）。

| Sub-issue | タイトル | 理由 |
|---|---|---|
| E01-06（#238） | 利用規約・プライバシーポリシー・保持期間告知・年齢確認方針の作成と承認 | 運営者がサービスを提供しないため、利用規約・プライバシーポリシー・保持期間告知は不要（配布物のライセンスが条件となる） |
| E01-09（#54） | 個人情報・未成年・年齢確認・保持期間方針の論点整理と初期方針の承認 | 運営者が個人情報を受け取らないため。年齢条件は利用者とAnthropicの契約で扱われる |
| E02-01（#64） | Sandbox SDK 1.x固定版・実デプロイ試験基盤とPTY/WebSocket Spike | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用のSandbox実測 |
| E02-02（#70） | code-server起動・別origin埋め込み・同一workspace Spike | code-serverを使わない（利用者は自分のエディタで同じファイルを編集する） |
| E02-03（#71） | Preview中継（Vite HMR・Hono API・WebSocket・ポート到達）Spike | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用のPreview中継 |
| E02-04（#72） | Sandboxライフサイクル（揮発ディスク・idle・停止シグナル・費用）Spike | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用のSandboxライフサイクル |
| E02-05（#83） | Sandbox SDK 1.x前提の実行基盤設計改訂（ADR-002） | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用の実行基盤ADR（ADR-002） |
| E02-07（#275） | 本番用ドメイン（Studio／Preview／IDEの別registrable domain）の確保と構成 | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用の本番ドメイン |
| E03-03（#117） | 隔離テスト用Cloudflare環境・secret管理・費用アラートの整備 | 隔離テスト用Cloudflare環境は、生成アプリのデプロイ（E25-01、P1）まで不要 |
| E04-02（#145） | Workspace coordinator Durable Object（直列化・lease・fencing・alarm） | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用のWorkspace coordinator（Durable Object） |
| E05-G01（#161） | 実Google OAuthとBetter Auth設定（ログイン・再ログイン・ログアウト） | Studioにログインが無いため |
| E05-G02（#173） | 認証schema（Drizzle）とプロジェクト所有権・owner scope | 単一利用者のため所有権管理が不要 |
| E05-G03（#202） | 全アクセス経路のサーバ側認可とsession失効時の切断 | 単一利用者のため（localhostの防御は E19-01 で扱う） |
| E05-G04（#214） | 三認証（KataStudio・Claude Code・生成アプリ）の分離検証 | Studioの認証が無く、Claude Codeの認証は利用者がローカルで行うため |
| E05-G05（#187） | 接続チケット（短命・一回使用）とgateway側Partitioned Cookieセッション | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用の接続チケット |
| E05-G06（#244） | Google OAuth本番準備（同意画面の公開・ブランド確認・教育機関アカウントの扱い） | Google OAuthを使わないため |
| E05-S01（#65） | Better Auth×Workers×D1×Drizzle＋Google OAuth互換性Spike（ADR-020） | Studioにログインが無いため（生成アプリのBetter Authは E09-03・E33-01 で扱う） |
| E06-01（#146） | 固定Sandboxイメージ（ツール版固定・公式Claude Code署名検証・code-server・digest・SBOM） | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用のSandboxイメージ（Claude Codeは利用者が公式手順でインストールする） |
| E06-04（#163） | ライフサイクル制御（起動・停止・再開・削除・idle判定・停止時保存フック） | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用のSandboxライフサイクル（ローカルのプロセス管理は E06-02 で扱う） |
| E06-05（#164） | 起動・再開時間の実測と依存キャッシュ方式 | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用の起動時間 |
| E07-01（#188） | 資格情報・実行境界の負例の自動化と回帰試験 | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用の実行境界 |
| E07-02（#174） | egress制御の実装（許可先の版管理・負例の自動化） | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用のegress制御 |
| E07-03（#201） | 資源制限（CPU・RAM・disk・process・出力・依存サイズ）と悪意あるコード試験 | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用の資源制限 |
| E07-04（#175） | ADR-033で決定した資格情報・実行境界構成の実装 | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用の資格情報境界 |
| E08-01（#176） | private snapshot（allowlist・hash・symlink拒否・multipart・検証後確定） | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用のsnapshot |
| E08-02（#189） | ソースexport（認可付きダウンロード・展開制限）とsource-only復元 | ソースは利用者のPCにあるため、ダウンロードによるexportは不要 |
| E08-04（#73） | snapshot保存・復元方式Spike（アーカイブ方式・multipart・書込停止・プラットフォーム起因停止） | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用のsnapshot方式 |
| E19-05（#132） | 内部検証環境の到達制限（運営者のみ到達可能・テストPrincipalの環境限定） | 内部検証環境を公開しないため（localhostの防御は E19-01 で扱う） |
| E22-01（#191） | user／global quotaの予約・確定・補償と利用量記録 | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用のquota |
| E22-02（#204） | 運用メトリクス・費用推定・アラート（秘密を含まない） | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用の運用メトリクス |
| E22-03（#239） | 運用runbookと緊急停止・障害対応の演習 | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用の運用runbook |
| E22-04（#178） | 緊急停止（global kill switch）と1人1稼働・連続稼働上限の最小強制 | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用の緊急停止 |
| E22-05（#162） | 運営者プレーン（運営者の認証・役割・最小権限・監査） | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用の運営者プレーン |
| E24-01（#265） | イベント事務局承認と希望者試用の実施条件 | 運営者の環境で参加者に試用させる形を取らないため（各自のPCへの導入で参加する形は公開後に別途検討する） |
| E26-08（#133） | Studio管理DB（リモートD1）のmigration保護手順と適用検証 | Studio管理DBをリモートD1に置かないため |
| E30-06（#226） | 内部検証用の最小プロビジョニング（project作成→テンプレート展開→起動の縦断） | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用の最小プロビジョニング（ローカルの初期化は E30-02 で扱う） |
| E31-01（#254） | 2人×2projectの隔離統合試験 | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用のマルチテナント試験 |
| E31-02（#205） | user／global稼働枠の競合試験 | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用の稼働枠試験 |
| E31-03（#255） | 本人別・別端末の整合復元試験 | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用の本人別復元試験 |
| E31-04（#257） | 1→3→10→30人の段階負荷試験 | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用の負荷試験 |
| E31-05（#258） | テナント関連要求の独立レビュー・修正・再検証 | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用のテナント要求レビュー |
| E40-02（#75） | 公式認証方式の必要通信の観測とegress構成の負例 Spike | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用のegress観測 |
| E40-04（#218） | Verification Sandbox（不変snapshot入力・固定digestの静的検査器・証跡契約） | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用のVerification Sandbox |
| E40-05（#76） | 独立Verification Sandboxの成立性 Spike | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用の独立Verification Sandbox |
| E40-07（#224） | 未信頼runnerでのbuild／test実行と管理側観測 | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用の未信頼runner |
| E40-09（#84） | Agent／Execution別コンテナ構成の同期・実行契約 試作Spike | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用の別コンテナ構成 |
| E40-10（#86） | egress中継構成下での公式ログイン・対話の完走試験 | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用のegress中継 |
| E40-11（#85） | 認証済みセッションを要する起動元での資格情報境界の負例 Spike | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用の資格情報境界 |
| E41-03（#225） | アカウント停止・削除（session失効・実行停止・削除jobの調停・再露出防止） | 運営者がアカウントを持たないため |
| E41-04（#230） | 保持期間の強制・孤児清掃・保持例外の記録 | 運営者がデータを保持しないため |
| E43-01（#267） | 共有専用実行面（固定revision・アプリのみ公開） | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用の共有実行面 |
| E43-02（#269） | 共有の期限・失効・quota・QR・共有データ | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用の共有の期限・quota |
| E43-03（#270） | 共有機能の独立レビューと機能別Go／No-Go | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用の共有機能レビュー |

全体が対象外になったEpic: E02（#2） Sandbox SDK実地Spikeと実行基盤の決定、E05（#5） 認証・認可（Google／Better Auth・所有権・接続チケット・三認証分離）、E07（#7） Sandboxセキュリティ（実行境界・egress・資源制限）、E22（#22） 運用管理（kill switch・quota・メトリクス・runbook）、E24（#24） イベント試用、E31（#31） マルチテナント統合・永続化・同時利用、E43（#43） 期限付きMVP共有（P1）

## 4. 読み替えて継続するSub-issue

本文にホスト提供を前提とした記述が残るものは、着手時に読み替えに沿って本文を改訂してから実装する（GitHubの本文冒頭にも表示する）。新規Issueは作らず、ローカル版で新たに必要になる作業（localhostの防御、ローカルのプロセス管理、Claude Codeの導入案内）はこれらの読み替えで吸収した。

| Sub-issue | 改訂後のタイトル | 読み替え |
|---|---|---|
| E03-01（#50） | モノレポ初期化・CI・fixture基盤 | ローカル実行版（Studioはnpmパッケージとして配布し利用者のPCで起動）を前提に構成する |
| E04-01（#91） | ローカルの開発環境ライフサイクルの管理ドメイン（状態機械・冪等性・Port） | workspace（Sandbox）ではなく、ローカルのプロジェクトと開発プロセス（devサーバ・解析・端末）の起動・停止・再開の状態機械とする。Durable Object・世代管理は不要 |
| E04-03（#152） | ローカルStudio API骨格（Hono／tRPC・エラー契約・監査・idempotency） | 利用者は1人のため、Principalは起動トークンを持つローカルの利用者のみとする（認可の仕組みは E19-01） |
| E06-02（#153） | ローカルのプロセス管理（devサーバ・ポート台帳・readiness・端末セッション） | Sandbox内のsupervisorではなく、利用者のPC上でStudioのローカルサーバが子プロセスを管理する。Studio終了時に子プロセスを残さない |
| E06-03（#154） | Claude Codeのプロジェクト設定ベースライン（認証方式を制限しない） | managed settingsではなく、生成プロジェクトに置く .claude/settings.json の推奨設定とする。認証方式を制限する設定は入れない。資格情報は利用者のPCの通常の場所に置かれ、Studioは読まない |
| E08-03（#190） | Gitチェックポイントと変更前ソースの復元 | ローカルのGitリポジトリ上で行う |
| E18-01（#141） | Studio SPAシェル・ルーティング・ホーム（ローカルのプロジェクト一覧・空状態・新規作成） | ログイン画面は無い。ホームはPC上のプロジェクト一覧から始まる |
| E18-05（#182） | エラーカタログ（上限・quota・非対応ブラウザ等の固定文言と復旧操作） | quota・稼働上限の文言は対象外。Claude Code未インストール・未ログイン、ポート使用中、Node版不足などローカル固有のエラーを含める |
| E19-00（#231） | PTY・Previewの開発画面への統合 | IDE（code-server）は含めない。コードの編集は利用者自身のエディタで行い、Studioは「エディタで開く」操作を提供する |
| E19-01（#240） | ローカルサーバの防御（127.0.0.1限定・起動トークン・Host／Origin検査） | Studioのローカルサーバを127.0.0.1にのみbindし、起動ごとの秘密トークン、Hostヘッダ検査（DNS rebinding対策）、Origin検査（CSRF・WebSocket）を全API・PTYに適用する |
| E19-02（#166） | PTY・Previewのローカル接続（固定サービス種別・Origin検査） | gatewayは置かない。Studioのローカルサーバが端末（PTY）を中継し、PreviewはlocalhostのdevサーバをiframeまたはPreview用タブで開く |
| E19-03（#167） | xterm.js端末クライアント（安全設定・フロー制御・再接続・IME） | 端末はStudioのローカルサーバが利用者のPC上で起動するシェル（その中で利用者が `claude` を起動する）に接続する |
| E19-04（#245） | ブラウザ境界の負例E2E（他サイト・DNS rebinding・Preview越境） | 別テナントではなく、他サイトのページ、DNS rebinding、Previewで動く生成アプリからStudioへの越境を負例とする |
| E21-03（#199） | ログ・プロセス状態パネルと秘密のredaction | Sandbox状態ではなく、ローカルの開発プロセスの状態を表示する |
| E21-04（#177） | checks.list／run API（ローカルでの kata check 実行job） | Sandbox内ではなく、利用者のPC上で実行する |
| E23-01（#260） | 全P0統合E2E（固定release候補） | 所有者のPCでのローカル統合E2Eとする |
| E23-02（#261） | 独立セキュリティレビュー | 対象はローカル実行版（ローカルサーバの防御、ブラウザ境界、配布物、Claude Code設定）とする |
| E23-04（#236） | 中間セキュリティレビュー（R2終了前） | 対象はローカル実行版とする |
| E25-01（#266） | 利用者所有環境への独立商用デプロイ | 利用者自身のCloudflareアカウントへ、利用者の承認のもとで wrangler deploy する |
| E26-01（#98） | Studio管理DB（ローカルSQLite）のDrizzle schemaとバージョン付きmigration | Studioの管理情報（プロジェクト一覧・解析状態など）は利用者のPC上のSQLiteに置く |
| E30-02（#232） | ローカルの初期化状態機械と冪等な準備 | 利用者のPC上で、テンプレート配置・依存install・ローカルD1・初期migrationを冪等に行う |
| E30-04（#249） | 初回体験UI（空一覧→作成→初期化進捗→最小アプリ→Claude Codeの導入・ログイン案内） | Googleログインは無い。Claude Codeが未インストール・未ログインの場合は公式の手順を案内する（Studioは資格情報を扱わない） |
| E36-03（#229） | 検証証跡の確定（Studio側に固定した検査器・revision照合） | 独立Verification Sandboxは置かない。Studioが表示する「検証済み」は、プロジェクト内で編集できる検査設定ではなく、インストールしたkataパッケージに固定した検査器とrevisionに基づく |
| E37-01（#56） | Claude Code Hooks固定版Spike（イベント・診断返却・停止条件・ADR-028） | 所有者のPC上の固定版Claude Codeで実測する |
| E37-03（#237） | Hookによる検査フィードバックと有限修正ループ | managed側のHook定義は使わず、生成プロジェクトの設定に置くHookとする（Studioの「検証済み」表示は E36-03 の固定検査器に基づく） |
| E40-01（#74） | ローカル実行時のClaude Code安全設定（公式sandbox・permissions）とStudioプロセスの権限 Spike | ホストのSandboxではなく利用者のPCが対象。(1) Claude Codeの公式sandbox・permissionsを、プロジェクト設定（.claude/settings.json）で有効にした場合の挙動、(2) Studioのローカルサーバ・kata CLIがClaudeの資格情報を読まない・記録しないこと、(3) 認証方式を制限する設定を入れないことを確認する |
| E40-03（#82） | localhostでのorigin・Cookie分離とポート横取り Spike | Studio（例: 127.0.0.1）と生成アプリのPreview（例: localhost の別ポート）について、Cookieはポートで分離されないこと、DNS rebinding、他サイトからのlocalhost宛てリクエスト（CSRF・WebSocket）、ポートの先取りを実測する |
| E40-06（#92） | ローカル版の信頼境界の決定と残余リスク受容（ADR-033／ADR-034の改訂） | ホストのSandbox・egressではなく、利用者のPC上の信頼境界（Studioのローカルサーバ、ブラウザ、Claude Code、生成アプリ）を決める。IDEはcode-serverを置かず、利用者自身のエディタとする |
| E40-08（#52） | 脅威モデル（STRIDE）と信頼境界図の作成 | 脅威モデルはローカル実行版を対象とする（運営者のSandbox・マルチテナントは対象外）。主な脅威: 他サイトからlocalhostのStudioへの攻撃（CSRF・DNS rebinding・WebSocket）、Previewのアプリから Studio への越境、Claude Codeが生成したコードの実行、配布物の改竄 |
| E41-01（#211） | モジュール別保存manifestと整合backup（source・Git・DB・ローカルR2・成果物） | Cloudflare上の保存ではなく、利用者のPC上のソース・Git・ローカルD1・ローカルR2の整合したbackupとする |
| E41-02（#219） | 整合復元・世代切替と障害注入試験 | ローカルのbackupからの復元を対象とする |
| E42-02（#252） | 初心者向け導入・権限・復旧の案内UI（Claude Codeの公式導入・ログイン手順ガイド） | Googleログインの案内は不要。Claude Codeの導入とログインは公式の手順を案内し、Studioは資格情報を扱わない |
| E42-04（#263） | 実利用者による総括ユーザー試験（本人のClaude認証を含む） | 参加者は各自のPCに導入し、本人のClaude Codeで試験する（運営者の環境で資格情報を扱わない） |
| E42-05（#256） | 形成的ユーザー試験（Claude認証の直前まで・参加者データの削除を含む） | 参加者は各自のPCで試験する |
| E44-02（#264） | 公開判定（Go／No-Go）とパッケージ配布の承認 | 運営者がサービスを提供するのではなく、KataStudioのパッケージ（npm等）を公開して利用者が自分のPCに導入する形の公開判定とする。提供人数の上限は対象外 |
| E44-03（#106） | R0終了判定（技術成立性のGo／条件付きGo／No-Go） | R0の判定対象はローカル実行版の前提（localhostの防御、Claude Codeの安全設定、Hooks、Drizzle、Astryx、VideoQ抽出）とする |
| E44-05（#253） | R2終了判定（内部アルファ） | R2の判定は運営者アカウントの内部E2Eではなく、所有者のPCでのローカルアルファとする |
| E44-06（#259） | R3終了判定（ローカルベータ） | マルチテナント内部検証ではなく、所有者が自分のPCで実際に開発に使うローカルベータの判定とする |

上記以外のSub-issue（VideoQ抽出、Clean Architecture、Python計算、Skills、kata CLI・モジュール・生成CLI、Drizzle・migration・ORM検査、解析、可視化UI、Astryx、品質基盤など）は、もともとローカルで成立する内容のため、そのまま継続する。

## 5. 対象外にした要求（人間の判断）

要求は削除しない。次の要求はホスト提供専用のため「対象外」とした。所有者がローカル実行を選んだ時点で、これらを達成しないことを承認したものとして扱う。公開判定（G-R4）は対象外の要求を条件に含めない。

| 要求 | 優先 | 内容 | 理由 |
|---|---|---|---|
| SB-01 | P0 | 利用者・プロジェクト単位の隔離 | 利用者は自分のPCで単独で使うため、利用者間の隔離は対象外 |
| SB-03 | P0 | リソース・時間・通信の制限 | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用の資源・通信制限 |
| ED-01 | P0 | code-serverを同一workspaceに接続 | code-serverを使わない（利用者のエディタが同じファイルを直接編集する） |
| OPS-01 | P0 | 利用量と予算管理 | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用の利用量・予算管理 |
| OPS-02 | P0 | 運用可観測性 | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用の運用可観測性 |
| AUTH-01 | P0 | StudioはBetter AuthによるGoogleログインを必須とする | Studioにログインが無いため |
| AUTH-02 | P0 | ユーザー別プロジェクト所有権 | 単一利用者のため |
| AUTH-03 | P0 | 全アクセス経路のサーバ側認可 | 単一利用者のため（localhostの防御はSEC-04・SB-05で扱う） |
| AUTH-04 | P0 | KataStudio・Claude・生成アプリの認証分離 | Studioの認証が無いため |
| TENANT-01 | P0 | ユーザー・プロジェクト単位の隔離 | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用 |
| TENANT-02 | P0 | 本人のプロジェクト永続化・復元 | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用 |
| TENANT-03 | P0 | 30人同時利用の段階負荷試験 | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用 |
| SEC-02 | P0 | 公式認証とegressポリシー | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用のegress |
| SEC-03 | P0 | 独立検証Sandboxと証跡 | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用の独立検証Sandbox（検証表示の偽装防止はAG-07で扱う） |
| SHARE-01 | P1 | 期限付きMVP共有（本番公開と別） | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用の共有実行面（生成アプリの公開はDP-01で扱う） |
| OPS-03 | P0 | 資源・費用・保存期間の強制 | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用の資源・保存期間の強制 |
| OPS-04 | P0 | アカウント停止・削除と保存期間 | ホスト提供（第三者のClaude Codeを運営者の環境で動かす形）専用のアカウント停止・削除 |

読み替えて有効のまま残す主な要求: AG-01（Claude Codeは未改変。利用者が導入した版を表示する）、AG-02（Studioは資格情報を収集・仲介しない）、SB-02（ローカルの開発環境の起動・停止・再開）、SB-04（ローカルの保存・復元）、SB-05（端末とPreviewの接続をlocalhostの防御で保護）、SEC-01（Studioが資格情報を読まない、Claude Codeの公式sandbox設定）、SEC-04（localhostのorigin分離）、AG-07（検証済み表示の偽装防止。Studio側に固定した検査器で判定）、UX-06（Claude Codeの導入・ログイン案内）、LEG-01（ライセンス・名称）。

## 6. 規約・ライセンスへの影響

- Anthropic: Claude Codeを運営者の製品・サービスで実行しないため、ホスト提供の条件（Commercial Termsへの同意、資格情報の取扱い）は生じない。名称の使い方（台帳 T-1、NG-07）は引き続き守る。`docs/legal/no-go-conditions.md` を改訂した。
- Cloudflare: 運営者が第三者のコードを動かさないため、再販・プロキシ・beta・アカウント停止の論点（CF-2〜CF-8）は生じない。VideoQのアカウントへの波及も無くなる。生成アプリを公開する場合は、利用者自身のアカウントと契約で行う。
- ライセンス: Studio本体はPolyForm Noncommercialのまま（利用者は非商用であれば自分のPCで使える）。生成アプリに入るものはMIT（ADR-049）。

## 7. 残るリスク

- 利用者の導入負担（Node.js、Git、Claude Codeの導入）。初回体験（E30-04）と案内（E42-02）で下げる。
- localhostで動くサーバへの、他サイトからの攻撃（CSRF、DNS rebinding、WebSocket）。E19-01、E19-04、E40-03で防ぐ。
- Claude Codeが生成したコードは利用者のPCで動く。Claude Codeの公式sandbox・permissionsの推奨設定（E06-03、E40-01）で緩和するが、最終的な責任は利用者にある旨を案内する。
- 端末のPTY（node-pty等のネイティブモジュール）の導入失敗。E06-02、E19-03で代替（利用者自身の端末でClaude Codeを使う）を用意する。

## 8. 再検討の条件

ホスト提供を再検討する場合は、対象外のIssueを再開する前にADR-001を改めて決定する。その際は、Anthropicの書面での確認、Cloudflareの書面での確認、専用アカウントの用意を前提とする。

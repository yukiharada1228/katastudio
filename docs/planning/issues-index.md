# Parent Issue・Sub-issue一覧

> `python3 planning/tools/gen_docs.py` により planning/*.json から生成。手編集しない。

## E01 (#1) 規約・ライセンス・名称・利用者向け文書

優先 P0 ／ 完了Milestone R3 ／ 要求: AG-02, AG-04, LEG-01, OPS-04, ST-01

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E01-01 (#45) | R0 | P0 | documentation | critical | para+human | done | Claude Code利用条件・本人認証・年齢条件の一次資料台帳 | — |
| E01-02 (#46) | R0 | P0 | documentation | critical | para+human | done | VideoQ・engineering-video-skills・code-server・Astryx等のライセンス台帳 | — |
| E01-03 (#57) | R0 | P0 | adr | high | para+human | done | ライセンス構成（Studio本体=PolyForm Noncommercial／生成アプリと依存ツール=MIT）の確定記録（ADR-049） | E01-02 |
| E01-04 (#53) | R0 | P0 | adr | critical | para+human | done | Anthropicへの提供形態照会と回答に基づくホスティング条件判断（ADR-001） | E01-01 |
| E01-05 (#47) | R0 | P0 | documentation | high | para+human | done | 正式名称・配布識別子（bin名kata、npm scope、GitHub owner、商標）の利用可能性確認 | — |
| E01-06 (#238) | R3 | P0 | documentation | high | para+human | deferred | 利用規約・プライバシーポリシー・保持期間告知・年齢確認方針の作成と承認 | E41-04 |
| E01-07 (#48) | R0 | P0 | documentation | critical | para+human | done | Cloudflare利用条件の台帳（beta条項・第三者コード実行・abuse対応） | — |
| E01-08 (#58) | R0 | P0 | adr | high | para+human | done | engineering-video-skillsの再配布条件とDRAFT全件既定配置の承認 | E01-02 |
| E01-09 (#54) | R0 | P0 | documentation | high | para+human | deferred | 個人情報・未成年・年齢確認・保持期間方針の論点整理と初期方針の承認 | E01-01 |

## E02 (#2) Sandbox SDK実地Spikeと実行基盤の決定

優先 P0 ／ 完了Milestone R3 ／ 要求: AG-01, ED-01, OPS-01, PR-01, SB-01, SB-02, SB-03, SB-05, SEC-04

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E02-01 (#64) | R0 | P0 | spike | critical | para+human | deferred | Sandbox SDK 1.x固定版・実デプロイ試験基盤とPTY/WebSocket Spike | E01-01, E03-05, E03-02 |
| E02-02 (#70) | R0 | P0 | spike | high | para+human | deferred | code-server起動・別origin埋め込み・同一workspace Spike | E02-01 |
| E02-03 (#71) | R0 | P0 | spike | high | para+human | deferred | Preview中継（Vite HMR・Hono API・WebSocket・ポート到達）Spike | E02-01 |
| E02-04 (#72) | R0 | P0 | spike | high | para+human | deferred | Sandboxライフサイクル（揮発ディスク・idle・停止シグナル・費用）Spike | E02-01 |
| E02-05 (#83) | R0 | P0 | adr | critical | para+human | deferred | Sandbox SDK 1.x前提の実行基盤設計改訂（ADR-002） | E01-07, E02-02, E02-03, E02-04 |
| E02-06 (#49) | R0 | P0 | documentation | high | para+human | done | 検証用ドメイン（Studio／Preview／IDEの別registrable domain）とDNS構成の確保 | — |
| E02-07 (#275) | R3 | P0 | documentation | high | para+human | deferred | 本番用ドメイン（Studio／Preview／IDEの別registrable domain）の確保と構成 | — |

## E03 (#3) 基盤モノレポ・CI・開発規約・テスト環境

優先 P0 ／ 完了Milestone R1 ／ 要求: FE-05, LEG-01, OPS-01, PLAN-01, QA-01

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E03-01 (#50) | R0 | P0 | feature | medium | excl | done | モノレポ初期化・CI・fixture基盤 | — |
| E03-02 (#59) | R0 | P0 | documentation | low | para | done | 自律実装ワークフロー規約・ADR運用・Issue/PRテンプレート | E03-01 |
| E03-03 (#117) | R1 | P0 | feature | high | excl+human | deferred | 隔離テスト用Cloudflare環境・secret管理・費用アラートの整備 | E44-03 |
| E03-04 (#60) | R1 | P0 | feature | medium | para | done | 依存供給網の衛生（lockfile検査・install script方針・脆弱性スキャン・SBOM） | E03-01 |
| E03-05 (#51) | R0 | P0 | documentation | high | para+human | done | 先行する人間の準備（Cloudflare契約・検証予算上限・Google Cloud・運営者Claudeアカウントの利用条件） | — |

## E04 (#4) 管理ドメイン・Workspace調停・control-api骨格

優先 P0 ／ 完了Milestone R1 ／ 要求: AUTH-02, AUTH-03, OPS-01, SB-02, UX-05

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E04-01 (#91) | R1 | P0 | feature | medium | para | done | ローカルの開発環境ライフサイクルの管理ドメイン（状態機械・冪等性・Port） | E01-01, E01-07, E03-05, E03-02, E02-05 |
| E04-02 (#145) | R1 | P0 | feature | high | para | deferred | Workspace coordinator Durable Object（直列化・lease・fencing・alarm） | E26-01, E19-05 |
| E04-03 (#152) | R1 | P0 | feature | medium | excl | blocked | ローカルStudio API骨格（Hono／tRPC・エラー契約・監査・idempotency） | E26-01, E44-03, E04-02 |
| E04-04 (#97) | R1 | P0 | feature | medium | para | done | 管理API公開契約の先行定義（project・workspace・graph・checksのスキーマとモック） | E13-01, E04-01 |

## E05 (#5) 認証・認可（Google／Better Auth・所有権・接続チケット・三認証分離）

優先 P0 ／ 完了Milestone R3 ／ 要求: AUTH-01, AUTH-02, AUTH-03, AUTH-04, LEG-01, SB-05, SEC-04

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E05-S01 (#65) | R0 | P0 | spike | high | para+human | deferred | Better Auth×Workers×D1×Drizzle＋Google OAuth互換性Spike（ADR-020） | E03-05, E03-02 |
| E05-G01 (#161) | R3 | P0 | feature | high | para+human | deferred | 実Google OAuthとBetter Auth設定（ログイン・再ログイン・ログアウト） | E04-03 |
| E05-G02 (#173) | R3 | P0 | feature | medium | para | deferred | 認証schema（Drizzle）とプロジェクト所有権・owner scope | E26-08, E05-G01 |
| E05-G05 (#187) | R3 | P0 | security | high | para+human | deferred | 接続チケット（短命・一回使用）とgateway側Partitioned Cookieセッション | E05-G02 |
| E05-G03 (#202) | R3 | P0 | security | high | para+human | deferred | 全アクセス経路のサーバ側認可とsession失効時の切断 | E05-G05, E19-02, E21-04, E17-02, E08-02 |
| E05-G04 (#214) | R3 | P0 | security | high | para+human | deferred | 三認証（KataStudio・Claude Code・生成アプリ）の分離検証 | E05-G03 |
| E05-G06 (#244) | R3 | P0 | documentation | high | para+human | deferred | Google OAuth本番準備（同意画面の公開・ブランド確認・教育機関アカウントの扱い） | E01-06 |

## E06 (#6) Sandboxイメージ・supervisor・ライフサイクル制御

優先 P0 ／ 完了Milestone R2 ／ 要求: AG-01, AG-02, ED-01, OPS-02, SB-01, SB-02, SB-03, SB-05, SEC-01

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E06-01 (#146) | R1 | P0 | feature | high | excl+human | deferred | 固定Sandboxイメージ（ツール版固定・公式Claude Code署名検証・code-server・digest・SBOM） | E03-04, E19-05 |
| E06-02 (#153) | R1 | P0 | feature | high | para | blocked | ローカルのプロセス管理（devサーバ・ポート台帳・readiness・端末セッション） | E03-04, E06-01, E19-01 |
| E06-03 (#154) | R1 | P0 | security | critical | para+human | blocked | Claude Codeのプロジェクト設定ベースライン（認証方式を制限しない） | E03-04, E44-03, E06-01 |
| E06-04 (#163) | R2 | P0 | feature | high | para | deferred | ライフサイクル制御（起動・停止・再開・削除・idle判定・停止時保存フック） | E06-02 |
| E06-05 (#164) | R1 | P0 | test | high | para | deferred | 起動・再開時間の実測と依存キャッシュ方式 | E06-02 |

## E07 (#7) Sandboxセキュリティ（実行境界・egress・資源制限）

優先 P0 ／ 完了Milestone R2 ／ 要求: SB-01, SB-03, SEC-01, SEC-02

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E07-01 (#188) | R2 | P0 | security | critical | para+human | deferred | 資格情報・実行境界の負例の自動化と回帰試験 | E07-04 |
| E07-02 (#174) | R2 | P0 | security | critical | para+human | deferred | egress制御の実装（許可先の版管理・負例の自動化） | E06-04 |
| E07-03 (#201) | R2 | P0 | security | high | para+human | deferred | 資源制限（CPU・RAM・disk・process・出力・依存サイズ）と悪意あるコード試験 | E07-02, E07-01 |
| E07-04 (#175) | R2 | P0 | security | critical | para+human | deferred | ADR-033で決定した資格情報・実行境界構成の実装 | E06-03, E06-04 |

## E08 (#8) スナップショット・export・Gitチェックポイント

優先 P0 ／ 完了Milestone R2 ／ 要求: PER-01, QA-02, SB-04

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E08-01 (#176) | R2 | P0 | feature | high | para | deferred | private snapshot（allowlist・hash・symlink拒否・multipart・検証後確定） | E06-03, E06-04 |
| E08-02 (#189) | R2 | P0 | feature | medium | para | deferred | ソースexport（認可付きダウンロード・展開制限）とsource-only復元 | E08-01 |
| E08-03 (#190) | R2 | P0 | feature | medium | para | blocked | Gitチェックポイントと変更前ソースの復元 | E27-03, E06-03, E06-02, E08-01 |
| E08-04 (#73) | R0 | P0 | spike | high | para+human | deferred | snapshot保存・復元方式Spike（アーカイブ方式・multipart・書込停止・プラットフォーム起因停止） | E02-01 |

## E09 (#9) VideoQ汎用基盤の抽出

優先 P0 ／ 完了Milestone R1 ／ 要求: INIT-01, ST-01, ST-02

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E09-01 (#66) | R0 | P0 | documentation | high | para | done | VideoQ固定commitの抽出inventory（core／optional／excluded分類） | E01-02, E03-02 |
| E09-03 (#77) | R0 | P0 | spike | high | para | done | D1経路の最小抽出Spike（依存切り出し・Repository書換えコスト・Better Auth×D1） | E01-03, E09-01 |
| E09-02 (#95) | R1 | P0 | refactor | high | excl | done | VideoQ汎用API基盤の抽出（Hono／tRPC・エラー契約・composition root） | E10-01, E29-07 |
| E09-04 (#114) | R1 | P0 | feature | medium | para | blocked | 生成アプリstarterの最小構成とnpm scripts契約 | E09-05, E10-02, E38-02 |
| E09-05 (#102) | R1 | P0 | refactor | high | para | done | VideoQ D1永続化基盤の抽出とCRUD fixture（schema・Repository） | E09-02 |

## E10 (#10) アーキテクチャ構成・依存規則・Domain規約

優先 P0 ／ 完了Milestone R1 ／ 要求: AN-04, ARC-02, ARC-03, ARC-05, ST-03

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E10-01 (#87) | R0 | P0 | adr | high | para+human | done | レイヤー単位・モジュール単位・VideoQ実形の構成比較ADR（ADR-041） | E13-03, E09-03 |
| E10-02 (#103) | R1 | P0 | feature | medium | para | done | Domain／Application／Adapter境界とcomposition rootの実装 | E10-03, E10-04, E09-02 |
| E10-03 (#93) | R1 | P0 | feature | medium | para | done | architecture/rules.json の規則スキーマと静的抽出可能なテンプレート規約 | E13-01, E10-01 |
| E10-04 (#94) | R0 | P0 | adr | medium | para+human | done | Domain解析規約（明示宣言方式）とKoyuki採否（ADR-007） | E10-01 |

## E11 (#11) Python計算専用拡張

優先 P0 ／ 完了Milestone R1 ／ 要求: DB-12, PY-01, ST-04

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E11-01 (#111) | R1 | P0 | feature | medium | para | ready | Python計算サービステンプレート（uv・FastAPI・Pydantic・OpenAPI出力） | E10-02 |
| E11-02 (#126) | R1 | P0 | feature | medium | para | blocked | TS側Inference Port・HTTP Adapter・生成クライアントと計算結果のDrizzle保存E2E | E11-01, E29-01 |
| E11-03 (#138) | R1 | P0 | feature | medium | para | blocked | Python計算の同期上限・取消・非同期job契約fixture | E11-02 |

## E12 (#12) Agent Skills（上流全件・Studio固有・CLAUDE.md）

優先 P0 ／ 完了Milestone R3 ／ 要求: AG-03, AG-04, INIT-03

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E12-01 (#63) | R1 | P0 | feature | medium | para | done | engineering-video-skills全件の同期スクリプトとmanifest・LICENSE同梱 | E01-08 |
| E12-02 (#55) | R0 | P0 | spike | high | para+human | needs-decision | Skill発見件数・一覧予算・自動選択の実測Spike | E01-01 |
| E12-03 (#69) | R1 | P0 | feature | low | para | done | Skill集合のCI検査（ID集合一致・hash・必須参照・重複・秘密・symlink） | E12-01 |
| E12-04 (#128) | R1 | P0 | feature | medium | para | blocked | Studio固有Skillの命名規約・基盤Skill群・CLAUDE.mdテンプレート | E12-02, E32-01, E09-04 |
| E12-05 (#140) | R3 | P0 | feature | medium | para | blocked | 上流Skills更新フロー（差分検知・検証・既存プロジェクトへの承認つき更新・復元） | E12-03, E32-05, E12-04 |

## E13 (#13) 解析共通グラフ契約と決定性

優先 P0 ／ 完了Milestone R1 ／ 要求: AN-01, AN-07

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E13-03 (#67) | R0 | P0 | spike | high | para | done | 解析の型エンジン選定Spike（TypeScript API・oxc・決定性）（ADR-052） | E03-02 |
| E13-01 (#79) | R1 | P0 | feature | medium | para | done | グラフ契約（GraphEnvelope・evidence・resolutionStatus・ID規則・Zod schema） | E13-03 |
| E13-02 (#90) | R1 | P0 | feature | medium | para | done | 決定性ハーネス（revision hash・golden fixture・差分試験） | E13-01 |

## E14 (#14) Data analyzer

優先 P0 ／ 完了Milestone R2 ／ 要求: AN-02, DB-04

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E14-01 (#109) | R2 | P0 | feature | medium | para | ready | Drizzle schemaの静的解析（table・column・PK・FK・unique・not-null・型） | E13-02, E09-05 |
| E14-02 (#149) | R2 | P0 | feature | medium | para | blocked | 開発DBのintrospectionと宣言との差分（schema drift） | E14-01, E29-04 |

## E15 (#15) Domain analyzer

優先 P0 ／ 完了Milestone R2 ／ 要求: AN-04

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E15-01 (#112) | R2 | P0 | feature | medium | para | ready | Domain解析（entity・value object・operation・error・状態契約の明示宣言抽出） | E13-02, E10-02 |

## E16 (#16) Architecture analyzer・関連抽出

優先 P0 ／ 完了Milestone R2 ／ 要求: AN-03, AN-05, AN-08, ARC-02

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E16-01 (#100) | R1 | P0 | feature | high | para | done | import辺の抽出・module×layer分類・依存規則違反の検出 | E13-02, E10-03 |
| E16-03 (#206) | R2 | P0 | feature | high | para | blocked | 関連抽出器（route→tRPC呼出→procedure→use-case→Port→Adapter→schema） | E16-01, E38-02, E14-01, E35-06 |
| E16-02 (#124) | R5 | P1 | feature | medium | para | blocked | Python AST／OpenAPIによる跨言語構造解析 | E16-01, E11-01 |

## E17 (#17) Analyzer orchestrationと配信

優先 P0 ／ 完了Milestone R2 ／ 要求: AN-01, AN-07, AN-09

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E17-01 (#165) | R2 | P0 | feature | medium | para | blocked | Analyzer orchestration（watch・debounce・revision競合・上限・読み取り専用実行） | E13-02, E06-02 |
| E17-02 (#179) | R2 | P0 | feature | medium | para | blocked | graph.get APIと解析状態（編集中・部分・古い・検証済み）の配信 | E15-01, E14-02, E17-01 |

## E18 (#18) Studio UIシェル・ホーム・split・5タブ・状態表示

優先 P0 ／ 完了Milestone R2 ／ 要求: UX-01, UX-02, UX-03, UX-05, UX-06

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E18-01 (#141) | R2 | P0 | feature | medium | excl | blocked | Studio SPAシェル・ルーティング・ホーム（ローカルのプロジェクト一覧・空状態・新規作成） | E04-04, E39-02 |
| E18-02 (#151) | R2 | P0 | feature | medium | para | blocked | 開発画面のsplitレイアウト（左：端末枠／右：ワークスペース、リサイズ・全画面・狭幅切替） | E18-01 |
| E18-03 (#160) | R2 | P0 | feature | medium | para | blocked | 右ワークスペースの5タブ（アプリ・データ・ビジネス・設計・コード）と状態保持 | E18-02 |
| E18-04 (#172) | R2 | P0 | feature | medium | para | blocked | 状態表示（起動待ち・停止中・障害・空・未解析）と下部パネル枠 | E18-03 |
| E18-05 (#182) | R2 | P0 | feature | medium | para | blocked | エラーカタログ（上限・quota・非対応ブラウザ等の固定文言と復旧操作） | E42-03, E18-04 |

## E19 (#19) 実PTY・IDE・Preview統合とブラウザ境界

優先 P0 ／ 完了Milestone R3 ／ 要求: AG-01, AUTH-03, ED-01, PR-01, SB-05, SEC-04

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E19-03 (#167) | R2 | P0 | feature | high | para | blocked | xterm.js端末クライアント（安全設定・フロー制御・再接続・IME） | E18-02, E06-02 |
| E19-02 (#166) | R2 | P0 | feature | high | para | blocked | PTY・Previewのローカル接続（固定サービス種別・Origin検査） | E06-02 |
| E19-00 (#231) | R2 | P0 | feature | high | para | blocked | PTY・Previewの開発画面への統合 | E06-03, E18-04, E19-02, E19-03, E07-01, E30-01, E30-06 |
| E19-01 (#240) | R1 | P0 | security | critical | para+human | blocked | ローカルサーバの防御（127.0.0.1限定・起動トークン・Host／Origin検査） | E04-03 |
| E19-04 (#245) | R3 | P0 | test | high | para | blocked | ブラウザ境界の負例E2E（他サイト・DNS rebinding・Preview越境） | E19-01 |
| E19-05 (#132) | R1 | P0 | security | high | para+human | deferred | 内部検証環境の到達制限（運営者のみ到達可能・テストPrincipalの環境限定） | E03-03 |

## E20 (#20) 可視化UI（データ・ビジネス・設計・ソース移動・段階的開示）

優先 P0 ／ 完了Milestone R2 ／ 要求: AN-02, AN-03, AN-04, AN-06, AN-07, SEC-04, UX-04

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E20-01 (#142) | R2 | P0 | feature | medium | para | blocked | graph-ui基盤（React Flow・dagreレイアウト・決定的配置・キーボード操作） | E39-02 |
| E20-02 (#183) | R2 | P0 | feature | medium | para | blocked | データタブ（ER図・列詳細・開発DBレコード閲覧） | E20-01, E18-04 |
| E20-03 (#184) | R2 | P0 | feature | medium | para | blocked | ビジネスタブ（業務型・操作・エラー・状態契約） | E20-01, E18-04 |
| E20-04 (#185) | R2 | P0 | feature | medium | para | blocked | 設計タブ（レイヤー別全体図・モジュールグラフ・ファイルグラフ） | E20-01, E18-04 |
| E20-05 (#241) | R2 | P0 | feature | medium | para | blocked | ノードから根拠コードへの移動（ファイル・行・解析revision） | E20-02, E20-03, E20-04, E17-02, E19-00 |
| E20-06 (#247) | R2 | P0 | feature | medium | para | blocked | 段階的開示（平易な日本語の初期表示から型・ファイルの詳細へ） | E42-03, E20-05 |
| E20-07 (#198) | R2 | P0 | security | high | para+human | blocked | Studio originでのSandbox由来データ描画の防御（CSP・エスケープ・負例） | E40-03, E20-01, E21-01 |

## E21 (#21) 品質・履歴・ログパネル

優先 P0 ／ 完了Milestone R2 ／ 要求: OPS-02, QA-01, QA-02

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E21-01 (#186) | R2 | P0 | feature | medium | para | blocked | 品質パネルUI（検査結果と対象revisionの表示） | E18-04 |
| E21-02 (#203) | R2 | P0 | feature | medium | para | blocked | 履歴パネル（Gitチェックポイント一覧・復元操作） | E21-01, E08-03 |
| E21-03 (#199) | R2 | P0 | feature | medium | para | blocked | ログ・プロセス状態パネルと秘密のredaction | E21-01, E21-04 |
| E21-04 (#177) | R2 | P0 | feature | medium | para | blocked | checks.list／run API（ローカルでの kata check 実行job） | E32-11, E06-02, E06-04 |

## E22 (#22) 運用管理（kill switch・quota・メトリクス・runbook）

優先 P0 ／ 完了Milestone R3 ／ 要求: OPS-01, OPS-02, OPS-03, SB-03

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E22-04 (#178) | R2 | P0 | feature | high | para | deferred | 緊急停止（global kill switch）と1人1稼働・連続稼働上限の最小強制 | E22-05, E06-04 |
| E22-01 (#191) | R3 | P0 | feature | high | para | deferred | user／global quotaの予約・確定・補償と利用量記録 | E05-G02, E22-04 |
| E22-02 (#204) | R3 | P0 | feature | medium | para | deferred | 運用メトリクス・費用推定・アラート（秘密を含まない） | E22-01 |
| E22-03 (#239) | R3 | P0 | documentation | medium | para+human | deferred | 運用runbookと緊急停止・障害対応の演習 | E22-02, E41-04 |
| E22-05 (#162) | R2 | P0 | security | high | para+human | deferred | 運営者プレーン（運営者の認証・役割・最小権限・監査） | E04-03 |

## E23 (#23) 統合検証・独立セキュリティレビュー

優先 P0 ／ 完了Milestone R4 ／ 要求: REL-01, SEC-01, SEC-02, SEC-03, SEC-04

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E23-01 (#260) | R4 | P0 | test | high | para | blocked | 全P0統合E2E（固定release候補） | E44-06 |
| E23-02 (#261) | R4 | P0 | security | critical | para+human | blocked | 独立セキュリティレビュー | E23-01 |
| E23-03 (#262) | R4 | P0 | test | high | para | blocked | レビュー指摘の修正・再検証と証跡パッケージ | E23-02 |
| E23-04 (#236) | R2 | P0 | security | high | para+human | blocked | 中間セキュリティレビュー（R2終了前） | E20-07, E07-03, E36-03 |

## E24 (#24) イベント試用

優先 P0 ／ 完了Milestone R4 ／ 要求: LEG-01

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E24-01 (#265) | R4 | P0 | documentation | high | para+human | deferred | イベント事務局承認と希望者試用の実施条件 | E44-02 |

## E25 (#25) 本番デプロイ・本番migration（P1）

優先 P1 ／ 完了Milestone R5 ／ 要求: DB-05, DP-01

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E25-01 (#266) | R5 | P1 | feature | high | para+human | blocked | 利用者所有環境への独立商用デプロイ | E44-02 |
| E25-02 (#268) | R5 | P1 | feature | high | para+human | blocked | 本番DBの承認付きmigration（db:migrate:remote・expand／contract） | E25-01 |

## E26 (#26) Migration基盤

優先 P0 ／ 完了Milestone R3 ／ 要求: DB-01, DB-02, DB-03, DB-04, DB-06, PER-01

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E26-03 (#68) | R0 | P0 | spike | high | para+human | done | Drizzle版選定とWrangler D1 migration適合 Spike（ADR-016） | E03-02 |
| E26-04 (#80) | R0 | P0 | spike | critical | para+human | done | D1テーブル再構築時のFK・CASCADEデータ保持 Spike | E26-03 |
| E26-05 (#81) | R0 | P0 | spike | high | para | done | ローカルD1の整合backup／restore方式 Spike（ADR-017） | E26-03 |
| E26-01 (#98) | R1 | P0 | feature | medium | para | done | Studio管理DB（ローカルSQLite）のDrizzle schemaとバージョン付きmigration | E26-04, E04-01 |
| E26-02 (#110) | R1 | P0 | feature | medium | para | ready | 生成アプリのmigrationコマンド（db:generate／db:check／db:status／db:migrate:local） | E09-05 |
| E26-06 (#121) | R1 | P0 | feature | medium | para | blocked | migration manifest（ID・順序・SQL hash・ツール版）と適用済み改変の検出 | E26-02 |
| E26-07 (#135) | R1 | P0 | feature | medium | para | blocked | db:verify（空DB再構築・旧版upgrade・データ保持）と db:seed | E26-04, E26-06 |
| E26-08 (#133) | R3 | P0 | feature | high | para+human | deferred | Studio管理DB（リモートD1）のmigration保護手順と適用検証 | E26-01, E03-03 |

## E27 (#27) データ保護（危険判定・復元点・状態機械）

優先 P0 ／ 完了Milestone R1 ／ 要求: DB-03, DB-04, DB-06

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E27-01 (#122) | R1 | P0 | feature | high | para | blocked | 危険migration判定（SQL構文解析・schema差分・一時DB試験） | E26-04, E26-05, E26-02 |
| E27-02 (#136) | R1 | P0 | feature | high | para | blocked | 開発DBの復元点（整合backup／restore・排他・コードrevisionとの関連付け） | E26-05, E26-06 |
| E27-03 (#148) | R1 | P0 | feature | high | para | blocked | db:migrate:local の状態機械（承認待ち・クラッシュ再開・drift検出） | E27-01, E27-02 |

## E28 (#28) Dataタブのmigration表示・変更承認UI

優先 P0 ／ 完了Milestone R2 ／ 要求: DB-02, DB-03, DB-04, DB-14

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E28-01 (#197) | R2 | P0 | feature | medium | para | blocked | Dataタブの変更履歴・migration状態表示 | E27-03, E14-02, E20-02 |
| E28-02 (#212) | R2 | P0 | feature | high | para | blocked | 危険なDB変更の承認ダイアログ（差分・失われる情報・復元点・planDigest） | E42-03, E28-01 |

## E29 (#29) ORM強制・DB境界検査

優先 P0 ／ 完了Milestone R2 ／ 要求: DB-08, DB-09, DB-10, DB-11, DB-12, DB-13

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E29-07 (#88) | R0 | P0 | adr | high | para+human | done | Drizzle必須・sqlタグの許容範囲・静的検査の限界の決定（ADR-019） | E26-03, E09-03 |
| E29-01 (#113) | R1 | P0 | feature | medium | para | ready | Drizzle標準Repositoryと永続化境界 | E09-05, E10-02 |
| E29-02 (#127) | R1 | P0 | feature | high | para | blocked | 禁止SQL・直接driver・ORM境界違反の静的検査器 | E16-01, E29-01 |
| E29-03 (#125) | R1 | P0 | feature | medium | para | blocked | PythonのDB非依存検査（禁止import・接続情報・binding） | E11-01 |
| E29-04 (#139) | R1 | P0 | feature | medium | para | blocked | SQL例外の明示管理とmigration境界 | E26-06, E29-02 |
| E29-05 (#150) | R1 | P0 | feature | medium | para | blocked | db:policy統一コマンドと生成プロジェクト・export先CIへの組込み | E29-03, E29-04 |
| E29-08 (#200) | R2 | P0 | feature | low | para | blocked | 品質パネルへのDB規約診断の表示 | E29-05, E21-01 |
| E29-06 (#213) | R2 | P0 | test | medium | para | blocked | ORM境界の独立レビューと回帰検証 | E11-03, E29-08 |

## E30 (#30) 初期プロジェクトの自動構築

優先 P0 ／ 完了Milestone R3 ／ 要求: INIT-01, INIT-02, INIT-03, INIT-04, SB-02, UX-01

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E30-01 (#220) | R2 | P0 | feature | medium | para | blocked | versioned starter manifest（template版・hash・全Skills・lock・初期schema） | E34-00 |
| E30-02 (#232) | R3 | P0 | feature | high | para | blocked | ローカルの初期化状態機械と冪等な準備 | E05-G02, E06-02, E30-01, E30-06 |
| E30-03 (#246) | R3 | P0 | feature | medium | para | blocked | 初期Gitコミットと開発環境のreadiness検証 | E17-02, E30-02 |
| E30-04 (#249) | R3 | P0 | feature | medium | para | blocked | 初回体験UI（空一覧→作成→初期化進捗→最小アプリ→Claude Codeの導入・ログイン案内） | E18-05, E30-03 |
| E30-05 (#251) | R3 | P0 | test | medium | para | blocked | 初期化・再開の回帰試験（並行作成・途中停止・既存上書き防止） | E41-02, E30-04 |
| E30-06 (#226) | R2 | P0 | feature | medium | para | deferred | 内部検証用の最小プロビジョニング（project作成→テンプレート展開→起動の縦断） | E06-04, E30-01 |

## E31 (#31) マルチテナント統合・永続化・同時利用

優先 P0 ／ 完了Milestone R3 ／ 要求: AUTH-03, OPS-01, PER-01, SB-01, TENANT-01, TENANT-02, TENANT-03

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E31-01 (#254) | R3 | P0 | test | critical | para+human | deferred | 2人×2projectの隔離統合試験 | E19-04, E05-G04, E30-05 |
| E31-02 (#205) | R3 | P0 | test | high | para | deferred | user／global稼働枠の競合試験 | E22-01 |
| E31-03 (#255) | R3 | P0 | test | high | para | deferred | 本人別・別端末の整合復元試験 | E31-01 |
| E31-04 (#257) | R3 | P0 | test | high | para+human | deferred | 1→3→10→30人の段階負荷試験 | E22-02, E31-02, E31-03 |
| E31-05 (#258) | R3 | P0 | test | high | para | deferred | テナント関連要求の独立レビュー・修正・再検証 | E41-04, E31-04 |

## E32 (#32) kata CLI・モジュールエンジン

優先 P0 ／ 完了Milestone R1 ／ 要求: CLI-01, INIT-01, MOD-01, MOD-02, MOD-03, MOD-05, MOD-06, QA-01, ST-05

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E32-12 (#61) | R1 | P0 | spike | high | para | done | module engine方式Spike（仮想Tree・staging・journal・IDE同時保存との競合） | E03-01 |
| E32-01 (#101) | R1 | P0 | adr | medium | para+human | done | module manifest／lock／CLI JSON出力契約の確定（ADR-023） | E32-12, E10-03 |
| E32-05 (#107) | R1 | P0 | feature | medium | excl | ready | kata CLI骨格（bin・--help・--json・終了コード）と kata list／kata search | E01-05, E32-01 |
| E32-06 (#129) | R1 | P0 | feature | medium | para | blocked | kata init（空ディレクトリへの固定版core配置） | E32-05, E09-04 |
| E32-07 (#123) | R1 | P0 | feature | low | para | blocked | kata doctor --json（runtime・lock・設定・DB状態の読み取り診断） | E32-05, E26-02 |
| E32-02 (#118) | R1 | P0 | feature | medium | para | blocked | 依存resolver・決定的な追加計画・dry-run・競合検出 | E32-05 |
| E32-10 (#134) | R1 | P0 | feature | medium | para | blocked | integration point機構（CLI所有の生成登録ファイル） | E32-02 |
| E32-03 (#147) | R1 | P0 | feature | high | para | blocked | kata add の staged apply・協調排他・journal・復元 | E32-10 |
| E32-08 (#137) | R1 | P0 | feature | medium | para | blocked | kata inspect --json（read-onlyのプロジェクト状態） | E32-05, E26-06 |
| E32-09 (#169) | R1 | P0 | test | high | para | blocked | kata add の障害注入・クラッシュ復旧・並行編集試験 | E32-14 |
| E32-11 (#158) | R1 | P0 | feature | medium | para | blocked | kata check --json 統一入口（型・Lint・テスト・build・db:policy・依存検査の集約） | E32-05, E38-04, E29-05 |
| E32-04 (#181) | R1 | P0 | test | medium | para | blocked | standalone CLI試験と外部権限・秘密の制限検証 | E32-13, E32-07, E32-06, E32-08, E32-11, E32-09 |
| E32-13 (#119) | R1 | P0 | feature | high | para+human | blocked | kata CLI・検査プラグイン・Analyzerの配布方式（ADR-053）とモノレポ外install検証 | E32-05 |
| E32-14 (#157) | R1 | P0 | feature | high | para | blocked | kata add のmigration連携（schema変更を伴うモジュールの適用と復元点） | E32-03, E27-03 |

## E33 (#33) 公式モジュール

優先 P0 ／ 完了Milestone R1 ／ 要求: MOD-04, MOD-06, MOD-07, ST-05

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E33-01 (#170) | R1 | P0 | feature | medium | para | blocked | 公式authモジュール（Better Auth・Drizzle schema・adapter・middleware・UI） | E03-05, E05-S01, E39-02, E29-05, E32-14 |
| E33-02 (#171) | R1 | P0 | feature | medium | para | blocked | 公式storageモジュール（R2 Port／Adapter・ファイルmetadata・upload／download契約） | E39-02, E32-14 |
| E33-03 (#155) | R1 | P0 | feature | medium | para | blocked | 公式pythonモジュール（FastAPI／uv・OpenAPI・TSクライアント／Port） | E29-03, E11-02, E32-03 |
| E33-04 (#193) | R1 | P0 | test | medium | para | blocked | auth／storage／pythonの組合せ・導入順回帰試験 | E33-03, E33-01, E33-02, E32-04 |
| E33-05 (#194) | R5 | P1 | feature | medium | para | blocked | 公式aiモジュール（推論Port・adapter・mock・予算） | E32-04 |
| E33-06 (#195) | R5 | P1 | feature | medium | para | blocked | 公式billingモジュール（Stripe adapter・checkout／webhook） | E33-01, E32-04 |
| E33-07 (#196) | R5 | P1 | feature | medium | para | blocked | 公式queueモジュール（Cloudflare Queues adapter・job契約・retry／DLQ） | E11-03, E32-04 |

## E34 (#34) モジュール統合・初期同梱・ライフサイクル

優先 P0 ／ 完了Milestone R2 ／ 要求: CLI-01, INIT-03, MOD-01, MOD-02, MOD-03, MOD-04, MOD-05, MOD-06, MOD-08, MOD-09, MOD-10

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E34-00 (#215) | R1 | P0 | feature | medium | excl | blocked | 初期starterへのkata CLI・全Skills固定版の同梱 | E12-03, E12-04, E33-04, E35-04 |
| E34-01 (#227) | R2 | P0 | test | medium | para | blocked | CLI Skills・初期同梱の最終受入（版整合） | E37-02, E39-04 |
| E34-02 (#233) | R2 | P0 | feature | medium | para | blocked | CLI操作・手編集と解析・品質表示のrevision整合 | E20-04, E21-01, E17-02, E34-01 |
| E34-03 (#242) | R2 | P0 | test | medium | para | blocked | CLI・モジュールの独立レビューとexport先回帰 | E34-02 |
| E34-04 (#208) | R5 | P1 | feature | high | para | blocked | kata diff／update／remove（3-way比較・利用者変更の保護） | E33-04 |
| E34-05 (#216) | R5 | P2 | adr | high | para+human | blocked | Community／Privateレジストリの信頼モデルADR（ADR-026） | E34-04 |

## E35 (#35) クリーンアーキテクチャ生成CLI

優先 P0 ／ 完了Milestone R1 ／ 要求: ARC-01, ARC-03, MOD-03

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E35-01 (#108) | R1 | P0 | adr | medium | para+human | ready | kata generate の生成規約・テンプレート契約（ADR-027） | E10-04, E32-01 |
| E35-02 (#156) | R1 | P0 | feature | medium | para | blocked | kata generate domain | E35-01, E32-03 |
| E35-05 (#168) | R1 | P0 | feature | medium | para | blocked | kata generate use-case | E35-02 |
| E35-03 (#180) | R1 | P0 | feature | medium | para | blocked | kata generate repository | E29-01, E35-05 |
| E35-06 (#192) | R1 | P0 | feature | medium | para | blocked | kata generate router | E35-03 |
| E35-04 (#207) | R1 | P0 | test | medium | para | blocked | 生成CLIの復旧・競合・standalone・export試験 | E32-04, E35-06 |

## E36 (#36) 依存規則・独立検証・診断

優先 P0 ／ 完了Milestone R2 ／ 要求: AG-07, ARC-02, ARC-04, SEC-03

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E36-01 (#159) | R2 | P0 | test | medium | para | blocked | 依存規則のgolden／negative fixture一式 | E29-05 |
| E36-02 (#209) | R2 | P0 | feature | medium | para | blocked | kata check への依存規則診断の統合と kata graph --json | E36-01, E35-06, E33-04 |
| E36-03 (#229) | R2 | P0 | security | high | para+human | blocked | 検証証跡の確定（Studio側に固定した検査器・revision照合） | E06-03, E06-02, E36-02, E40-07 |
| E36-04 (#217) | R2 | P0 | feature | medium | para | blocked | 設計タブ・品質パネルへのアーキテクチャ診断表示 | E20-04, E21-01, E36-02 |

## E37 (#37) Claude Code自律CLI・Hooks・修正ループ

優先 P0 ／ 完了Milestone R2 ／ 要求: AG-05, AG-06, AG-07, AG-08, ARC-01, ARC-02, ARC-03, ARC-04, DS-03

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E37-01 (#56) | R0 | P0 | spike | high | para+human | needs-decision | Claude Code Hooks固定版Spike（イベント・診断返却・停止条件・ADR-028） | E01-01 |
| E37-06 (#120) | R1 | P0 | feature | low | para | blocked | kata 操作ログ（operationId・コマンド・結果の秘密除去ローカル記録） | E32-05 |
| E37-02 (#221) | R2 | P0 | feature | medium | para | blocked | CLAUDE.md自律CLI規則とCLI利用Skill（module選択・導入・生成・検証ループ） | E37-06, E36-02, E34-00 |
| E37-03 (#237) | R2 | P0 | feature | high | para | blocked | Hookによる検査フィードバックと有限修正ループ | E37-02, E36-03 |
| E37-04 (#243) | R2 | P0 | test | high | para+human | blocked | 実Claude Codeによる自然言語タスク受入（ADR-030） | E22-04, E28-02, E36-04, E07-03, E39-05, E19-00, E37-03 |
| E37-05 (#248) | R2 | P0 | test | medium | para | blocked | 自律開発要求の独立レビュー・修正・再検証 | E34-03, E37-04 |

## E38 (#38) VideoQフロントエンド・品質基盤の継承

優先 P0 ／ 完了Milestone R3 ／ 要求: FE-01, FE-02, FE-03, FE-04, FE-05

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E38-01 (#78) | R0 | P0 | adr | medium | para+human | done | VideoQ由来依存のinventory・固定版契約（ADR-031） | E09-01 |
| E38-02 (#104) | R1 | P0 | refactor | medium | excl | ready | React Router・TanStack Query・tRPC統合の抽出（UI非依存ロジック） | E38-01, E10-03, E09-02 |
| E38-03 (#105) | R1 | P0 | refactor | medium | excl | done | VideoQ品質基盤の継承（TypeScript二本立て・ESLint・Vitest・Testing Library・Storybook） | E38-01, E09-02 |
| E38-06 (#116) | R1 | P0 | feature | medium | para | ready | Playwright E2Eとunitテスト用MSWの新設 | E38-03 |
| E38-04 (#115) | R1 | P0 | feature | low | para | blocked | 未承認依存の検出CI（依存許可リストと例外管理） | E38-02 |
| E38-07 (#131) | R3 | P0 | documentation | medium | para | blocked | 固定依存の更新・脆弱性対応手順と互換fixture | E03-04, E38-04 |
| E38-05 (#234) | R2 | P0 | test | medium | para | blocked | フロントエンド独立再現試験（新規プロジェクトとexport先） | E38-06, E39-05 |

## E39 (#39) Astryxデザインシステム統合・旧UI除外

優先 P0 ／ 完了Milestone R3 ／ 要求: DS-01, DS-02, DS-03, DS-04, DS-05, FE-05

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E39-01 (#89) | R0 | P0 | adr | high | para+human | done | Astryx採用契約・版固定・旧UI除外・ソース配布制約（ADR-032） | E38-01 |
| E39-06 (#96) | R0 | P0 | spike | high | para | done | Astryx×Vite（SWC）×Tailwind（PostCSS）×Storybook実ビルドSpike | E39-01 |
| E39-02 (#130) | R1 | P0 | feature | medium | excl | blocked | starter-ui・studio-ui・design-tokensパッケージとテーマ契約 | E39-06, E09-04 |
| E39-03 (#210) | R2 | P0 | feature | medium | para | blocked | Studio画面と公式モジュールUIのAstryx統合契約 | E18-01, E33-04 |
| E39-04 (#222) | R2 | P0 | feature | medium | para | blocked | Astryx CLI連携・Astryx Skill・旧UI再導入の検出 | E34-00 |
| E39-07 (#143) | R2 | P0 | feature | medium | para | blocked | i18n（i18next＋Astryxロケール同期）・日本語表示・IMEの統合 | E39-02 |
| E39-05 (#228) | R2 | P0 | test | medium | para | blocked | Storybook・アクセシビリティ・視覚回帰とAstryx統合の独立レビュー | E38-03, E39-07, E39-03, E39-04 |
| E39-08 (#235) | R3 | P0 | documentation | medium | para | blocked | Astryxアップグレードrunbookとcodemodリハーサル | E03-04, E39-05 |

## E40 (#40) 信頼境界・egress・独立実行

優先 P0 ／ 完了Milestone R2 ／ 要求: AG-01, AG-02, AG-07, SEC-01, SEC-02, SEC-03, SEC-04

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E40-01 (#74) | R0 | P0 | spike | critical | para+human | ready | ローカル実行時のClaude Code安全設定（公式sandbox・permissions）とStudioプロセスの権限 Spike | E01-01, E03-05, E03-02, E02-01 |
| E40-02 (#75) | R0 | P0 | spike | critical | para+human | deferred | 公式認証方式の必要通信の観測とegress構成の負例 Spike | E02-01 |
| E40-03 (#82) | R0 | P0 | spike | critical | para+human | done | localhostでのorigin・Cookie分離とポート横取り Spike | E01-01, E02-06, E03-05, E03-02, E02-02, E02-03 |
| E40-05 (#76) | R0 | P0 | spike | high | para+human | deferred | 独立Verification Sandboxの成立性 Spike | E02-01 |
| E40-06 (#92) | R0 | P0 | adr | critical | para+human | blocked | ローカル版の信頼境界の決定と残余リスク受容（ADR-033／ADR-034の改訂） | E01-07, E40-08, E01-04, E40-01, E40-03, E02-05, E40-09, E40-11, E40-10 |
| E40-08 (#52) | R0 | P0 | documentation | high | para | done | 脅威モデル（STRIDE）と信頼境界図の作成（ローカル実行版） | — |
| E40-04 (#218) | R2 | P0 | security | high | para+human | deferred | Verification Sandbox（不変snapshot入力・固定digestの静的検査器・証跡契約） | E08-01, E36-02 |
| E40-07 (#224) | R2 | P0 | security | high | para+human | deferred | 未信頼runnerでのbuild／test実行と管理側観測 | E40-04 |
| E40-09 (#84) | R0 | P0 | spike | critical | para+human | deferred | Agent／Execution別コンテナ構成の同期・実行契約 試作Spike | E40-01 |
| E40-10 (#86) | R0 | P0 | spike | critical | para+human | deferred | egress中継構成下での公式ログイン・対話の完走試験 | E01-04, E40-02 |
| E40-11 (#85) | R0 | P0 | spike | critical | para+human | deferred | 認証済みセッションを要する起動元での資格情報境界の負例 Spike | E01-04, E40-01 |
| E40-12 (#337) | R5 | P2 | spike | high | para+human | blocked | unkernel（WebAssembly版Linux）をStudioの実行環境に使えるかのSpike | E06-02 |
| E40-13 (#338) | R5 | P2 | documentation | high | para+human | blocked | unkernel採否の記録（ADR-050の補遺） | E40-12 |

## E41 (#41) 整合復元・アカウントライフサイクル

優先 P0 ／ 完了Milestone R3 ／ 要求: DB-04, OPS-03, OPS-04, PER-01, SB-04

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E41-01 (#211) | R2 | P0 | feature | high | para | blocked | モジュール別保存manifestと整合backup（source・Git・DB・ローカルR2・成果物） | E06-03, E06-02, E33-04, E08-01 |
| E41-02 (#219) | R2 | P0 | test | high | para | blocked | 整合復元・世代切替と障害注入試験 | E41-01 |
| E41-03 (#225) | R3 | P0 | feature | high | para | deferred | アカウント停止・削除（session失効・実行停止・削除jobの調停・再露出防止） | E22-01, E05-G03, E41-02 |
| E41-04 (#230) | R3 | P0 | feature | medium | para+human | deferred | 保持期間の強制・孤児清掃・保持例外の記録 | E41-03 |

## E42 (#42) 関連探索・初心者オンボーディング

優先 P0 ／ 完了Milestone R4 ／ 要求: AN-08, AN-09, DB-14, UX-04, UX-06

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E42-01 (#250) | R2 | P0 | feature | medium | para | blocked | 根拠付きの画面間関連探索UI | E16-03, E20-06 |
| E42-02 (#252) | R3 | P0 | feature | medium | para | blocked | 初心者向け導入・権限・復旧の案内UI（Claude Codeの公式導入・ログイン手順ガイド） | E30-04, E37-05 |
| E42-03 (#144) | R1 | P0 | test | medium | para+human | blocked | モックプロトタイプによる初心者の形成的試験（資格情報を扱わない） | E04-04, E39-02 |
| E42-04 (#263) | R4 | P0 | test | high | para+human | blocked | 実利用者による総括ユーザー試験（本人のClaude認証を含む） | E23-03 |
| E42-05 (#256) | R3 | P0 | test | high | para+human | blocked | 形成的ユーザー試験（Claude認証の直前まで・参加者データの削除を含む） | E19-04, E21-04, E01-06, E30-05, E42-02, E31-01 |

## E43 (#43) 期限付きMVP共有（P1）

優先 P1 ／ 完了Milestone R5 ／ 要求: SHARE-01

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E43-01 (#267) | R5 | P1 | feature | high | para | deferred | 共有専用実行面（固定revision・アプリのみ公開） | E44-02 |
| E43-02 (#269) | R5 | P1 | feature | medium | para | deferred | 共有の期限・失効・quota・QR・共有データ | E43-01 |
| E43-03 (#270) | R5 | P1 | test | medium | para+human | deferred | 共有機能の独立レビューと機能別Go／No-Go | E43-02 |

## E44 (#44) 機械可読計画・段階ゲート・公開判定

優先 P0 ／ 完了Milestone R4 ／ 要求: PLAN-01, REL-01

| Sub-issue | MS | 優先 | 種別 | リスク | 実行 | 状態 | タイトル | 依存 |
|---|---|---|---|---|---|---|---|---|
| E44-01 (#62) | R0 | P0 | feature | low | para | done | 計画validatorのCI組込みとstatusラベル自動同期 | E03-01 |
| E44-03 (#106) | R0 | P0 | documentation | critical | para+human | blocked | R0終了判定（技術成立性のGo／条件付きGo／No-Go） | E01-05, E01-09, E12-02, E37-01, E01-08, E44-01, E05-S01, E08-04, E40-05, E26-04, E26-05, E29-07, E10-04, E39-06, E44-07 |
| E44-04 (#223) | R1 | P0 | documentation | high | para+human | blocked | R1終了判定（個人開発基盤） | E38-06, E37-06, E26-07, E11-03, E42-03, E06-03, E06-02, E06-05, E34-00 |
| E44-05 (#253) | R2 | P0 | documentation | high | para+human | blocked | R2終了判定（ローカルアルファ） | E18-05, E29-06, E08-02, E21-03, E21-02, E41-02, E44-04, E38-05, E23-04, E37-05, E42-01 |
| E44-06 (#259) | R3 | P0 | documentation | high | para+human | blocked | R3終了判定（ローカルベータ） | E02-07, E38-07, E12-05, E39-08, E22-03, E05-G06, E44-05, E42-05, E31-05 |
| E44-02 (#264) | R4 | P0 | documentation | critical | para+human | blocked | 公開判定（Go／No-Go）とパッケージ配布の承認 | E42-04 |
| E44-07 (#99) | R0 | P0 | documentation | high | para | done | 不成立時の縮退構成の影響分析（ローカル実行フォールバック等） | E40-06 |

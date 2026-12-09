# Label設計

> `python3 planning/tools/gen_docs.py` により planning/*.json から生成。手編集しない。

`status:*` は依存関係と着手前の人間判断から計算する（validatorが乖離を拒否）。GitHubネイティブ依存（blocked by）が正本。

| Label | 分類 | 説明 |
|---|---|---|
| `priority:P0` | priority | 外部提供前に必須（R4公開ゲートの前提） |
| `priority:P1` | priority | 拡張。外部提供の必須条件ではない（R5で機能別承認） |
| `priority:P2` | priority | 将来。P0/P1をブロックしない |
| `type:epic` | type | Parent Issue。Sub-issueを束ねる論理的な開発単位（実装依存ではない） |
| `type:feature` | type | 1 PRで実装・レビュー・検証できる機能実装 |
| `type:spike` | type | 技術検証。結論と実測証跡を残し後続の設計判断を解除する |
| `type:adr` | type | 設計判断の記録と人間の承認が成果物 |
| `type:test` | type | 統合・回帰・負荷・受入試験が成果物 |
| `type:security` | type | セキュリティ境界の実装・負例試験・独立レビュー |
| `type:documentation` | type | 文書・調査記録・runbookが成果物 |
| `type:refactor` | type | 外部挙動を変えない構造変更・抽出 |
| `area:framework` | area | 生成アプリの標準フレームワーク（starter/template、VideoQ抽出） |
| `area:cli` | area | kata CLI（init/inspect/search/list/add/generate/check/graph/doctor） |
| `area:registry` | area | 公式モジュールレジストリ・manifest・lock・公式モジュール |
| `area:analyzer` | area | コード由来の静的解析・グラフ契約 |
| `area:frontend` | area | Studio SPA・生成アプリのフロントエンド |
| `area:backend` | area | control-api・管理ドメイン・生成アプリAPI |
| `area:database` | area | Drizzle・D1・migration・DB規約・復元 |
| `area:python` | area | Python計算専用サービス（uv/FastAPI） |
| `area:auth` | area | Google認証・Better Auth・所有権・認可 |
| `area:sandbox` | area | Cloudflare Sandbox・image・ライフサイクル・snapshot |
| `area:agent` | area | Claude Code統合・PTY・Hooks・自律操作 |
| `area:ide` | area | code-server統合 |
| `area:security` | area | 信頼境界・egress・origin分離・脅威対策 |
| `area:verification` | area | 独立Verification Plane・証跡・品質ゲート |
| `area:skills` | area | engineering-video-skills全件・Studio固有Skills・CLAUDE.md |
| `area:design-system` | area | Astryx・テーマ・studio-ui/starter-ui |
| `area:infrastructure` | area | モノレポ・CI・Cloudflare構成・リリース |
| `area:observability` | area | メトリクス・ログ・費用・quota・runbook |
| `area:legal` | area | 規約・ライセンス・年齢条件・承認（追加分類） |
| `area:ux` | area | 初心者向けUX・オンボーディング・ユーザー試験（追加分類） |
| `area:planning` | area | 機械可読計画・リリースゲート・トレーサビリティ（追加分類） |
| `execution:parallelizable` | execution | 専用worktreeで他Issueと並列に実装可能 |
| `execution:exclusive` | execution | 共有ファイルを広く変更。同種Issueと同時実行しない・直列merge |
| `execution:human-required` | execution | 人間の作業・承認・実アカウント操作が必要（AI単独で完了不可） |
| `risk:critical` | risk | 不成立なら外部提供No-Goまたは設計の根幹変更 |
| `risk:high` | risk | 未検証の外部仕様・セキュリティ境界・データ損失の可能性 |
| `risk:medium` | risk | 既知の手法だが統合・互換性の不確実性あり |
| `risk:low` | risk | 確立した手法で不確実性が小さい |
| `status:ready` | status | 未完了のblocked-by依存なし・着手前の人間判断なし。直ちに着手可能 |
| `status:blocked` | status | 未完了のblocked-by依存Issueがある（GitHubネイティブ依存が正本） |
| `status:needs-decision` | status | 依存は解消済みだが着手前に人間の判断・承認が必要 |
| `status:deferred` | status | 対象外（ADR-050でローカル実行を本線としたため、ホスト提供専用の作業として保留。削除せず残す） |
| `outcome:go` | outcome | Spike・ADRの結論: 成立。後続を着手可能にしてよい |
| `outcome:conditional` | outcome | Spike・ADRの結論: 条件付き成立。条件を後続Issueへ反映済みであること |
| `outcome:no-go` | outcome | Spike・ADRの結論: 不成立。後続Issueはblockedのまま（計画改訂が必要） |
| `plan:managed` | plan | planning/*.json から github_sync.py が管理するIssue（本文の手編集は上書きされる） |

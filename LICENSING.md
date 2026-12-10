# ライセンス構成

2026-12-09、リポジトリ所有者の決定による。経緯と判断基準は `docs/adr/ADR-049.md`、第三者資産の条件は `docs/legal/third-party-licenses.md`。

## 要点

- **Studio本体**（利用者のPCで動くStudioの画面とローカルサーバ。ADR-050）は [PolyForm Noncommercial License 1.0.0](LICENSE)（非商用目的に限る）。
- **生成アプリに入るもの、および生成アプリが依存するもの**（テンプレート、`kata` CLI、公式モジュール、検査ツール、Analyzer等）は [MIT License](LICENSE-MIT)。**KataStudio由来の部分はMITのため、生成したアプリの商用利用を妨げない。** ただし、生成アプリが含む・依存する第三者資産（npm依存、上流Skillの第三者資料、利用者が追加するもの等）は、それぞれのライセンスに従う。
- 下表に無いパスは、ルートの `LICENSE`（PolyForm Noncommercial）に従う。
- パスは計画時点の予定。パッケージを作るときは、先に下表へパスを追加し、パッケージごとの `LICENSE` と `package.json` の `license` を合わせる。`npm run check:license`（CI）が、表に無いパッケージ、`license` の不一致、MIT対象からPolyForm対象への依存を拒否する。

## パス別の区分

| 区分 | ライセンス | パス |
|---|---|---|
| Studio本体 | PolyForm Noncommercial 1.0.0 | `apps/studio-web`、`packages/studio-server`（ローカルサーバ。E19-01、E04-03）、`apps/control-api`、`packages/control-domain`、`packages/control-application`、`packages/control-adapters`、`packages/control-contracts`、`packages/studio-ui`、`packages/graph-ui`、`sandbox/`（supervisor、verifier、runner、イメージ定義を含む。ホスト提供専用のため現在は作らない） |
| 生成アプリに入るもの | MIT | `packages/starter`（生成アプリのテンプレート一式。`CLAUDE.md`、`.claude/` 設定を含む）、`packages/starter-python`、`packages/starter-ui`、`packages/design-tokens`、`packages/module-registry`（公式モジュールの配置物）、`packages/skills`（Studio固有Skill `studio/`、`manifest.json`、生成アプリのCIでも使う検査器 `bin/`）、`kata generate` が生成するコード |
| 生成アプリが依存するもの | MIT | `packages/cli`（`kata`）、`packages/module-engine`、`packages/eslint-plugin-kata`、`packages/analyzer-core`、`packages/analyzer-ts`、`packages/analyzer-db`、`packages/analyzer-python`、`packages/graph-contract` |
| 上流Skill（第三者資産の同梱） | 上流のライセンスのまま（原著部分はMIT。上流LICENSEの追記により、referencesに含まれる第三者資料はMITの対象外。再ライセンスしない） | `packages/skills/upstream`（engineering-video-skills の固定commitの全件。上流の `LICENSE` を同梱。referencesの再配布条件はIssue E01-08） |
| 開発・計画・検証用 | PolyForm Noncommercial 1.0.0 | `docs/`、`planning/`、`spikes/`、`tests/`（ルート）、`scripts/`（ルート）、`infra/`、`.github/`（ルート）。Skillsの上流同期・差分検出のツールは `scripts/skills/`、その試験は `tests/skills/` に置く（いずれもStudio側） |

## 依存方向の規則

- MIT対象のパッケージは、PolyForm Noncommercial対象のパッケージに依存しない（生成アプリの商用利用を妨げないため）。
- PolyForm Noncommercial対象のパッケージは、MIT対象のパッケージに依存してよい（例: `apps/control-api` が Analyzer を、`packages/graph-ui` が `packages/graph-contract` を使う）。
- `packages/starter-ui` は `packages/studio-ui` に依存しない（設計書§29.11、要求DS-05）。
- 1つのパッケージ（package.jsonの単位）に、異なる区分のファイルを混在させない。例外として `packages/skills/upstream` は上流のLICENSEをディレクトリに置いて区別する。
- 既存プロジェクトのSkills更新など、生成アプリ側で動くコマンドは `kata` CLI（MIT）に実装し、Studio側のツール（`scripts/skills/` 等）に依存させない。

2026-12-09時点の計画（`planning/issues.json`）で、MIT対象のパッケージを成果物とするIssueのScope・Technical Designを走査し、PolyForm対象への依存を前提とする記述が無いことを確認した（studio-uiへの言及は、いずれも「依存しない」ことの検査か、別成果物の記述）。Skillsの更新コマンドは、この確認の過程でMIT側（`kata` CLI）へ置くよう計画を修正した（E12-05）。

## VideoQ由来コード

VideoQ（PolyForm Noncommercial 1.0.0）から抽出してMIT対象へ含める部分は、VideoQの作者（本リポジトリの所有者本人）がMITでの提供を許諾している（2026-12-09）。許諾が及ぶのは作者が著作権を持つ部分に限り、作者以外の寄与・第三者由来のコードが含まれないことを抽出時に確認する（Issue E09-01）。VideoQリポジトリ自体のライセンスは変更しない。除外物（デジタル庁デザインシステム由来物、別ライセンス表示のあるファイル、生成物等）は `docs/legal/third-party-licenses.md` §2.1 のとおり。botやAIエージェント用アカウントによるコミットの扱いは未決（E01-03からE09-01へ引き継ぐ）。

## 第三者資産

第三者の資産は、それぞれのライセンスに従う（`docs/legal/third-party-licenses.md`）。MIT対象との関係の要点:

| 資産 | MIT対象との関係 |
|---|---|
| engineering-video-skills | 原著部分はMITで両立する。referencesに含まれる第三者資料はMITの対象外。E01-08（2026-12-09）で、全118 Skillをreferencesを含めて無改変で同梱し、上流の `LICENSE`（追記を含む）と通知文 `NOTICE.md` を同梱すると決定した（`docs/legal/skills-redistribution.md`、`packages/skills/`） |
| Astryx（MIT）、Figtree（OFL-1.1） | 生成アプリの依存として利用できる。KataStudioの配布物には同梱・再配布しない（ADR-032、2026-12-10。StyleXも同じ）。同梱が必要になれば新しいADRで決め、AstryxのLICENSEと配色の第三者表示、FigtreeのOFLを保持する。名称の使い方と、Astryx由来のソースを生成アプリへ取り込んだ場合の `THIRD_PARTY_NOTICES.md` は `docs/design-system/astryx-contract.md` 第10節 |
| npm・PyPIの依存（Drizzle、Better Auth、Hono、tRPC、Zod、React、StyleX、FastAPI等） | 未決（受入と同梱・再配布の扱いは所有者の判断待ち）。生成アプリの依存として参照するが、同梱・再配布は引き続き保留する。npmの直接依存はE38-01（2026-12-10、ADR-031）で版を固定し（`packages/starter/dependency-allowlist.json`）、配布物のライセンス本文を照合した: 許可リスト88件のうち66件は本文と宣言が一致、4件（`@swc/core-linux-*`、宣言 Apache-2.0 AND MIT）はApache-2.0の本文だけ、18件は配布物に本文が無くpackage.jsonの宣言だけが根拠、食い違いは0件。委任で許可したのは許容的ライセンス（MIT、ISC、Apache-2.0、MIT OR Apache-2.0、Apache-2.0 AND MIT）の直接依存だけで、MPL-2.0の直接依存（`lightningcss-linux-*` 4件、tailwindcssのビルド用）と、依存閉包にあるLGPL-3.0-or-later（sharpのlibvips等14件、wrangler・miniflare経由）・MPL-2.0（13件）・CC-BY-4.0（caniuse-lite）を受け入れるかは所有者が決める（ADR-031のHUM）。PyPIの依存は未照合 |
| ELK.js（EPL-2.0 OR GPL-3.0-or-later） | 採用しない（`@dagrejs/dagre`、MITに変更） |
| Claude Code | KataStudioにも生成アプリにも同梱しない。利用者が公式の手順で導入する（ADR-050） |

## 著作権表示

- `LICENSE`: `Required Notice: Copyright (c) 2026 Yuki Harada`
- `LICENSE-MIT`: `Copyright (c) 2026 Yuki Harada`

## 対外的な表記

PolyForm NoncommercialはOSI定義のオープンソースではないため、KataStudioの対外的な表記は **source-available** とする（GitHubリポジトリの説明文は修正済み）。設計書 `docs/architecture/katastudio-design-v0.10.md` §30 の説明文案にある "open-source" は、受領した設計書の原文として残し、新たな文書・UIでは使わない。

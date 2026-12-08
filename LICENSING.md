# ライセンス構成

2026-12-09、リポジトリ所有者の決定による。詳細な経緯は `docs/adr/ADR-049.md`。

| 対象 | ライセンス | 該当する（予定の）パス |
|---|---|---|
| **Studio本体**（管理プレーン、Studio UI、Sandboxイメージ） | [PolyForm Noncommercial License 1.0.0](LICENSE)（非商用目的に限る） | `apps/studio-web`、`apps/control-api`、`packages/control-*`、`packages/studio-ui`、`packages/graph-ui`、`sandbox/` |
| **生成アプリに入るもの、および生成アプリが依存するもの** | [MIT License](LICENSE-MIT)（商用利用可） | `packages/starter`、`packages/starter-python`、`packages/starter-ui`、`packages/design-tokens`、`packages/module-registry`、`packages/module-engine`、`packages/cli`（`kata`）、`packages/eslint-plugin-kata`、`packages/analyzer-*`、`packages/graph-contract`、`packages/skills/studio`、`kata generate` が生成するコード |
| 上記以外（設計書、計画、調査、ツール等、このリポジトリの現在の内容） | PolyForm Noncommercial License 1.0.0 | `docs/`、`planning/` ほか |

- KataStudioで生成したアプリは、商用利用できる。
- VideoQ（PolyForm Noncommercial）から抽出して上表のMIT対象へ含める部分は、VideoQの作者（本リポジトリの所有者本人）がMITでの提供を許諾している。対象は作者が著作権を持つ部分に限り、作者以外の寄与・第三者由来のコードが含まれないことを抽出時に確認する（Issue E09-01）。VideoQリポジトリ自体のライセンスは変更しない。
- 第三者の資産（engineering-video-skills、Astryx、code-server等）は、それぞれのライセンスに従う（Issue E01-02の台帳）。
- パスは計画時点の予定であり、現時点で実装は存在しない。各パッケージの作成時に、パッケージごとの `LICENSE` と `package.json` の `license` を上表に合わせる（Issue E03-01）。MIT対象のパッケージは、PolyForm対象のパッケージに依存しない。
- 上表に無いパスは、ルートの `LICENSE`（PolyForm Noncommercial）に従う。

# KataStudio

Software Engineering for Everyone. — Build. Understand. Evolve.

初心者でもAIを利用してソフトウェア開発を開始でき、開発を通じてソフトウェア工学を自然に理解し、プロダクトを継続的に成長させられるAIネイティブ開発プラットフォーム（計画段階）。

> **現在の状態: 計画のみ。プロダクトは未実装。** このリポジトリには設計書、調査結果、機械可読な開発計画、GitHub Issue登録ツールだけがある。ライセンス構成は [LICENSING.md](LICENSING.md) を参照: Studio本体は [PolyForm Noncommercial License 1.0.0](LICENSE)（非商用目的に限る）、生成アプリに入るもの・生成アプリが依存するもの（テンプレート、`kata` CLI、公式モジュール等）は [MIT License](LICENSE-MIT)。KataStudioで生成したアプリは商用利用できる。

> **提供形態（2026-12-09決定、ADR-050）**: KataStudioは利用者が自分のPCに導入して使う。Claude Code は利用者が公式手順で導入・ログインし、自分の契約で使う（KataStudioはClaude Codeを同梱せず、資格情報を扱わない）。運営者のサーバで動かすホスト提供は行わない。設計書のうちホスト提供を前提とする部分の扱いは `docs/planning/fallback-analysis.md` を参照。

- 設計書: `docs/architecture/katastudio-design-v0.10.md`
- 調査結果と設計との差分: `docs/planning/design-refinements.md`、`docs/planning/research/`
- 開発計画（正本）: `planning/`（`planning/README.md`）
- Issue一覧・DAG・Milestone: `docs/planning/issues-index.md`、`docs/planning/dag.md`、`docs/planning/milestones.md`
- ADR候補: `docs/adr/`
- 独立レビュー: `docs/planning/review/`
- 人間の判断が必要な事項: `docs/planning/human-decisions.md`

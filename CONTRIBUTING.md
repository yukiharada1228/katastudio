# Contributing

KataStudioは利用者が自分のPCで使うローカルのツールである（ADR-050）。開発は `planning/` の計画に沿って、Sub-issueを依存順に1件ずつ進める。詳しい手順は [docs/development/autonomous-workflow.md](docs/development/autonomous-workflow.md)。

## 要点

1. 着手するのは `status:ready` のIssueのみ（`gh issue list --label plan:managed --label status:ready`）。`execution:exclusive` のIssueは、共有ファイルまたはconflict groupが重なるIssueと同時に実装しない。
2. Issueごとに専用のworktreeとブランチ `issue/<内部ID>` を `origin/develop` から作る。
3. `npm ci --ignore-scripts` の後、`npm run check`（CIの `checks` ジョブと同じ）が成功するまで直す。
4. PRは `develop` 向け。本文は `Closes #<番号>` で始め、[PRテンプレート](.github/PULL_REQUEST_TEMPLATE.md)に従って Acceptance Criteria の実際の結果を全件書く。未実行の試験を成功と書かない。
5. 実装者と別の担当（別エージェントまたは人間）がレビューする。Critical／High の指摘が残るPRはmergeしない。判断の分担は [docs/planning/delegation.md](docs/planning/delegation.md)。
6. merge と計画の同期（`planning/src/status.json`、`planning/src/build.py`、`planning/tools/github_sync.py`）はmerge担当が行う。

## 守ること

- `planning/*.json` は生成物。変更は `planning/src/` を編集して再生成する（[planning/src/README.md](planning/src/README.md)）。
- 実装PRで自Issueの受入試験定義（`planning/acceptance-tests.json`）を変更しない。
- ADRは `planning/src/adrs.txt` に書く（[docs/adr/TEMPLATE.md](docs/adr/TEMPLATE.md)）。未承認（proposed）のADRに依存する判断を先取りしない。
- ライセンスの区分は [LICENSING.md](LICENSING.md)。MITのパッケージはPolyFormのパッケージに依存しない（`npm run check:license`）。
- 文書の事実には一次資料（URLと取得日、またはcommit SHA）を付け、推測と区別する。
- 秘密・個人情報をファイル・コミット・Issue・PRに書かない。
- 課金リソースの作成、本番デプロイ、npmへの公開、リポジトリ設定の変更は所有者が行う。

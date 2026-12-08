# 開発の進め方（計画段階）

実装は未着手。自律実装ワークフローの正式な規約はE03-02で作成する。それまでの暫定手順:

1. `status:ready` のSub-issueを選ぶ（GitHubのblocked-byが全てClosedで、着手前の人間判断が無いもの）。`status:needs-decision` は人間の判断・作業が先。
2. Issueごとに専用のGit worktreeとブランチ `issue/<内部ID>` を作る。
3. Issue本文のScope・Acceptance Criteria・Test Planに従って実装・テストする。Expected Filesは候補であり、実装時に確定する。
4. PRを作成し、実装者と別の担当がReview Focusに沿ってレビューする。`type:adr`・`type:security`・`risk:critical／high` は人間の承認が必須。
5. CI成功後、直列にmergeする。同じconflict group（Issue本文のExecution Notes）のIssueはrebaseしてからmergeする。`execution:exclusive` のIssueは、同じ共有ファイルに触れるIssueと同時に実装しない。
6. Issueを閉じる。Spike・ADRは結論ラベル（`outcome:go`／`outcome:conditional`／`outcome:no-go`）を付ける。
7. `planning/issues.json` の該当Issueの `status` を `done`（Spike・ADRは `outcome` も）に更新し、`python3 planning/validate-plan.py --write && python3 planning/tools/github_sync.py --apply` でstatusラベルを同期する（自動化はE44-01）。

禁止事項: 承認のない課金リソース作成・本番デプロイ・外部ユーザーへの提供、実秘密を使った試験、自Issueの受入試験定義の実装PRでの変更。

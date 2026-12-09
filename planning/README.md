# KataStudio 開発計画（機械可読）

設計書 `docs/architecture/katastudio-design-v0.10.md`（第29節・第30節が規範）に基づく計画。**このフォルダのJSONが計画の正本**で、GitHub上のMilestone・Parent Issue・Sub-issue・Label・ネイティブ依存関係はここから生成・同期する。JSONは `planning/src/` の生成元から `planning/src/build.py` で生成する（手で編集しない。`planning/src/README.md`）。

> この計画は実装計画であり、プロダクトは未実装。`validate-plan.py` のPASSは構造的整合のみを意味し、実装・セキュリティ・外部仕様の検証を意味しない。受入試験は全て `not_run`。

## ファイル

| ファイル | 内容 |
|---|---|
| `requirements.json` | 要求（v0.10の102件を原文のまま保持）と担当Sub-issue |
| `epics.json` | Parent Issue（44 Epic）：背景、範囲、対象外、他Epicとの関係、完了条件、Sub-issue |
| `issues.json` | Sub-issue：テンプレート全項目、依存、ラベル、実行モード、共有ファイル、レビュー観点 |
| `dependencies.json` | Sub-issue間の依存（`blocking` → `blocked`）。推移的に冗長な辺は含まない |
| `milestones.json` | R0〜R5：目的、範囲、対象外、完了条件、リスク、リリース判定基準、段階ゲートIssue |
| `acceptance-tests.json` | 要求別・Sub-issue別の受入試験定義（Given／When／Then、全て `not_run`） |
| `labels.json` | Label定義 |
| `risks.json` | リスク台帳と対応Issue |
| `adr-index.json` | ADR候補（全て `proposed`）：背景、選択肢、判断基準、推奨案、リスク、検証方法、担当Issue |
| `release-gates.json` | 段階ゲートと公開ゲートの条件・No-Go条件 |
| `cli-coverage.json` | `kata` コマンドごとの担当Sub-issue |
| `execution-plan.json` | （生成物）topological sort、並列wave、初期Ready、最長依存鎖、Milestone別の依存 |
| `github-mapping.json` | 内部ID ↔ GitHub Issue番号・ID、ネイティブ親子・依存リンクの登録結果 |
| `validation-report.json` | （生成物）validatorの結果 |
| `baseline-v0.10/` | 受領した初期計画（変更禁止。要求・IDの保持検査に使用） |
| `tools/` | `plan_lib.py`（本文レンダリング）、`github_sync.py`（冪等なGitHub登録）、`gen_docs.py`（docs生成） |

## コマンド（Python標準ライブラリのみ。GitHub操作は `gh` CLI）

```bash
python3 planning/validate-plan.py            # 検証（失敗時は終了コード1）
python3 planning/validate-plan.py --write    # 検証＋ validation-report.json / execution-plan.json / docs/planning/dag.md を生成
python3 planning/tools/gen_docs.py           # docs/adr, docs/requirements, docs/planning の生成物を更新
python3 planning/tools/github_sync.py --dry-run   # GitHubとの差分を表示（読み取りのみ）
python3 planning/tools/github_sync.py --apply     # Label→Milestone→Parent→Sub-issue→ネイティブ親子→ネイティブ依存→本文・ラベル整合
python3 planning/tools/github_sync.py --verify    # 再取得して計画と照合（不一致で終了コード1）
```

`github_sync.py` は対象リポジトリを `git remote get-url origin` からのみ決定する。Issueの同一性は本文先頭の `<!-- kata-plan-id: <ID> -->` で判定し、markerの無いIssueには触れない。削除・Closeは行わない。中断後の再実行で重複Issueを作らない。

## 計画を変更するとき

1. `planning/src/` の生成元を編集する（`planning/*.json` を直接編集しない。`planning/src/README.md`）。
2. `python3 -I planning/src/build.py . && python3 planning/tools/gen_docs.py && python3 planning/validate-plan.py --write`
3. `python3 planning/tools/github_sync.py --dry-run` で差分を確認し、`--apply`、`--verify`。

## statusラベルの意味

- `status:ready`: 未完了のblocked-by依存が無く、着手前の人間判断も無い。直ちに着手可能。
- `status:needs-decision`: 依存は解消済みだが、着手前に人間の判断・承認・作業が必要（本文の「着手前に必要な人間の判断・承認」）。
- `status:blocked`: 未完了のblocked-by依存がある。
- `status:deferred`: 対象外。ローカル実行を本線とする決定（ADR-050）により、ホスト提供専用の作業として保留した（GitHubでは not planned として閉じる。削除しない）。対象外のIssueは依存の解消済みとして扱い、それに依存していたIssueは手前の対象外でないIssueへ依存を張り替える（`planning/validate-plan.py` が検査する）。読み替えて継続するIssueは `local_adaptation` を持ち、着手時に本文を改訂する。一覧は `docs/planning/fallback-analysis.md`。

依存の正本はGitHubネイティブのIssue依存関係と `dependencies.json`。Issueを閉じたら、依存が解消されたIssueのstatusラベルを更新する。Issueのclose・reopen時に `.github/workflows/plan.yml` が `planning/tools/sync_status.py` を実行し、GitHub上の状態から後続Issueの `status:*` ラベルを再計算して更新する（E44-01）。計画JSONへの反映は、`planning/src/status.json` に追記して再生成・再同期する。週1回、GitHubと計画JSONの乖離を `github_sync.py --verify` で検査する（乖離があると失敗する）。

## 自律実装フロー

Ready Issueの取得 → 専用Git worktree → 実装・テスト → PR → 独立レビュー → 修正・再検証 → CI成功 → 直列merge → Issue完了 → 依存が解消されたIssueを開始。各Sub-issueの「Execution Notes」に、並列可否（`execution:parallelizable`／`exclusive`）、競合しやすい共有ファイル、独立レビューの観点、必要証跡を記載している。手順と規約は `docs/development/autonomous-workflow.md`。

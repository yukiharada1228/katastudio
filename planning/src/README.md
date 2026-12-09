# planning/src（計画の生成元）

`planning/*.json` はこのフォルダから生成する。**計画を変えるときはここを編集して再生成する**（`planning/*.json` を直接編集しない）。

| ファイル | 内容 |
|---|---|
| `issues-*.txt` | Sub-issueの定義（独自の行形式。`build.py` の `parse_issues` を参照） |
| `epics.txt`、`adrs.txt` | EpicとADR |
| `labels.json`、`milestones.json`、`release-gates.json`、`risks.json`、`cli-coverage.json` | そのまま `planning/` へ出力される |
| `status.json` | 完了したIssue（`status: done`、PR番号、Spike・ADRの結論） |
| `scope.json` | ローカル実行を本線とする決定（ADR-050）による対象外のIssue・要求と、読み替え |
| `build.py` | 生成スクリプト。依存の推移的削減、対象外Issueの依存の張り替え、ADRの拘束判定、statusラベルの計算を行う |
| `edit_lib.py` | Issue定義を小さなスクリプトで編集するための関数 |
| `gen_fallback.py` | `docs/planning/fallback-analysis.md` の生成 |

再生成と検証:

```sh
python3 -I planning/src/build.py .
python3 -I planning/src/gen_fallback.py .
python3 planning/tools/gen_docs.py
python3 planning/validate-plan.py --write
python3 planning/tools/github_sync.py --dry-run   # 反映は --apply、照合は --verify
```

Issueを完了したら `status.json` に `{"E03-01": {"status": "done", "pr": "#282"}}` の形で追記して再生成し、GitHubへ同期する。後続Issueのstatusラベルは、GitHub上でIssueを閉じた時点で `.github/workflows/plan.yml` が先に更新する。

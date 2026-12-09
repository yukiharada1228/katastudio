# 自律実装ワークフロー

複数のAIエージェント（と人間）が、計画のSub-issueを依存順に1件ずつ実装するための規約。記述はこのリポジトリのスクリプトと設定（commit `a56c32f` 時点）に合わせている。出典は末尾の §11。

KataStudioは利用者が自分のPCで使うローカルのツールである（ADR-050）。ホスト提供専用の作業は `status:deferred` で保留しており、着手しない。`local_adaptation` を持つIssueは、本文のホスト前提の記述をその読み替えに沿って改訂してから実装する（`docs/planning/fallback-analysis.md`）。

## 1. 役割

| 役割 | 担当 | すること |
|---|---|---|
| 実装担当 | エージェント1体（または人間） | 1 Issue = 1ブランチ = 1 PR。merge・計画の同期はしない |
| レビュー担当 | 実装担当と別のエージェントまたは人間 | Issueの Review Focus に沿ってレビューし、重大度つきで指摘する |
| merge担当 | 所有者、または所有者が動かすオーケストレーター | CI成功とレビュー結果を確認してmergeし、計画を同期する |

判断の分担は `docs/planning/delegation.md` に従う。技術的な判断（`type:adr`・`type:security`・`risk:critical／high` の完了承認を含む）は実装担当に委任されており、根拠をADRに記録して完了時に所有者へ報告する。段階判定、公開、費用、名称、規約・ライセンスの解釈などは所有者に残っており、AIが作成・レビューしただけで承認済みとして扱わない。

### Issue本文の「人間の承認」との優先順位

生成されたIssue本文と計画には、`docs/planning/delegation.md`（2026-12-09の所有者の決定）より前の規則が残っている。

- Definition of Done の「type:adr・type:security・risk:critical／highのIssueは人間のレビュー承認が必須」（`planning/src/build.py` の `DOD_BASE`）
- 「このIssueで決定するADR: …（人間の承認を得て accepted にする）」（`planning/tools/plan_lib.py` の `render_issue`）
- ラベル `execution:human-required`（`planning/validate-plan.py` が type:adr・type:security・risk:critical のIssueに必須としている）

これらとこの文書・`delegation.md` が食い違うときは、`delegation.md` を優先して次のように読む。計画の生成元の文言は別の計画PRで直すまで変更しない。

- 「人間のレビュー承認」「人間の承認を得て accepted にする」: その判断が `delegation.md` の「委任された判断」に当たるなら、実装担当が決め、実装者と別の担当（別エージェントでよい）のレビューでCritical／Highの指摘が解消され、ADRの `HUM` に委任に基づく決定と報告PRを記録し（`docs/adr/TEMPLATE.md`）、完了時に所有者へ報告したことで満たしたとみなす。「所有者に残す判断」に当たるなら、所有者の明示の承認が必要で、AIのレビューでは代えられない。
- `execution:human-required`: ラベルだけでは所有者の作業が要るとは限らない。Issue本文の「人間の判断・承認が必要な事項」（`pre_start_decisions`）や所有者のアカウントを使う作業など、`delegation.md` の「所有者に残す判断」に当たる項目は所有者が行う。それ以外は上の項目と同じく委任として扱う。
- どちらに当たるか判断できない場合は、所有者に残す判断として扱い、PRに「所有者の判断待ち」と書く。

## 2. 着手するIssueを選ぶ

```sh
gh issue list --state open --label plan:managed --label status:ready --limit 100
gh issue view <番号>            # 本文は planning/issues.json から生成されたもの
```

- 着手できるのは `status:ready` のみ。`status:needs-decision` は人間の判断が先、`status:blocked` は未完了の依存がある、`status:deferred` は対象外。
- Issueの詳細（scope、out_of_scope、technical_design、expected_files、acceptance_tests、test_plan、definition_of_done、research_notes、local_adaptation）は `planning/issues.json` でも読める。
  ```sh
  python3 -c "import json;print(json.dumps(next(x for x in json.load(open('planning/issues.json')) if x['id']=='<ID>'),ensure_ascii=False,indent=1))"
  ```
- 同時に実装してよいかは §5 で確認する。

**statusラベルが未更新のとき**: 依存の正本はGitHubネイティブの blocked-by である。Issueが閉じると `.github/workflows/plan.yml` が `planning/tools/sync_status.py --apply` を実行してラベルを再計算するが、実行中・失敗時はラベルが古いことがある。その場合は次で確認し、ラベルではなく結果に従う。

```sh
gh api repos/<owner>/<repo>/issues/<番号>/dependencies/blocked_by -q '.[]|{number,state,title}'
python3 planning/tools/sync_status.py --dry-run   # 読み取りのみ。変更予定のラベルを表示
```

dry-run で `to: status:ready` と出るIssueは着手してよい。ラベルを直すには merge担当が `gh workflow run plan.yml -f mode=apply` を実行する（実装担当は実行しない）。逆に、ラベルが `status:ready` でも依存が再オープンされていれば着手しない。

## 3. 実装からPRまで

```sh
# 1) 専用のworktreeとブランチ（ブランチ名は必ず issue/<内部ID>）
git fetch origin
git worktree add -b issue/<ID> ../katastudio-wt/<ID> origin/develop
cd ../katastudio-wt/<ID>

# 2) 依存を入れて実装・テスト（install script は実行しない）
npm ci --ignore-scripts
npm run check        # CIの checks ジョブと同じ検査。成功するまで直す

# 3) コミット（件名は "<ID>: <要約>"、末尾に共著者行）
git add <変更したファイル>
git commit -m "<ID>: <要約>" -m "<本文>" -m "Co-Authored-By: <エージェント名> <noreply@…>"

# 4) push とPR（本文は .github/PULL_REQUEST_TEMPLATE.md の見出しに従う）
git push -u origin issue/<ID>
gh pr create --base develop --title "[<ID>] <タイトル>" --body-file <本文ファイル>

# 5) CIを待つ（statusCheckRollup が全て SUCCESS になるまで）
gh pr checks <PR番号> --watch
```

- worktreeの置き場所は任意だが、リポジトリの外に置く（作業ツリー内に置くと未追跡ファイルとして見える）。終わったら `git worktree remove <path>`。
- 変更は Expected Files の範囲に限る。外れる場合はPR本文の「計画との差異」に理由を書く。
- PR本文の1行目は `Closes #<Issue番号>`。developはデフォルトブランチなので、merge時にIssueが閉じる（PR #289 のmergeで #63 が completed で閉じた）。
- Acceptance Criteria は全件、実際の結果（成功・失敗・未実行と理由）を書く。未実行を成功と書かない。
- 実装PRでしないこと: `planning/*.json` の手編集（`planning/src/` を直して再生成する）、自Issueの受入試験定義（`planning/acceptance-tests.json`、生成元は `planning/src/issues-*.txt` の `A` 行）の変更、`planning/src/status.json` の編集（§6）、`github_sync.py --apply`、PRのmerge。
- 秘密・個人情報（メールアドレス等）をファイル・コミット・PR本文・ログに入れない。`npm run check:secrets` が資格情報の形と試験用canary（`KATA_CANARY_`）を検出する。

## 4. 独立レビューと差戻し

1. 実装担当と別の担当が、Issueの Review Focus、Acceptance Criteria、Security Considerations に沿ってレビューする。指摘には重大度（Critical／High／Medium／Low）を付ける。指摘とその対応はPRのコメントまたは本文に残す。
2. Critical／High の指摘が1件でもあれば差し戻す。PRはmergeしない。
3. 実装担当は同じブランチで直し、`npm run check` を通してから `<ID>: Address review (<要点>)` の件名でコミット・pushする（例: `b573579`、`f1b7c34`）。
4. 同じレビュー担当が再レビューする（例: `9f5b79a` の "Address re-review"）。Critical／High が無くなるまで 3〜4 を繰り返す。
5. 直すのにScope外の設計判断が要る場合は、PRをdraftに戻し（`gh pr ready <PR番号> --undo`）、ADRへの追記（`docs/adr/TEMPLATE.md`）または計画の改訂を別に行ってから再開する。所有者に残す判断なら所有者に確認する。直せない場合はPRを閉じ、Issueは開いたまま残す。

Medium／Low は、直すか、未対応の理由をPRの「未検証事項・残余リスク」に書く。

## 5. 並列実装と直列merge

- `execution:parallelizable`: 専用worktreeで他のIssueと並列に実装してよい。
- `execution:exclusive`: 共有ファイルを広く変更する。次のどちらかに当たるIssueと**同時に実装しない**。
  - Issue本文の「競合しやすい共有ファイル」（`execution.shared_files`）が1つでも重なる
  - 「変更するパッケージ（conflict group）」（`execution.conflict_groups`）が重なる
- exclusive どうしで重なりがあれば、先に着手した1件がmergeされるまで、もう1件は始めない。
- 順序の決め方: (1) 依存関係があれば依存先が先（そもそも後続は `status:blocked`）。(2) 依存が無ければ `planning/execution-plan.json` の `topological_order` で前にある方が先。(3) 同じ位置なら Priority の高い方（P0 → P1 → P2）。
- 重なりの確認:
  ```sh
  python3 -c "import json;I={x['id']:x for x in json.load(open('planning/issues.json'))};a,b=I['<ID1>'],I['<ID2>'];print(set(a['execution']['shared_files'])&set(b['execution']['shared_files']), set(a['execution'].get('conflict_groups',[]))&set(b['execution'].get('conflict_groups',[])))"
  ```
- 同じconflict groupのIssue（parallelizable を含む）はmergeを直列にする。2件目は1件目のmerge後に最新のdevelopへrebaseし、`npm run check` とCIを通してからmergeする。
  ```sh
  git fetch origin && git rebase origin/develop
  npm run check
  git push --force-with-lease
  ```
  developのrulesetは「ブランチが最新であること」を要求しない（`strict_required_status_checks_policy: false`）ため、このrebaseは手順で守る。

## 6. merge と計画の同期（merge担当）

developのruleset「develop: require CI」は、必須チェック `checks`（`.github/workflows/ci.yml` のジョブ）、non-fast-forward の禁止、ブランチ削除の禁止を課す。bypass は RepositoryRole id 5（管理者ロールと推定。§11）に限られる。

```sh
# 1) CI成功と Critical／High 解消を確認してmerge（履歴はmerge commit）
gh pr view <PR番号> --json statusCheckRollup -q '.statusCheckRollup[]|{name,conclusion}'
gh pr merge <PR番号> --merge
# → Issueが閉じ、plan.yml が後続Issueの status ラベルを更新する

# 2) 計画JSONへ完了を反映
git switch develop && git pull --ff-only
#    planning/src/status.json に追記: "<ID>": {"status": "done", "pr": "#<PR番号>"}
#    （Spike・ADRは "outcome": "go" | "conditional" | "no-go" も）
python3 -I planning/src/build.py .
python3 -I planning/src/gen_fallback.py .
python3 planning/tools/gen_docs.py
python3 planning/validate-plan.py --write

# 3) GitHubへ同期して照合（Issue本文・ラベル・依存を計画に合わせる。削除・Closeはしない）
python3 planning/tools/github_sync.py --dry-run
python3 planning/tools/github_sync.py --apply
python3 planning/tools/github_sync.py --verify   # 乖離があれば終了コード1

git add planning docs && git commit -m "Sync plan after #<PR番号>: close <ID>"
git push origin develop
```

- 現状、同期コミット（例: `a56c32f`、`74ca60e`）はPRを経ずにdevelopへ直接pushされている（rulesetのbypassによる）。
- 以前のPR（#287、#289）では実装PR内で `status.json` に追記していた。現在は実装担当は追記せず、merge担当がmerge後に行う。
- `plan.yml` は毎週月曜 03:17 UTC に `github_sync.py --verify` を実行し、GitHubと計画JSONの乖離を検出する。手動実行は `gh workflow run plan.yml -f mode=verify`。

## 7. Spike・ADRの結論とno-go

- Spike・ADRのIssueを閉じるとき、結論ラベルを付ける: `gh issue edit <番号> --add-label outcome:go`（`outcome:conditional`／`outcome:no-go`）。ラベルの付け外しでも `plan.yml` が status を再計算する。
- `outcome:go`／`outcome:conditional` なら後続は着手可能になる。`conditional` の条件は後続Issueへ反映する。
- `outcome:no-go`（または結論なし）の場合、後続の実装系Issue（feature／refactor／security／test／spike）は `status:blocked` のまま残り、計画の改訂が必要になる。結果を受けて判断・処理する `type:adr`・`type:documentation` のIssue（例: E40-06、E44-07、E44-03）は、no-go の結果を入力として着手できる。この判定は `planning/tools/sync_status.py` と `planning/validate-plan.py` が同じ規則で行う（E44-01で自動化済み）。
- 自動判定が動かないときの手順: §2 の `sync_status.py --dry-run` で確認し、merge担当が `gh workflow run plan.yml -f mode=apply` を実行する。

## 8. 受入試験定義の変更

実装PRで自Issueの受入試験定義（`planning/acceptance-tests.json` とその生成元）を変更しない。定義が誤っている・実行できない場合は、PRに「未実行（理由）」と書き、定義の変更は別のPRとして所有者の承認を得てから行う。

## 9. ADR

書式・状態遷移（proposed → accepted → superseded）・承認の記録方法は `docs/adr/TEMPLATE.md`。Scopeに無い設計判断が要る場合は、実装の前に該当ADRへ追記してレビューを受ける。未承認（proposed）のADRに依存する判断を実装で先取りしない。

## 10. 禁止事項

承認のない課金リソースの作成、本番デプロイ、外部ユーザーへの提供、npmへの公開、リポジトリ設定（ブランチ保護・ruleset）の変更、実秘密を使った試験。いずれも所有者が行う（`docs/planning/delegation.md`）。

## 11. 出典（2026-12-09に確認）

- スクリプト・設定: `planning/src/README.md`、`planning/src/build.py`、`planning/tools/sync_status.py`、`planning/tools/github_sync.py`、`planning/validate-plan.py`、`.github/workflows/ci.yml`、`.github/workflows/plan.yml`、`package.json`（いずれも commit `a56c32f`）
- ruleset: `gh api repos/yukiharada1228/katastudio/rulesets/29077504` の応答（名前「develop: require CI」、対象 `refs/heads/develop`、`required_status_checks` = `checks`、`strict_required_status_checks_policy: false`、`non_fast_forward`、`deletion`、bypass は RepositoryRole id 5）
- デフォルトブランチ: `gh repo view --json defaultBranchRef` → `develop`
- `Closes` による自動クローズ: PR #289（merge commit `7b91174`）のmerge後、Issue #63 が `CLOSED`／`COMPLETED`。同時刻に `plan` ワークフローの run 48246669339 が成功
- 運用の実績: PRのmerge commit `7b91174`、`55dc78d`、レビュー対応コミット `b573579`、`f1b7c34`、`9f5b79a`、同期コミット `a56c32f`、`74ca60e`
- 推測を含む点: RepositoryRole id 5 を管理者ロールとみなしたのは推定で、GitHubの文書では確認していない。誰がそのロールを持つかも確認していない

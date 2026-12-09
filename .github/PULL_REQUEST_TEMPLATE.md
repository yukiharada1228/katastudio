Closes #<Issue番号>

<!-- 規約: docs/development/autonomous-workflow.md。秘密・個人情報（メールアドレス等）を書かない。未実行の試験を成功と書かない。 -->

## 内部ID

<!-- 例: E03-02。ブランチ名は issue/<内部ID> -->

## 変更内容

-

## Acceptance Criteria の結果

<!-- Issue本文の Acceptance Criteria を全件。結果は「成功」「失敗」「未実行（理由）」のいずれか。 -->

| ID | 結果 | 確認方法・証跡 |
|---|---|---|
| <ID>-AT01 | | |

## Test Plan（5分類）

- Normal:
- Edge:
- Failure:
- Security:
- Regression: `npm run check` の結果

## Required Evidence

- commit SHA:
- 固定版・環境（Node.js、OS 等）:
- 実行コマンドと秘密除去済み結果:
- 負例試験:

## 計画との差異（Expected Files 以外の変更、Scope の読み替え）

- なし

## レビュー担当

<!-- 実装者と別の担当（別エージェントまたは人間）。type:adr・type:security・risk:critical／high は docs/planning/delegation.md に従う（`execution:human-required` の読み方は docs/development/autonomous-workflow.md §1）。 -->

- レビュー担当:
- 指摘と対応（Critical/High は解消済みであること）:

## 未検証事項・残余リスク

-

## 確認

- [ ] `npm run check` が成功した
- [ ] 自Issueの受入試験定義（planning/acceptance-tests.json）を変更していない
- [ ] planning/*.json を手で編集していない（変更は planning/src/ から再生成した）
- [ ] 文書内の事実に一次資料（URL・取得日、またはcommit SHA）を付けた

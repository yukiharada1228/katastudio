---
name: Sub-issue（計画外の追加・下書き用）
about: 計画のSub-issueと同じ見出しで起票する。計画に載せるIssueは planning/src/issues-*.txt に追加して github_sync.py で作成する
title: "[<内部ID>] <タイトル>"
labels: []
---

<!--
計画で管理するIssue（plan:managed）の本文は planning/issues.json から生成され、github_sync.py --apply で上書きされる。
このテンプレートは計画外の追加Issueや、計画へ追加する前の下書きに使う。見出しは planning/tools/plan_lib.py の render_issue と同じ順序。
秘密・個人情報を書かない。事実には一次資料（URL・取得日、またはcommit SHA）を付ける。
-->

> 内部ID `<ID>` ／ Epic `<Epic ID>` ／ Milestone `<R0-R5>` ／ Priority `<P0-P2>` ／ Type `<type>` ／ Risk `<risk>`

## Summary

## Background

## Requirement IDs

- `<要求ID>`

## Design References

- 設計書 docs/architecture/katastudio-design-v0.10.md §
- ADR:

## Scope

-

## Out of Scope

-

## Technical Design

-

## Expected Files / Packages

-

## Dependencies

**Blocked by（着手前に完了が必要）**

- なし

**Blocks**

- なし

**人間の判断・承認が必要な事項**（docs/planning/delegation.md の「所有者に残す判断」に当たるもの）

- なし

## Acceptance Criteria

- [ ] **<ID>-AT01** Given … / When … / Then …

## Test Plan

**Normal cases**
-

**Edge cases**
-

**Failure cases**
-

**Security cases**
-

**Regression cases**
- `npm run check` が成功する

## Architecture Constraints

-

## Security Considerations

-

## Rollback / Recovery

-

## Required Evidence

- commit SHA
- 固定版・環境
- 実行コマンドと秘密除去済み結果
- 負例試験
- 残余リスク・未達事項

## Execution Notes（自律実装向け）

- 実行モード: execution:parallelizable ／ execution:exclusive
- 変更するパッケージ（conflict group）:
- 競合しやすい共有ファイル:
- 独立レビューの観点:

## Definition of Done

- [ ] Acceptance Criteriaの全項目を実行し、結果をPRに記載した（未実行の項目を成功と記録しない）
- [ ] 実装者と別の担当がレビューし、Critical/High指摘が解消されている
- [ ] 自Issueの受入試験定義（planning/acceptance-tests.json）を実装PRで変更していない
- [ ] `npm run check` とCIの `checks` が成功している

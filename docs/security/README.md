# セキュリティ文書

実装前の計画段階であり、ここに置く文書はIssueの成果物として作成される（現時点では未作成）。

| 文書（予定） | 作成するIssue |
|---|---|
| threat-model.md（STRIDE・信頼境界図） | E40-08（改訂: E23-04、E23-02） |
| trust-boundaries.md、credential-boundary-evidence.md | E40-06、E40-01、E40-09、E40-11 |
| egress-ledger.md | E40-02、E40-10 |
| authorization-matrix.md | E05-G03 |
| interim-review-r2.md、independent-review.md | E23-04、E23-02 |

設計上の信頼境界の規範は `docs/architecture/katastudio-design-v0.10.md` 第8節・第29.1〜29.5節。調査で判明した制約と未解決事項は `docs/planning/design-refinements.md`、リスクは `docs/planning/risks.md`、独立レビューの指摘は `docs/planning/review/` を参照。

**現時点で、いかなるセキュリティ特性も実証されていない。** SEC-01（資格情報境界）とSEC-02（egress）が成立しない場合は外部提供No-Goとなる（`planning/release-gates.json`）。

# qBf910_YiqA

登壇者・解説者: 伊藤直也

関数型を全層へ強制せず、主にドメイン層で型と明示的な状態遷移を使う実践報告。

## 出典へ戻る

- [02:36](https://www.youtube.com/watch?v=qBf910_YiqA&t=156s) — Domain Modeling Made Functionalを契機に型によるモデリングを採用。ただしWorkflowへの全ロジック集約は採用していない。
- [08:45](https://www.youtube.com/watch?v=qBf910_YiqA&t=525s) — 値オブジェクトをブランド型と生成関数で表す例。検証失敗をResultで返す。
- [10:28](https://www.youtube.com/watch?v=qBf910_YiqA&t=628s) — 入力と出力に状態を出し、変更前後の型を記述しやすくする。
- [12:59](https://www.youtube.com/watch?v=qBf910_YiqA&t=779s) — Resultを返す小さい業務関数の合成。
- [18:28](https://www.youtube.com/watch?v=qBf910_YiqA&t=1108s) — Queryは取得と出力を簡潔に、Mutationは取得→Workflow→保存。I/Oは従来の手続き的な実装を使う。
- [26:05](https://www.youtube.com/watch?v=qBf910_YiqA&t=1565s) — Resultの入れ子、combineやmapの記述量が負担になる。既存Promiseや例外を境界で変換する。
- [30:12](https://www.youtube.com/watch?v=qBf910_YiqA&t=1812s) — 約2年の経験報告。型が保証することのテストは減るが、仕様のテストは残す。速度向上や無障害を普遍的に保証しない。

## 解釈上の限界

Resultの扱いと学習負担を含む報告。全面的な関数型化やfp-ts採用の推奨と取り違えない。

## 確認状態

DRAFT。日本語自動字幕をもとに独自に整理。映像抽出は補助資料であり、音声付き全編視聴の完了記録ではない。時刻は該当話題の導線であり、逐語引用の開始位置ではない。

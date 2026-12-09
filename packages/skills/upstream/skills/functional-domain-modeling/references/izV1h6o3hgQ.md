# izV1h6o3hgQ

登壇者・解説者: 伊藤直也

GraphQLの参照系と更新系を分け、更新の状態遷移を型とResultで記述する。

## 出典へ戻る

- [05:18](https://www.youtube.com/watch?v=izV1h6o3hgQ&t=318s) — CQRSとGraphQL。参照は集約を無理に復元せず取得目的に合わせる。更新は不変条件を守る。
- [24:55](https://www.youtube.com/watch?v=izV1h6o3hgQ&t=1495s) — 未検証・検証済み・作成済みを別の型にする。optionalだらけの一つの型で状態を混在させない。
- [33:14](https://www.youtube.com/watch?v=izV1h6o3hgQ&t=1994s) — 失敗を含む関数をResultで合成し、成功と失敗の経路を明示する。
- [39:58](https://www.youtube.com/watch?v=izV1h6o3hgQ&t=2398s) — 書籍をそのまま適用せず、集約とRepositoryを維持する。コアロジックをエンティティ近くに置き、Workflowには合成の責務を残す。
- [46:56](https://www.youtube.com/watch?v=izV1h6o3hgQ&t=2816s) — 途中のI/Oは依存する関数を注入する例。依存の型を隠すことと実行時の副作用をなくすことは別。
- [56:54](https://www.youtube.com/watch?v=izV1h6o3hgQ&t=3414s) — Q&Aの長いトランザクション案は未実施の説明。実証済みパターンとして扱わない。
- [64:40](https://www.youtube.com/watch?v=izV1h6o3hgQ&t=3880s) — メールを挟む長いフローはイベントで接続する説明。これも当時の実装実績とは区別する。

## 解釈上の限界

ライブラリ名は自動字幕で崩れる。Prisma、neverthrow、GraphQLの綴りは映像・公式資料で確認する。関数をDIしただけでは数学的な純粋関数にはならない。ResultはDBのロールバックを自動的に保証しない。

## 確認状態

DRAFT。日本語自動字幕をもとに独自に整理。映像抽出は補助資料であり、音声付き全編視聴の完了記録ではない。時刻は該当話題の導線であり、逐語引用の開始位置ではない。

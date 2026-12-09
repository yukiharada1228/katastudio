# hT7Se0oFEkU

登壇者・解説者: 白石一乃

SQSを使った非同期処理の受信側の責務をLambdaのイベントソースマッピングへ委ねる。

## 出典へ戻る

- [06:00](https://www.youtube.com/watch?v=hT7Se0oFEkU&t=360s) — 注文受付と配送処理を例に、完了を待つ必要がある処理とない処理を分ける。
- [08:20](https://www.youtube.com/watch?v=hT7Se0oFEkU&t=500s) — 疎結合による応答性、障害の影響範囲、負荷平準化、リソース配分の説明。
- [18:20](https://www.youtube.com/watch?v=hT7Se0oFEkU&t=1100s) — SQSとProducer/Consumerの役割。
- [23:10](https://www.youtube.com/watch?v=hT7Se0oFEkU&t=1390s) — 受信しても削除されない。可視性タイムアウト中に処理し、成功後に削除する。
- [25:30](https://www.youtube.com/watch?v=hT7Se0oFEkU&t=1530s) — 冪等性を持たせ、同一メッセージが複数回実行されることに備える。
- [30:00](https://www.youtube.com/watch?v=hT7Se0oFEkU&t=1800s) — Consumerのポーリング・スケール・削除の負担。
- [31:40](https://www.youtube.com/watch?v=hT7Se0oFEkU&t=1900s) — LambdaがSQSをポーリングし、成功時の削除を管理する。
- [35:00](https://www.youtube.com/watch?v=hT7Se0oFEkU&t=2100s) — バッチ・フィルタなどを設定可能。フィルタ不一致はメッセージ削除に結びつく。

## 解釈上の限界

2022年の講演。TPS・料金・スケール上限は現行仕様として転記しない。受付スループットの増加と最終処理能力の増加は別。バックログは無限に吸収できない。時刻リンクは字幕からの概算導線。

## 確認状態

DRAFT。日本語自動字幕をもとに独自に整理。映像抽出は補助資料であり、音声付き全編視聴の完了記録ではない。時刻は該当話題の導線であり、逐語引用の開始位置ではない。

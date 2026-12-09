# WQRU_BJaVoU

登壇者・解説者: 和田卓人

実在の小さなスマートスピーカー実装を、テストで保護しながらドメインモデルへ段階的に改善する。

## 出典へ戻る

- [10:56](https://www.youtube.com/watch?v=WQRU_BJaVoU&t=656s) — 何もない場合はバージョン管理、自動化、テストの順で足場を整える。
- [13:48](https://www.youtube.com/watch?v=WQRU_BJaVoU&t=828s) — 内部実装から距離を取れる安定したリクエスト・レスポンス境界に最初のテストを置く。
- [19:02](https://www.youtube.com/watch?v=WQRU_BJaVoU&t=1142s) — 乱数が完全一致を妨げる。小さなseamを作り、関数を注入して決定性を得る。
- [21:47](https://www.youtube.com/watch?v=WQRU_BJaVoU&t=1307s) — Humble Objectでテストしにくい要素を薄く隔離する。
- [24:13](https://www.youtube.com/watch?v=WQRU_BJaVoU&t=1453s) — 仕様変更にRed→Green→Refactorで対応する。
- [27:14](https://www.youtube.com/watch?v=WQRU_BJaVoU&t=1634s) — テストが通るだけでは設計は良くならない。Refactorを後回しにして悪化した実例。
- [32:14](https://www.youtube.com/watch?v=WQRU_BJaVoU&t=1934s) — 保護できるならExtract、難しいなら新規部分をSproutして保護する。
- [34:15](https://www.youtube.com/watch?v=WQRU_BJaVoU&t=2055s) — 粗いテストを保ってドメインロジックを抽出し、細かなルールはユニットテストで扱う。
- [43:16](https://www.youtube.com/watch?v=WQRU_BJaVoU&t=2596s) — 事実を保持し、点数・傾向・所要時間などの情報は導出するモデリング。
- [58:41](https://www.youtube.com/watch?v=WQRU_BJaVoU&t=3521s) — 長命な別改善ブランチより、小さい変更を継続的にメインラインへ戻す。

## 解釈上の限界

2018年の案件を扱う。Mocha/CommonJS等の当時の道具を新規プロジェクトへ固定しない。テストskipは講演内の一時的操作であり、検証を外したまま完成としてよい意味ではない。

## 確認状態

DRAFT。日本語自動字幕をもとに独自に整理。映像抽出は補助資料であり、音声付き全編視聴の完了記録ではない。時刻は該当話題の導線であり、逐語引用の開始位置ではない。

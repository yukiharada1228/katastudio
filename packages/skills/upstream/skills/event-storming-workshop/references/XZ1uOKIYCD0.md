# XZ1uOKIYCD0

登壇者・解説者: 福井厚

ドメイン理解、組織、論理アーキテクチャ、移行、実装をつないだモノリス分割の一例。

## 出典へ戻る

- [03:25](https://www.youtube.com/watch?v=XZ1uOKIYCD0&t=205s) — マイクロサービスを一律に推奨しない。境界が不明確な場合や早期事業には負担になる。
- [05:44](https://www.youtube.com/watch?v=XZ1uOKIYCD0&t=344s) — 独立した意思決定と運用責任を持つチームが必要。
- [09:43](https://www.youtube.com/watch?v=XZ1uOKIYCD0&t=583s) — Ubiquitous LanguageとBounded Contextで意味の境界を発見する。
- [11:53](https://www.youtube.com/watch?v=XZ1uOKIYCD0&t=713s) — Big Picture→Process Modeling→Software DesignのEvent Storming。
- [19:22](https://www.youtube.com/watch?v=XZ1uOKIYCD0&t=1162s) — 集約・Entity・Value Object。集約は小さくし、変更は公開境界から行う。
- [21:59](https://www.youtube.com/watch?v=XZ1uOKIYCD0&t=1319s) — ドメインモデルからAWS製品へ飛ばず、品質特性と論理コンポーネントを挟み、判断を記録する。
- [24:02](https://www.youtube.com/watch?v=XZ1uOKIYCD0&t=1442s) — StranglerとAnti-Corruption Layerで段階的に移行する。
- [28:08](https://www.youtube.com/watch?v=XZ1uOKIYCD0&t=1688s) — TDD、Ports/Adaptersでドメインと外界の詳細を分ける。
- [38:47](https://www.youtube.com/watch?v=XZ1uOKIYCD0&t=2327s) — 純粋性・完全性・性能のDomain Model Trilemmaを紹介する。

## 解釈上の限界

境界づけられたコンテキストとサービスや集約は機械的に一対一にしない。クロス集約の結果整合性は業務が許容できることを確認する。Migration Hub等の当時の製品名は現行の推奨に固定しない。

## 確認状態

DRAFT。日本語自動字幕をもとに独自に整理。映像抽出は補助資料であり、音声付き全編視聴の完了記録ではない。時刻は該当話題の導線であり、逐語引用の開始位置ではない。

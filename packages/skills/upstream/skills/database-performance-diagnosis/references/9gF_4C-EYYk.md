# 9gF_4C-EYYk

登壇者・解説者: りょうま・ひろ

遅いDBを計測→クエリ特定→計画→修正→全体資源→再計測で切り分ける対談。主な解説はひろ。

## 出典へ戻る

- [03:38](https://www.youtube.com/watch?v=9gF_4C-EYYk&t=218s) — 勘で直さずAPMやSlow Logで遅いクエリを特定する。
- [05:07](https://www.youtube.com/watch?v=9gF_4C-EYYk&t=307s) — 実行回数×時間と重要なユーザー導線で優先順位を決める。
- [06:37](https://www.youtube.com/watch?v=9gF_4C-EYYk&t=397s) — EXPLAIN。MySQLのtype/key/rows/Extraなどを読む。
- [16:04](https://www.youtube.com/watch?v=9gF_4C-EYYk&t=964s) — EXPLAIN ANALYZEは実行を伴う。見積もりと実測を比べる。
- [18:51](https://www.youtube.com/watch?v=9gF_4C-EYYk&t=1131s) — Indexだけでなくクエリ形、Optimizer、全体負荷へ視野を広げる。
- [22:23](https://www.youtube.com/watch?v=9gF_4C-EYYk&t=1343s) — 複合Indexの順序と絞り込み・並び替えを説明。
- [28:37](https://www.youtube.com/watch?v=9gF_4C-EYYk&t=1717s) — N+1の一括取得や深いOFFSETからseekへの変更。UI上の制約も見る。
- [31:50](https://www.youtube.com/watch?v=9gF_4C-EYYk&t=1910s) — CPU・I/Oの全体負荷を確認する。
- [33:42](https://www.youtube.com/watch?v=9gF_4C-EYYk&t=2022s) — Queue DepthとLatency、IOPSと帯域を組み合わせる。
- [36:46](https://www.youtube.com/watch?v=9gF_4C-EYYk&t=2206s) — Buffer Pool/Shared Buffersとデータの常駐。改善後も同じ指標で確認する。

## 解釈上の限界

sort buffer等の数値を普遍的な既定値として使わない。Seq Scanや低カーディナリティ列のIndexを無条件で悪としない。ICPとCovering Indexは異なる。実行計画のcostはミリ秒ではない。

## 確認状態

DRAFT。日本語自動字幕をもとに独自に整理。映像抽出は補助資料であり、音声付き全編視聴の完了記録ではない。時刻は該当話題の導線であり、逐語引用の開始位置ではない。

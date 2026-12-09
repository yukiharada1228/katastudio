# 数量化II類の行列と分散

AIcia Solid Project [動画](https://www.youtube.com/watch?v=7gy5jplHExI)。2026-11-30、取得済み字幕0〜1857秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[113秒](https://www.youtube.com/watch?v=7gy5jplHExI&t=113s)からカテゴリ変数を用いる判別と得点化、[213秒](https://www.youtube.com/watch?v=7gy5jplHExI&t=213s)から項目別カテゴリ得点の加算、[361秒](https://www.youtube.com/watch?v=7gy5jplHExI&t=361s)から群内・群間の分散を説明する。[595秒](https://www.youtube.com/watch?v=7gy5jplHExI&t=595s)から全体分散に占める群間分散の比を最大化する。

[779秒](https://www.youtube.com/watch?v=7gy5jplHExI&t=779s)からone-hot、[840秒](https://www.youtube.com/watch?v=7gy5jplHExI&t=840s)から行が標本・列が変数のX、[958秒](https://www.youtube.com/watch?v=7gy5jplHExI&t=958s)から内積とy=Xa、[1077秒](https://www.youtube.com/watch?v=7gy5jplHExI&t=1077s)から平均、[1156秒](https://www.youtube.com/watch?v=7gy5jplHExI&t=1156s)から中心化とaᵀVaの分散を説明する。

[1453秒](https://www.youtube.com/watch?v=7gy5jplHExI&t=1453s)から群間分散のaᵀWa、[1702秒](https://www.youtube.com/watch?v=7gy5jplHExI&t=1702s)以降は行列の形状と二次形式の和の確認。独自補足: 分散分解を汎用的な予測のbias-variance分解と同一視せず、同じ標本重み・分母での群内/群間分解に限定した。群平均との差の外積でWを記述し、明示的なN×N中心化行列が不要な実装を補足。分類規則と未見評価は得点化の目的とは別に必要。

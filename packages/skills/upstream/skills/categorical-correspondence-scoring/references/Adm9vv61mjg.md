# 数量化III類の制約付き最大化と自明な解

AIcia Solid Project [動画](https://www.youtube.com/watch?v=Adm9vv61mjg)。2026-11-30、取得済み字幕0〜1185秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[111秒](https://www.youtube.com/watch?v=Adm9vv61mjg&t=111s)から分母を固定し、[219秒](https://www.youtube.com/watch?v=Adm9vv61mjg&t=219s)から平均0・分散固定の4制約に乗数法を用いる。[406秒](https://www.youtube.com/watch?v=Adm9vv61mjg&t=406s)から行和の対角行列を使う整理、[579秒](https://www.youtube.com/watch?v=Adm9vv61mjg&t=579s)から平均制約で水準調整の係数が消えること、[742秒](https://www.youtube.com/watch?v=Adm9vv61mjg&t=742s)から固有値問題へ変える。

[850秒](https://www.youtube.com/watch?v=Adm9vv61mjg&t=850s)から左右の得点の固有値問題、[987秒](https://www.youtube.com/watch?v=Adm9vv61mjg&t=987s)から固有値の一致と相関が平方根となること、[1029秒](https://www.youtube.com/watch?v=Adm9vv61mjg&t=1029s)から全成分が一定の解が平均0の条件を満たさないことを説明する。

独自補足・修正: 正の行和・列和があれば周辺対角行列は可逆で、Zのfull rankは必須ではない。full rankでも長方形の短い側に対応しない零行・列があり得るため、周辺和を直接調べる。全部好きという回答を一律に排除しない。片側だけ負倍すれば相関の符号は反転し、不変なのは同符号の縮尺変換や両側の符号反転。非連結表では平均0でも相関1が残る場合があり、先頭を1本除けば残りが必ず1未満とはしない。零特異値で割る導出を一般化せず、rank不足をSVDで扱う。

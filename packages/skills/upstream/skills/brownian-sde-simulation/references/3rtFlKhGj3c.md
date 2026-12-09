# SDEのノイズと幾何ブラウン運動の典型値

AIcia Solid Project [動画](https://www.youtube.com/watch?v=3rtFlKhGj3c)。2026-11-30、取得済み字幕0〜1871秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[136秒](https://www.youtube.com/watch?v=3rtFlKhGj3c&t=136s)からノイズを明示する動機、[575秒](https://www.youtube.com/watch?v=3rtFlKhGj3c&t=575s)からODEの変化率、[941秒](https://www.youtube.com/watch?v=3rtFlKhGj3c&t=941s)から比例ノイズを加えるモデル、[1010秒](https://www.youtube.com/watch?v=3rtFlKhGj3c&t=1010s)からブラウン増分の分布、[1128秒](https://www.youtube.com/watch?v=3rtFlKhGj3c&t=1128s)からSDEの概念的な説明を行う。動画でも定義が厳密ではないと述べる。

[1224秒](https://www.youtube.com/watch?v=3rtFlKhGj3c&t=1224s)からdX=aXdt+bXdWのモデル、[1305秒](https://www.youtube.com/watch?v=3rtFlKhGj3c&t=1305s)からノイズ係数を変えるシミュレーション、[1439秒](https://www.youtube.com/watch?v=3rtFlKhGj3c&t=1439s)から対数表示、[1556秒](https://www.youtube.com/watch?v=3rtFlKhGj3c&t=1556s)から典型的な軌道がノイズなしの軌道より低くなる観察、[1699秒](https://www.youtube.com/watch?v=3rtFlKhGj3c&t=1699s)から二次変分と次回の伊藤公式へつなぐ。

独自補足・修正: 係数を左端で固定する正規増分はEuler近似であり、有限時間の厳密な遷移の定義ではない。[Higham論文§4](https://epubs.siam.org/doi/full/10.1137/S0036144500378302)の積分形、Euler–Maruyama更新、幾何ブラウン運動の厳密解と照合し、平均・中央値・対数の期待値の違い、正値性と刻み誤差の検算を補った。末尾のボラティリティと金融商品の価値についての一般化や制御の一律な優位性は採用しない。現在の時点では伊藤積分以降の動画は未確認。著者の表計算・実データへの適合検証は未実施。

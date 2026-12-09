# ベルマン最適方程式の最大化と確率の位置

AIcia Solid Project [動画](https://www.youtube.com/watch?v=BWcXCecwLcI)。2026-12-01、取得済み字幕0〜1671秒を全文精読。音声付き全編視聴・映像の全図照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[93秒](https://www.youtube.com/watch?v=BWcXCecwLcI&t=93s)から最適方策、[168秒](https://www.youtube.com/watch?v=BWcXCecwLcI&t=168s)から最適V・Q、[231秒](https://www.youtube.com/watch?v=BWcXCecwLcI&t=231s)から最適方程式を紹介する。[288秒](https://www.youtube.com/watch?v=BWcXCecwLcI&t=288s)から期待方程式と対比し、[343秒](https://www.youtube.com/watch?v=BWcXCecwLcI&t=343s)から行動の平均が最大値へ変わること、[386秒](https://www.youtube.com/watch?v=BWcXCecwLcI&t=386s)から最適方策の存在に触れる。[493秒](https://www.youtube.com/watch?v=BWcXCecwLcI&t=493s)以降は記号の復習。

[811秒](https://www.youtube.com/watch?v=BWcXCecwLcI&t=811s)から状態の次の行動を場合分けし、[922秒](https://www.youtube.com/watch?v=BWcXCecwLcI&t=922s)からQ*が最大となる行動を選ぶ説明をする。[1033秒](https://www.youtube.com/watch?v=BWcXCecwLcI&t=1033s)から行動後の報酬と状態は環境の確率に従うこと、[1226秒](https://www.youtube.com/watch?v=BWcXCecwLcI&t=1226s)からV*の方程式、[1359秒](https://www.youtube.com/watch?v=BWcXCecwLcI&t=1359s)からQ*の方程式、[1472秒](https://www.youtube.com/watch?v=BWcXCecwLcI&t=1472s)からまとめへ進む。動画冒頭には誤記の訂正がある旨の案内があり、字幕の言い直しを数式として転記しない。

独自補足・修正: 有限状態・有限合法行動、有界報酬、0≤γ<1という十分条件を置き、最適価値の一意性と最適方策の複数性を分ける。同点の最大行動だけに確率を置いた確率的方策も最適になり得るので、最適方策が必ず一つの行動を確率1で選ぶとはしない。Q*(s,a)は最初のaを指定して、その後を最適化した値であり、どのaを選んでも同じ最適状態価値になる意味ではない。

有限・有界という言葉だけではγ=1の問題全般を保証できない。零報酬の自己ループは実際の収益0でも式v=vだけでは解が一意でない。無限行動で報酬が有界でも、1回だけa∈(0,1)を選んで報酬aを得る例は上限1を達成できず最適行動が存在しない。一般の場合は最大値の存在条件を確認する。

環境の期待値は最大値に置き換えない。V*(s)では現在の行動のmaxが遷移期待値の外、Q*(s,a)では観測した次状態ごとに次の行動を選べるためmaxが遷移期待値の内にある。max EとE maxを入れ替えると、未知の結果を先に見て行動する別の課題になる。最適方程式と、その右辺を使う数値更新・推定アルゴリズムの収束を区別する。

定義は[Sutton・Barto第2版の2014–2015年草稿](https://web.stanford.edu/class/psych209/Readings/SuttonBartoIPRLBook2ndEd.pdf)の§3.7–3.8と照合。有限期間の再帰は[MIT 2.997 Lecture Note 1 §4, p.4](https://ocw.mit.edu/courses/2-997-decision-making-in-large-scale-systems-spring-2004/77727e6f132afde10dbb50d12613f518_lec_1_v2.pdf)の式(7)と境界を画像でも確認し、費用最小化から報酬最大化へ読み替えた。独自の有限MDPで期待・最適backup、同点方策、時間別の価値を検算した。著者コード・実データ・モデル訓練の検証は未実施。

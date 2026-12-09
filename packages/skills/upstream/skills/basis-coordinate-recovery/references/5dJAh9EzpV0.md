# 逆行列は列の係数を取り出す操作

AIcia Solid Project [動画](https://www.youtube.com/watch?v=5dJAh9EzpV0)。2026-11-30、取得済み字幕0〜1019秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[73秒](https://www.youtube.com/watch?v=5dJAh9EzpV0&t=73s)から列と入力、[126秒](https://www.youtube.com/watch?v=5dJAh9EzpV0&t=126s)からA⁻¹Σc_ja_j=c、[167秒](https://www.youtube.com/watch?v=5dJAh9EzpV0&t=167s)から(4,3)と(5,5)を係数へ戻す例、[240秒](https://www.youtube.com/watch?v=5dJAh9EzpV0&t=240s)から行列積の式に逆行列を掛ける導出を扱う。[362秒](https://www.youtube.com/watch?v=5dJAh9EzpV0&t=362s)から任意のyの列の一次結合、[426秒](https://www.youtube.com/watch?v=5dJAh9EzpV0&t=426s)から未知の係数c、[505秒](https://www.youtube.com/watch?v=5dJAh9EzpV0&t=505s)からA⁻¹yとして係数を読む意味、[631秒](https://www.youtube.com/watch?v=5dJAh9EzpV0&t=631s)から具体例に戻って確認する。[714秒](https://www.youtube.com/watch?v=5dJAh9EzpV0&t=714s)からAA⁻¹y=yを使う逆方向の説明、[946秒](https://www.youtube.com/watch?v=5dJAh9EzpV0&t=946s)から一意性の議論への補足を扱う。末尾は次の対角化への案内。

独自補足: 候補cを作る存在の議論と、A(c−d)=0から示す一意性を分けた。A⁻¹の各行は列基底の双対の座標抽出を行い、Aᵀと異なることを具体例で確認。[NumPy solve](https://numpy.org/doc/stable/reference/generated/numpy.linalg.solve.html)と[lstsq](https://numpy.org/doc/stable/reference/generated/numpy.linalg.lstsq.html)の正方・full-rankと最小二乗の区別を照合した。特異・長方形・悪条件を独自例で検算し、小さな残差でも座標の前進誤差が大きくなりうることを補足した。QR・SVDによる一般算法の性能評価、著者コード・実データの検証は未実施。

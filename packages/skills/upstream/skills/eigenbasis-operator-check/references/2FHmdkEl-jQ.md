# 対角化を線形変換の表現として捉える

AIcia Solid Project [動画](https://www.youtube.com/watch?v=2FHmdkEl-jQ)。2026-11-30、取得済み字幕0〜1552秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[119秒](https://www.youtube.com/watch?v=2FHmdkEl-jQ&t=119s)からA=PΛP⁻¹と記号、[194秒](https://www.youtube.com/watch?v=2FHmdkEl-jQ&t=194s)から対角行列、[274秒](https://www.youtube.com/watch?v=2FHmdkEl-jQ&t=274s)から固有値と実数・複素数、[351秒](https://www.youtube.com/watch?v=2FHmdkEl-jQ&t=351s)からPの列p_iとAp_i=λ_i p_iを扱う。[441秒](https://www.youtube.com/watch?v=2FHmdkEl-jQ&t=441s)からA=[[1,2],[4,3]]、[562秒](https://www.youtube.com/watch?v=2FHmdkEl-jQ&t=562s)から(1,2)が5倍、(1,−1)が−1倍になる例、[737秒](https://www.youtube.com/watch?v=2FHmdkEl-jQ&t=737s)から固有ベクトルの用語を説明する。

[815秒](https://www.youtube.com/watch?v=2FHmdkEl-jQ&t=815s)から行列を変換として捉え、[952秒](https://www.youtube.com/watch?v=2FHmdkEl-jQ&t=952s)から標準基底の像、[992秒](https://www.youtube.com/watch?v=2FHmdkEl-jQ&t=992s)から固有方向の像を対比する。[1318秒](https://www.youtube.com/watch?v=2FHmdkEl-jQ&t=1318s)からP⁻¹p_i=e_iを使い固有対の関係を導く。末尾は次回案内。

独自補足・修正: 現実の行列はほぼいつも対角化できるという説明を一般則にせず、選んだ数体上でn本の独立な固有ベクトルが必要とした。[MIT 18.06の教材p.1〜2](https://ocw.mit.edu/courses/18-06sc-linear-algebra-fall-2011/d05795355f5cbe35356a4a1b39658336_MIT18_06SCF11_Ses2.9sum.pdf)と照合し、重根で可能な例・不可能な例を区別。負・零の固有値、実回転の複素基底、Pの正則性とAの正則性の違いを独自例で検算した。図の途中訂正を含む字幕は転記せず、例を再計算した。著者コード・実データ検証は未実施。

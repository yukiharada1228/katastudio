# 固有成分ごとの倍率で行列を反復適用する

AIcia Solid Project [動画](https://www.youtube.com/watch?v=G_5qattH6Bw)。2026-11-30、取得済み字幕0〜726秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[47秒](https://www.youtube.com/watch?v=G_5qattH6Bw&t=47s)からAとy、[127秒](https://www.youtube.com/watch?v=G_5qattH6Bw&t=127s)からA=[[1,2],[4,3]]とy=(5,4)、[144秒](https://www.youtube.com/watch?v=G_5qattH6Bw&t=144s)から直接の積(13,32)、[183秒](https://www.youtube.com/watch?v=G_5qattH6Bw&t=183s)から固有基底の表現、[204秒](https://www.youtube.com/watch?v=G_5qattH6Bw&t=204s)からy=3(1,2)+2(1,−1)の分解を扱う。[261秒](https://www.youtube.com/watch?v=G_5qattH6Bw&t=261s)から固有成分を5倍・−1倍する計算、[309秒](https://www.youtube.com/watch?v=G_5qattH6Bw&t=309s)から再適用して(77,148)を得る例、[409秒](https://www.youtube.com/watch?v=G_5qattH6Bw&t=409s)から漸化式のA^nと微分方程式の行列指数への接点、[475秒](https://www.youtube.com/watch?v=G_5qattH6Bw&t=475s)からAΣc_i p_i=Σλ_i c_i p_iへ一般化する。末尾は係数抽出についての次回案内。

独自補足: 係数の計算はPc=yを解く形で補い、1回の積と分解を再利用する計算のコストを分けた。[NumPy eig](https://numpy.org/doc/stable/reference/generated/numpy.linalg.eig.html)で固有値と列の対応・順序の非保証を照合。例の係数と直接積、0〜15乗、列の順序と倍率変更、悪条件の固有基底を独自検算し、t=0.3の行列指数をTaylor和と比較した。数値例の一致を一般の数値安定性の証明や著者コードの検証とはしない。

# ELBOを使う理由と周辺化・事後の計算

AIcia Solid Project [生成モデルに潜入](https://www.youtube.com/watch?v=shfTAx-x00c)。2026-12-01、取得済み字幕0〜1220秒・503行を全文精読。音声付き全編視聴・全映像の照合は未実施。自動字幕を逐語転載せず独自に整理した。

[71秒](https://www.youtube.com/watch?v=shfTAx-x00c&t=71s)から変分自由エネルギーとELBOの呼称。[117秒](https://www.youtube.com/watch?v=shfTAx-x00c&t=117s)からq(z|x)についての期待値。[181秒](https://www.youtube.com/watch?v=shfTAx-x00c&t=181s)から観測・潜在変数・三つの分布の復習。[358秒](https://www.youtube.com/watch?v=shfTAx-x00c&t=358s)から周辺尤度の積分。[446秒](https://www.youtube.com/watch?v=shfTAx-x00c&t=446s)から複雑な生成分布の積分と微分の難しさ。[544秒](https://www.youtube.com/watch?v=shfTAx-x00c&t=544s)からBayes則による事後と周辺の関係。[662秒](https://www.youtube.com/watch?v=shfTAx-x00c&t=662s)から尤度と推定分布の学習目標。[771秒](https://www.youtube.com/watch?v=shfTAx-x00c&t=771s)から同時分布によるELBO。[831秒](https://www.youtube.com/watch?v=shfTAx-x00c&t=831s)から事前と生成の因数分解。[890秒](https://www.youtube.com/watch?v=shfTAx-x00c&t=890s)から周辺と事後への因数分解。[949秒](https://www.youtube.com/watch?v=shfTAx-x00c&t=949s)からlogの分解。[1007秒](https://www.youtube.com/watch?v=shfTAx-x00c&t=1007s)から対数尤度から事後KLを引く形。[1061秒](https://www.youtube.com/watch?v=shfTAx-x00c&t=1061s)から学習目標の説明。

動画は複雑な潜在変数モデルで周辺尤度の積分と事後の規格化が困難になることから、同時分布とqで表す計算可能な目的へ進む。pθ(x,z)=p(z)pθ(x|z)=pθ(x)pθ(z|x)を使い、ELBOを対数尤度と事後KLに分解する。音声字幕の「確率が計算できない」は対象とする複雑なモデルについての説明と読み、全ての潜在モデルで厳密計算も近似も不可能と一般化しない。

独自に一観測でL=Σz q(z|x)[log pθ(x,z)−log q(z|x)]と置く。pθ(x)>0ならlog pθ(x,z)=log pθ(x)+log pθ(z|x)なので、L=log pθ(x)−D(q||pθ(z|x))。正規化と可積分性等の条件の下で下限となり、真の事後を直接評価しなくても、同時分布を用いる左辺から目的を計算できる場合がある。ただし一点の密度評価ができるだけでは、期待値やその勾配の効率的計算までは保証しない。

動画終盤は全体の最大化が尤度増加とKL減少を促す直感を示す。独自補足では、L=log p−gapという差の上昇から両項の単調な改善は導けないと限定した。固定事前(1/2,1/2)、固定q=(1/2,1/2)、観測x=1でpθ(1|z)を(0.002,0.998)から(0.4,0.4)へ変更する。Lは約−3.108305から−0.916291へ増えるが、対数尤度は−0.693147から−0.916291へ減る。逆に(0.2,0.2)から(0.8,0.4)ならLは上がる一方、事後KLも0から約0.058892へ増える。いずれも正規化した二値xの有限モデルによる反例。

θを固定してqだけ改善するなら対数尤度は変わらず、Lの上昇は事後KLの減少になる。θ・φの同時更新や全件和の改善で、各標本の尤度とKLの両改善まで主張しない。EMの旧θでの厳密事後との一致と、一般の変分・共有推定器による近似の違いも独自に区別した。ELBOを導入すること自体が訓練の成功や計算容易性を無条件に保証するわけではない。

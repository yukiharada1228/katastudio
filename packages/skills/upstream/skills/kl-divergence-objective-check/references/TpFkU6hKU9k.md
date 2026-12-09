# KLの定義・距離との違い・情報量とエネルギー

AIcia Solid Project [生成モデルに潜入 第3回](https://www.youtube.com/watch?v=TpFkU6hKU9k)。2026-12-01、字幕1〜1682秒・678行を全文精読。音声付き全編視聴・全映像の照合は未実施。自動字幕を逐語転載せず独自に整理した。

[157秒](https://www.youtube.com/watch?v=TpFkU6hKU9k&t=157s)からKLの密度による定義。[202秒](https://www.youtube.com/watch?v=TpFkU6hKU9k&t=202s)から多次元変数と全領域の積分。[281秒](https://www.youtube.com/watch?v=TpFkU6hKU9k&t=281s)から記号についての補足。[409秒](https://www.youtube.com/watch?v=TpFkU6hKU9k&t=409s)から左の分布で期待値を取る覚え方。[484秒](https://www.youtube.com/watch?v=TpFkU6hKU9k&t=484s)から非負性と一致時の0。[589秒](https://www.youtube.com/watch?v=TpFkU6hKU9k&t=589s)から対称性・三角不等式との違い。[654秒](https://www.youtube.com/watch?v=TpFkU6hKU9k&t=654s)から情報幾何のピタゴラスの直感。[730秒](https://www.youtube.com/watch?v=TpFkU6hKU9k&t=730s)から最小点近くの二次近似。[864秒](https://www.youtube.com/watch?v=TpFkU6hKU9k&t=864s)から数学的興味と学習への利用の区別。[1062秒](https://www.youtube.com/watch?v=TpFkU6hKU9k&t=1062s)からlog比を情報量の差として読む。[1126秒](https://www.youtube.com/watch?v=TpFkU6hKU9k&t=1126s)から離散の宝くじの例。[1241秒](https://www.youtube.com/watch?v=TpFkU6hKU9k&t=1241s)から同じPで取った情報量の期待値の差。[1353秒](https://www.youtube.com/watch?v=TpFkU6hKU9k&t=1353s)からBoltzmann分布とエネルギー。[1410秒](https://www.youtube.com/watch?v=TpFkU6hKU9k&t=1410s)から規格化定数と負のlog。[1513秒](https://www.youtube.com/watch?v=TpFkU6hKU9k&t=1513s)から三つの観点のまとめ。

動画は連続密度のD(P||Q)=∫p log(p/q)を定義し、左側のPで平均する覚え方、非負・一致時0、対称性と三角不等式の不成立を説明する。二次近似、情報量の期待値の差、Boltzmann分布の負のlogからエネルギーを読む観点も提示する。記号の由来の説明は登壇者の推測で、歴史的事実として記録しない。非負性の証明自体は本編で省略されている。

独自の計算: P=(0.9,0.1)、Q=(0.5,0.5)ならD(P||Q)=0.9 log1.8+0.1 log0.2≈0.368064、逆は0.5 log(5/9)+0.5 log5≈0.510826。Bernoulliの成功確率を0.1、0.2、0.3とした三分布ではD(0.1||0.3)≈0.116322がD(0.1||0.2)+D(0.2||0.3)≈0.062422より大きく、三角不等式が破れる。

0の独自補足: 有限離散ではp=0の項は0、p>0/q=0なら∞。連続では密度の孤立した0だけで発散を断定せず、Pが正の質量を置く領域をQが覆うかとlog比の可積分性を調べる。densityはpoint probabilityではなく、有限標本平均は必ず非負になるわけでもない。例えばQ=(0.5,0.5)に対するP=(0.9,0.1)の一標本が第2成分ならlog(0.1/0.5)<0となるが、母集団平均は上の正の値。

同じPによるH(P,Q)−H(P)という表現には、差を取る両項の有限性が必要。両者を別々の分布で平均しない。固定PについてのNLL最小化の定数差と、P自体も更新する場合を分ける。Uniform[0,a]の微分エントロピーlog aはa<1なら負になる。両分布を同じ可逆変換で写すとKLの比ではJacobianが消えるが、微分エントロピーは変わり得る。連続密度と点質量からなる経験分布は異なる測度であり、そのKLの有限性を仮定せず標本NLLを使う。

二次近似を独自に限定する。有限離散でp_i>0、Σh_i=0、十分小さいhなら−Σp_i log(1+h_i/p_i)=1/2 Σh_i²/p_i+高次項となる。線形項はΣh_i=0で消える。一般の正規な滑らかな族ではFisher情報の局所二次形式になり、大域のユークリッド距離や最小二乗法と同じではない。最小値0だけでは曲率の正定値性は決まらず、例えばf(t)=t⁴も最小0だが二次項は0。動画の情報幾何の直交・ピタゴラスは特定の幾何構造と条件が必要なため、任意のP,Q,Rの等式としては採用しない。

独自のエネルギー整理: 同じβを持つp=e^(−βEp)/Zp、q=e^(−βEq)/ZqならD(P||Q)=β E_P[Eq−Ep]+log Zq−log Zp。パラメータを学習する時にlog Zを落とすと目的が変わる。Eへ定数cを加えるとZはe^(−βc)倍になり分布が不変で、単なるエネルギー差とKLを同一視できない。ここでは正規化済みの小さい有限例を検算し、物理系や生成モデルの訓練はしていない。

補足の照合: [Shaliziの講義28](https://stat.cmu.edu/~cshalizi/754/2006/notes/lecture-28.pdf)の§28.2–28.2.1で、非負性、距離との違い、同じ基準でのcross-entropy分解を本文で確認した。[Ollivierらの原論文](https://www.jmlr.org/papers/volume18/14-467/14-467.pdf)§2.1.2の式(2)で、滑らかな族の近傍に限定されたFisher情報による二次展開を確認した。これらを全節精読済み・動画の証明実施済みとは記録しない。

# ボルツマンマシンの正負の相と学習勾配

AIcia Solid Project [生成モデルに潜入 第7回](https://www.youtube.com/watch?v=Yv5NQMLXZe4)。2026-12-01、字幕0〜3170秒・1272行を全文精読。1607秒・2528秒の代表映像を確認し、エネルギー差の符号と制限付き分配関数を照合した。音声付き全編視聴・全図表照合は未実施。自動字幕を逐語転載せず独自に整理した。

[71秒](https://www.youtube.com/watch?v=Yv5NQMLXZe4&t=71s)からBoltzmann分布と分配関数の復習。[199秒](https://www.youtube.com/watch?v=Yv5NQMLXZe4&t=199s)からユニット・結合・エネルギー。[494秒](https://www.youtube.com/watch?v=Yv5NQMLXZe4&t=494s)から閾値を対角の係数へ吸収。[608秒](https://www.youtube.com/watch?v=Yv5NQMLXZe4&t=608s)から等確率のone-hot復元を学ぶ目標。[724秒](https://www.youtube.com/watch?v=Yv5NQMLXZe4&t=724s)からKLと自由・クランプの分布。[876秒](https://www.youtube.com/watch?v=Yv5NQMLXZe4&t=876s)から同時オン確率の差による更新。[1097秒](https://www.youtube.com/watch?v=Yv5NQMLXZe4&t=1097s)からシミュレーションで確率を推定。[1237秒](https://www.youtube.com/watch?v=Yv5NQMLXZe4&t=1237s)から時間平均の説明。[1322秒](https://www.youtube.com/watch?v=Yv5NQMLXZe4&t=1322s)から熱平衡と有限時間の近似。[1449秒](https://www.youtube.com/watch?v=Yv5NQMLXZe4&t=1449s)から具体的な学習手順。[1494秒](https://www.youtube.com/watch?v=Yv5NQMLXZe4&t=1494s)からエネルギー差による確率更新。[1681秒](https://www.youtube.com/watch?v=Yv5NQMLXZe4&t=1681s)から可視を固定し隠れを動かす。[1799秒](https://www.youtube.com/watch?v=Yv5NQMLXZe4&t=1799s)から各クランプパターンの集計。[1860秒](https://www.youtube.com/watch?v=Yv5NQMLXZe4&t=1860s)から推定統計からのパラメータ更新。[1958秒](https://www.youtube.com/watch?v=Yv5NQMLXZe4&t=1958s)からノイズとsign更新等の補足。[2098秒](https://www.youtube.com/watch?v=Yv5NQMLXZe4&t=2098s)から勾配の導出。[2363秒](https://www.youtube.com/watch?v=Yv5NQMLXZe4&t=2363s)からKLとクランプした状態の和。[2479秒](https://www.youtube.com/watch?v=Yv5NQMLXZe4&t=2479s)から制限付き分配関数の定義。[2591秒](https://www.youtube.com/watch?v=Yv5NQMLXZe4&t=2591s)から分配関数の比への変形。[2718秒](https://www.youtube.com/watch?v=Yv5NQMLXZe4&t=2718s)からlog分配関数の微分。[2918秒](https://www.youtube.com/watch?v=Yv5NQMLXZe4&t=2918s)から期待値と同時オン確率への整理。

動画は、可視をクランプする相と自由に動かす相で同時オンの統計を比較し、パラメータを更新する方針を説明する。熱平衡のシミュレーション、エネルギー差をsigmoidへ入れる更新、統計の推定、ノイズを入れたクランプやsign更新、log分配関数の微分を通した期待値の導出まで扱う。1607秒の代表映像ではΔE=E_off−E_onとσ(ΔE/T)という符号を確認した。

独自整理では可視v、隠れh、固定データ分布d(v)、モデルpα(v,h)を分ける。目標G=D(d||pα(v))に対し、正の相はrα(v,h)=d(v)pα(h|v)。各観測をdで重み付けした条件付き分布の混合であり、パラメータに依存する。尤度から∂αG=(E_positive[∂αE]−E_negative[∂αE])/Tと導く。wの−s_i s_jと閾値の+s_iの係数から符号が逆になり、biasを使う場合にも注意する。温度を固定したこの式の1/Tは、一定なら学習率へ吸収できる。

重要な限定: 2528秒の代表映像では、クランプした許容パターン全部を一つのZで正規化する分布が使われ、その後log Z′−log Zへ変形されている。この制限付き分布は一般には上のd(v)pα(h|v)と一致しない。A内の各パターンの重みはZ_v/Σ_A Z_vとなり、動画冒頭の等確率の目標と一致するには追加条件が要る。Skillではこの変形を一般の可視KLの証明として使わず、別目的として区別した。

独自の反例: 隠れなし二値二ユニットでE=−13s1s2+5s1+5s2、T=1。許容集合A={00,11}とする。相対重みは00:1、01と10:exp(−5)、11:exp(3)。モデルのA内の条件付き頻度は約(0.0474,0.9526)で、一様なd=(1/2,1/2)と違う。制限付き目的−log p(A)は約0.000639でも、A内を一様にした可視KLは約0.856079と残る。両目的で微分が正負の期待値差の形になることは、期待値を取る分布が同じことを意味しない。

更新を独自に限定する。一状態の各条件付き確率が正しくても、全結合ユニットを古い状態から並列更新する遷移が同じ定常分布を持つとは限らない。一ユニットずつのGibbsまたは条件付き独立なブロックで確認する。正の相で隠れ内結合がなければ、可視を全て固定した後の隠れの独立性を使える。鎖の時間平均は独立標本とは限らず、burn-in、混合、系列相関、温度とパラメータの変更を区別する。有限更新のたびにKLが単調減少するという保証にはしない。

資料の補足照合: [Ackley・Hinton・Sejnowski (1985)原論文](https://www.cs.utoronto.ca/~hinton/absps/cogscibm.pdf)§3.1–3.2とAppendixを本文で確認し、Appendixの印刷頁166–167は式を画像でも確認した。原論文は固定した可視データ分布に対するKLから勾配を導き、クランプ時と自由時の隠れ条件付きが一致する性質を使う。§4.1の温度・統計収集・ノイズとsign更新の手順も照合した。原論文全編を精読した記録ではない。

上の分布の区別、勾配、単一更新と同時更新の定常性を小さい有限モデルで全列挙・有限差分により検算した。原著のencoder訓練、MCMCの実用的収束、生成性能の再現はしていない。

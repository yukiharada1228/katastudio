# 最適輸送による分布の距離を点検する

AIcia Solid Project [生成モデルに潜入 第17回](https://www.youtube.com/watch?v=pLTt6lTGRCI)。2026-12-01、字幕0〜1509秒・615行を全文精読。音声付き全編視聴・全図表の照合は未実施。自動字幕を逐語転載せず独自に整理した。

[119秒](https://www.youtube.com/watch?v=pLTt6lTGRCI&t=119s)から離散分布のKLと支持の制約。[258秒](https://www.youtube.com/watch?v=pLTt6lTGRCI&t=258s)から歪んだサイコロの例。[389秒](https://www.youtube.com/watch?v=pLTt6lTGRCI&t=389s)から土砂を運ぶ費用の問題。[520秒](https://www.youtube.com/watch?v=pLTt6lTGRCI&t=520s)から確率分布と輸送計画。[597秒](https://www.youtube.com/watch?v=pLTt6lTGRCI&t=597s)から二つの周辺制約。[683秒](https://www.youtube.com/watch?v=pLTt6lTGRCI&t=683s)から計画の全費用。[810秒](https://www.youtube.com/watch?v=pLTt6lTGRCI&t=810s)から距離を費用にしたW1。[940秒](https://www.youtube.com/watch?v=pLTt6lTGRCI&t=940s)から距離の公理。[1096秒](https://www.youtube.com/watch?v=pLTt6lTGRCI&t=1096s)から一般の次数pへの拡張。[1161秒](https://www.youtube.com/watch?v=pLTt6lTGRCI&t=1161s)から一点分布の距離。[1271秒](https://www.youtube.com/watch?v=pLTt6lTGRCI&t=1271s)からサイコロのW1の計算。

動画はKLが支持や確率の比に依存し、点の幾何学的な距離を直接反映しない例を示し、輸送の費用・計画・出発と到着の周辺制約からWasserstein距離を導入する。W1と一般の次数p、距離の公理、一点分布とサイコロの例を扱う。

独自整理: 離散計画π_ij≥0の行和がp_i、列和がq_jとなる。費用cの最小値が一般にmetricとは限らず、基礎距離dとp≥1に対して、W_p=(inf E d^p)^(1/p)を使う。有限なp次モーメントの範囲で有限性を扱い、「支持が違っても無限にはならない」という説明を任意の重い裾へ一般化しない。輸送計画は質量を分割でき、決定的な全単射とも最寄りの対応とも別である。

一点分布ではW_p(δx,δy)=d(x,y)。サイコロ例は基礎距離|i−j|の下で0.4,2,1.6を再計算できる。基礎距離をラベルの不一致だけで決めれば違う評価になる。比較の目的と尺度を明示する。P=Qでも独立に取った二標本の距離平均は一般に0でなく、最適輸送の代用にはならない。

一次資料の補足: [Wasserstein GAN](https://arxiv.org/abs/1701.07875)§2の定義と§3の双対式を該当本文で照合した。動画の基本的な定義を補い、輸送計画・有限モーメント・根の扱いと独自検算を区別している。原著全編の精読ではない。

独自検算では有限計画の制約と最小費用を列挙し、一次元CDFの積分およびLipschitzな双対関数と照合する。一般の輸送solverや高次元標本推定の性能評価は未実施。

# ベルマン期待方程式の分解と時間の前提

AIcia Solid Project [動画](https://www.youtube.com/watch?v=7nRgyYjMpas)。2026-12-01、取得済み字幕0〜2400秒を全文精読。音声付き全編視聴・映像の全図照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[22秒](https://www.youtube.com/watch?v=7nRgyYjMpas&t=22s)から期待方程式と最適方程式、[106秒](https://www.youtube.com/watch?v=7nRgyYjMpas&t=106s)から今回は式の意味を扱うという範囲を説明する。[187秒](https://www.youtube.com/watch?v=7nRgyYjMpas&t=187s)から遷移と報酬、[245秒](https://www.youtube.com/watch?v=7nRgyYjMpas&t=245s)から方策、[359秒](https://www.youtube.com/watch?v=7nRgyYjMpas&t=359s)から収益と割引、[415秒](https://www.youtube.com/watch?v=7nRgyYjMpas&t=415s)からV・Qの記号を復習する。

[612秒](https://www.youtube.com/watch?v=7nRgyYjMpas&t=612s)から次に起こることと収益のγによる括り出し、[692秒](https://www.youtube.com/watch?v=7nRgyYjMpas&t=692s)から状態の次の行動で場合分けし、[827秒](https://www.youtube.com/watch?v=7nRgyYjMpas&t=827s)からV^π(s)=Σ_aπ(a|s)Q^π(s,a)を説明する。[929秒](https://www.youtube.com/watch?v=7nRgyYjMpas&t=929s)から行動の次の報酬と状態、[1034秒](https://www.youtube.com/watch?v=7nRgyYjMpas&t=1034s)から即時報酬の期待値、[1107秒](https://www.youtube.com/watch?v=7nRgyYjMpas&t=1107s)から次状態の価値、[1227秒](https://www.youtube.com/watch?v=7nRgyYjMpas&t=1227s)からγが一回掛かる理由を扱う。

[1567秒](https://www.youtube.com/watch?v=7nRgyYjMpas&t=1567s)から二つの関係を合成してVの方程式、[1693秒](https://www.youtube.com/watch?v=7nRgyYjMpas&t=1693s)からQの方程式、[1841秒](https://www.youtube.com/watch?v=7nRgyYjMpas&t=1841s)から条件付き期待値を使う導出、[2081秒](https://www.youtube.com/watch?v=7nRgyYjMpas&t=2081s)から時間をずらすと同じ価値にならない期限付き課題を補足する。末尾はまとめと次回案内。

独自補足・修正: 動画の「2歩」は状態→行動→次状態という説明上の分解であり、環境の2時点分の有限先読みで将来を切る意味ではない。G_t=R_{t+1}+γG_{t+1}、マルコフ性、定常な環境と方策、可積分性の下で一段の自己整合式を得る。即時報酬の期待値と次状態の価値の期待値を足す分解には、報酬と次状態の独立性は不要。線形性からr̄(s,a)+γΣP(s′|s,a)V(s′)と書ける。ただし環境の同時分布全体が二つの周辺分布だけで決まるわけではない。

期限付きの場合に時間差を無視する近似を必須とせず、V_tとV_{t+1}を区別した有限期間の方程式を使う。最後の価値を境界条件で与え、時刻も状態へ含めればマルコフな表現が可能。固定方策の連立一次方程式と、任意の候補に右辺を適用するbackupを区別し、候補が既に等式を満たすとはしない。

定義は[Sutton・Barto第2版の2014–2015年草稿](https://web.stanford.edu/class/psych209/Readings/SuttonBartoIPRLBook2ndEd.pdf)の§3.7–3.8と照合。有限期間の再帰は[MIT 2.997 Lecture Note 1 §4, p.4](https://ocw.mit.edu/courses/2-997-decision-making-in-large-scale-systems-spring-2004/77727e6f132afde10dbb50d12613f518_lec_1_v2.pdf)の式(7)と境界を画像でも確認し、費用最小化から報酬最大化へ読み替えた。独自の有限MDPで期待・最適backup、同点方策、時間別の価値を検算した。著者コード・実データ・モデル訓練の検証は未実施。

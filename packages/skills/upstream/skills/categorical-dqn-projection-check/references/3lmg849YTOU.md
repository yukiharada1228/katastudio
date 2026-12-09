# Categorical DQNの分布標的と確率投影

AIcia Solid Project [強化学習第39回](https://www.youtube.com/watch?v=3lmg849YTOU)。2026-12-01、取得済み字幕0〜1464秒・640行を全文精読。音声付き全編視聴・動画の全図照合は未実施。自動字幕の誤認識は逐語引用しない。

[64秒](https://www.youtube.com/watch?v=3lmg849YTOU&t=64s)から原論文の紹介。[188秒](https://www.youtube.com/watch?v=3lmg849YTOU&t=188s)から実験結果。[258秒](https://www.youtube.com/watch?v=3lmg849YTOU&t=258s)からQと収益の期待値。[280秒](https://www.youtube.com/watch?v=3lmg849YTOU&t=280s)から収益を確率変数として扱う。[321秒](https://www.youtube.com/watch?v=3lmg849YTOU&t=321s)から収益分布の学習。[362秒](https://www.youtube.com/watch?v=3lmg849YTOU&t=362s)から通常のQ学習の復習。[415秒](https://www.youtube.com/watch?v=3lmg849YTOU&t=415s)からTD誤差への説明。[508秒](https://www.youtube.com/watch?v=3lmg849YTOU&t=508s)から固定支持点の近似。[583秒](https://www.youtube.com/watch?v=3lmg849YTOU&t=583s)から行動ごとのatom確率。[629秒](https://www.youtube.com/watch?v=3lmg849YTOU&t=629s)から遷移から作る標的。[673秒](https://www.youtube.com/watch?v=3lmg849YTOU&t=673s)からKLへの回帰。[726秒](https://www.youtube.com/watch?v=3lmg849YTOU&t=726s)から平均Qによる行動選択。[747秒](https://www.youtube.com/watch?v=3lmg849YTOU&t=747s)から分布から期待値を計算。[849秒](https://www.youtube.com/watch?v=3lmg849YTOU&t=849s)から次状態の分布の変換。[930秒](https://www.youtube.com/watch?v=3lmg849YTOU&t=930s)から隣接支持点への質量の割当て。[966秒](https://www.youtube.com/watch?v=3lmg849YTOU&t=966s)から行動選択が切り替わる問題。[1013秒](https://www.youtube.com/watch?v=3lmg849YTOU&t=1013s)から性能に関する仮説。[1036秒](https://www.youtube.com/watch?v=3lmg849YTOU&t=1036s)から部分観測への考察。[1085秒](https://www.youtube.com/watch?v=3lmg849YTOU&t=1085s)から複数の山を表現する考察。[1131秒](https://www.youtube.com/watch?v=3lmg849YTOU&t=1131s)から支持範囲の制限。[1174秒](https://www.youtube.com/watch?v=3lmg849YTOU&t=1174s)から離散分布とKLの考察。[1237秒](https://www.youtube.com/watch?v=3lmg849YTOU&t=1237s)から分布Bellman最適作用素の不安定性。[1255秒](https://www.youtube.com/watch?v=3lmg849YTOU&t=1255s)からgreedyの切替と収束。[1425秒](https://www.youtube.com/watch?v=3lmg849YTOU&t=1425s)から理論の補足。

[Bellemareほかの原論文](https://proceedings.mlr.press/v70/bellemare17a/bellemare17a.pdf)§3.3–4.2、Lemma 3・制御の議論・式(7)・Algorithm 1をPDF本文で照合。固定支持点の確率を出し、平均で選んだ次行動の分布をr+γzへ移し、端をclipし、隣接atomへ質量を投影してcross-entropyで学ぶ。原版のtargetを使う選択と、Double DQNのonline選択を組み合わせた版を区別する。

独自補足: 固定した有限支持点は表現の近似で、真の収益Gが文字通りその値しか取らないという環境仮定ではない。各行動のatom軸でsoftmaxし、Q=Σ_i z_i p_iで平均を求める。行動とatomの全出力を一緒にsoftmaxしたり、最頻atomや最大確率の行動を平均Qの代わりに使ったりしない。C51の51点・範囲[−10,10]は設定例で、収益の単位・報酬clip・γを変えれば見直す。

投影は各元質量p_jを、変換後のt_j=clip(r+γ_eff z_j,V_min,V_max)、b_j=(t_j−V_min)/Δzへ対応させる。l=floor(b)、u=ceil(b)が違えばp_j(u−b)とp_j(b−l)を加算。同じならその点へp_jを全量加える。原論文Algorithm 1の二項の表記をl=uへそのまま代入すると両方0になるので、同一点と両端の実装を独自に補足した。複数の質量が同じindexへ落ちる場合も累積する。

独自例: 支持点(−2,0,2)、次分布(0.2,0.5,0.3)、r=0.5、γ=0.5では投影結果(0.05,0.6,0.35)、平均0.6。範囲内ではこの線形配分が変換後の平均を保つが、r=10の終端を投影すると全質量が2へ落ち、平均は10でなく2になる。真の終端は次状態を評価せず、報酬の一点質量を投影すればよい。0×NaNを使って無効な次状態を消さない。

標的mを固定するとD_KL(m||p)=Σm log m−Σm log pなので、cross-entropyのlogit勾配はp−m。KLの向き・標的のstop-gradientを区別し、KLを一般の対称距離の二乗とは呼ばない。確率的な終端報酬±1なら真のQ=0でも標本TD誤差は±1で、常に0ではない。一遷移の標的は全環境に関する厳密分布でなく、標本による更新。

分布の幅や多峰性は収益のばらつきを表せるが、単体の分布が未知Qに関するBayes posteriorや信頼区間とは限らない。平均greedyを使うC51はそれだけでリスク回避になるわけではない。支持のclipは学習を抑制できても真の順位を変え得る。独自例で即時報酬4の行動と、確率0.1で1000・0.9で−1の行動を比べると、真の平均は4対99.1だが[−10,10]へのclip後の平均は4対0.1になる。分布を扱えば外れ値の影響が常に無いとはしない。

固定方策での分布Bellman作用素の最大Wasserstein距離に関する縮小性と、greedyで方策が切り替わる制御、固定支持とKL回帰の実装を区別する。独自の二状態例で終端行動a1=0、a2が±1+0.1を等確率とし、a2の推定を±1−0.1へ少しずらすと、平均greedyがa2からa1へ切り替わる。γ=0.9で入力の最大W1差0.2に対し親の更新後の差0.9となり、分布制御の縮小性を一般に使えない。固定したa2を使う同例では0.18となる。この違いは、通常の表形式の平均Bellman最適作用素の縮小性を否定するものではない。

原論文の性能理由の考察を一般の収束やPOMDP解決の証明にはしない。小さい独自配列で投影・質量・平均・logit勾配・終端・範囲外と制御の例を検算した。原著コード・Atari・深層モデル訓練・性能再現は未実施。

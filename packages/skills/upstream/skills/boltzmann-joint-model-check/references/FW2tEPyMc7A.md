# 二値ボルツマンマシンの状態・分布・条件付き予測

AIcia Solid Project [生成モデルに潜入 第6回](https://www.youtube.com/watch?v=FW2tEPyMc7A)。2026-12-01、取得済み字幕0〜2161秒・896行を全文精読。音声付き全編視聴・全図や数表の照合は未実施。自動字幕を逐語転載せず独自に整理した。

[56秒](https://www.youtube.com/watch?v=FW2tEPyMc7A&t=56s)から1985年論文と歴史的背景。[121秒](https://www.youtube.com/watch?v=FW2tEPyMc7A&t=121s)からユニットとリンク。[258秒](https://www.youtube.com/watch?v=FW2tEPyMc7A&t=258s)から出現するパターンの分布を変える目的。[333秒](https://www.youtube.com/watch?v=FW2tEPyMc7A&t=333s)から小さい符号化課題。[563秒](https://www.youtube.com/watch?v=FW2tEPyMc7A&t=563s)から分布学習と評価の難しさ。[882秒](https://www.youtube.com/watch?v=FW2tEPyMc7A&t=882s)からBoltzmann分布。[1015秒](https://www.youtube.com/watch?v=FW2tEPyMc7A&t=1015s)から三群のネットワーク。[1097秒](https://www.youtube.com/watch?v=FW2tEPyMc7A&t=1097s)から0/1の状態変数。[1111秒](https://www.youtube.com/watch?v=FW2tEPyMc7A&t=1111s)から結合のパラメータと符号。[1142秒](https://www.youtube.com/watch?v=FW2tEPyMc7A&t=1142s)から可視x,yと隠れzの整理。[1209秒](https://www.youtube.com/watch?v=FW2tEPyMc7A&t=1209s)からエネルギーの定義。[1286秒](https://www.youtube.com/watch?v=FW2tEPyMc7A&t=1286s)から同時分布と周辺分布。[1375秒](https://www.youtube.com/watch?v=FW2tEPyMc7A&t=1375s)からエネルギーと出現しやすさ。[1449秒](https://www.youtube.com/watch?v=FW2tEPyMc7A&t=1449s)から条件付きMAPによる評価。[1572秒](https://www.youtube.com/watch?v=FW2tEPyMc7A&t=1572s)から学習後のリンクと符号の説明。[1800秒](https://www.youtube.com/watch?v=FW2tEPyMc7A&t=1800s)から隠れ状態による符号化。[1880秒](https://www.youtube.com/watch?v=FW2tEPyMc7A&t=1880s)からより大きい課題の紹介。[1968秒](https://www.youtube.com/watch?v=FW2tEPyMc7A&t=1968s)からオン・オフの説明の補足。

動画は小さい符号化課題を通して、ユニットの状態へエネルギーを割り当て、望むパターンの確率を高める分布学習を説明する。入力x、出力y、隠れzからなる三群の例を用い、p(x,y)を学んでp(y|x)の最大状態による復元で評価する。隠れ状態がコードとして働くことや、隠れユニット数と学習の難しさにも触れる。紹介された正解率や実験数は動画による原研究の紹介で、こちらでの実験再現や図表全件照合ではない。

エネルギーは0/1状態でE=−Σ_(i,j)∈C w_ij s_i s_j+Σ_i θ_i s_i、p(s)=exp(−E/T)/Zと独自に書き直した。対称行列式なら辺の二重計数を1/2で除き、biasは閾値の符号を反転する。低いエネルギーは一状態あたりの高い確率に対応するが、複数の隠れ状態を足した周辺質量は別。有限温度・有限エネルギーでは各状態の確率は正で、強い抑制を厳密な禁止と扱わない。

局所条件付き分布を独自に導出するとp(s_i=1|s_−i)=σ((Σ_jw_ij s_j−θ_i)/T)。0/1表現では隣接状態0からの積w_ij s_jは0であり、単純に「負の辺はオフをオンへ反転する信号」とする説明を式へ移さない。spinの±1表現や閾値の寄与を混ぜず、複数の入力と閾値を合算する。動画末尾の赤青の投票の説明は直感として読み、一本の辺から状態が確定するルールにはしない。

隠れzはΣ_zで周辺化する。固定xでE(y=0,z)=(0,10)、E(y=1,z)=(0.5,0.5)、T=1の独自例では同時MAPのyは0だが、周辺質量は1+exp(−10)<2exp(−0.5)なので条件付きMAPは1。F(x,y)=−T logΣ_z exp(−E/T)とmin_z Eを区別すれば、この差を説明できる。全体のZが条件付き比で消えることと、残る隠れの和が計算できることも別である。

復元のargmax正解率と生成分布を独自に区別した。二つの入力についてp(y=x|x)=0.99を共通に持たせても、p(x)が(0.5,0.5)の場合と(0.999,0.001)の場合で生成頻度は異なる。両方でMAPは全入力に正解しても、同時分布の被覆や入力頻度を評価したことにはならない。二値隠れH個の決定的符号がV個の入力を区別する必要条件2^H≥Vも、学習成功や一意な意味の十分条件ではない。

一次資料の補足として[Ackley・Hinton・Sejnowski (1985)原論文](https://www.cs.utoronto.ca/~hinton/absps/cogscibm.pdf)の著者、§2・式(1)、§2.1–2.2で、対称結合、0/1状態と閾値、局所のエネルギー差と確率更新を本文で照合した。原論文全編・後半実験の全図表を照合した記録ではない。独自の有限状態検算を行い、原著の学習・実験・生成モデルの性能は再現していない。

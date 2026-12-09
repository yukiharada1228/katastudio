# ICMの特徴予測・内発報酬と本来の目標

AIcia Solid Project [強化学習第37回](https://www.youtube.com/watch?v=5xwwIwZ9--I)。2026-12-01、取得済み字幕0〜2261秒・938行を全文精読。音声付き全編視聴・動画の全図照合は未実施。自動字幕の誤認識は逐語引用しない。

[67秒](https://www.youtube.com/watch?v=5xwwIwZ9--I&t=67s)から原論文の紹介。[238秒](https://www.youtube.com/watch?v=5xwwIwZ9--I&t=238s)から疎な外発報酬という課題。[337秒](https://www.youtube.com/watch?v=5xwwIwZ9--I&t=337s)から内発的な動機。[387秒](https://www.youtube.com/watch?v=5xwwIwZ9--I&t=387s)から実験の紹介。[472秒](https://www.youtube.com/watch?v=5xwwIwZ9--I&t=472s)からDoomの目標と報酬。[541秒](https://www.youtube.com/watch?v=5xwwIwZ9--I&t=541s)から長い経路と行動反復。[593秒](https://www.youtube.com/watch?v=5xwwIwZ9--I&t=593s)から探索で報酬へ届かない問題。[725秒](https://www.youtube.com/watch?v=5xwwIwZ9--I&t=725s)から報酬を最大化する方策。[764秒](https://www.youtube.com/watch?v=5xwwIwZ9--I&t=764s)から外発報酬と内発報酬の和。[947秒](https://www.youtube.com/watch?v=5xwwIwZ9--I&t=947s)から予測誤差による定量化。[1041秒](https://www.youtube.com/watch?v=5xwwIwZ9--I&t=1041s)から停滞と探索への説明。[1224秒](https://www.youtube.com/watch?v=5xwwIwZ9--I&t=1224s)から事前学習・追加学習とカリキュラム。[1272秒](https://www.youtube.com/watch?v=5xwwIwZ9--I&t=1272s)から好奇心による事前学習。[1362秒](https://www.youtube.com/watch?v=5xwwIwZ9--I&t=1362s)から易しい課題から学ぶ発想。[1498秒](https://www.youtube.com/watch?v=5xwwIwZ9--I&t=1498s)から内発報酬の計算。[1517秒](https://www.youtube.com/watch?v=5xwwIwZ9--I&t=1517s)から画素予測と無関係な動き。[1601秒](https://www.youtube.com/watch?v=5xwwIwZ9--I&t=1601s)から特徴空間での予測。[1693秒](https://www.youtube.com/watch?v=5xwwIwZ9--I&t=1693s)から状態対から行動を予測。[1861秒](https://www.youtube.com/watch?v=5xwwIwZ9--I&t=1861s)から共有encoderと逆動力学。[1983秒](https://www.youtube.com/watch?v=5xwwIwZ9--I&t=1983s)から行動を入力する順動力学と二乗誤差。[2043秒](https://www.youtube.com/watch?v=5xwwIwZ9--I&t=2043s)から全体のまとめ。

[PathakほかのICML 2017原論文](https://proceedings.mlr.press/v70/pathak17a/pathak17a.pdf)§2.1・式(2)〜(7)をPDF本文で照合した。共有特徴φ(s_t),φ(s_t+1)から行動を当てる逆モデルと、φ(s_t),実行行動から次の特徴を当てる順モデルを学ぶ。内発報酬はη/2 times 次特徴の予測二乗誤差。逆予測の誤差を報酬にする方式ではない。論文は方策の勾配を順モデルへ伝えて自身に報酬を作る退化を避けると説明する。

原著公開コードも[commit 3e220c2のmodel.py](https://github.com/pathak22/noreward-rl/blob/3e220c2177fc253916f12d980957fc40579d577a/src/model.py#L268)と[a3c.py](https://github.com/pathak22/noreward-rl/blob/3e220c2177fc253916f12d980957fc40579d577a/src/a3c.py#L175)を取得して読んだ。StateActionPredictorは同じencoderで両観測を処理し、forward lossの次特徴側にstop_gradientは入っていない。報酬はpred_bonusで数値として取得され、actorの標本報酬と予測器のlossは別の勾配経路。この版のソースを読んだだけで、実行・学習・性能再現はしていない。次特徴をdetachする別実装を原著そのままと記さない。

独自補足: φのどちらの入力経路へ勾配を通すか、内発報酬をいつ計算するか、特徴軸のsum/meanとbatch平均を明記する。特徴次元dの二乗和と平均はd倍違うため、ηをそのままコピーしない。公開コードの288倍という尺度補正も、任意の特徴次元へ固定して移植しない。動画の割引を省いた説明に対して、同commitのconstants.pyではGAMMA=0.99、a3c.pyのreturn計算で利用していることを確認した。γ=1をICMの必須条件にしない。

予測誤差を未知の状態の完全な尺度とはしない。学習不足、確率的遷移、部分観測、特徴の尺度変更でも増える。独自の例として状態(x,n)、行動u∈{−1,1}、x′=x+u、n′が独立に±Mなら、特徴が(x,n)をそのまま残しても逆モデルはx′−xで行動を正確に判別できる。順モデルがn′の平均0を最適に予測しても、その成分の期待二乗誤差M²は残る。逆問題を解けることだけで、ノイズ特徴を必ず除去した証明にはならない。

独自の尺度の確認: φ_c=cφ、逆モデルの入力を1/cで補正、順モデルをf_c(cφ,u)=c f(φ,u)とすれば、逆分類を保ちながら内発報酬はc²倍になる。逆分類精度だけを見ても、報酬の大きさや表現の安定性は検証できない。行動がほぼ一種類しかないデータや、複数行動が同じ遷移になる状態では、逆問題自体にも識別の限界がある。

外発報酬へ内発報酬を足せば、一般に最大化する目的も変わる。独自の二選択例で、即時の外発報酬1の終端と、外発報酬0だが内発報酬0.2が20手続く経路を比べると、γ=0.9で後者の内発returnは約1.75685となる。これは元の課題の成功と好奇心が一致しない例であり、一般に最適方策を保存する報酬整形とは限らない。

事前学習と追加学習では、外発報酬の有無、転送する方策・value・encoder・順逆モデル・optimizer状態、探索予算を別々に記録する。同じ総環境stepでのscratchとの比較と、元の外発return・到達率を評価する。「報酬なし」は外発報酬なしで、内発報酬まで0という意味ではない。予測誤差の減少、遠い場所への到達、未知の表現、本来の成功率を同じ指標にしない。

独自の小さい配列で順逆モデルと共有特徴の勾配、報酬とlossの尺度、ノイズと特徴の尺度変更、目的の不一致を検算した。原著コードの実行・Doom/Mario・CNNや方策の訓練・転移とタスク性能の再現は未実施。

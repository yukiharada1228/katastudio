# VAEの解析的KL・観測尤度と再パラメータ化

AIcia Solid Project [生成モデルに潜入 第9回](https://www.youtube.com/watch?v=wqmSkzDVKUE)。2026-12-01、字幕0〜2197秒・929行を全文精読。音声付き全編視聴・全映像や図表の照合は未実施。自動字幕を逐語転載せず独自に整理した。

[77秒](https://www.youtube.com/watch?v=wqmSkzDVKUE&t=77s)から原論文と時代背景。[247秒](https://www.youtube.com/watch?v=wqmSkzDVKUE&t=247s)から生成と推定をELBOで学習する枠組み。[306秒](https://www.youtube.com/watch?v=wqmSkzDVKUE&t=306s)から観測・潜在変数と生成の二段階。[456秒](https://www.youtube.com/watch?v=wqmSkzDVKUE&t=456s)から観測から潜在変数への推定。[500秒](https://www.youtube.com/watch?v=wqmSkzDVKUE&t=500s)からELBOと潜在空間の図。[608秒](https://www.youtube.com/watch?v=wqmSkzDVKUE&t=608s)から再構成と事前KLの分解。[719秒](https://www.youtube.com/watch?v=wqmSkzDVKUE&t=719s)から具体的な分布の設定。[768秒](https://www.youtube.com/watch?v=wqmSkzDVKUE&t=768s)から標準正規の固定事前。[815秒](https://www.youtube.com/watch?v=wqmSkzDVKUE&t=815s)からGaussian decoderの平均と分散。[889秒](https://www.youtube.com/watch?v=wqmSkzDVKUE&t=889s)からencoderの逆向きの分布。[920秒](https://www.youtube.com/watch?v=wqmSkzDVKUE&t=920s)から平均・log分散を出すネットワーク。[1059秒](https://www.youtube.com/watch?v=wqmSkzDVKUE&t=1059s)から期待値の勾配と再パラメータ化。[1146秒](https://www.youtube.com/watch?v=wqmSkzDVKUE&t=1146s)からGaussian同士のKLの計算。[1237秒](https://www.youtube.com/watch?v=wqmSkzDVKUE&t=1237s)から対角Gaussianの成分ごとの和。[1359秒](https://www.youtube.com/watch?v=wqmSkzDVKUE&t=1359s)からパラメータ依存の期待値。[1410秒](https://www.youtube.com/watch?v=wqmSkzDVKUE&t=1410s)からscoreによる勾配推定。[1475秒](https://www.youtube.com/watch?v=wqmSkzDVKUE&t=1475s)から別の乱数から変換して潜在標本を作る。[1534秒](https://www.youtube.com/watch?v=wqmSkzDVKUE&t=1534s)から微分可能なMonte Carlo推定。[1631秒](https://www.youtube.com/watch?v=wqmSkzDVKUE&t=1631s)からscore恒等式の導出。[1767秒](https://www.youtube.com/watch?v=wqmSkzDVKUE&t=1767s)から二つの推定法の分散の比較。[1995秒](https://www.youtube.com/watch?v=wqmSkzDVKUE&t=1995s)から定数関数の例。

動画は生成pθ(x|z)と推定qφ(z|x)をELBOで学習する枠組み、Gaussianの平均とlog分散を出すネットワーク、標準正規事前への解析的KL、再パラメータ化で期待値の勾配を取る方法を説明する。潜在空間の数字の配置は紹介された学習結果であり、こちらで生成した図ではない。10万標本対1標本という説明を、一般の全モデル・全推定器の速度や必要標本数の保証にはしない。

独自にq=N(μ,diag(exp ℓ))、σ=exp(ℓ/2)、z=μ+σ⊙ε、ε∼N(0,I)と整理。ℓはlog分散なのでexp ℓをそのまま標準偏差として掛けない。KL=1/2 Σ[μ²+exp ℓ−1−ℓ]で、μ=0・ℓ=0の時は0。encoderの出力次元J、decoderの出力次元D、潜在標本数とbatchを分け、イベント成分は和・潜在標本は平均・batchは両項で揃える。平均0の事前の対角性と、真の事後や観測周辺分布の独立性を混同しない。

Gaussian観測なら負のlog尤度は1/2 Σ[log(2π)+r+(x−m)²exp(−r)]。学習するrを落としてMSEだけにしない。二値観測にBernoulliを使う場合は別の尤度となる。訓練で評価する観測は固定し、decoderが指定するlog尤度を計算する。表示用に平均を出すことと、観測ノイズまで含めた生成標本を出すことも別。

期待値の微分の独自整理: 固定支持と交換条件等の下で、fがφに依存すればscore項にE_q[∂φ fφ]も加わる。再パラメータ化ではφに依存しないノイズを固定してgφとdecoderへ微分を通す。Gaussianのlog密度は変数xについて二次でも、非線形decoderの平均・分散をzの関数としたlog p(x|z)はzについて二次とは限らない。従って任意のネットワークで微分と積分を交換できる理由を「Gaussianだから」の一言で済ませない。

分散低減の独自反例: q=N(μ,1)、μ=0、f(z)=sin(kz)なら期待値のμ微分はk exp(−k²/2)。素朴なscore推定はz sin(kz)、経路推定はk cos(kz)。k=10ではそれぞれの分散はほぼ0.5と50で、後者が常に小さいという一般則にはならない。定数f=Cの例でも、score推定へbaseline Cを入れれば0にできる。動画の定数の説明は素朴な推定器と比べる直感として読む。

一次資料の補足: [Kingma–Welling原論文](https://arxiv.org/pdf/1312.6114)§2.4・§3、Appendix B/Cの該当式を本文で確認した。標準Gaussian事前、対角Gaussian推定、μ+σε、KLの閉形式を照合し、観測に応じてGaussianまたはBernoulliを使う区別も確認した。原論文全編の精読や原著実装の実行をした記録ではない。

検算は独自の小さい線形Gaussianモデルで、解析的期待値とGaussian求積、固定ノイズでの微分、KLとlossの尺度、推定分散の例を調べた。深層VAE・MNISTの訓練、性能や画像の再現は行っていない。

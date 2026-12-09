# Dueling Networkの中心化と価値の意味

AIcia Solid Project [強化学習第34回](https://www.youtube.com/watch?v=1nVjUeY1EWU)。2026-12-01、取得済み字幕0〜1097秒・464行を全文精読。音声付き全編視聴・映像の全図照合は未実施。自動字幕の誤認識は逐語引用しない。

[44秒](https://www.youtube.com/watch?v=1nVjUeY1EWU&t=44s)から原論文の紹介。[127秒](https://www.youtube.com/watch?v=1nVjUeY1EWU&t=127s)からQをVとAへ分ける発想。[176秒](https://www.youtube.com/watch?v=1nVjUeY1EWU&t=176s)から基準と差分としてのadvantage。[251秒](https://www.youtube.com/watch?v=1nVjUeY1EWU&t=251s)から価値100と差分の例。[334秒](https://www.youtube.com/watch?v=1nVjUeY1EWU&t=334s)から行動の差が小さい状態。[421秒](https://www.youtube.com/watch?v=1nVjUeY1EWU&t=421s)から共通の価値水準と小さい差。[505秒](https://www.youtube.com/watch?v=1nVjUeY1EWU&t=505s)から状態のデータを共通の水準へ使う発想。[585秒](https://www.youtube.com/watch?v=1nVjUeY1EWU&t=585s)から共有特徴と二つのstream。[614秒](https://www.youtube.com/watch?v=1nVjUeY1EWU&t=614s)からCNNの説明。[636秒](https://www.youtube.com/watch?v=1nVjUeY1EWU&t=636s)からVの一出力。[655秒](https://www.youtube.com/watch?v=1nVjUeY1EWU&t=655s)から行動数分のA出力。[703秒](https://www.youtube.com/watch?v=1nVjUeY1EWU&t=703s)からQを作りQの損失で学習。[755秒](https://www.youtube.com/watch?v=1nVjUeY1EWU&t=755s)からAの平均を引く合成。[780秒](https://www.youtube.com/watch?v=1nVjUeY1EWU&t=780s)からV+Aの不定性。[810秒](https://www.youtube.com/watch?v=1nVjUeY1EWU&t=810s)から定数を移す例。[838秒](https://www.youtube.com/watch?v=1nVjUeY1EWU&t=838s)から中心化とVの役割。[873秒](https://www.youtube.com/watch?v=1nVjUeY1EWU&t=873s)から合成したQによる学習。[995秒](https://www.youtube.com/watch?v=1nVjUeY1EWU&t=995s)からDouble DQN・PER・勾配clip。

[WangほかのICML 2016原論文](https://proceedings.mlr.press/v48/wangf16.pdf)§3の式(7)〜(9)をPDF本文で照合。平均を引く合成Q=V+A−mean(A)は二つのstreamをまとめるネットワークの一部で、VとAに別の教師ラベルを用意する方式ではない。maxを引く版と平均を引く版を区別する。DuelingはQの構成で、Double DQNの選択・評価の分離とは別の変更。

独自補足: 通常の方策価値のAπ=Qπ−VπではΣ_a π(a|s)Aπ(s,a)=0。一方、全行動の算術平均を引く構成ではV_hat=mean_a Q_hat、中心化後のA_hat=Q_hat−mean_a Q_hatになる。例えば一段で終わる状態の報酬が(2,6)なら、平均中心化のVは4、中心化後のAは(−2,2)。方策(0.9,0.1)のVπは2.4、Aπは(−0.4,3.6)であり同一ではない。最適なgreedyの価値6とも異なる。一般に平均したQの一段目の意味と、以後ずっと一様方策を継続する価値も混同しない。

Q=V+AではV→V+c、A→A−cでQが変わらない。平均を引けばVと中心化後の差分はQから定まるが、生のstream A→A+c(s)は依然Qを変えない。生のAの値やネットワークの全パラメータまで一意になったとはしない。学習すべき差が小さいという設計意図を、未観測の全行動が同じ価値と分かる保証や、常に行動数倍の効率改善という保証にしない。通常のQネットワークも特徴を共有できる。

独自の勾配整理: 行動数n、記録行動aのQに対して∂Q_a/∂V=1、∂Q_a/∂A_j=1[j=a]−1/n。選ばれていないA出力にも中心化経由の勾配があり、平均だけをdetachしてはいけない。一方、TD標的側は採用したDQN等の規約で勾配を止める。n=1なら中心化したAは0、Q=V、A経由の勾配は0。

batchの各行で行動軸だけを平均し、Vは(B,1)、Aは(B,n)の形を保つ。行動選択のための−∞maskを先にAへ混ぜて平均しない。可変合法行動集合の平均を採るなら、固定した全出力の平均とは別の構成として、onlineとtargetの規約をそろえる。

字幕のCNNの第3層は4×4という表記だったが、原論文§4.2では3×3・stride 1。図を全て確認したとはせず、サイズの再現が必要な場合は原論文の仕様を用いる。独自の小さい共有層・二streamの配列モデルで合成・勾配・不変性を検算した。原論文コード・Atari・CNNや深層モデルの訓練、性能再現は未実施。

# GANの実偽の目的・交互更新とモード崩壊

AIcia Solid Project [生成モデルに潜入 第10回](https://www.youtube.com/watch?v=PnwkEwccPEE)。2026-12-01、字幕0〜1496秒・635行を全文精読。音声付き全編視聴・全映像や図表の照合は未実施。自動字幕を逐語転載せず独自に整理した。

[31秒](https://www.youtube.com/watch?v=PnwkEwccPEE&t=31s)から原論文の紹介。[85秒](https://www.youtube.com/watch?v=PnwkEwccPEE&t=85s)から時代背景と生成方法。[144秒](https://www.youtube.com/watch?v=PnwkEwccPEE&t=144s)から生成例と評価の紹介。[208秒](https://www.youtube.com/watch?v=PnwkEwccPEE&t=208s)から生成器と識別器の役割。[243秒](https://www.youtube.com/watch?v=PnwkEwccPEE&t=243s)からノイズから生成するGと実偽を判断するD。[281秒](https://www.youtube.com/watch?v=PnwkEwccPEE&t=281s)から敵対的生成の比喩。[459秒](https://www.youtube.com/watch?v=PnwkEwccPEE&t=459s)から実標本・ノイズ・偽標本。[518秒](https://www.youtube.com/watch?v=PnwkEwccPEE&t=518s)から実偽を識別するDの学習。[564秒](https://www.youtube.com/watch?v=PnwkEwccPEE&t=564s)からDを固定してGを学習する。[630秒](https://www.youtube.com/watch?v=PnwkEwccPEE&t=630s)から新しいGに合わせてDを学習する。[740秒](https://www.youtube.com/watch?v=PnwkEwccPEE&t=740s)から目的関数の説明。[761秒](https://www.youtube.com/watch?v=PnwkEwccPEE&t=761s)からDの二値分類の尤度。[892秒](https://www.youtube.com/watch?v=PnwkEwccPEE&t=892s)からGのminimax目的。[955秒](https://www.youtube.com/watch?v=PnwkEwccPEE&t=955s)から非飽和の生成器目的と初期の勾配。[1017秒](https://www.youtube.com/watch?v=PnwkEwccPEE&t=1017s)からminimax表記と交互更新。[1115秒](https://www.youtube.com/watch?v=PnwkEwccPEE&t=1115s)からDの学習と更新比。[1248秒](https://www.youtube.com/watch?v=PnwkEwccPEE&t=1248s)からモード崩壊。[1368秒](https://www.youtube.com/watch?v=PnwkEwccPEE&t=1368s)から二つのモデルを同時に育てる難しさ。

動画はノイズを画像へ変換するGと、実データとGの出力を見分けるDを交互に学習する発想を説明する。Dの二値分類のlog尤度、Gのlog(1−D)最小化とlog D最大化、初期の勾配の違い、D/Gの更新比、モード崩壊を紹介する。歴史的なデータセットの評価・生成例は動画の紹介であり、こちらでの画像GANの実験再現ではない。

独自に、D=σ(a)を実側確率とした時、Dの最小化lossをsoftplus(−a_real)+softplus(a_fake)、Gの元の最小化lossを−softplus(a_fake)、non-saturatingをsoftplus(−a_fake)と整理した。Gの二つのlossのlogit微分は−DとD−1で、a=−20なら飽和の差が明瞭になる。同じ偽標本でも最適化方向とlossの符号を取り違えない。non-saturatingは元と同じ関数ではない。

D更新では偽標本からGへの勾配を切り、G更新ではDのパラメータを固定しつつ入力への微分を残す。重みの更新と内部の統計状態の更新も区別する。min_G max_Dはゲームの目的として数学的な意味がある。一方、有限ステップの交互更新が毎回内側maxを厳密に解くわけではない。動画の表記への注意はこの目的と手続きの区別として整理し、minimaxを単なる無意味な省略記法とは扱わない。

最適識別器を独自の有限分布で導く。各xのp log D+g log(1−D)をDで最大化すると、p+g>0でD*=p/(p+g)。実偽の重みが等しい時の式で、混合比を変える場合も確率は変わる。代入するとV*は−log4+2 JSD(p||g)となる。これを有限のニューラルネットや近似更新の大域収束保証にはしない。Dが常に1/2でも、単に未学習という場合と区別できない。

モード崩壊の独自補足: pが10カテゴリの一様分布でgが一つへ集中すると、生成されるカテゴリではD*=1/11、他では1。実偽を等数で評価する理想分類の正解率は0.95となり、崩壊後に識別器が原理的に何も検出できなくなるわけではない。同じ実画像に酷似した一点を何度も出す場合でも、集合としての出現頻度は元データと違い得る。「一度崩壊したら絶対に回復できない」という一般定理にもせず、有限モデルで停滞する可能性として扱う。

一次資料の補足: [Goodfellowら原論文](https://arxiv.org/pdf/1406.2661)§3・Algorithm 1、§4.1–4.2の該当式を確認した。非飽和目的、kの扱い、理想的な最適識別器と分布の最適性の条件を照合。Algorithm 1には原実験のk=1も記され、Dを常に多く更新する必須規則にはしない。原論文全編の精読や原著コードの実行はしていない。

独自の小さい有限分布と線形G/Dで、最適識別器・JSDの関係、飽和の差、D/Gの勾配と数値安定性を検算した。実画像の訓練、生成品質やモード崩壊からの回復性能の再現は未実施。

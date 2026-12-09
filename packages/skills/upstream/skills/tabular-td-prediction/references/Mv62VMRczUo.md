# TD(0)の標本更新と期待作用素の違い

AIcia Solid Project [動画](https://www.youtube.com/watch?v=Mv62VMRczUo)。2026-12-01、取得済み字幕0〜2257秒を全文精読。音声付き全編視聴・映像の全図照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[80秒](https://www.youtube.com/watch?v=Mv62VMRczUo&t=80s)から状態価値の方策評価、データによる近似、未知のMDP、規模の特徴を説明する。[277秒](https://www.youtube.com/watch?v=Mv62VMRczUo&t=277s)から未知の環境と手元の方策、[374秒](https://www.youtube.com/watch?v=Mv62VMRczUo&t=374s)から状態・行動・報酬の系列、[605秒](https://www.youtube.com/watch?v=Mv62VMRczUo&t=605s)から(s,a,r,s′)の組を作る話を扱う。

[669秒](https://www.youtube.com/watch?v=Mv62VMRczUo&t=669s)から古い推定値とデータによる更新、[797秒](https://www.youtube.com/watch?v=Mv62VMRczUo&t=797s)からr+γV(s′)とV(s)の差、[841秒](https://www.youtube.com/watch?v=Mv62VMRczUo&t=841s)からTD誤差δ、[870秒](https://www.youtube.com/watch?v=Mv62VMRczUo&t=870s)から学習率αの分だけ近づける説明へ進む。[1062秒](https://www.youtube.com/watch?v=Mv62VMRczUo&t=1062s)から標的の条件付き期待値がベルマン期待作用素になること、[1165秒](https://www.youtube.com/watch?v=Mv62VMRczUo&t=1165s)から標本のばらつき、[1241秒](https://www.youtube.com/watch?v=Mv62VMRczUo&t=1241s)から標本数と学習率を変える収束の話を扱う。

[1503秒](https://www.youtube.com/watch?v=Mv62VMRczUo&t=1503s)からPI・VIとの比較、[1583秒](https://www.youtube.com/watch?v=Mv62VMRczUo&t=1583s)から表形式の一回のTD更新は観測したsの値だけを変える説明、[1769秒](https://www.youtube.com/watch?v=Mv62VMRczUo&t=1769s)から値を介した他の状態への伝播、[2015秒](https://www.youtube.com/watch?v=Mv62VMRczUo&t=2015s)から外れた観測や初期誤差の伝播、[2108秒](https://www.youtube.com/watch?v=Mv62VMRczUo&t=2108s)から既存の推定を使うbootstrappingを説明する。

独自補足・修正: Temporal Differenceは時間差による学習であり、「一時的な誤差」という訳だけで理解しない。固定した候補vと方策πから正しい条件で標本を取ればE[r+γv(s′)|s]=Tπv(s)だが、一個の標本が真のV^πに近い保証も、一座標の誤差が毎回減る保証もない。bootstrappingは既存推定を標的に使う意味で、統計の再標本化bootstrapとは別。

固定αの更新は標的に対する指数加重であり、α=0.01を100個の単純平均と同一視しない。標的が一定なら100更新後も初期値の重み0.99^100≈0.366が残る。α_n=1/nの算術平均の性質も、標的自体が変化するTDで真の価値を直接平均するという意味にはならない。有限・定常な表形式の方策評価、有界報酬、γ<1、対象状態の十分な訪問、状態別の学習率の和が無限・二乗和が有限などの条件を明記する。定数学習率、固定ログ、関数近似へ同じほとんど確実な収束を移さない。DPにも非同期更新があるため、全状態対一状態という比較は動画の実装例の範囲に限る。

定義は[Sutton・Barto第2版の2014–2015年草稿](https://web.stanford.edu/class/psych209/Readings/SuttonBartoIPRLBook2ndEd.pdf)の§2.4・5.5・6.1–6.5と照合。 独自の有限MDPで標本更新と表形式の学習を検算した。著者コード・実データ・深層モデルの訓練や性能評価は未実施。

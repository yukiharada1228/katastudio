# n-step収益の報酬列・bootstrap・方策

AIcia Solid Project [動画](https://www.youtube.com/watch?v=oHm0eNd1yvE)。2026-12-01、取得済み字幕0〜1647秒を全文精読。音声付き全編視聴・映像の全図照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[162秒](https://www.youtube.com/watch?v=oHm0eNd1yvE&t=162s)からTDの発展としての特徴、[234秒](https://www.youtube.com/watch?v=oHm0eNd1yvE&t=234s)から一つの系列を使う説明、[296秒](https://www.youtube.com/watch?v=oHm0eNd1yvE&t=296s)から一段TDを復習する。[427秒](https://www.youtube.com/watch?v=oHm0eNd1yvE&t=427s)から次状態の推定を次の報酬と推定値へ展開し、[457秒](https://www.youtube.com/watch?v=oHm0eNd1yvE&t=457s)から2-step、[585秒](https://www.youtube.com/watch?v=oHm0eNd1yvE&t=585s)からn-stepの式、[718秒](https://www.youtube.com/watch?v=oHm0eNd1yvE&t=718s)から実現した報酬の最初のn項とその先の推定値を組み合わせる意味を扱う。

[841秒](https://www.youtube.com/watch?v=oHm0eNd1yvE&t=841s)から期待作用素、[909秒](https://www.youtube.com/watch?v=oHm0eNd1yvE&t=909s)からn回の期待backupとγ^nの誤差の話、[970秒](https://www.youtube.com/watch?v=oHm0eNd1yvE&t=970s)から大きいnのばらつき、[1063秒](https://www.youtube.com/watch?v=oHm0eNd1yvE&t=1063s)からTD(λ)への予告を扱う。[1143秒](https://www.youtube.com/watch?v=oHm0eNd1yvE&t=1143s)からQ学習、[1211秒](https://www.youtube.com/watch?v=oHm0eNd1yvE&t=1211s)から複数報酬の後にmax Qを置く式、[1277秒](https://www.youtube.com/watch?v=oHm0eNd1yvE&t=1277s)からn-step SARSA、[1357秒](https://www.youtube.com/watch?v=oHm0eNd1yvE&t=1357s)から中間行動が使うデータへ影響する点を議論し、[1482秒](https://www.youtube.com/watch?v=oHm0eNd1yvE&t=1482s)からまとめる。

独自補足・修正: 行動A_tの結果をR_{t+1}に統一し、G_t^(n)=Σ_{k=0}^{n−1}γ^kR_{t+k+1}+γ^n v(S_{t+n})とする。終端が早ければそこまでの実現収益で止めてbootstrapしない。終端後を零報酬の吸収状態とする表現でもよい。nステップのデータを待つ遅延・窓の管理・最後の未更新時刻の処理を補足する。

固定πと候補v、正しいon-policyの列という条件の下で、条件付き期待値は(Tπ)^n vとなり、最大誤差にγ^nの上界がある。一標本や学習結果がnとともに必ず良くなる意味ではない。報酬間の共分散とbootstrapのばらつきがあるため、分散も必ず増加するとは限らない。独自の相殺する二段階報酬ではn=2で分散が小さくなる例を確認した。nを変えても同じγ・πなら評価対象の価値は変えず、より長期の別目的へ最適化するわけではない。

複数報酬の末尾にmaxを置くだけで、一段Q学習のoff-policyの保証を引き継がない。中間の行動が収集方策bであればその後の報酬もbに依存する。独自の二段階例で、最後が終端なのでmax部分が0でも、中間の行動を半々に混ぜた報酬の平均0と最適行動の期待収益2γが異なることを検算。対象方策・補正・枝の期待値の定義を先に確認する。冒頭の歴史紹介・普及度は実装上の保証の根拠にしない。

定義と終端の重みは[Sutton・Barto第2版の2014–2015年草稿](https://web.stanford.edu/class/psych209/Readings/SuttonBartoIPRLBook2ndEd.pdf)の§7.1–7.2と照合。独自の有限列・有限MDPで期待値・重み・終端・方策の違いを検算した。著者コード・実データ・深層モデルの訓練や性能評価は未実施。

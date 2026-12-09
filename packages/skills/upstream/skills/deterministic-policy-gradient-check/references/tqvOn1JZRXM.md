# 決定論的方策・行動微分・割引訪問重み

AIcia Solid Project [第29回動画](https://www.youtube.com/watch?v=tqvOn1JZRXM)。2026-12-01、取得済み字幕0〜1704秒を全文精読。音声付き全編視聴・映像の全図照合は未実施。自動字幕の誤認識は逐語引用しない。

[118秒](https://www.youtube.com/watch?v=tqvOn1JZRXM&t=118s)からDPGの原論文。[157秒](https://www.youtube.com/watch?v=tqvOn1JZRXM&t=157s)から連続な状態と行動。[227秒](https://www.youtube.com/watch?v=tqvOn1JZRXM&t=227s)から確率密度を使う方策との比較。[288秒](https://www.youtube.com/watch?v=tqvOn1JZRXM&t=288s)から状態から行動を直接決める方策。[433秒](https://www.youtube.com/watch?v=tqvOn1JZRXM&t=433s)からμθの定義。[517秒](https://www.youtube.com/watch?v=tqvOn1JZRXM&t=517s)から初期分布に対する価値の期待値。[619秒](https://www.youtube.com/watch?v=tqvOn1JZRXM&t=619s)から積分の表記。[800秒](https://www.youtube.com/watch?v=tqvOn1JZRXM&t=800s)から決定論的方策勾配の式。[940秒](https://www.youtube.com/watch?v=tqvOn1JZRXM&t=940s)から期待割引訪問回数。[1049秒](https://www.youtube.com/watch?v=tqvOn1JZRXM&t=1049s)から訪問重み付きの積分。[1063秒](https://www.youtube.com/watch?v=tqvOn1JZRXM&t=1063s)から確率分布でない重みの補足。[1163秒](https://www.youtube.com/watch?v=tqvOn1JZRXM&t=1163s)から方策とQの行動微分。[1213秒](https://www.youtube.com/watch?v=tqvOn1JZRXM&t=1213s)から訪問データによる近似。[1310秒](https://www.youtube.com/watch?v=tqvOn1JZRXM&t=1310s)から連鎖律の解釈。[1399秒](https://www.youtube.com/watch?v=tqvOn1JZRXM&t=1399s)からQ自体の方策依存との区別。[1481秒](https://www.youtube.com/watch?v=tqvOn1JZRXM&t=1481s)から改善方向の説明。[1658秒](https://www.youtube.com/watch?v=tqvOn1JZRXM&t=1658s)から証明への導入。

独自補足・修正: μθ(s)は確率や密度ではなく実行する行動値を返す写像。連続行動なら必ず決定論的にすべきという結論ではなく、確率的方策の探索・表現能力・評価規約も区別する。決定論的な方策を使っても遷移と報酬は確率的でよく、深いネットワークも定理の必須条件ではない。

ρμは一般に確率分布ではない。t=0から全状態を含めた継続過程の割引訪問測度の質量は1/(1−γ)。正規化d=(1−γ)ρを使う期待値へ移すと勾配の係数も変わる。終端前の訪問だけを数える有限経路では総質量は期待した割引長であり、常に1/(1−γ)とは限らない。自動字幕に現れる分母の曖昧な表記をそのまま式へ転記せず、板書自体の誤りを字幕だけで断定しない。連続状態の密度の値を一点への訪問確率や回数として扱わず、領域上の積分として解釈する。

actor更新は現在のμθ(s)で評価したQの行動方向の微分に方策のJacobianを掛ける。固定criticのパラメータへ勾配を流さないことと、action経由の微分まで止めることは別。真のQμからの式と、学習したQwを代入した近似を区別し、値の回帰が合っていても行動方向の傾きは逆になり得る。訪問分布を別方策のreplayへ変えれば、元の初期収益Jの厳密な勾配と無条件には一致しない。

[Silverほか(2014)](https://proceedings.mlr.press/v32/silver14.pdf)§3.2 Theorem 1・§4.2–4.3と[補足](https://proceedings.mlr.press/v32/silver14-supp.pdf)A・Bを本文で照合。独自の連続状態・連続行動モデルの数値積分と有限差分、Jacobianの形状、近似criticと状態重みの反例を検算した。著者コード・ロボット実機・深層モデル訓練は未実施。

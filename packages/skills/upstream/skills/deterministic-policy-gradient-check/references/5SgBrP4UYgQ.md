# 決定論的方策勾配の展開と正則性

AIcia Solid Project [第29回動画](https://www.youtube.com/watch?v=5SgBrP4UYgQ)。2026-12-01、取得済み字幕0〜2142秒を全文精読。音声付き全編視聴・映像の全図照合は未実施。自動字幕の誤認識は逐語引用しない。

[70秒](https://www.youtube.com/watch?v=5SgBrP4UYgQ&t=70s)から期待割引収益。[115秒](https://www.youtube.com/watch?v=5SgBrP4UYgQ&t=115s)から状態・方策・報酬の順序。[138秒](https://www.youtube.com/watch?v=5SgBrP4UYgQ&t=138s)から最初の報酬の期待値。[297秒](https://www.youtube.com/watch?v=5SgBrP4UYgQ&t=297s)から次の状態を経由する報酬。[344秒](https://www.youtube.com/watch?v=5SgBrP4UYgQ&t=344s)から多段の期待値。[394秒](https://www.youtube.com/watch?v=5SgBrP4UYgQ&t=394s)から微分と積分・無限和の交換の省略。[491秒](https://www.youtube.com/watch?v=5SgBrP4UYgQ&t=491s)から報酬側・遷移側の微分を分ける。[574秒](https://www.youtube.com/watch?v=5SgBrP4UYgQ&t=574s)から報酬側の微分。[748秒](https://www.youtube.com/watch?v=5SgBrP4UYgQ&t=748s)から状態分布の時刻差。[829秒](https://www.youtube.com/watch?v=5SgBrP4UYgQ&t=829s)から割引訪問重みへの集計。[907秒](https://www.youtube.com/watch?v=5SgBrP4UYgQ&t=907s)から遷移側の微分。[1071秒](https://www.youtube.com/watch?v=5SgBrP4UYgQ&t=1071s)から将来の報酬をVへまとめる。[1267秒](https://www.youtube.com/watch?v=5SgBrP4UYgQ&t=1267s)から次の遷移の微分。[1418秒](https://www.youtube.com/watch?v=5SgBrP4UYgQ&t=1418s)から全時刻の遷移微分。[1595秒](https://www.youtube.com/watch?v=5SgBrP4UYgQ&t=1595s)から割引訪問重みと追加のγ。[1644秒](https://www.youtube.com/watch?v=5SgBrP4UYgQ&t=1644s)から報酬と遷移の項を合わせる。[1735秒](https://www.youtube.com/watch?v=5SgBrP4UYgQ&t=1735s)から合成関数の微分。[1812秒](https://www.youtube.com/watch?v=5SgBrP4UYgQ&t=1812s)から共通のJacobianを括る。[1861秒](https://www.youtube.com/watch?v=5SgBrP4UYgQ&t=1861s)からQのBellman式との対応。[1913秒](https://www.youtube.com/watch?v=5SgBrP4UYgQ&t=1913s)からDPGの式へまとめる。[2005秒](https://www.youtube.com/watch?v=5SgBrP4UYgQ&t=2005s)から概要の再確認。

独自補足・修正: 初期分布と環境法則がθを直接含まず、行動μθ(s)を通して変化する設定を明記する。積分変数としての状態を固定した局所微分と、方策の変更で訪問分布が変わる効果を分ける。展開の各項を足すと後者が割引訪問重みに集約されるのであり、元々状態分布や将来のQにθ依存がないわけではない。

報酬・遷移密度とその行動微分の連続性・可積分性・有界性等を確認し、割引があることだけで微分と積分・無限和の交換を無条件に認めない。Silverほかの補足Aの正則性と補足Bの展開を照合した。実数の状態を使うだけで通常の密度が存在するとも限らず、特異な遷移や非滑らかな閾値に同じ密度の証明をそのまま適用しない。

局所項をh(s)=Dθμ(s)^T ∇aQμ(s,a)|a=μ(s)と置けば、∇V(s)=h(s)+γE[∇V(S')|s,μ(s)]の再帰から訪問重みの和を導ける。Qの継続方策への依存を最初から落としてよいという意味ではない。定理のQμと任意の近似器の行動勾配を同じとせず、原論文§4.3のcompatible近似の条件も区別する。原論文§4.2の別方策の式には省略した項と近似の記号があり、それを元のJの厳密な等式として引用しない。

[Silverほか(2014)](https://proceedings.mlr.press/v32/silver14.pdf)§3.2 Theorem 1・§4.2–4.3と[補足](https://proceedings.mlr.press/v32/silver14-supp.pdf)A・Bを本文で照合。独自の連続状態・連続行動モデルの数値積分と有限差分、Jacobianの形状、近似criticと状態重みの反例を検算した。著者コード・ロボット実機・深層モデル訓練は未実施。

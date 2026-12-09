# Real NVPのアフィン結合による密度を点検する

AIcia Solid Project [生成モデルに潜入 第15回](https://www.youtube.com/watch?v=N_DNVb97XFg)。2026-12-01、字幕0〜1534秒・626行を全文精読。音声付き全編視聴・全図表の照合は未実施。自動字幕を逐語転載せず独自に整理した。

[106秒](https://www.youtube.com/watch?v=N_DNVb97XFg&t=106s)からReal NVPの原論文と名前。[239秒](https://www.youtube.com/watch?v=N_DNVb97XFg&t=239s)からデータから基底への可逆変換。[383秒](https://www.youtube.com/watch?v=N_DNVb97XFg&t=383s)から密度の変数変換。[524秒](https://www.youtube.com/watch?v=N_DNVb97XFg&t=524s)から行列式と逆関数を扱える条件。[600秒](https://www.youtube.com/watch?v=N_DNVb97XFg&t=600s)から加算型結合の復習。[836秒](https://www.youtube.com/watch?v=N_DNVb97XFg&t=836s)からアフィン結合への拡張。[903秒](https://www.youtube.com/watch?v=N_DNVb97XFg&t=903s)からs,tと成分ごとの積。[1083秒](https://www.youtube.com/watch?v=N_DNVb97XFg&t=1083s)から逆関数。[1189秒](https://www.youtube.com/watch?v=N_DNVb97XFg&t=1189s)から三角Jacobian。[1261秒](https://www.youtube.com/watch?v=N_DNVb97XFg&t=1261s)からlog determinantの和。[1375秒](https://www.youtube.com/watch?v=N_DNVb97XFg&t=1375s)からCNNと正規化、マスクの工夫。

動画はNICEの加算型結合と変数変換を復習した後、保持するブロックから計算した倍率と平行移動で他方を変えるReal NVPを紹介する。逆と三角Jacobianが扱いやすいまま局所体積を変えられ、CNN、残差、正規化や画像向けマスクの工夫も使う。すべての工夫の実装を動画だけで再現済みとはしない。

独自整理: y_A=x_A、y_B=x_B⊙exp(s(x_A))+t(x_A)なら、逆はx_B=(y_B−t(y_A))⊙exp(−s(y_A))、log determinantはΣ_B s。s,tは可逆でなくてよく、出力はBの次元に合わせる。分割の両側の次元が等しいことは必須ではない。データ→基底のlog密度ではlog determinantを加え、生成には層を逆順で戻す。密度と離散確率の区別も保持する。

独自補足: 数学上exp(s)>0でも数値的なoverflow・underflowがある。log determinantだけはsから直接足しても、forward/inverseの不安定さが消えるわけではない。正規化はs,tの内部と写像全体で役割が異なり、後者には逆とJacobianが必要。通常のbatch中心化を、そのまま一標本の全単射とはしない。squeezeやfactor outも変数を捨てる操作ではない。

一次資料の補足: [Density estimation using Real NVP](https://arxiv.org/abs/1605.08803)§3.2–3.3と§3.7の該当本文を確認し、アフィン結合の形状、逆と三角行列式、固定した統計による正規化の補正を照合した。原著の全構造・図表・実験を再現していない。

独自検算は非線形の小次元アフィン結合の往復とJacobian、密度の正規化とパラメータ勾配を対象とする。画像モデルの訓練・生成性能は未検証。

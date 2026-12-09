# 伊藤の公式と幾何ブラウン運動のlog変換

AIcia Solid Project [動画](https://www.youtube.com/watch?v=mrExmReKrcM)。2026-11-30、取得済み字幕0〜1946秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[119秒](https://www.youtube.com/watch?v=mrExmReKrcM&t=119s)からItô過程をh(t,X)で変換する式、[270秒](https://www.youtube.com/watch?v=mrExmReKrcM&t=270s)から通常の全微分との差、[385秒](https://www.youtube.com/watch?v=mrExmReKrcM&t=385s)からTaylor展開と残る項の形式的な説明、[617秒](https://www.youtube.com/watch?v=mrExmReKrcM&t=617s)から補正のまとめを扱う。

[770秒](https://www.youtube.com/watch?v=mrExmReKrcM&t=770s)からh=x、[889秒](https://www.youtube.com/watch?v=mrExmReKrcM&t=889s)からh=x²で∫WdWを計算、[1220秒](https://www.youtube.com/watch?v=mrExmReKrcM&t=1220s)から比例drift・diffusionのモデル、[1279秒](https://www.youtube.com/watch?v=mrExmReKrcM&t=1279s)からlog変換、[1447秒](https://www.youtube.com/watch?v=mrExmReKrcM&t=1447s)から幾何ブラウン運動の解を得る。[1482秒](https://www.youtube.com/watch?v=mrExmReKrcM&t=1482s)からnoiseが大きい場合の対数側の効果、[1636秒](https://www.youtube.com/watch?v=mrExmReKrcM&t=1636s)から乗法的な増減の直感を説明する。

独自補足・修正: Itôの公式は連鎖律であり、標本路の通常の時間微分を回復する定理ではない。hのC^(1,2)とlogの正の定義域、標準/拡散率付きBrownianの規約を明記した。[Higham論文§4・§8](https://epubs.siam.org/doi/full/10.1137/S0036144500378302)と照合して補正項と指数の解を確認。形式Taylor計算を剰余まで扱った厳密証明とはしない。負のlog driftを平均の低下と同一視せず、末尾のボラティリティと市場需要による価格の一般化は採用しない。著者コード・金融データへの検証は未実施。

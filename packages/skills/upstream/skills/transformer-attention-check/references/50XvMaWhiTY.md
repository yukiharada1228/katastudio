# TransformerのAttentionとマスクを点検する：出典 50XvMaWhiTY

AIcia Solid Project [動画](https://www.youtube.com/watch?v=50XvMaWhiTY)。2026-11-30、取得済み字幕0〜2372秒を全文精読。音声付き全編視聴・図中数式の全行照合・モデル実行は未実施。自動字幕の誤認識は原論文と区別して扱う。

[257秒](https://www.youtube.com/watch?v=50XvMaWhiTY&t=257s)から次単語の確率と系列選択を分離し、[323秒](https://www.youtube.com/watch?v=50XvMaWhiTY&t=323s)からencoder/decoder、残差・LayerNorm、位置ごとのFFNを紹介。[614秒](https://www.youtube.com/watch?v=50XvMaWhiTY&t=614s)から位置情報、[710秒](https://www.youtube.com/watch?v=50XvMaWhiTY&t=710s)からdecoderの既生成部分を扱う。

[889秒](https://www.youtube.com/watch?v=50XvMaWhiTY&t=889s)で横ベクトルの約束を明示。[1002秒](https://www.youtube.com/watch?v=50XvMaWhiTY&t=1002s)からQ/K/Vと内積、スケール、正規化、valueの重み付き和を説明。[1740秒](https://www.youtube.com/watch?v=50XvMaWhiTY&t=1740s)からhead別射影と連結、[2134秒](https://www.youtube.com/watch?v=50XvMaWhiTY&t=2134s)から未来を遮るmask、[2191秒](https://www.youtube.com/watch?v=50XvMaWhiTY&t=2191s)からcross-attentionの情報源を説明する。

訂正・独自補足: [原論文](https://arxiv.org/html/1706.03762v7)と照合。Qの行は通常系列位置でありbatch軸とは別。内積はノルムにも依存し、sqrt(dk)補正はcosine正規化ではない。射影は回転に限定されず、未射影のself-attentionでも必ず自分が最大scoreになるとは限らない。学習の並列化と自己回帰生成の逐次性を区別する。mask・shapeの試験手順は独自補足。

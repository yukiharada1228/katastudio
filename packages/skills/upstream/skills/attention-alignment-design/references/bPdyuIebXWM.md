# Attention：系列間の参照と評価条件

AIcia Solid Project「Attention」(Deep Learning 24)。[動画](https://www.youtube.com/watch?v=bPdyuIebXWM)。2026-11-30、字幕1〜2195秒を全文精読。音声付き全編視聴・図中添字の照合・コード実行は未実施。冒頭で図中添字の訂正があるため、字幕だけで添字を確定しない。

[164秒](https://www.youtube.com/watch?v=bPdyuIebXWM&t=164s)でBahdanauらの翻訳研究を紹介。[360秒](https://www.youtube.com/watch?v=bPdyuIebXWM&t=360s)から、系列を一つの固定長ベクトルへ圧縮する方式のボトルネックを説明する。[516秒](https://www.youtube.com/watch?v=bPdyuIebXWM&t=516s)から翻訳中の入力位置への参照という着想を提示。

[774秒](https://www.youtube.com/watch?v=bPdyuIebXWM&t=774s)からBLEUによる比較を説明。未知語を含む条件と除く条件で結果の解釈が変わる。長文の成績改善は実験した範囲の結果であり、任意の長さに対応できる保証とはしない。

[1024秒](https://www.youtube.com/watch?v=bPdyuIebXWM&t=1024s)から単語の条件付き確率の計算と、そこから系列を選ぶ処理を区別。[1295秒](https://www.youtube.com/watch?v=bPdyuIebXWM&t=1295s)からBOS/EOS、[1394秒](https://www.youtube.com/watch?v=bPdyuIebXWM&t=1394s)からbeam searchへ言及する。学習時の入力と実際の生成時の入力の違いは別途設計する必要がある。

[1530秒](https://www.youtube.com/watch?v=bPdyuIebXWM&t=1530s)から双方向GRUで入力各位置のannotationを作り、[1707秒](https://www.youtube.com/watch?v=bPdyuIebXWM&t=1707s)からデコーダー各ステップで異なるcontextを使う構成を説明。[1780秒](https://www.youtube.com/watch?v=bPdyuIebXWM&t=1780s)からcontextは入力表現の重み付き和であり、softmaxで重みが正規化されると説明する。[1875秒](https://www.youtube.com/watch?v=bPdyuIebXWM&t=1875s)から、直前のdecoder状態と入力位置の表現を小さいニューラルネットで組み合わせてscoreを計算する。

[2053秒](https://www.youtube.com/watch?v=bPdyuIebXWM&t=2053s)以降はdecoder初期化やmaxout出力層の補足。これら特定モデルの部品を、すべてのAttentionの必須条件にはしない。

独自補足: [原論文](https://arxiv.org/abs/1409.0473)の問題設定と照合。additive attentionとTransformerのscaled dot-product attentionを区別する。下記Skillのpadding mask、全mask行、teacher forcing時のシフト、shape検査は実装上の独自補足。重みの可視化を、因果的に重要な根拠や一対一の正解アラインメントとして断定しない。双方向encoderは全文を見られる条件で使い、逐次到着する入力の未来情報を先取りしない。

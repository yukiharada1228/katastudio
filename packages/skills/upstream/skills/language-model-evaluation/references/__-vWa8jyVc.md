# RNN言語モデルと評価

AIcia Solid Project。[元動画](https://www.youtube.com/watch?v=__-vWa8jyVc&t=0s)。2026-11-25に日本語自動字幕全文（0〜1269秒）を精読。音声付き全編視聴・数式画像の照合・コード実行は未実施。

- [170秒](https://www.youtube.com/watch?v=__-vWa8jyVc&t=170s): 履歴を条件に次単語の分布を予測する。
- [262秒](https://www.youtube.com/watch?v=__-vWa8jyVc&t=262s): 音響モデルが作った候補を言語モデルで再採点する。
- [407秒](https://www.youtube.com/watch?v=__-vWa8jyVc&t=407s): 正解単語への確率からperplexityを説明。
- [645秒](https://www.youtube.com/watch?v=__-vWa8jyVc&t=645s): 音声認識では単語誤り率も評価する。
- [730秒](https://www.youtube.com/watch?v=__-vWa8jyVc&t=730s): 固定候補集合のoracleとの距離を読む。
- [996秒](https://www.youtube.com/watch?v=__-vWa8jyVc&t=996s): 現在単語と前状態から状態を更新し、語彙へのsoftmaxで予測する。

## 独自補足と適用限界

講義のPPLを確率や正答率に直結する説明は、平均負対数尤度の指数という定義に戻して補正する。当時の音響候補と実験値を現在の性能保証にしない。元論文の学習法についての言及を、現行RNNでBPTTが不要だという指示にはしない。

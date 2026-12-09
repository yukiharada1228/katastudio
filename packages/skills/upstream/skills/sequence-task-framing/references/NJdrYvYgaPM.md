# RNNの導入

AIcia Solid Project。[元動画](https://www.youtube.com/watch?v=NJdrYvYgaPM&t=0s)。2026-11-25に日本語自動字幕全文（0〜975秒）を確認。音声付き全編視聴・全数式の画面照合は未実施。

- [94秒](https://www.youtube.com/watch?v=NJdrYvYgaPM&t=94s): 順に入力される系列データ。
- [237秒](https://www.youtube.com/watch?v=NJdrYvYgaPM&t=237s): 翻訳を例に、読む・出力するたびに状態が変わるという比喩。
- [611秒](https://www.youtube.com/watch?v=NJdrYvYgaPM&t=611s): 前までの状態と新しい入力から状態を更新。
- [703秒](https://www.youtube.com/watch?v=NJdrYvYgaPM&t=703s): 入力・出力・状態を関連付ける説明。
- [842秒](https://www.youtube.com/watch?v=NJdrYvYgaPM&t=842s): 状態の流れをRNNの要点として示す。

## 独自補足と限界

人間の心や理解の比喩は、脳科学や機械の意識についての事実として採用しない。すべてのRNNセルが前の出力を独立な引数として取るという実装定義にも一般化しない。

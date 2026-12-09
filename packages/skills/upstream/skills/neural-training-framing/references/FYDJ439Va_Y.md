# Dense層とMNISTの実験

AIcia Solid Project。[元動画](https://www.youtube.com/watch?v=FYDJ439Va_Y&t=0s)。2026-11-25に日本語自動字幕全文（0〜1078秒）を確認。音声付き全編視聴・全画像の数式照合・実演コードの実行は未実施。

- [103秒](https://www.youtube.com/watch?v=FYDJ439Va_Y&t=103s): 28×28の白黒画像を784個の値、数字分類を10個の出力として説明。
- [261秒](https://www.youtube.com/watch?v=FYDJ439Va_Y&t=261s): 全入力の線形結合とバイアス、その後の非線形変換。
- [378秒](https://www.youtube.com/watch?v=FYDJ439Va_Y&t=378s): 出力にsoftmaxを置く例。
- [504秒](https://www.youtube.com/watch?v=FYDJ439Va_Y&t=504s): 層を繰り返して深くする。
- [624秒](https://www.youtube.com/watch?v=FYDJ439Va_Y&t=624s): TensorFlow/KerasでFlatten、Dense、学習を定義する例。
- [795秒](https://www.youtube.com/watch?v=FYDJ439Va_Y&t=795s): 幅と層数を変える比較実験。
- [919秒](https://www.youtube.com/watch?v=FYDJ439Va_Y&t=919s): 複雑にしても精度が必ず上がるわけではなく計算も増える。

## 独自補足と限界

字幕の28×18や7804は前後の784という説明からの誤認識として補正。デモの95%等はその実験結果であり再現保証ではない。当時のKerasのコードを現行APIとして採用しない。学習・検証の分割方法や乱数の統制をこの字幕だけで検証したわけではない。

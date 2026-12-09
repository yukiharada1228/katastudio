# AlexNet

AIcia Solid Project。[元動画](https://www.youtube.com/watch?v=KebUnMbOGU8&t=0s)。2026-11-25に日本語自動字幕全文（0〜993秒）を精読。音声付き全編視聴・コードの実行・全数式の画像照合は未実施。

- [73秒](https://www.youtube.com/watch?v=KebUnMbOGU8&t=73s): ILSVRCの画像分類を背景にする。
- [352秒](https://www.youtube.com/watch?v=KebUnMbOGU8&t=352s): ReLU、dropout、GPU利用を紹介。
- [524秒](https://www.youtube.com/watch?v=KebUnMbOGU8&t=524s): 2列の図を当時のGPU分割として説明。
- [569秒](https://www.youtube.com/watch?v=KebUnMbOGU8&t=569s): cropした入力から畳み込み・pooling・全結合を積む。
- [802秒](https://www.youtube.com/watch?v=KebUnMbOGU8&t=802s): Local Response Normalizationへの言及。

## 独自補足と適用限界

入力の224/227とpaddingの組合せは、原論文・実装で照合してから使う。LRNをBatchNormと同一視しない。GPU分割を現行実装の必須条件としない。精度の歴代グラフはtop-1や単体モデルの性能として引用しない。

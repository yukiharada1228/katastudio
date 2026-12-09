# ResNetと残差学習

AIcia Solid Project。[元動画](https://www.youtube.com/watch?v=WslQrSO94qE&t=0s)。2026-11-25に日本語自動字幕全文（0〜1471秒）を精読。音声付き全編視聴・コードの実行・全数式の画像照合は未実施。

- [200秒](https://www.youtube.com/watch?v=WslQrSO94qE&t=200s): 深いplainモデルで訓練誤差まで悪化するdegradationを紹介。
- [414秒](https://www.youtube.com/watch?v=WslQrSO94qE&t=414s): 恒等写像を容易に表現するという動機。
- [502秒](https://www.youtube.com/watch?v=WslQrSO94qE&t=502s): H(x)をF(x)+xとして残差を学ぶ。
- [709秒](https://www.youtube.com/watch?v=WslQrSO94qE&t=709s): shortcutと分岐の加算。
- [826秒](https://www.youtube.com/watch?v=WslQrSO94qE&t=826s): 形状が違う場合の処理が必要。
- [930秒](https://www.youtube.com/watch?v=WslQrSO94qE&t=930s): 1×1等によるprojectionの例。
- [1128秒](https://www.youtube.com/watch?v=WslQrSO94qE&t=1128s): ボトルネックでチャネルを圧縮して戻す。

## 独自補足と適用限界

degradationを過学習と同じとしない。恒等shortcut自体は重みを増やさないがprojectionは増える。加算後の活性化、BatchNorm、初期化も含む実装でF=0時の挙動を確認する。全重みゼロ初期化は勧めない。論文の著者や層数・超深層実験の数値は字幕だけで確定せず、必要時に原論文を読む。

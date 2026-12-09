# CNNのMNIST実演

AIcia Solid Project。[元動画](https://www.youtube.com/watch?v=GsofrxoAsow&t=0s)。2026-11-25に日本語自動字幕全文（0〜561秒）を確認。音声付き全編視聴・実演コードの実行は未実施。

- [72秒](https://www.youtube.com/watch?v=GsofrxoAsow&t=72s): TensorFlow/Kerasで入力とConv2D、pooling、Denseを組む。
- [127秒](https://www.youtube.com/watch?v=GsofrxoAsow&t=127s): 28×28×1から空間サイズ・チャネルを追う。
- [193秒](https://www.youtube.com/watch?v=GsofrxoAsow&t=193s): pooling後の値をFlattenしてDenseへ渡す。
- [259秒](https://www.youtube.com/watch?v=GsofrxoAsow&t=259s): 講義の実験で得た認識率を紹介。
- [345秒](https://www.youtube.com/watch?v=GsofrxoAsow&t=345s): 出力チャネル数を変えたモデルを比較。
- [440秒](https://www.youtube.com/watch?v=GsofrxoAsow&t=440s): パラメータ数と精度の関係を描く。

## 独自補足と限界

180秒の画像で26×26×h0、13×13×h0、11×11×h1という形状説明を確認。ソースコードの全文・実行条件は照合していない。全結合のみのモデルとの実験結果を普遍的な優劣としない。小さい精度差の有意性・安定性は別途検証が必要。

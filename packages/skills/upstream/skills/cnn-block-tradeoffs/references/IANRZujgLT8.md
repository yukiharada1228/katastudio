# VGG

AIcia Solid Project。[元動画](https://www.youtube.com/watch?v=IANRZujgLT8&t=0s)。2026-11-25に日本語自動字幕全文（0〜595秒）を精読。音声付き全編視聴・コードの実行・全数式の画像照合は未実施。

- [196秒](https://www.youtube.com/watch?v=IANRZujgLT8&t=196s): 単体モデルとアンサンブルの評価を分ける。
- [298秒](https://www.youtube.com/watch?v=IANRZujgLT8&t=298s): 3×3の畳み込みとpoolingを繰り返す構成。
- [389秒](https://www.youtube.com/watch?v=IANRZujgLT8&t=389s): VGG16と19で重みを持つ層数の違い。
- [470秒](https://www.youtube.com/watch?v=IANRZujgLT8&t=470s): 学習時の工夫に触れるが詳細説明は省略。
- [497秒](https://www.youtube.com/watch?v=IANRZujgLT8&t=497s): 特徴抽出や転移学習への利用という解釈。

## 独自補足と適用限界

転移学習で常に初期層を凍結すればよいとはしない。全結合の畳み込み化と評価時の空間平均、global average poolingの区別はこの字幕だけでは解決していないので、当該説明をそのままVGGの実装仕様にしない。

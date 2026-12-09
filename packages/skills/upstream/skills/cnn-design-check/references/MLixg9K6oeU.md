# Max pooling

AIcia Solid Project。[元動画](https://www.youtube.com/watch?v=MLixg9K6oeU&t=0s)。2026-11-25に日本語自動字幕全文（0〜588秒）を確認。音声付き全編視聴・実演コードの実行は未実施。

- [20秒](https://www.youtube.com/watch?v=MLixg9K6oeU&t=20s): この回は主にMax poolingを扱う。
- [89秒](https://www.youtube.com/watch?v=MLixg9K6oeU&t=89s): 局所ブロックの最大値を出力する定義。
- [158秒](https://www.youtube.com/watch?v=MLixg9K6oeU&t=158s): 圧縮、位置ずれ、後段のパラメータ数という観点。
- [281秒](https://www.youtube.com/watch?v=MLixg9K6oeU&t=281s): 最大値が同じブロックに残る例で頑健性を説明。
- [449秒](https://www.youtube.com/watch?v=MLixg9K6oeU&t=449s): 空間サイズを減らして後段の重みを節約する動機。
- [503秒](https://www.youtube.com/watch?v=MLixg9K6oeU&t=503s): 大きすぎるpoolingでは精度が落ちるという留保。

## 独自補足と限界

Max poolingだけが使われるという現行の一般論にはしない。情報を全く失わない変換とは言わない。最大値の位置が境界を越えなくても周囲の移動・パディング等で結果が変わりうる。限定的な例を任意の移動不変性の証明にしない。

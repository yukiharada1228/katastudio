# 畳み込み層

AIcia Solid Project。[元動画](https://www.youtube.com/watch?v=vU-JfZNBdYU&t=0s)。2026-11-25に日本語自動字幕全文（0〜1451秒）を確認。音声付き全編視聴・実演コードの実行は未実施。

- [102秒](https://www.youtube.com/watch?v=vU-JfZNBdYU&t=102s): 画像を空間上に並んだ数値として扱う。
- [151秒](https://www.youtube.com/watch?v=vU-JfZNBdYU&t=151s): 3×3のパラメータを空間の各位置で共有する。
- [238秒](https://www.youtube.com/watch?v=vU-JfZNBdYU&t=238s): 同じ位置の数値同士の積和とバイアス、活性化を説明。
- [393秒](https://www.youtube.com/watch?v=vU-JfZNBdYU&t=393s): 局所パッチとフィルターの内積として解釈。
- [732秒](https://www.youtube.com/watch?v=vU-JfZNBdYU&t=732s): スプレッドシートで斜め線の検出と丸・罰の分類を作る。
- [1210秒](https://www.youtube.com/watch?v=vU-JfZNBdYU&t=1210s): 局所特徴を他のタスクへ利用する転移学習への接続。
- [1246秒](https://www.youtube.com/watch?v=vU-JfZNBdYU&t=1246s): 単一チャネルの例でDenseとのパラメータ数を比較。
- [1329秒](https://www.youtube.com/watch?v=vU-JfZNBdYU&t=1329s): 例のフィルターを手動で決めたことを明示。

## 独自補足と限界

手動設定のデモと学習済みの汎用認識器を区別する。内積はノルムにも依存する。単一チャネルの9重み＋バイアスを、任意の多チャネル層にも固定して使わない。特徴の転用が常に成立すると一般化しない。

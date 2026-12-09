# word2vecの目的とモデル

AIcia Solid Project。[元動画](https://www.youtube.com/watch?v=0CXCqxQAKKQ&t=0s)。2026-11-25に日本語自動字幕全文（0〜2200秒）を精読。音声付き全編視聴・数式画像の照合・コード実行は未実施。

- [561秒](https://www.youtube.com/watch?v=0CXCqxQAKKQ&t=561s): CBOWとSkip-gram、および出力計算の方式を分ける。
- [778秒](https://www.youtube.com/watch?v=0CXCqxQAKKQ&t=778s): CBOWで周辺の単語から中央の単語を予測。
- [850秒](https://www.youtube.com/watch?v=0CXCqxQAKKQ&t=850s): 分散表現を得る目的と代理の予測課題を区別。
- [1026秒](https://www.youtube.com/watch?v=0CXCqxQAKKQ&t=1026s): 入力を射影し、文脈を平均して語彙を予測。
- [1404秒](https://www.youtube.com/watch?v=0CXCqxQAKKQ&t=1404s): one-hotとの積は行列の該当列を取り出す。
- [1620秒](https://www.youtube.com/watch?v=0CXCqxQAKKQ&t=1620s): Skip-gramで中央単語から周辺単語を予測。
- [1836秒](https://www.youtube.com/watch?v=0CXCqxQAKKQ&t=1836s): 語彙全体のsoftmaxの計算負荷。
- [2003秒](https://www.youtube.com/watch?v=0CXCqxQAKKQ&t=2003s): negative samplingで正例と負例を学習する。

## 独自補足と適用限界

字幕のone-hot間距離は数式の根拠にしない。異なる標準基底のユークリッド距離は√2という独自補足を区別する。softmaxが常に実行不可能という一般化や、古いライブラリ既定値を固定仕様として採用しない。[原論文要旨](https://arxiv.org/abs/1310.4546)でもnegative samplingをhierarchical softmaxの代替と位置づけている。

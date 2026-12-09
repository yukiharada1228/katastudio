# クラスタ別の疎な文書表現を設計する

AIcia Solid Project、Deep Learning第27回。[動画](https://www.youtube.com/watch?v=gnnnB3gd_0U)。2026-11-30、取得済み字幕0〜1434秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の用語や数式には誤認識がある。

[169秒](https://www.youtube.com/watch?v=gnnnB3gd_0U&t=169s)から4段階の処理を提示。word2vecの単語表現を作り、[230秒](https://www.youtube.com/watch?v=gnnnB3gd_0U&t=230s)からGMMでソフトクラスタリングし、所属確率を保持する。

[368秒](https://www.youtube.com/watch?v=gnnnB3gd_0U&t=368s)からIDFを掛けた文書集約、[455秒](https://www.youtube.com/watch?v=gnnnB3gd_0U&t=455s)からクラスタごとに確率を掛けた単語ベクトルを連結する構成を説明する。[527秒](https://www.youtube.com/watch?v=gnnnB3gd_0U&t=527s)から小さい絶対値を0にする疎化、[580秒](https://www.youtube.com/watch?v=gnnnB3gd_0U&t=580s)から文書ごとの最大・最小成分を集計して閾値を定める例を述べる。

[729秒](https://www.youtube.com/watch?v=gnnnB3gd_0U&t=729s)から分類と検索の評価、[803秒](https://www.youtube.com/watch?v=gnnnB3gd_0U&t=803s)から複数の話題の混合を扱う意図を説明。[887秒](https://www.youtube.com/watch?v=gnnnB3gd_0U&t=887s)から他の語との集約と疎化で残るブロックが変わる直感、[1007秒](https://www.youtube.com/watch?v=gnnnB3gd_0U&t=1007s)からクラスタごとの重み付き和として見る。[1195秒](https://www.youtube.com/watch?v=gnnnB3gd_0U&t=1195s)以降は疎化と速度の利点を紹介する。

独自補足・限界: [原論文](https://aclanthology.org/D17-1069/)で手法を確認。GMM所属確率は単語型に対して固定なので、各出現の語義を推定する文脈化モデルと同義ではない。疎化が次元自体や統計上の次元の問題を消すとはしない。固定した統計の適用、空文書、語彙外、疎行列と下流性能の評価は実務向け補足。論文当時の性能を現時点の最高性能とは記載しない。実装実行は未実施。

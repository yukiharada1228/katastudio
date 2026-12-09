# word2vec数理編：アナロジーの説明と限界

AIcia Solid Project「word2vec の数理」(Deep Learning 22)。[動画](https://www.youtube.com/watch?v=jlmt4nY0-o0)。2026-11-30、取得済み字幕0〜1235秒を全文精読。音声付き全編視聴・黒板の全式照合は未実施。自動字幕の数式・固有名詞には誤認識がある。

[58秒](https://www.youtube.com/watch?v=jlmt4nY0-o0&t=58s)からCBOWを復習し、入力埋め込みの平均を出力行列とsoftmaxで単語予測へ変える。[171秒](https://www.youtube.com/watch?v=jlmt4nY0-o0&t=171s)では実際の高速化とは分け、説明ではfull softmaxを使うと断る。

[342秒](https://www.youtube.com/watch?v=jlmt4nY0-o0&t=342s)から行列とベクトルの積を各行との内積として見る。[433秒](https://www.youtube.com/watch?v=jlmt4nY0-o0&t=433s)以降、出力行列の行が語に対応し、同じ文脈ならlogitの大小とsoftmax確率の大小が一致することを説明する。

[714秒](https://www.youtube.com/watch?v=jlmt4nY0-o0&t=714s)から代名詞を予測する例で、異なる語の文脈と出力ベクトルの関係を見る。[828秒](https://www.youtube.com/watch?v=jlmt4nY0-o0&t=828s)から共通の文脈を差し引き、語の差分が共通する向きという直感へつなぐ。

[944秒](https://www.youtube.com/watch?v=jlmt4nY0-o0&t=944s)から、単一方向の内積だけでは全ベクトルの関係を説明し切れておらず、他の方向での差が小さいという補足が必要だと述べる。[1187秒](https://www.youtube.com/watch?v=jlmt4nY0-o0&t=1187s)以降、確立した説明の紹介ではなく自身の考察だと明言する。従って「線形モデルなら必ずアナロジーが成立する」という定理として配布しない。

独自補足: 同一文脈hについて log(p(a|h)/p(b|h))=(u_a-u_b)^T h。これは出力の比を説明するが、入力ベクトルの差が全方向で一致することまでは導かない。近傍検索はコーパス、正規化、語彙・候補除外の条件を記録して評価する。関連する元研究は [Mikolovらの2013年論文](https://aclanthology.org/N13-1090/)であり、本講義のCBOWの説明と同一の証明とは扱わない。公平性や意味の完全な理解の根拠にも用いない。

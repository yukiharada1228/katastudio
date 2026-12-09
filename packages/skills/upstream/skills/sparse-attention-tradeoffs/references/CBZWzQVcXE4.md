# GPT-3の構成とSparse Attention

AIcia Solid Project [動画](https://www.youtube.com/watch?v=CBZWzQVcXE4)。2026-11-30、取得済み字幕0〜1038秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の誤認識は逐語引用しない。

[334秒](https://www.youtube.com/watch?v=CBZWzQVcXE4&t=334s)からGPT-2を基礎とする構成、[363秒](https://www.youtube.com/watch?v=CBZWzQVcXE4&t=363s)から175B・層数・幅・context、[523秒](https://www.youtube.com/watch?v=CBZWzQVcXE4&t=523s)から学習データの構成を説明する。モデル規模とデータ・計算の比較は当時の条件の紹介。

[719秒](https://www.youtube.com/watch?v=CBZWzQVcXE4&t=719s)からSparse Transformer、[762秒](https://www.youtube.com/watch?v=CBZWzQVcXE4&t=762s)から近い位置と遠い位置への疎な参照、層を経由する情報の伝達を説明。[985秒](https://www.youtube.com/watch?v=CBZWzQVcXE4&t=985s)付近の構成の要約を全層の疎化と一般化しない。

独自補足: [GPT-3原論文§2.1](https://arxiv.org/html/2005.14165v4#S2.SS1)のdenseと局所帯状sparseの交互使用を確認。[Sparse Transformer原論文](https://arxiv.org/abs/1904.10509)の疎化とkernelを参照し、位置間の係数と学習重み、maskと実際の演算削減を区別した。メモリ・遅延の実測手順は実務向け補足で、kernel実装・速度測定は未実施。

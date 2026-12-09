# パラメータ共有の効果とコストを比較する

AIcia Solid Project [動画](https://www.youtube.com/watch?v=du-hz9SVjj8)。2026-11-30、取得済み字幕0〜1211秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[112秒](https://www.youtube.com/watch?v=du-hz9SVjj8&t=112s)からモデル規模と速度、[175秒](https://www.youtube.com/watch?v=du-hz9SVjj8&t=175s)から大型化で性能が上がっても速度が落ちる例を説明。[243秒](https://www.youtube.com/watch?v=du-hz9SVjj8&t=243s)から埋め込み分解を紹介し、[429秒](https://www.youtube.com/watch?v=du-hz9SVjj8&t=429s)から小さい埋め込みを隠れ次元へ射影する二段構成、[625秒](https://www.youtube.com/watch?v=du-hz9SVjj8&t=625s)から数を比較する。

[710秒](https://www.youtube.com/watch?v=du-hz9SVjj8&t=710s)から層間共有、[814秒](https://www.youtube.com/watch?v=du-hz9SVjj8&t=814s)からAttentionとFFNを別々に共有する比較と講師の考察。[966秒](https://www.youtube.com/watch?v=du-hz9SVjj8&t=966s)からNSPを振り返り、[1042秒](https://www.youtube.com/watch?v=du-hz9SVjj8&t=1042s)から連続文を逆順にしたSOPを説明する。

訂正・独自補足: [原論文](https://arxiv.org/abs/1909.11942)の二つのパラメータ削減手法と文間の目的を確認。LayerNormにパラメータがないという動画の説明は採用せず、通常の学習scale/biasを計上する。小さい表現への射影と、拡大による情報の完全復元も区別。メモリ・演算・時間を別に比較すること、共有の適用範囲の確認は実務用補足。モデル実行は未実施。

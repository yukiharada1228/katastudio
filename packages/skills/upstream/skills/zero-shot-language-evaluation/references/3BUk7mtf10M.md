# 追加学習なしの言語タスク評価を設計する：出典 3BUk7mtf10M

AIcia Solid Project [動画](https://www.youtube.com/watch?v=3BUk7mtf10M)。2026-11-30、取得済み字幕0〜1325秒を全文精読。音声付き全編視聴・図の全行照合・モデル実行は未実施。自動字幕の誤認識と独自補足を区別する。

[198秒](https://www.youtube.com/watch?v=3BUk7mtf10M&t=198s)から次単語予測と常識問題の例。[380秒](https://www.youtube.com/watch?v=3BUk7mtf10M&t=380s)からGPTとの構造差、[547秒](https://www.youtube.com/watch?v=3BUk7mtf10M&t=547s)からWebTextとデータの量・質・範囲を説明する。

[786秒](https://www.youtube.com/watch?v=3BUk7mtf10M&t=786s)からタスク別評価。[894秒](https://www.youtube.com/watch?v=3BUk7mtf10M&t=894s)付近で置換候補の後続確率を比較する例、[1009秒](https://www.youtube.com/watch?v=3BUk7mtf10M&t=1009s)から要約の接頭辞、[1081秒](https://www.youtube.com/watch?v=3BUk7mtf10M&t=1081s)から翻訳、[1151秒](https://www.youtube.com/watch?v=3BUk7mtf10M&t=1151s)から一問一答の弱さとモデル規模への期待を述べる。

独自補足・限界: [元論文](https://cdn.openai.com/better-language-models/language_models_are_unsupervised_multitask_learners.pdf)と照合し、zero-shotはタスク別勾配更新なしという条件を中心に扱う。要約の見栄え、低いPPL、特定問題の成功を、QAや翻訳全体の運用品質と同一視しない。データ混入、token化、出力抽出、生成条件と指標の固定は実務向け補足。現在のGPT製品の仕様をこの歴史的モデルから推定しない。

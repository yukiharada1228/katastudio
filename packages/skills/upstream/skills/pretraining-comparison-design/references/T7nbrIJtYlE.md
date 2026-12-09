# 事前学習の改善要因を切り分ける

AIcia Solid Project [動画](https://www.youtube.com/watch?v=T7nbrIJtYlE)。2026-11-30、取得済み字幕0〜518秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[82秒](https://www.youtube.com/watch?v=T7nbrIJtYlE&t=82s)からハイパーパラメータを元のBERTに固定する問題と、データ量が違う比較の交絡を説明。[162秒](https://www.youtube.com/watch?v=T7nbrIJtYlE&t=162s)から構造以外の学習条件による改善を紹介する。

[210秒](https://www.youtube.com/watch?v=T7nbrIJtYlE&t=210s)からデータ・batch・stepの増加、[278秒](https://www.youtube.com/watch?v=T7nbrIJtYlE&t=278s)からNSP削除、[325秒](https://www.youtube.com/watch?v=T7nbrIJtYlE&t=325s)から長い入力の構成、[382秒](https://www.youtube.com/watch?v=T7nbrIJtYlE&t=382s)から動的maskの生成を説明する。最後に学習余地が残るという解釈を述べる。

独自補足・限界: [原論文](https://arxiv.org/abs/1907.11692)は学習条件・データ規模を慎重に比較する研究として確認。構造が基本的に同じことはtokenizerまで同じことではない。NSPがあらゆる条件で不要、元研究に実装ミスがあったという断定は採用しない。総token数、文書境界、調整予算の比較は実務上の補足。学習実行は未実施。

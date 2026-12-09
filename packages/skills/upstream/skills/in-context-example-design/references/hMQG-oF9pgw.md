# GPT-3の文脈内の例示とタスク評価

AIcia Solid Project [動画](https://www.youtube.com/watch?v=hMQG-oF9pgw)。2026-11-30、取得済み字幕0〜1179秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の誤認識は逐語引用しない。

[119秒](https://www.youtube.com/watch?v=hMQG-oF9pgw&t=119s)から指示・例・続きの生成、[215秒](https://www.youtube.com/watch?v=hMQG-oF9pgw&t=215s)からfew-shot、[231秒](https://www.youtube.com/watch?v=hMQG-oF9pgw&t=231s)からzero-shotを説明。[281秒](https://www.youtube.com/watch?v=hMQG-oF9pgw&t=281s)以降ではタスク別の追加学習をしない点を強調する。

[384秒](https://www.youtube.com/watch?v=hMQG-oF9pgw&t=384s)から事前学習と例示の関係の解釈、[515秒](https://www.youtube.com/watch?v=hMQG-oF9pgw&t=515s)付近では仕組みの説明が確立した結論ではないことに触れる。[646秒](https://www.youtube.com/watch?v=hMQG-oF9pgw&t=646s)から質問応答、[728秒](https://www.youtube.com/watch?v=hMQG-oF9pgw&t=728s)から翻訳、[802秒](https://www.youtube.com/watch?v=hMQG-oF9pgw&t=802s)から弱いタスク、[869秒](https://www.youtube.com/watch?v=hMQG-oF9pgw&t=869s)から算術、[966秒](https://www.youtube.com/watch?v=hMQG-oF9pgw&t=966s)から記事の人手識別を扱う。

独自補足: [原論文§2.4・§3・§4](https://arxiv.org/html/2005.14165v4)で重み更新なしの評価と汚染の問題を確認。本文の日本語例は説明用で、原論文の実験そのものとは限らない。例の選択・順序の比較、開発/評価分離、費用の記録は実務向け補足。記事識別は限定した実験であり、任意の生成文を識別不能とする証拠ではない。生成実験は未実施。

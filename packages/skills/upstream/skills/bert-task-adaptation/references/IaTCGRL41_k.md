# BERTの事前学習とタスク適用を点検する：出典 IaTCGRL41_k

AIcia Solid Project [動画](https://www.youtube.com/watch?v=IaTCGRL41_k)。2026-11-30、取得済み字幕0〜1847秒を全文精読。音声付き全編視聴・図の全行照合・モデル実行は未実施。自動字幕の誤認識と独自補足を区別する。

[346秒](https://www.youtube.com/watch?v=IaTCGRL41_k&t=346s)から転移学習の意義を説明し、[914秒](https://www.youtube.com/watch?v=IaTCGRL41_k&t=914s)からencoderと入力の構造を紹介。[1080秒](https://www.youtube.com/watch?v=IaTCGRL41_k&t=1080s)からCLS/SEP、[1111秒](https://www.youtube.com/watch?v=IaTCGRL41_k&t=1111s)からsegmentを含む埋め込みを説明する。

[1245秒](https://www.youtube.com/watch?v=IaTCGRL41_k&t=1245s)からMLMとNSP、[1531秒](https://www.youtube.com/watch?v=IaTCGRL41_k&t=1531s)から文分類、[1643秒](https://www.youtube.com/watch?v=IaTCGRL41_k&t=1643s)からNERの位置ごとの特徴の利用を説明する。

訂正・独自補足: [BERT原論文](https://arxiv.org/html/1810.04805v2)と照合。単一文はCLS・本文・SEPでありSEP二つを必須にしない。15%の予測対象はすべてMASKへ変えるわけではなく80/10/10の置換規則がある。NERを品詞分類と同義にせず、subwordと正解spanの整列を補足する。数千件で必ず十分というデータ量の保証はしない。動画中の検索製品導入の年など歴史の細部は本Skillの判断根拠に採用しない。

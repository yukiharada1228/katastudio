# 言語モデルの規模と計算予算を検討する

AIcia Solid Project [動画](https://www.youtube.com/watch?v=n1QYofU3_hY)。2026-11-30、取得済み字幕0〜1323秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[126秒](https://www.youtube.com/watch?v=n1QYofU3_hY&t=126s)から規模と損失の傾向、[279秒](https://www.youtube.com/watch?v=n1QYofU3_hY&t=279s)からN・D・Cとcross-entropyの関係を説明。数値は経験的な観測であり厳密な保証ではない。

[577秒](https://www.youtube.com/watch?v=n1QYofU3_hY&t=577s)から計算予算の配分、[594秒](https://www.youtube.com/watch?v=n1QYofU3_hY&t=594s)からC≈6NBS、[695秒](https://www.youtube.com/watch?v=n1QYofU3_hY&t=695s)から当時の配分例。[1032秒](https://www.youtube.com/watch?v=n1QYofU3_hY&t=1032s)から式ごとに固定条件が異なる注意を説明する。

[1099秒](https://www.youtube.com/watch?v=n1QYofU3_hY&t=1099s)以降は外挿上の破綻への期待・予測、[1159秒](https://www.youtube.com/watch?v=n1QYofU3_hY&t=1159s)から効率の良いモデルの探索を論じる。物理学との類推や将来予測を実証済みの法則にはしない。

独自補足: [2020年の原論文](https://arxiv.org/abs/2001.08361)でcross-entropyの経験則と固定計算量の配分という対象を確認。[2022年の後続研究](https://arxiv.org/abs/2203.15556)では学習token量との配分が見直されており、動画の比率を現在の万能な推奨としない。後続研究自体も全環境の最適解ではない。tokenizerと測定条件、外挿の不確かさ、推論を含む総コストの検討は実務向け補足。学習実行は未実施。

# doc2vec：文書表現と未知文書の推定

AIcia Solid Project「doc2vec」(Deep Learning 23)。[動画](https://www.youtube.com/watch?v=lJocgM6Pa18)。2026-11-30、取得済み字幕0〜1192秒を全文精読。音声付き全編視聴・コード実行は未実施。自動字幕のモデル名は原論文と照合。

[90秒](https://www.youtube.com/watch?v=lJocgM6Pa18&t=90s)からbag-of-words、n-gram等を対比。[201秒](https://www.youtube.com/watch?v=lJocgM6Pa18&t=201s)から感情分類、[318秒](https://www.youtube.com/watch?v=lJocgM6Pa18&t=318s)から検索結果の組による評価を説明する。異なる検索クエリから取った文書が必ず意味的に無関係とは限らず、代理の正負ラベルと解釈する。紹介値は当時の実験条件の結果であり現時点の優劣ではない。

[467秒](https://www.youtube.com/watch?v=lJocgM6Pa18&t=467s)からPV-DM。文書IDのベクトルと周辺単語の情報で単語を予測する。[614秒](https://www.youtube.com/watch?v=lJocgM6Pa18&t=614s)以降の説明では、単語ベクトルの平均と文書ベクトルを連結する構成を示す。文書IDからベクトルを引くこと自体は文書の意味を自動的に読む処理ではなく、予測課題で文書ごとに学習した表現を得る。

[776秒](https://www.youtube.com/watch?v=lJocgM6Pa18&t=776s)から未知文書の推定。共有単語ベクトルと出力側のパラメータを固定し、新文書ベクトルだけを単語予測課題で最適化する。[902秒](https://www.youtube.com/watch?v=lJocgM6Pa18&t=902s)からPV-DBOWでは文書IDから文書内の単語を予測し、[1031秒](https://www.youtube.com/watch?v=lJocgM6Pa18&t=1031s)から両方式のベクトルの連結を説明する。

[1057秒](https://www.youtube.com/watch?v=lJocgM6Pa18&t=1057s)以降の実装の既定値やPV-DMの優位性は当時の説明として扱い、普遍的な選択規則にしない。末尾の巨大なn-gramという比喩も、文書IDが明示的な語順符号化を保証するという説明にはしない。

独自補足: [原論文](https://arxiv.org/html/1405.4053v2)のPV-DM/PV-DBOW、未知文書の推定と照合。平均・連結で語順の扱いが異なる。文書分割と重複排除を先に決め、ラベルを推定に使わず、未知文書での推定時間・反復回数・乱数による変動と下流性能を測る。原論文の学習プロトコルを、未知データを一切使わない実務条件と同一視しない。

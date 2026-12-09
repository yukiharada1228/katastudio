# Luceneの歴史的なClassic系スコアの分解

AIcia Solid Project [動画](https://www.youtube.com/watch?v=V7WVdlUSOco)。2026-11-30、取得済み字幕0〜1147秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[41秒](https://www.youtube.com/watch?v=V7WVdlUSOco&t=41s)からqueryNorm・coord・TF・IDF²・boost・normの式、[71秒](https://www.youtube.com/watch?v=V7WVdlUSOco&t=71s)から版ごとの差、[303秒](https://www.youtube.com/watch?v=V7WVdlUSOco&t=303s)から各因子を説明する。[414秒](https://www.youtube.com/watch?v=V7WVdlUSOco&t=414s)からquery正規化とIDFの重み、[646秒](https://www.youtube.com/watch?v=V7WVdlUSOco&t=646s)からタイトル等のboost、[706秒](https://www.youtube.com/watch?v=V7WVdlUSOco&t=706s)からnorm、[880秒](https://www.youtube.com/watch?v=V7WVdlUSOco&t=880s)からsqrt(freq)、[947秒](https://www.youtube.com/watch?v=V7WVdlUSOco&t=947s)からcoordを扱う。

独自補足・修正: [Lucene 6.6.1 ClassicSimilarity](https://lucene.apache.org/core/6_6_1/core/org/apache/lucene/search/similarities/ClassicSimilarity.html)でsqrt(freq)、coord、queryNormを確認し、歴史的な式として整理した。現在のElasticsearch全体の標準式とはしない。queryNormだけで異なるqueryのscoreが同じ関連度尺度に校正されるとは保証しない。索引時boostに関する動画の理由を全製品・全時代の仕様として一般化しない。[現在のExplain API](https://www.elastic.co/docs/api/elasticsearch/operation/operation-explain)で対象queryと文書に基づく確認を実務手順へ補足。検索クラスタの実行・設定変更は未実施。

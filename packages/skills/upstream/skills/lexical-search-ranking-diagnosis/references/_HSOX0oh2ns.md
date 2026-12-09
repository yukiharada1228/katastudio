# BM25の語頻度の飽和と長さ補正

AIcia Solid Project [動画](https://www.youtube.com/watch?v=_HSOX0oh2ns)。2026-11-30、取得済み字幕0〜1413秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[60秒](https://www.youtube.com/watch?v=_HSOX0oh2ns&t=60s)からTF-IDFとの関係、[215秒](https://www.youtube.com/watch?v=_HSOX0oh2ns&t=215s)から式とk1・b・文書長・平均長を説明する。[334秒](https://www.youtube.com/watch?v=_HSOX0oh2ns&t=334s)からfの種類に触れるが、本動画のカウントの説明とClassic系のsqrt(freq)の説明は区別する。

[464秒](https://www.youtube.com/watch?v=_HSOX0oh2ns&t=464s)から特別な値・極限・増減で式を読む方法、[569秒](https://www.youtube.com/watch?v=_HSOX0oh2ns&t=569s)から平均文書長のときの簡略化、[615秒](https://www.youtube.com/watch?v=_HSOX0oh2ns&t=615s)から0/1回と飽和、[790秒](https://www.youtube.com/watch?v=_HSOX0oh2ns&t=790s)から相対的な長さ、[1092秒](https://www.youtube.com/watch?v=_HSOX0oh2ns&t=1092s)からbの補正強度を扱う。

独自補足・修正: [Lucene 9.12.1 BM25Similarity](https://lucene.apache.org/core/9_12_1/core/org/apache/lucene/search/similarities/BM25Similarity.html)のIDFはlog(1+(N−df+0.5)/(df+0.5))で単純なlog(N/df)と同じではない。[Elasticsearchのsimilarity設定](https://www.elastic.co/docs/reference/elasticsearch/index-settings/similarity)でfieldごとの設定とBM25を確認した。カウントの平方根を現在のBM25へそのまま入れない。k1=0の境界と、一致語がないf=0の取扱いを独自補足。ライブの検索エンジンの動作検証は未実施。

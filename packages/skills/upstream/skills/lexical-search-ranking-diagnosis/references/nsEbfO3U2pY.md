# TF-IDFの語の割合と文書頻度

AIcia Solid Project [動画](https://www.youtube.com/watch?v=nsEbfO3U2pY)。2026-11-30、取得済み字幕0〜1003秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[85秒](https://www.youtube.com/watch?v=nsEbfO3U2pY&t=85s)から検索候補と順位の例、[154秒](https://www.youtube.com/watch?v=nsEbfO3U2pY&t=154s)から共通語と文書長の問題、[226秒](https://www.youtube.com/watch?v=nsEbfO3U2pY&t=226s)から語と文書のマッチ度を説明する。[392秒](https://www.youtube.com/watch?v=nsEbfO3U2pY&t=392s)から文書内割合のTFとlog(N/df)のIDF、[541秒](https://www.youtube.com/watch?v=nsEbfO3U2pY&t=541s)から文書に語が入る頻度の逆数、[760秒](https://www.youtube.com/watch?v=nsEbfO3U2pY&t=760s)から自己情報量という解釈、[909秒](https://www.youtube.com/watch?v=nsEbfO3U2pY&t=909s)からまとめを扱う。

独自補足: このTFは割合で、他の実装のカウント・平方根TFやcosine正規化とは異なる。IDFも平滑化等の変種がある。logは大小を保つが、複数語を重み付きで足した順位まで同じとは限らない。自己情報量の数値は対数の底と仮定による。希少な語が常に意図に重要とはせず、token化と関連度判定を実務の手順に補った。現在のElasticsearchの実装と同一という扱いはしない。

# 文字n-gramによる単語表現を点検する

AIcia Solid Project、Deep Learning第25回。[動画](https://www.youtube.com/watch?v=3YUq_wTOo68)。2026-11-30、取得済み字幕0〜1217秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の用語や数式には誤認識がある。

[79秒](https://www.youtube.com/watch?v=3YUq_wTOo68&t=79s)からword2vecを単語単位の共起モデルとして振り返り、[116秒](https://www.youtube.com/watch?v=3YUq_wTOo68&t=116s)から共通する部分文字列を使う着想を説明する。

[202秒](https://www.youtube.com/watch?v=3YUq_wTOo68&t=202s)からSkip-gramとnegative sampling、[335秒](https://www.youtube.com/watch?v=3YUq_wTOo68&t=335s)から境界記号、文字3-gram、単語全体の各ベクトルを合成する例。[601秒](https://www.youtube.com/watch?v=3YUq_wTOo68&t=601s)から文脈語との内積とsigmoidを説明する。

[676秒](https://www.youtube.com/watch?v=3YUq_wTOo68&t=676s)から未知語を部分文字列から作る発想。[746秒](https://www.youtube.com/watch?v=3YUq_wTOo68&t=746s)から類似度、[848秒](https://www.youtube.com/watch?v=3YUq_wTOo68&t=848s)から形態的アナロジー、[1060秒](https://www.youtube.com/watch?v=3YUq_wTOo68&t=1060s)からデータ量による評価を紹介する。個別実験の改善を言語理解全体の優位性に拡張しない。

独自補足: [元論文](https://arxiv.org/html/1607.04606v2)で文字n-gram、境界、単語全体、hashによる共有を照合。論文は3〜6文字も使用し、意味単位を必ず抽出する仕組みではない。ファイル形式・API・正規化の確認、低頻度語別の評価は実務向け補足。実装の実行は未実施。

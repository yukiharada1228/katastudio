# 順序を変える事前学習と系列メモリを整理する：出典 tG-WI9qMluE

AIcia Solid Project [動画](https://www.youtube.com/watch?v=tG-WI9qMluE)。2026-11-30、取得済み字幕0〜755秒を全文精読。音声付き全編視聴・図の全行照合・モデル実行は未実施。自動字幕の誤認識と独自補足を区別する。

[48秒](https://www.youtube.com/watch?v=tG-WI9qMluE&t=48s)から事前学習モデル、[147秒](https://www.youtube.com/watch?v=tG-WI9qMluE&t=147s)から過去層のkey/valueへの追加と勾配停止を説明。[254秒](https://www.youtube.com/watch?v=tG-WI9qMluE&t=254s)から実際にはtokenを並べ替えずmaskで実現する点、[284秒](https://www.youtube.com/watch?v=tG-WI9qMluE&t=284s)でtwo-streamの詳細は省略する。

[313秒](https://www.youtube.com/watch?v=tG-WI9qMluE&t=313s)から相対位置・相対segment、[468秒](https://www.youtube.com/watch?v=tG-WI9qMluE&t=468s)から下流利用時との違い、[605秒](https://www.youtube.com/watch?v=tG-WI9qMluE&t=605s)から推論で順列処理しない注意を述べる。

訂正・独自補足: [原論文](https://arxiv.org/html/1906.08237v2)のtwo-streamを補足。[著者のclassifier_utils.py](https://github.com/zihangdai/xlnet/blob/master/classifier_utils.py)は本文・SEPの後にCLSを加え、[run_classifier.py](https://github.com/zihangdai/xlnet/blob/master/run_classifier.py)はlast summaryを既定にする。従って動画の「最初のCLSではなく最後のSEPを使う」を普遍的な規則にしない。対象実装の位置と出力抽出を確認する。推論時にすべてのmaskが消えるとも一般化しない。

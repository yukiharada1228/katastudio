# BLEUのクリップ・幾何平均・長さ罰則

AIcia Solid Project [動画](https://www.youtube.com/watch?v=aZJAizFSTWg)。2026-11-30、取得済み字幕0〜1355秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[95秒](https://www.youtube.com/watch?v=aZJAizFSTWg&t=95s)から正解訳が複数あり評価が難しい背景、[232秒](https://www.youtube.com/watch?v=aZJAizFSTWg&t=232s)から候補訳と複数参照、[324秒](https://www.youtube.com/watch?v=aZJAizFSTWg&t=324s)から修正precision、[452秒](https://www.youtube.com/watch?v=aZJAizFSTWg&t=452s)から反復語を上限でクリップする例を扱う。[605秒](https://www.youtube.com/watch?v=aZJAizFSTWg&t=605s)から次数別の全体集計、[755秒](https://www.youtube.com/watch?v=aZJAizFSTWg&t=755s)から幾何平均、[879秒](https://www.youtube.com/watch?v=aZJAizFSTWg&t=879s)から短い訳への罰則、[1112秒](https://www.youtube.com/watch?v=aZJAizFSTWg&t=1112s)から総長と近い参照長の選択を説明する。

独自補足・修正: [原論文§2](https://aclanthology.org/P02-1040.pdf)では各n-gramの参照中最大出現回数を上限とする。動画の「参照を固定する」説明をすべてのn-gramが同じ参照文を使う規則とは解釈しない。word n-gramとcharacter n-gramを区別し、語の一致で意味・否定や流暢さが保証されるとはしない。[SacreBLEU公式](https://github.com/mjpost/sacrebleu)のsignature、平滑化、tokenizerの設定を参照し、再現条件と短文・空候補の注意を補った。人手評価と学習による品質改善は未検証。

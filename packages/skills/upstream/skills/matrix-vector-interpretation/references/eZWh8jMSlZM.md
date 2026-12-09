# 行列積を行との内積とスコアとして捉える

AIcia Solid Project [動画](https://www.youtube.com/watch?v=eZWh8jMSlZM)。2026-11-30、取得済み字幕0〜503秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[73秒](https://www.youtube.com/watch?v=eZWh8jMSlZM&t=73s)からn×m行列と入力、[108秒](https://www.youtube.com/watch?v=eZWh8jMSlZM&t=108s)から行のベクトルとしての見方、[139秒](https://www.youtube.com/watch?v=eZWh8jMSlZM&t=139s)から成分表示、[180秒](https://www.youtube.com/watch?v=eZWh8jMSlZM&t=180s)から各出力が行との内積になることを説明する。[274秒](https://www.youtube.com/watch?v=eZWh8jMSlZM&t=274s)から内積を並べた形、[295秒](https://www.youtube.com/watch?v=eZWh8jMSlZM&t=295s)から類似度と係数・データの積和、[342秒](https://www.youtube.com/watch?v=eZWh8jMSlZM&t=342s)から畳み込み・単語表現・Attentionとの接点、[384秒](https://www.youtube.com/watch?v=eZWh8jMSlZM&t=384s)から列と行の見方の使い分けを扱う。末尾は続編の案内。

独自補足・修正: 動画では行・列の向きの厳密な表記を省いているが、実装に向けてshapeと転置を明示した。内積はノルムにも依存するので、そのままcosine・確率・意味の正しさとはしない。方向が一致する短いベクトルより斜めの長いベクトルの内積が大きくなる反例を独自検算。非正規直交基底での座標抽出との違いも補った。Attention等は内積の後の処理と分け、ここで実モデルの性能を検証したとはしない。

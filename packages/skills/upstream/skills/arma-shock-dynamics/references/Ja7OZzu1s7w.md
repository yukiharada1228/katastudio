# ARMA過程と誤差項の意味

AIcia Solid Project [動画](https://www.youtube.com/watch?v=Ja7OZzu1s7w)。2026-11-30、取得済み字幕0〜1502秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[239秒](https://www.youtube.com/watch?v=Ja7OZzu1s7w&t=239s)からAR(1)、[357秒](https://www.youtube.com/watch?v=Ja7OZzu1s7w&t=357s)から係数による見た目の違い、[416秒](https://www.youtube.com/watch?v=Ja7OZzu1s7w&t=416s)から定常・非定常の直感、[458秒](https://www.youtube.com/watch?v=Ja7OZzu1s7w&t=458s)からAR(p)を扱う。[565秒](https://www.youtube.com/watch?v=Ja7OZzu1s7w&t=565s)からMA、[738秒](https://www.youtube.com/watch?v=Ja7OZzu1s7w&t=738s)から次数の異なる図の比較、[810秒](https://www.youtube.com/watch?v=Ja7OZzu1s7w&t=810s)からARMAの結合を説明する。

[898秒](https://www.youtube.com/watch?v=Ja7OZzu1s7w&t=898s)から一時的な誤差と持続する変化、[1136秒](https://www.youtube.com/watch?v=Ja7OZzu1s7w&t=1136s)から体重を題材にARMA(1,1)でショックが残る例、[1324秒](https://www.youtube.com/watch?v=Ja7OZzu1s7w&t=1324s)から誤差項を通した変化の解釈を扱う。末尾は後続のインパルス応答への案内。

独自補足・修正: cと平均c/(1−Σφ)を区別し、white noiseとinnovation・残差を分けた。定常性の図による説明には初期分布と係数の条件を補足。AR(2)の例は字幕の係数が描写と整合しないため数値を採用せず、独自の明示した係数で検算した。[statsmodels ArmaProcess](https://www.statsmodels.org/stable/generated/statsmodels.tsa.arima_process.ArmaProcess.html)のラグ多項式・根・符号規約を照合。ARMA(1,1)の応答1、1.3、1.04、0.832を直接反復とライブラリで検算した。残差への代入を広告・運動等の実際の介入効果と同一視しない。著者コード・実データへの検証は未実施。

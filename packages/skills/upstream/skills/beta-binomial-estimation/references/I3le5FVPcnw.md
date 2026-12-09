# Beta事前分布によるMAPと事前知識

AIcia Solid Project [動画](https://www.youtube.com/watch?v=I3le5FVPcnw)。2026-11-30、取得済み字幕0〜2265秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[95秒](https://www.youtube.com/watch?v=I3le5FVPcnw&t=95s)から少数回のサイコロのMLE、[204秒](https://www.youtube.com/watch?v=I3le5FVPcnw&t=204s)から確率に硬い範囲を設ける案、[387秒](https://www.youtube.com/watch?v=I3le5FVPcnw&t=387s)からその閾値への違和感、[571秒](https://www.youtube.com/watch?v=I3le5FVPcnw&t=571s)から2/3と60/100のコインの比較を扱う。

[667秒](https://www.youtube.com/watch?v=I3le5FVPcnw&t=667s)から事前分布、[736秒](https://www.youtube.com/watch?v=I3le5FVPcnw&t=736s)からp^50(1−p)^50、[881秒](https://www.youtube.com/watch?v=I3le5FVPcnw&t=881s)から事前と尤度の積、[1090秒](https://www.youtube.com/watch?v=I3le5FVPcnw&t=1090s)付近で今回の推定がMAPだと明示する。[1108秒](https://www.youtube.com/watch?v=I3le5FVPcnw&t=1108s)から60/100の更新、[1339秒](https://www.youtube.com/watch?v=I3le5FVPcnw&t=1339s)からコイン集団による事前の解釈、[1980秒](https://www.youtube.com/watch?v=I3le5FVPcnw&t=1980s)から事前の幅とサイコロのDirichlet版、[2175秒](https://www.youtube.com/watch?v=I3le5FVPcnw&t=2175s)から当時の告知を含む。

独自補足・修正: 連続pでは点確率ではなく密度であり、尤度×事前は事後に比例する未正規化密度。Betaの指数はパラメータ−1なので事前はBeta(51,51)、標準偏差は約0.0493。MAPの52/103・110/200と、事後平均53/105・111/202を分けた。MAP最大化をベイズ推論全体とは呼ばず、母集団の頻度以外の事前の解釈も残す。順位は事前次第であり大小の確定ではない。予測は[Stan公式の事後予測の定義](https://mc-stan.org/docs/stan-users-guide/posterior-prediction.html)を参照して独自補足。数式の小例の検算以外に実データ分析は未実施。

# VARと条件付きのGranger予測関係

AIcia Solid Project [動画](https://www.youtube.com/watch?v=fTql4nO8Dnw)。2026-11-30、取得済み字幕0〜1568秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[120秒](https://www.youtube.com/watch?v=fTql4nO8Dnw&t=120s)からARのベクトル化、[301秒](https://www.youtube.com/watch?v=fTql4nO8Dnw&t=301s)から一方向のラグ係数の例、[390秒](https://www.youtube.com/watch?v=fTql4nO8Dnw&t=390s)から相関と因果を説明する。[571秒](https://www.youtube.com/watch?v=fTql4nO8Dnw&t=571s)からラグによる予測関係、共通要因、残差の同時相関という三つの例、[848秒](https://www.youtube.com/watch?v=fTql4nO8Dnw&t=848s)からGrangerの考え方、[979秒](https://www.youtube.com/watch?v=fTql4nO8Dnw&t=979s)から二つの回帰式、[1029秒](https://www.youtube.com/watch?v=fTql4nO8Dnw&t=1029s)から変数追加で学習誤差が減る問題と検定を扱う。

[1134秒](https://www.youtube.com/watch?v=fTql4nO8Dnw&t=1134s)から100件・1000件という著者の数値実験の結果、[1287秒](https://www.youtube.com/watch?v=fTql4nO8Dnw&t=1287s)から過去の共通要因を通した予測情報、[1404秒](https://www.youtube.com/watch?v=fTql4nO8Dnw&t=1404s)からp値だけで因果を判断することへの注意を説明する。末尾は次回IRFへの案内。

独自補足・修正: 動画の「因果なら相関が大きい」「Nを増やすとp値が必ず小さくなる」は一般則として採用しない。Granger非因果の帰無仮説は、指定した条件付けの下でxの全ラグ係数が0であること。省略した共通要因の代理情報による予測改善は直接の介入因果ではなく、常に検定の誤検出とも限らない。[statsmodelsのGranger検定仕様](https://www.statsmodels.org/v0.14.6/generated/statsmodels.tsa.stattools.grangercausalitytests.html)と照合し、単一方程式のSSRによるF統計量とライブラリ結果を独自合成データで比較。共通要因を省いた二変量と条件付きVARの違いも検算した。動画の著者の標本・コードを再現したものではなく、実データの因果効果は未検証。

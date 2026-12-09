# 成功率の個体差と観測誤差を分ける階層モデル

AIcia Solid Project [動画](https://www.youtube.com/watch?v=UjhB_qL0eLY)。2026-11-30、取得済み字幕0〜1347秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[112秒](https://www.youtube.com/watch?v=UjhB_qL0eLY&t=112s)からコインの真の成功率の母平均・母標準偏差という対象、[283秒](https://www.youtube.com/watch?v=UjhB_qL0eLY&t=283s)から100枚を100回ずつ投げた観測比率の標準偏差、[418秒](https://www.youtube.com/watch?v=UjhB_qL0eLY&t=418s)からBetaで決まる真の率と有限試行で決まる成功数の区別を示す。[531秒](https://www.youtube.com/watch?v=UjhB_qL0eLY&t=531s)から二つのランダム性が重なる説明をする。

[574秒](https://www.youtube.com/watch?v=UjhB_qL0eLY&t=574s)から階層モデルの構成、[625秒](https://www.youtube.com/watch?v=UjhB_qL0eLY&t=625s)から母パラメータの事前、[698秒](https://www.youtube.com/watch?v=UjhB_qL0eLY&t=698s)から個体率のBeta、[725秒](https://www.youtube.com/watch?v=UjhB_qL0eLY&t=725s)から個体ごとの観測、[913秒](https://www.youtube.com/watch?v=UjhB_qL0eLY&t=913s)から階層の説明。[1030秒](https://www.youtube.com/watch?v=UjhB_qL0eLY&t=1030s)から数値推定、[1073秒](https://www.youtube.com/watch?v=UjhB_qL0eLY&t=1073s)からMCMCと当時のPyMC3による図、[1122秒](https://www.youtube.com/watch?v=UjhB_qL0eLY&t=1122s)から母平均・標準偏差・個体率の事後を紹介する。

独自補足・修正: n試行の成功数は二項分布で、ベルヌーイ分布は1試行の0/1。比較する分散は成功数そのものではなく成功比率の分散に揃える。σ²<μ(1−μ)はBetaの実行可能域。Skillはμ・集中度κの表現を補足し、動画のμ・σへの事前と同じ事前とは扱わない。[StanのMCMC解析](https://mc-stan.org/docs/reference-manual/analysis.html)と[予測検査](https://mc-stan.org/docs/stan-users-guide/posterior-predictive-checks.html)を参照し、複数chain、R-hat、ESS/MCSE、HMCでの発散、予測の確認を独自補足した。図が重なるだけで収束の証明とはしない。MCMC・著者コードは実行していない。

# ブラウン運動の時間積分の分布

AIcia Solid Project [動画](https://www.youtube.com/watch?v=PrYPWD8nEmI)。2026-11-30、取得済み字幕0〜1596秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[120秒](https://www.youtube.com/watch?v=PrYPWD8nEmI&t=120s)から∫WdWが終点で決まることと∫Wdtの経路依存を比較、[259秒](https://www.youtube.com/watch?v=PrYPWD8nEmI&t=259s)から時間積分の平均、[386秒](https://www.youtube.com/watch?v=PrYPWD8nEmI&t=386s)から分散を二重和で計算する。[475秒](https://www.youtube.com/watch?v=PrYPWD8nEmI&t=475s)から独立増分でCov(W_s,W_u)=σ_B²min(s,u)を得て、[674秒](https://www.youtube.com/watch?v=PrYPWD8nEmI&t=674s)から正方形の対角線で積分を分割し、分散σ_B²T³/3を得る。[833秒](https://www.youtube.com/watch?v=PrYPWD8nEmI&t=833s)から標準偏差のT^(3/2)尺度、[1020秒](https://www.youtube.com/watch?v=PrYPWD8nEmI&t=1020s)から独立正規増分の線形結合による分布の計算を扱う。[1329秒](https://www.youtube.com/watch?v=PrYPWD8nEmI&t=1329s)以降は次回の∫WdWの分布・負値・終点依存への問い。

独自補足・修正: ∫Wdtは連続軌道の通常の時間積分。動画での期待値と極限の交換に関する略説を一般の正当化として採用せず、有限線形結合とL²収束で扱う。左端和を増分へ書き直すときの残り時間はT−tⱼ₊₁であり、有限和の添字を明確にした。分散・標準偏差を各時点で積分する方法は使わない。Cov(A_T,B_T)=T²/2と条件付き分散T³/12は独自に導出した補足で、動画の実施内容とは分ける。[Wolpertのブラウン橋の講義p.1](https://www2.stat.duke.edu/courses/Spring12/sta357/pre12/bridge.pdf)のGaussian過程と共分散を照合し、3万軌道で時間積分・橋の積分の分散を検算。著者コード・実データの検証は未実施。

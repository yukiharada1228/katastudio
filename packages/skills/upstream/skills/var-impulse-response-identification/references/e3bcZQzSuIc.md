# VARのインパルス応答と識別の仮定

AIcia Solid Project [動画](https://www.youtube.com/watch?v=e3bcZQzSuIc)。2026-11-30、取得済み字幕0〜1772秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[113秒](https://www.youtube.com/watch?v=e3bcZQzSuIc&t=113s)からVAR(1)と将来の変化、[190秒](https://www.youtube.com/watch?v=e3bcZQzSuIc&t=190s)から単位変化の応答、[233秒](https://www.youtube.com/watch?v=e3bcZQzSuIc&t=233s)から再帰展開、[419秒](https://www.youtube.com/watch?v=e3bcZQzSuIc&t=419s)から無限MA表現、[504秒](https://www.youtube.com/watch?v=e3bcZQzSuIc&t=504s)から誤差項に対する偏微分を説明する。[576秒](https://www.youtube.com/watch?v=e3bcZQzSuIc&t=576s)から外部の変化と誤差項、[773秒](https://www.youtube.com/watch?v=e3bcZQzSuIc&t=773s)から高次VARと無限展開への補足を扱う。

[898秒](https://www.youtube.com/watch?v=e3bcZQzSuIc&t=898s)から他の誤差項を固定する解釈、[1115秒](https://www.youtube.com/watch?v=e3bcZQzSuIc&t=1115s)から同時点の方向に仮定を置く説明、[1285秒](https://www.youtube.com/watch?v=e3bcZQzSuIc&t=1285s)からCholesky分解、[1380秒](https://www.youtube.com/watch?v=e3bcZQzSuIc&t=1380s)から直交応答の連鎖律、[1428秒](https://www.youtube.com/watch?v=e3bcZQzSuIc&t=1428s)から同時点の非零応答、[1580秒](https://www.youtube.com/watch?v=e3bcZQzSuIc&t=1580s)から二つの方法の仮定をまとめる。終盤は市場や工程の例とシリーズの結び。

独自補足・修正: 動画のgeneralized IRFという呼称の式Ψ_h e_jは、Skillでは非直交IRFとした。一般的なPesaran–Shin型は同時相関を条件付き平均で取り込み、1標準偏差ショックならΨ_hΣe_j/√Σ_jjとなる。この定義と順序不変性は[ECB掲載の研究論文集p.243〜244](https://www.ecb.europa.eu/pub/pdf/other/riskmeasurementandsystemicrisk200704en.pdf#page=244)の条件付き期待値の定義(16)と照合し、VARの再帰から上式を独自に導出した。同資料の式(17)は伝播行列が欠けているように見えるため転記していない。Choleskyの順序は[Stataの構造VAR解説](https://blog.stata.com/2016/09/20/structural-vector-autoregression-models/)と照合。無相関と独立、同時点の再帰制約とラグの双方向性、ショック単位と観測単位を分けた。応答係数の再帰を自己共分散のYule–Walker方程式と同一視せず、無限MAの安定性とMA可逆性も区別。合成VAR(2)の直接伝播、Cholesky順序依存、GIRF順序不変を独自検算した。動画の「IRFでは検定できない」は採用せず推定の誤差帯を補足。著者コード・医療や金融データの因果効果の検証は未実施。

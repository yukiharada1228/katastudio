# 平均報酬と差分価値・定常分布の条件

AIcia Solid Project [動画](https://www.youtube.com/watch?v=0KzrjmlJ42A)。2026-12-01、取得済み字幕0〜2670秒を全文精読。音声付き全編視聴・映像の全図照合は未実施。自動字幕の誤認識は逐語引用しない。

[22秒](https://www.youtube.com/watch?v=0KzrjmlJ42A&t=22s)から割引なし継続課題。[108秒](https://www.youtube.com/watch?v=0KzrjmlJ42A&t=108s)から平均報酬の定義。[186秒](https://www.youtube.com/watch?v=0KzrjmlJ42A&t=186s)から平均報酬の勾配。[236秒](https://www.youtube.com/watch?v=0KzrjmlJ42A&t=236s)から有限期間の期待値を展開。[479秒](https://www.youtube.com/watch?v=0KzrjmlJ42A&t=479s)から方策だけの微分。[736秒](https://www.youtube.com/watch?v=0KzrjmlJ42A&t=736s)から極限と微分の交換の省略。[900秒](https://www.youtube.com/watch?v=0KzrjmlJ42A&t=900s)から条件付き収益。[1240秒](https://www.youtube.com/watch?v=0KzrjmlJ42A&t=1240s)からMarkov性。[1444秒](https://www.youtube.com/watch?v=0KzrjmlJ42A&t=1444s)から平均報酬を回数分引く。[1712秒](https://www.youtube.com/watch?v=0KzrjmlJ42A&t=1712s)から中心化した期待値の収束。[1847秒](https://www.youtube.com/watch?v=0KzrjmlJ42A&t=1847s)から確率行列と固有値の説明。[2003秒](https://www.youtube.com/watch?v=0KzrjmlJ42A&t=2003s)から二つの時間変数の極限。[2111秒](https://www.youtube.com/watch?v=0KzrjmlJ42A&t=2111s)から平均の極限。[2220秒](https://www.youtube.com/watch?v=0KzrjmlJ42A&t=2220s)から差分行動価値の定義。[2325秒](https://www.youtube.com/watch?v=0KzrjmlJ42A&t=2325s)から定常分布での期待値。[2392秒](https://www.youtube.com/watch?v=0KzrjmlJ42A&t=2392s)から時間平均への書換え。[2450秒](https://www.youtube.com/watch?v=0KzrjmlJ42A&t=2450s)から一様性の説明。[2515秒](https://www.youtube.com/watch?v=0KzrjmlJ42A&t=2515s)からまとめ。

独自補足・修正: ρ=lim_N N^−1 E[Σ_{t=0}^{N−1}R_{t+1}]と、割引された初期収益Jγは異なる目的。γ=1を代入するだけでは平均報酬問題にならない。有限状態でも、既約性・非周期性なしに遷移行列の冪が一つの定常分布へ指数的に収束するとは限らない。周期2の交互遷移では固有値−1が残り、中心化した期待報酬が交互に振動する。複数の閉じたクラスでは平均報酬が初期状態に依存し得る。動画の「固有値1以外は絶対値1未満」を一般の確率行列の性質として配布しない。

差分価値は適切な混合条件下の中心化した期待報酬の和、またはPoisson方程式で扱う。平均を引いた確率的報酬の無限和が経路ごとに収束するという意味ではない。一状態で独立な±1報酬なら期待値の各項0でも、各経路の和を有限のreturnとして計算できるわけではない。

極限と微分の交換、三角配列の平均は別途正当化が必要。各固定tでT→∞の収束があっても、0≤t<T全体の一様収束は自動ではない。終端側のT−tが小さい箇所では尾部が残る。幾何的な混合なら尾部誤差Cκ^(T−t)を平均してO(1/T)へ抑える等で処理できる。分布がコンパクトな集合に入ることだけを一様性の証明にしない。

[Suttonほか(1999)](https://proceedings.neurips.cc/paper_files/paper/1999/file/464d828b85b0bed98e80ade0a5c43b0f-Paper.pdf)§1の目的・状態訪問の定義、Theorem 1・付録、§3の状態baselineの注記を照合した。数学的な補足と独自モデルの検算は本リポジトリによる。一般の学習性能・著者コード・実環境・深層モデル訓練は検証していない。

# softmaxのlogitと確率の関係

AIcia Solid Project [softmaxの関数がたり](https://www.youtube.com/watch?v=5CwLT-IQB9E)。2026-12-01、取得済み字幕0〜1363秒・343行を全文精読。音声付き全編視聴・動画の全図照合は未実施。自動字幕の誤認識は逐語引用しない。

[45秒](https://www.youtube.com/watch?v=5CwLT-IQB9E&t=45s)からsoftmaxの定義。[127秒](https://www.youtube.com/watch?v=5CwLT-IQB9E&t=127s)から比率と確率への変換。[177秒](https://www.youtube.com/watch?v=5CwLT-IQB9E&t=177s)からベクトルの出力。[207秒](https://www.youtube.com/watch?v=5CwLT-IQB9E&t=207s)から指数関数による正値化。[238秒](https://www.youtube.com/watch?v=5CwLT-IQB9E&t=238s)から総和による正規化。[289秒](https://www.youtube.com/watch?v=5CwLT-IQB9E&t=289s)から単体の説明。[337秒](https://www.youtube.com/watch?v=5CwLT-IQB9E&t=337s)から二クラスとsigmoid。[499秒](https://www.youtube.com/watch?v=5CwLT-IQB9E&t=499s)から三クラスの例。[568秒](https://www.youtube.com/watch?v=5CwLT-IQB9E&t=568s)からlogit差と確率比。[658秒](https://www.youtube.com/watch?v=5CwLT-IQB9E&t=658s)から共通シフトの不変性。[744秒](https://www.youtube.com/watch?v=5CwLT-IQB9E&t=744s)から確率出力のまとめ。[915秒](https://www.youtube.com/watch?v=5CwLT-IQB9E&t=915s)から五クラスの例。[958秒](https://www.youtube.com/watch?v=5CwLT-IQB9E&t=958s)から一成分の増加と分母の変化。[1033秒](https://www.youtube.com/watch?v=5CwLT-IQB9E&t=1033s)から数値計算。[1119秒](https://www.youtube.com/watch?v=5CwLT-IQB9E&t=1119s)から小さな確率の相対増分。[1187秒](https://www.youtube.com/watch?v=5CwLT-IQB9E&t=1187s)から最大クラスを増やす例。[1248秒](https://www.youtube.com/watch?v=5CwLT-IQB9E&t=1248s)から正規化による相殺。

softmax p_i=exp(x_i)/Σ_j exp(x_j)は有限logitの各成分が正で総和1。二クラスならp_1=σ(x_1−x_2)、p_2=σ(x_2−x_1)。比p_i/p_j=exp(x_i−x_j)と、全成分へ同じcを足す不変性が成立する。個別logitの絶対水準より差がこの分布を決める。

独自補足: 一つのlogit x_kだけをd増やすとD=1+p_k(exp(d)−1)、p′_k=p_k exp(d)/D、p′_i=p_i/D(i≠k)。倍率exp(d)は他クラスとの比に対してで、p′_k/p_kへそのまま当てない。動画の五クラス(1,2,3,4,5)で第3logitを0.1増やすと第3確率は約1.095倍、最大logitを0.1増やすと最大確率は約1.036倍となる違いを独自に再計算した。

batchごとの行動・クラス軸で正規化し、全batchを一緒に正規化しない。共通の最大値mを引きexp(x_i−m)で計算すれば、数学的な分布を変えずoverflowを抑えられる。対数確率はlog-softmaxから求め、0へ丸まったsoftmaxのlogを取る経路を避ける。数学的に正でも浮動小数点では0へ丸まり得るので、巨大な共通シフトで元の差が既に失われた場合を安定化だけで修復できるとはしない。

出力が総和1でも、未知クラスを含む真の頻度や校正の保証ではない。候補集合へ別クラスを追加すると既存の確率も変わる。maskは除外したクラス上の0確率と残る集合の正規化を別に定め、全クラスが除外された行を黙ってNaNにしない。温度T>0を使う場合はp=softmax(x/T)と定義し、逆温度との倍率を取り違えない。二重softmaxは同じ確率を保たない。

独自の小さい配列で、比・シフト・二クラスの関係、厳密な一成分更新式と数表、Jacobian、安定なlog-softmax・cross-entropy、クラス軸と候補集合を検算した。動画の表の全映像照合、実際の分類モデルの訓練や校正性能は未検証。

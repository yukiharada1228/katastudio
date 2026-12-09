# 既知モデルで方策評価と改善を繰り返す

AIcia Solid Project [動画](https://www.youtube.com/watch?v=iMqByZlwHvA)。2026-12-01、取得済み字幕0〜2095秒を全文精読。音声付き全編視聴・映像の全図照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[71秒](https://www.youtube.com/watch?v=iMqByZlwHvA&t=71s)から方策評価・更新、既知のMDP、状態数の制約、データ収集をしないという四つの特徴を挙げる。[323秒](https://www.youtube.com/watch?v=iMqByZlwHvA&t=323s)から状態価値の評価、[395秒](https://www.youtube.com/watch?v=iMqByZlwHvA&t=395s)からベルマン期待方程式、[489秒](https://www.youtube.com/watch?v=iMqByZlwHvA&t=489s)から既知の量と未知の価値を分け、[613秒](https://www.youtube.com/watch?v=iMqByZlwHvA&t=613s)から連立一次方程式として解く説明へ進む。[663秒](https://www.youtube.com/watch?v=iMqByZlwHvA&t=663s)から二状態の例、[908秒](https://www.youtube.com/watch?v=iMqByZlwHvA&t=908s)からγ<1の一意解とγ=1の注意を扱う。

[964秒](https://www.youtube.com/watch?v=iMqByZlwHvA&t=964s)から逆行列の計算の難しさで場合分けし、[1046秒](https://www.youtube.com/watch?v=iMqByZlwHvA&t=1046s)から真の価値とハット付きの候補を区別する。[1101秒](https://www.youtube.com/watch?v=iMqByZlwHvA&t=1101s)からベルマン作用素、[1220秒](https://www.youtube.com/watch?v=iMqByZlwHvA&t=1220s)から初期化と反復、[1244秒](https://www.youtube.com/watch?v=iMqByZlwHvA&t=1244s)から最大誤差のγ倍以下への縮小、[1364秒](https://www.youtube.com/watch?v=iMqByZlwHvA&t=1364s)から回数・更新差による停止を扱う。

[1416秒](https://www.youtube.com/watch?v=iMqByZlwHvA&t=1416s)から方策更新、[1508秒](https://www.youtube.com/watch?v=iMqByZlwHvA&t=1508s)からV候補を一段先読みしてQを計算し、[1551秒](https://www.youtube.com/watch?v=iMqByZlwHvA&t=1551s)からargmaxで行動を選ぶ。[1582秒](https://www.youtube.com/watch?v=iMqByZlwHvA&t=1582s)から同点の扱い、[1656秒](https://www.youtube.com/watch?v=iMqByZlwHvA&t=1656s)から評価と改善をつなげる反復、[1907秒](https://www.youtube.com/watch?v=iMqByZlwHvA&t=1907s)から初期化と既知モデルをまとめる。

独自補足・修正: 連立方程式を解くのに逆行列全体の明示計算は不要で、直接解法・疎な表現・反復法を選ぶ。100状態などの数字を実行可能性の固定境界にせず、行動数・遷移の疎性・メモリ・実測時間を見る。推定したモデルに適用することもできるが、保証はそのモデルに対するもので実環境の最適性とは異なる。ゲームのルールが既知でも、相手の応答を固定したMDPなのか対戦ゲームなのかを定める。

γ倍以下は最大ノルムの上界で、各状態の誤差が毎回同率・単調に減る意味ではない。同期更新とその場更新を分け、最後に返す候補で残差を計算する。正確な方策評価による改善の保証と、有限精度の近似評価を区別する。同点で既存行動も最大ならそれを維持し、等価な方策間を行き来して終了しない実装を避ける。Sutton・Bartoの草稿Figure 4.3にも同点による非停止への注意がある。

定義とアルゴリズムは[Sutton・Barto第2版の2014–2015年草稿](https://web.stanford.edu/class/psych209/Readings/SuttonBartoIPRLBook2ndEd.pdf)の§4.1–4.4、Figure 4.1・4.3・4.5と照合した。独自の有限MDPで方策反復・価値反復・全決定的方策の列挙を比較。著者コード・実データ・実モデル訓練や性能評価は未実施。

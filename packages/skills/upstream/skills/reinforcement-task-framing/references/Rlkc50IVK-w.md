# 確率的方策と探索の行動確率を区別する

AIcia Solid Project [動画](https://www.youtube.com/watch?v=Rlkc50IVK-w)。2026-11-30、取得済み字幕0〜657秒を全文精読。音声付き全編視聴・映像の全図照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[70秒](https://www.youtube.com/watch?v=Rlkc50IVK-w&t=70s)から方策を行動選択の仕方として説明し、[152秒](https://www.youtube.com/watch?v=Rlkc50IVK-w&t=152s)から決定的な関数、[182秒](https://www.youtube.com/watch?v=Rlkc50IVK-w&t=182s)からπ(a|s)を扱う。[262秒](https://www.youtube.com/watch?v=Rlkc50IVK-w&t=262s)以降、確率的な表現を使う理由を列挙する。

[326秒](https://www.youtube.com/watch?v=Rlkc50IVK-w&t=326s)から決定的方策を確率1の特例として説明し、[418秒](https://www.youtube.com/watch?v=Rlkc50IVK-w&t=418s)から探索、[454秒](https://www.youtube.com/watch?v=Rlkc50IVK-w&t=454s)から95%は最良候補、5%はランダムという例を示す。[493秒](https://www.youtube.com/watch?v=Rlkc50IVK-w&t=493s)から連続制御、[543秒](https://www.youtube.com/watch?v=Rlkc50IVK-w&t=543s)から連続的な分布に触れ、[597秒](https://www.youtube.com/watch?v=Rlkc50IVK-w&t=597s)以降まとめる。

独自補足・修正: 環境が確率的でも方策を必ず確率的にする必要はなく、決定的方策も一般的な選択肢。ランダムな5%に最良候補も含めるε-greedyでは、K個の合法行動と一意の最良候補の場合、その候補の確率は0.95+0.05/K。他候補は0.05/Kとなる。最良候補の同点処理・合法行動のマスク・正規化を指定する。連続行動のπは密度の場合があり、一点の確率と混同しない。Sutton・Bartoの同草稿§2.2・3.1の定義と照合した。

補足の定義は[Sutton・Barto, Reinforcement Learning: An Introduction, 第2版の2014–2015年草稿](https://web.stanford.edu/class/psych209/Readings/SuttonBartoIPRLBook2ndEd.pdf)を参照。有限MDPの同時分布・方策の正規化・探索率の独自検算を行った。著者コード・実データ・強化学習モデルの訓練や性能評価は未実施。

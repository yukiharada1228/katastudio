# 教師あり学習との対比から学習対象を分ける

AIcia Solid Project [動画](https://www.youtube.com/watch?v=7ACqHSZwI5M)。2026-11-30、取得済み字幕0〜580秒を全文精読。音声付き全編視聴・映像の全図照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[47秒](https://www.youtube.com/watch?v=7ACqHSZwI5M&t=47s)からデータから正解を予測する教師あり学習と、状態から収益を高める行動を選ぶ強化学習を対比する。[130秒](https://www.youtube.com/watch?v=7ACqHSZwI5M&t=130s)から行動が次の状態へ影響し、[143秒](https://www.youtube.com/watch?v=7ACqHSZwI5M&t=143s)からそば作りの手順で依存するデータを説明する。

[308秒](https://www.youtube.com/watch?v=7ACqHSZwI5M&t=308s)から後で得る成果、[352秒](https://www.youtube.com/watch?v=7ACqHSZwI5M&t=352s)から初期の行動をその場で採点できない例を扱う。[445秒](https://www.youtube.com/watch?v=7ACqHSZwI5M&t=445s)以降は何を学習するかを問い、[476秒](https://www.youtube.com/watch?v=7ACqHSZwI5M&t=476s)から価値を予測する学習、[488秒](https://www.youtube.com/watch?v=7ACqHSZwI5M&t=488s)から方策と価値の使い分けに触れる。

独自補足・修正: 教師あり学習にも系列・相関のある標本があり、強化学習にも固定ログを使う方式がある。「独立データ対その場の収集」だけで分けない。行動が後の観測分布を変えることと遅延した評価が中心。行動価値Qの入力は一般に状態と行動であり、何の方策の下での将来を評価するかも指定する。この動画だけを根拠にQ学習の更新式を実装済みとはしない。

補足の定義は[Sutton・Barto, Reinforcement Learning: An Introduction, 第2版の2014–2015年草稿](https://web.stanford.edu/class/psych209/Readings/SuttonBartoIPRLBook2ndEd.pdf)を参照。有限MDPの同時分布・方策の正規化・探索率の独自検算を行った。著者コード・実データ・強化学習モデルの訓練や性能評価は未実施。

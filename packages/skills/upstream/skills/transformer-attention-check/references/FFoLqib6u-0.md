# TransformerのAttentionとマスクを点検する：出典 FFoLqib6u-0

AIcia Solid Project [動画](https://www.youtube.com/watch?v=FFoLqib6u-0)。2026-11-30、取得済み字幕0〜411秒を全文精読。音声付き全編視聴・図中数式の全行照合・モデル実行は未実施。自動字幕の誤認識は原論文と区別して扱う。

[8秒](https://www.youtube.com/watch?v=FFoLqib6u-0&t=8s)からTransformer全体を短く紹介。[74秒](https://www.youtube.com/watch?v=FFoLqib6u-0&t=74s)からscaled dot-product attention、[251秒](https://www.youtube.com/watch?v=FFoLqib6u-0&t=251s)から射影・head連結・出力射影を説明する。[300秒](https://www.youtube.com/watch?v=FFoLqib6u-0&t=300s)以降は同じ入力から異なる射影を作り注目先を変える直感。前回の詳細編と同じSkillへ統合。

独自補足: [原論文](https://arxiv.org/html/1706.03762v7)との照合は詳細編メモと共通。Q/K/Vは各入力から計算される値であり、学習する射影行列そのものとは別。「回転」は比喩であり一般の線形射影に限定条件を足さない。内積が大きいほど相対的な重みは増えるが、常にほぼ1になるわけではない。

# 環境との相互作用と学習のループを分ける

AIcia Solid Project [動画](https://www.youtube.com/watch?v=_DX4HoyjnNU)。2026-11-30、取得済み字幕0〜757秒を全文精読。音声付き全編視聴・映像の全図照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[68秒](https://www.youtube.com/watch?v=_DX4HoyjnNU&t=68s)から状態Sと行動A、[129秒](https://www.youtube.com/watch?v=_DX4HoyjnNU&t=129s)から報酬、[153秒](https://www.youtube.com/watch?v=_DX4HoyjnNU&t=153s)から報酬と収益の違いを説明する。[188秒](https://www.youtube.com/watch?v=_DX4HoyjnNU&t=188s)から推薦の視聴時間、[262秒](https://www.youtube.com/watch?v=_DX4HoyjnNU&t=262s)からゲームの終端報酬を例にする。

[327秒](https://www.youtube.com/watch?v=_DX4HoyjnNU&t=327s)から操作する方策と環境を分け、[383秒](https://www.youtube.com/watch?v=_DX4HoyjnNU&t=383s)から試してデータを集める過程、[455秒](https://www.youtube.com/watch?v=_DX4HoyjnNU&t=455s)から学習して行動選択を変える過程を示す。[540秒](https://www.youtube.com/watch?v=_DX4HoyjnNU&t=540s)からπ・MDP・GPIという名称、[575秒](https://www.youtube.com/watch?v=_DX4HoyjnNU&t=575s)から価値関数、[638秒](https://www.youtube.com/watch?v=_DX4HoyjnNU&t=638s)から二つのループをまとめる。

独自補足・修正: 制御対象外の環境も、行動によってその次状態・報酬の分布が変わる。ログの時点は(S_t,A_t,R_{t+1},S_{t+1})に統一する。動画の収集・学習ループのGPIという呼称は、厳密には方策評価と方策改善の相互作用を指す。既知モデルを使う動的計画にもGPIはあり、すべてのRLに明示的な価値関数が必要という意味でもない。Sutton・Barto第2版の2014–2015年草稿§4.6と照合した。

補足の定義は[Sutton・Barto, Reinforcement Learning: An Introduction, 第2版の2014–2015年草稿](https://web.stanford.edu/class/psych209/Readings/SuttonBartoIPRLBook2ndEd.pdf)を参照。有限MDPの同時分布・方策の正規化・探索率の独自検算を行った。著者コード・実データ・強化学習モデルの訓練や性能評価は未実施。

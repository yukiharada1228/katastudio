# 深層強化学習の近似対象と学習目的

AIcia Solid Project [第22回](https://www.youtube.com/watch?v=2k5y3blCMbw)。2026-12-01、取得済み字幕0〜974秒を全文精読。音声付き全編視聴・映像の全図照合は未実施。自動字幕の数式・用語を逐語引用しない。

[44秒](https://www.youtube.com/watch?v=2k5y3blCMbw&t=44s)から収益と行動選択、[79秒](https://www.youtube.com/watch?v=2k5y3blCMbw&t=79s)から深層学習の関数と学習法を導入する。[105秒](https://www.youtube.com/watch?v=2k5y3blCMbw&t=105s)から画面とボタンの例、[144秒](https://www.youtube.com/watch?v=2k5y3blCMbw&t=144s)から分類とsoftmaxの類比、[165秒](https://www.youtube.com/watch?v=2k5y3blCMbw&t=165s)からパラメータ付き方策、[248秒](https://www.youtube.com/watch?v=2k5y3blCMbw&t=248s)からV・Qの近似へ進む。[292秒](https://www.youtube.com/watch?v=2k5y3blCMbw&t=292s)から状態・行動・報酬の循環、[392秒](https://www.youtube.com/watch?v=2k5y3blCMbw&t=392s)から次状態や報酬を予測する世界モデルを紹介する。

[438秒](https://www.youtube.com/watch?v=2k5y3blCMbw&t=438s)からパラメータ探索、[467秒](https://www.youtube.com/watch?v=2k5y3blCMbw&t=467s)から目的と勾配、[498秒](https://www.youtube.com/watch?v=2k5y3blCMbw&t=498s)から収益の上昇、[549秒](https://www.youtube.com/watch?v=2k5y3blCMbw&t=549s)から誤差の下降を対比する。[624秒](https://www.youtube.com/watch?v=2k5y3blCMbw&t=624s)から目的関数・勾配の式による手法の紹介、[727秒](https://www.youtube.com/watch?v=2k5y3blCMbw&t=727s)から期待値、[774秒](https://www.youtube.com/watch?v=2k5y3blCMbw&t=774s)から標本平均、[811秒](https://www.youtube.com/watch?v=2k5y3blCMbw&t=811s)から逐次更新、[850秒](https://www.youtube.com/watch?v=2k5y3blCMbw&t=850s)から今後の予告へ進む。

独自補足: 画面は観測であり、単一画像でMarkov性が成立するとは限らない。分類器に似た出力でも教師の正解ラベルが与えられる学習とは限らず、連続行動にはsoftmaxをそのまま使わない。表のQに確率の正規化を強制しない。学習した環境モデルは環境の真の遷移そのものではない。

期待値は既知の小さいモデルなら厳密に計算できる。未知の実環境で難しいという説明を「常に計算不可能」と一般化しない。標本平均は収集分布・依存・補正を記録し、勾配の式だけで完全な再現条件がそろったとしない。勾配方向への有限の一歩や誤差減少は、真の収益の単調改善を保証しない。

DQNの補足は[Mnihほか(2015) Methodsの損失とAlgorithm 1](https://storage.googleapis.com/deepmind-media/dqn/DQNNaturePaper.pdf)を照合。次状態の標的を作る別パラメータは更新中固定し、標本分布と標的の更新間隔を明記する。全状態の真のBellman残差と経験分布上の回帰損失は区別する。これらは第22回の概要への独自補足で、後続動画を確認済みにするものではない。独自のスカラー例で勾配の符号と有限差分、過大な学習率、標本損失と真の収益の違いを検算した。著者コード・実環境・深層モデル訓練は未実施。

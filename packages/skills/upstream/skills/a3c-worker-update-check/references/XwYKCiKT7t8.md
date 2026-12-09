# A3Cのworker内returnと共有パラメータへの更新

AIcia Solid Project [強化学習第36回](https://www.youtube.com/watch?v=XwYKCiKT7t8)。2026-12-01、取得済み字幕0〜775秒・339行を全文精読。音声付き全編視聴・動画の全図照合は未実施。自動字幕の誤認識は逐語引用しない。

[10秒](https://www.youtube.com/watch?v=XwYKCiKT7t8&t=10s)からA3Cの名称。[40秒](https://www.youtube.com/watch?v=XwYKCiKT7t8&t=40s)から原論文の紹介。[84秒](https://www.youtube.com/watch?v=XwYKCiKT7t8&t=84s)から非同期n-step actor-critic。[101秒](https://www.youtube.com/watch?v=XwYKCiKT7t8&t=101s)から実験結果の紹介。[174秒](https://www.youtube.com/watch?v=XwYKCiKT7t8&t=174s)からCPUと並列worker。[212秒](https://www.youtube.com/watch?v=XwYKCiKT7t8&t=212s)からreplayを使わない学習。[261秒](https://www.youtube.com/watch?v=XwYKCiKT7t8&t=261s)から複数の軌跡。[307秒](https://www.youtube.com/watch?v=XwYKCiKT7t8&t=307s)からon-policy手法の利用。[340秒](https://www.youtube.com/watch?v=XwYKCiKT7t8&t=340s)から方策と価値のモデル。[361秒](https://www.youtube.com/watch?v=XwYKCiKT7t8&t=361s)からn-step TD誤差。[388秒](https://www.youtube.com/watch?v=XwYKCiKT7t8&t=388s)から報酬和とbootstrap。[422秒](https://www.youtube.com/watch?v=XwYKCiKT7t8&t=422s)からtarget networkという説明。[431秒](https://www.youtube.com/watch?v=XwYKCiKT7t8&t=431s)からactorとcriticの更新。[503秒](https://www.youtube.com/watch?v=XwYKCiKT7t8&t=503s)から並列化の説明。[530秒](https://www.youtube.com/watch?v=XwYKCiKT7t8&t=530s)から複数actor-learner。[551秒](https://www.youtube.com/watch?v=XwYKCiKT7t8&t=551s)から局所の勾配の蓄積。[570秒](https://www.youtube.com/watch?v=XwYKCiKT7t8&t=570s)から中央での更新という説明。[591秒](https://www.youtube.com/watch?v=XwYKCiKT7t8&t=591s)から新しいパラメータの同期。[650秒](https://www.youtube.com/watch?v=XwYKCiKT7t8&t=650s)から学習の補足。[660秒](https://www.youtube.com/watch?v=XwYKCiKT7t8&t=660s)からentropyの正則化。[679秒](https://www.youtube.com/watch?v=XwYKCiKT7t8&t=679s)から方策の早い集中を抑える狙い。

[Mnihほかの原論文](https://proceedings.mlr.press/v48/mniha16.pdf)§4のA3C・entropy・optimizerと、[補足Algorithm S2](https://proceedings.mlr.press/v48/mniha16-supp.pdf)を本文照合した。workerは共有値を局所へコピーし、その局所方策で最大t_max手または終端まで収集、局所で勾配を蓄積し、共有値へ非同期に反映する。動画の中央へ一定件数たまるまで待って一括更新する例を、原方式の必須手順としては採用しない。

字幕はn-step標的の別記号をtarget networkと説明しているが、A3CのAlgorithm S2のbootstrapはworker側の局所Vであり、DQN型の周期更新する遅いtargetを必須にしない。同じ論文中のQ-learning等のtarget networkと区別する。各局面は区間の末尾までの残り手数のreturnを使い、全項が同じn手ではない。終端ではbootstrapを0とする。

独自補足: Rを末尾価値から逆向きにR←r+γRで計算し、actorはstop_gradient(R−V)を係数に−logπを下降、criticはstop_gradient(R)への回帰、entropyは−βHをlossへ加える。actorのbaseline経由の微分やbootstrap経由の全微分を混ぜない。nが増えれば標本誤差まで必ず小さくなるとはしない。

局所の方策に対して収集した軌跡でも、共有値が先に更新されれば反映時には古い勾配になる。replayを使わないことを、共有の最新版に対して常に不偏な勾配であることや全データが独立なことと同義にしない。独自のf(θ)=θ²/2で局所θ=1の勾配を、既にθ=−1の共有値へ学習率0.1で下降適用するとθ=−1.1、lossは0.5から0.605へ増える。これは一般のA3Cの失敗実験ではなく、古い勾配が現在点の下降を保証しない例。

独自の実装上の整理: workerごとの環境・乱数・局所snapshot、局所gradientのリセット、共有optimizerの状態と更新順を明記する。RMSPropの二乗勾配統計を共有する場合とworker別に持つ場合、到着順に更新する場合と全勾配をまとめる場合は同じ処理ではない。真の終端と途中打切り、再帰モデルのhidden stateと区間境界も区別する。

entropyの増加は早い方策集中を抑える項で、全状態行動の十分な探索や収束を保証しない。16workerやCPUでの実験は設定例であり、常に16個・CPUだけが必要、worker数倍の高速化、どの課題でもreplay不要という保証にしない。小さい配列でreturn、勾配とentropyの符号、古い勾配とoptimizerの順序を検算した。実マルチworker・原著コード・Atari等の環境・深層モデル訓練、並列性能の再現は未実施。

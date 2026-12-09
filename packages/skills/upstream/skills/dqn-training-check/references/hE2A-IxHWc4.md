# DQNの標的・replay・環境処理

AIcia Solid Project [強化学習第28回](https://www.youtube.com/watch?v=hE2A-IxHWc4)。2026-12-01、取得済み字幕0〜2561秒を全文精読。音声付き全編視聴・映像の全図照合は未実施。自動字幕の誤認識は逐語引用しない。

[101秒](https://www.youtube.com/watch?v=hE2A-IxHWc4&t=101s)から2013年論文と歴史の紹介。[361秒](https://www.youtube.com/watch?v=hE2A-IxHWc4&t=361s)から遅延・疎・雑音のある報酬と相関。[471秒](https://www.youtube.com/watch?v=hE2A-IxHWc4&t=471s)からoff-policy・bootstrap・関数近似。[635秒](https://www.youtube.com/watch?v=hE2A-IxHWc4&t=635s)から画面入力とCNN。[782秒](https://www.youtube.com/watch?v=hE2A-IxHWc4&t=782s)からQの近似とTD誤差。[816秒](https://www.youtube.com/watch?v=hE2A-IxHWc4&t=816s)から二乗損失。[953秒](https://www.youtube.com/watch?v=hE2A-IxHWc4&t=953s)から表形式Q学習との関係。[1133秒](https://www.youtube.com/watch?v=hE2A-IxHWc4&t=1133s)から小さいTD誤差とgreedy方策の説明。[1302秒](https://www.youtube.com/watch?v=hE2A-IxHWc4&t=1302s)からexperience replay。[1405秒](https://www.youtube.com/watch?v=hE2A-IxHWc4&t=1405s)から誤差と勾配による更新の解釈。[1536秒](https://www.youtube.com/watch?v=hE2A-IxHWc4&t=1536s)から標的ネットワーク。[1623秒](https://www.youtube.com/watch?v=hE2A-IxHWc4&t=1623s)から別パラメータでの標的。[1665秒](https://www.youtube.com/watch?v=hE2A-IxHWc4&t=1665s)から標的側を微分しない処理。[1733秒](https://www.youtube.com/watch?v=hE2A-IxHWc4&t=1733s)から自動微分の注意。[1851秒](https://www.youtube.com/watch?v=hE2A-IxHWc4&t=1851s)からゲームの観測と行動。[1990秒](https://www.youtube.com/watch?v=hE2A-IxHWc4&t=1990s)から全履歴と部分観測。[2049秒](https://www.youtube.com/watch?v=hE2A-IxHWc4&t=2049s)からフレーム・行動・報酬の簡略化。[2114秒](https://www.youtube.com/watch?v=hE2A-IxHWc4&t=2114s)から入力前処理とネットワーク。[2301秒](https://www.youtube.com/watch?v=hE2A-IxHWc4&t=2301s)から成績の紹介。[2468秒](https://www.youtube.com/watch?v=hE2A-IxHWc4&t=2468s)から後続の手法への予告。

独自補足・修正: 2013年の[Playing Atari with Deep Reinforcement Learning](https://arxiv.org/html/1312.5602v1)の§4・Algorithm 1・§4.1・§5と、2015年の[Human-level control through deep reinforcement learning](https://storage.googleapis.com/deepmind-media/dqn/DQNNaturePaper.pdf)のMethods・Algorithm 1を照合した。2013年の疑似コードと、後者のC更新ごとの標的ネットワークのコピーを区別する。θ_{i−1}の表記だけから周期的に保持する別ネットワークと毎回の一歩前を同一視しない。動画の二畳み込み層・256隠れユニットの構成は2013年版のものとして扱う。フレームスキップと履歴のスタックは別処理で、2013年にはSpace Invadersのスキップ数の例外もあるため、全ゲームで必ず4とはしない。

標的yは近似値であり真値そのものではない。独立に保存したtargetを固定してloss=1/2 mean((Q−y)²)を微分する規約から符号を確認する。更新時の標的の勾配を止めることと、標的の値を複数更新の間保持することは別。元論文の数式の表記や係数をそのまま写して符号の検算を省かない。targetへの参照の別名を作るだけではコピーにならない。終端は継続値0で、無効な次状態を評価してNaNに0を掛ける実装を避ける。

E[δ|s,a]=0とE[δ²|s,a]=0は異なる。真のQでも雑音のある報酬の標本TD誤差は残り、経験分布上の小さい損失から全行動の最適性や各更新の改善は証明できない。replayは新たな未観測の遷移を作らず、シャッフルしただけで全ての標本が独立になる保証もない。off-policy・bootstrap・関数近似の組合せは不安定性の要因であり、必ず発散するという定理として扱わない。

観測の4枚スタックは完全なMarkov状態の保証ではない。84×84への縮小、stack、行動反復、報酬の集約・clip、終端を別設定として記録する。clipした報酬と元のゲーム得点の評価を分け、報酬の符号化で課題の優先順位が変わり得ることを明示する。損失の数値を上限で切ることと、誤差の勾配をclipすることも区別する。

独自の小さい配列モデルで標的固定の勾配と有限差分、コピーの時期、終端・打切り・合法行動のmaskを検算。報酬雑音、未観測行動、報酬clipの反例と、2013年構成の形状・パラメータ数を算術で照合した。原論文のコード・Atari実験・深層ネットワーク訓練や性能再現は未実施。

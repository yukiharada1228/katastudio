# Double DQNの選択と評価を分ける

AIcia Solid Project [強化学習第32回](https://www.youtube.com/watch?v=XpP2VllJhBM)。2026-12-01、取得済み字幕0〜1450秒・603行を全文精読。音声付き全編視聴・映像の全図照合は未実施。自動字幕の誤認識は逐語引用しない。

[56秒](https://www.youtube.com/watch?v=XpP2VllJhBM&t=56s)から原論文の紹介。[166秒](https://www.youtube.com/watch?v=XpP2VllJhBM&t=166s)からDQNの課題とDouble Q-learning。[260秒](https://www.youtube.com/watch?v=XpP2VllJhBM&t=260s)からTD標的の変更。[322秒](https://www.youtube.com/watch?v=XpP2VllJhBM&t=322s)からDQNの復習。[415秒](https://www.youtube.com/watch?v=XpP2VllJhBM&t=415s)から過大評価の説明。[506秒](https://www.youtube.com/watch?v=XpP2VllJhBM&t=506s)から真値0と推定誤差の例。[598秒](https://www.youtube.com/watch?v=XpP2VllJhBM&t=598s)からbootstrapでの伝播。[624秒](https://www.youtube.com/watch?v=XpP2VllJhBM&t=624s)から一様な誤差と行動順位。[724秒](https://www.youtube.com/watch?v=XpP2VllJhBM&t=724s)からdeadly triad。[758秒](https://www.youtube.com/watch?v=XpP2VllJhBM&t=758s)から関数近似・bootstrap・off-policy。[864秒](https://www.youtube.com/watch?v=XpP2VllJhBM&t=864s)から過大評価と不安定性への説明。[916秒](https://www.youtube.com/watch?v=XpP2VllJhBM&t=916s)からmaxの分解。[1043秒](https://www.youtube.com/watch?v=XpP2VllJhBM&t=1043s)からargmaxと最大値の違い。[1110秒](https://www.youtube.com/watch?v=XpP2VllJhBM&t=1110s)から二つの推定器への分離。[1154秒](https://www.youtube.com/watch?v=XpP2VllJhBM&t=1154s)から選択誤差と評価誤差。[1298秒](https://www.youtube.com/watch?v=XpP2VllJhBM&t=1298s)からDouble DQNの更新。[1313秒](https://www.youtube.com/watch?v=XpP2VllJhBM&t=1313s)からonlineによる選択とtargetによる評価。[1416秒](https://www.youtube.com/watch?v=XpP2VllJhBM&t=1416s)から振り返り。

[van Hasseltほかの原論文v3](https://arxiv.org/html/1509.06461v3)のBackground・Double DQN節と式(3)(4)、Double DQNの標的を本文で照合した。onlineで次のgreedy行動を選び、その行動をtargetで評価する。DQNがすでに持つtargetを利用し、追加の第三ネットワークを必要としない。二つをランダムに更新する元のDouble Q-learningとの違いも区別する。

独自補足: DQNはr+γ max_a Q_target(s′,a)、Double DQNはr+γ Q_target(s′,argmax_a Q_online(s′,a))。同じ次状態と合法行動集合を使い、標的全体は勾配を止める。onlineのargmaxが変わると、targetのパラメータが固定でも標的の数値は変わり得る。両ネットワークを一致させた直後は二つの標的が一致する。記録された次行動を使うSARSAや、二つのQのminを取る方法と混同しない。

動画の「maxならほぼ正の誤差」という説明は、各標本での符号保証にしない。独自に二行動の真値0・各独立±1誤差を列挙すると、同じ推定器のmaxの平均は0.5。独立した同分布の評価器で選んだ行動を評価すると平均0。一方、評価器を選択器と同一にすれば平均0.5に戻る。独立性・条件付き平均0等の仮定が必要で、onlineをコピーしたtargetにその独立性を自動的に仮定しない。真値(1,0)、選択誤差が独立±2、評価器が正確なら選択を誤る確率1/4、評価値平均0.75となり、真の最大値1に対して過小評価にもなる。

動画のdeadly triadの不安定性を全てmaxの過大評価と同一視する説明は採用しない。独自の一状態・二行動・報酬0・γ=0.9の例でQ_w(a1)=w、Q_w(a2)=2w、行動方策(0.9,0.1)、評価方策は常にa2とする。maxを使わない固定方策の一段標的1.8wを半勾配更新すると、条件付き期待更新はw←(1+0.68α)wとなる。正解Q=0を表現できてもw>0から期待値は増幅する。これは一般のDouble DQNの発散を実験したものではなく、不安定性をmaxだけへ帰着できない例。

真の終端・打切り・無効な次観測、合法行動、行動gather、targetコピーと更新頻度を点検し、推定Qと同じ評価方策で得た割引return、実際の得点を分ける。動画のAtari結果の紹介は任意の課題・seedでの性能保証にしない。小さい独自配列による更新と誤差の列挙を検算した。原論文コード・Atari・深層ネットワーク訓練は未実施。

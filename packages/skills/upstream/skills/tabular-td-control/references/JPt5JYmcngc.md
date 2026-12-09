# Q学習の最大値標的と探索方策

AIcia Solid Project [動画](https://www.youtube.com/watch?v=JPt5JYmcngc)。2026-12-01、取得済み字幕0〜2042秒を全文精読。音声付き全編視聴・映像の全図照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[78秒](https://www.youtube.com/watch?v=JPt5JYmcngc&t=78s)からTD型の更新、GPI、off-policy、未知モデルという概要を示す。[280秒](https://www.youtube.com/watch?v=JPt5JYmcngc&t=280s)からQと方策の初期化、[429秒](https://www.youtube.com/watch?v=JPt5JYmcngc&t=429s)から(s,a,r,s′)の収集、[534秒](https://www.youtube.com/watch?v=JPt5JYmcngc&t=534s)から価値更新、[570秒](https://www.youtube.com/watch?v=JPt5JYmcngc&t=570s)からε-greedyの方策更新を説明する。[590秒](https://www.youtube.com/watch?v=JPt5JYmcngc&t=590s)から収束の概要、[629秒](https://www.youtube.com/watch?v=JPt5JYmcngc&t=629s)から有限性・各行動のデータ・学習率の条件に触れる。

[695秒](https://www.youtube.com/watch?v=JPt5JYmcngc&t=695s)からTDの復習、[909秒](https://www.youtube.com/watch?v=JPt5JYmcngc&t=909s)から既知モデルの最適作用素、[1022秒](https://www.youtube.com/watch?v=JPt5JYmcngc&t=1022s)からQの更新式とTD誤差、[1074秒](https://www.youtube.com/watch?v=JPt5JYmcngc&t=1074s)から標的方向への更新、[1218秒](https://www.youtube.com/watch?v=JPt5JYmcngc&t=1218s)から標的の期待値と最適作用素を扱う。[1404秒](https://www.youtube.com/watch?v=JPt5JYmcngc&t=1404s)からε-greedy、[1462秒](https://www.youtube.com/watch?v=JPt5JYmcngc&t=1462s)からランダム選択にも最良候補が含まれる確率、[1529秒](https://www.youtube.com/watch?v=JPt5JYmcngc&t=1529s)からデータ収集、[1590秒](https://www.youtube.com/watch?v=JPt5JYmcngc&t=1590s)から探索と活用の比較、[1751秒](https://www.youtube.com/watch?v=JPt5JYmcngc&t=1751s)以降で全体をまとめる。

独自補足・修正: 更新対象はQ(s,a)で、標的はr+γmax_{a′∈A(s′)}Q(s′,a′)。現在の候補Qを固定した条件付き期待値が最適作用素T*Qであり、真のQ*そのものではない。収集方策bと、標的のgreedyな行動選択を分ける。bは訪問分布・更新頻度・有限標本の誤差に影響するので、off-policyでもデータが方策に無関係とはしない。

表形式・有限MDP・有界報酬・γ<1・全状態行動の無限回の更新・各組ごとの適切な減衰学習率という条件と、有限実験を区別する。QがQ*に近づいても固定ε>0の収集方策が通常の最適方策そのものになるとは限らない。評価時のgreedy方策と、探索付きの収集時の成果を別に測る。εが大きいと必ずQ学習が収束しないという一般則にはせず、探索中の成果・訪問・有限時間の効率を確認する。標本更新の単調改善や、ニューラル近似への収束保証も主張しない。

定義は[Sutton・Barto第2版の2014–2015年草稿](https://web.stanford.edu/class/psych209/Readings/SuttonBartoIPRLBook2ndEd.pdf)の§2.4・5.5・6.1–6.5と照合。 [Watkins・Dayan (1992), p.282の定理](https://www.gatsby.ucl.ac.uk/~dayan/papers/cjch.pdf)は学習率の条件を画像でも確認。 独自の有限MDPで標本更新と表形式の学習を検算した。著者コード・実データ・深層モデルの訓練や性能評価は未実施。

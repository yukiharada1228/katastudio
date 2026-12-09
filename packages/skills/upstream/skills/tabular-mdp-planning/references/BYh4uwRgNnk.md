# 最適backupを反復して方策を取り出す

AIcia Solid Project [動画](https://www.youtube.com/watch?v=BYh4uwRgNnk)。2026-12-01、取得済み字幕0〜1136秒を全文精読。音声付き全編視聴・映像の全図照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[67秒](https://www.youtube.com/watch?v=BYh4uwRgNnk&t=67s)からV*の候補を直接計算し、Q候補から方策を作る概要、[138秒](https://www.youtube.com/watch?v=BYh4uwRgNnk&t=138s)から既知MDP・扱える状態規模・データ収集の不要性を説明する。[219秒](https://www.youtube.com/watch?v=BYh4uwRgNnk&t=219s)から状況、[318秒](https://www.youtube.com/watch?v=BYh4uwRgNnk&t=318s)から期待方程式・最適方程式・期待作用素を復習する。

[463秒](https://www.youtube.com/watch?v=BYh4uwRgNnk&t=463s)から真のV*と推定候補、[536秒](https://www.youtube.com/watch?v=BYh4uwRgNnk&t=536s)から最適方程式の右辺に古い候補を入れる最適作用素、[557秒](https://www.youtube.com/watch?v=BYh4uwRgNnk&t=557s)から最大誤差のγ倍以下への縮小、[672秒](https://www.youtube.com/watch?v=BYh4uwRgNnk&t=672s)からγ=0.9の回数の例、[702秒](https://www.youtube.com/watch?v=BYh4uwRgNnk&t=702s)からγ<1での初期化と反復を扱う。

[768秒](https://www.youtube.com/watch?v=BYh4uwRgNnk&t=768s)から方策を計算し、[802秒](https://www.youtube.com/watch?v=BYh4uwRgNnk&t=802s)からV候補でQを作り、[862秒](https://www.youtube.com/watch?v=BYh4uwRgNnk&t=862s)からargmaxで選ぶ。[989秒](https://www.youtube.com/watch?v=BYh4uwRgNnk&t=989s)から方策反復の外側のループとの違い、[1012秒](https://www.youtube.com/watch?v=BYh4uwRgNnk&t=1012s)から戻る矢印がないという図の説明、[1019秒](https://www.youtube.com/watch?v=BYh4uwRgNnk&t=1019s)から既知MDPを再確認してまとめる。

独自補足・修正: 価値反復もbackupを反復するアルゴリズムであり、一回の演算で完了する意味ではない。固定方策を十分に評価してから改善する外側ループを、最適作用素による価値更新と最後の方策抽出へ置き換える説明として扱う。計算中にgreedy方策を取り出すことも可能で、方策の値を一切使えないという制限にはしない。値は極限で収束する一方、有限精度のargmaxを無条件に厳密な最適方策と呼ばない。

初期値は有限にし、終端の値を規約に固定する。誤差縮小は上界で、必ずγより大幅に速いとは限らず、零報酬自己ループの定数誤差はちょうどγ倍となる。残差δとδ/(1−γ)による値の上界を使い、抽出方策も再評価する。近い行動の順位が反転する場合や、近似評価で方策が悪化する例を検算し、モデルの正確さ・数値精度・求める最適性を区別する。

定義とアルゴリズムは[Sutton・Barto第2版の2014–2015年草稿](https://web.stanford.edu/class/psych209/Readings/SuttonBartoIPRLBook2ndEd.pdf)の§4.1–4.4、Figure 4.1・4.3・4.5と照合した。独自の有限MDPで方策反復・価値反復・全決定的方策の列挙を比較。著者コード・実データ・実モデル訓練や性能評価は未実施。

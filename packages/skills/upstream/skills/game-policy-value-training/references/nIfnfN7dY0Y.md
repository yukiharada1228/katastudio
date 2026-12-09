# AlphaGoの学習系と非同期の方策・価値木探索

AIcia Solid Project [強化学習第35回](https://www.youtube.com/watch?v=nIfnfN7dY0Y)。2026-12-01、取得済み字幕0〜3457秒・1517行を全文精読。音声付き全編視聴・動画の全図照合は未実施。自動字幕の誤認識は逐語引用しない。

[76秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=76s)から原論文の紹介。[182秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=182s)から対局と研究の背景。[355秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=355s)から状態・行動・報酬。[437秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=437s)から勝率と期待値。[485秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=485s)から手番ごとの終局ラベル。[594秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=594s)から五つのネットワーク。[605秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=605s)から教師あり方策。[646秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=646s)から人の着手の尤度。[693秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=693s)から特徴平面。[790秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=790s)から強化学習方策。[845秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=845s)から方策勾配とbaseline。[877秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=877s)から過去の方策との自己対戦。[922秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=922s)から高速な二つの方策。[975秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=975s)から推論速度の違い。[998秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=998s)から価値ネットワーク。[1034秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=1034s)から終局ラベルへの回帰。[1192秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=1192s)からAPV-MCTS。[1284秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=1284s)から探索と葉の評価。[1355秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=1355s)から根の最大訪問数。[1492秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=1492s)から方策による事前確率。[1510秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=1510s)からQ+Uによる選択。[1662秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=1662s)から訪問と展開。[1920秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=1920s)から非同期処理。[1966秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=1966s)から展開閾値と計算負荷。[2140秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=2140s)から木内と木外の違い。[2339秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=2339s)から訪問カウンター。[2360秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=2360s)から探索ボーナス。[2617秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=2617s)から葉評価と経路の更新。[2750秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=2750s)から価値ネットワークの評価。[2829秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=2829s)からrolloutの評価。[2938秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=2938s)から探索全体のまとめ。[3060秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=3060s)からselection・expansion・evaluation・backup。[3121秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=3121s)から方策の温度。[3186秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=3186s)から軽量な仮のprior。[3222秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=3222s)から非同期の価値・rollout更新。[3245秒](https://www.youtube.com/watch?v=nIfnfN7dY0Y&t=3245s)からvirtual loss。

[Silverほかの2016年Nature原論文](https://deepmind-media.storage.googleapis.com/alphago/AlphaGoNaturePaper.pdf)の学習・探索本文、MethodsのProblem setting・Search algorithm・Policy network: reinforcement learning・Value network: regressionをPDF本文で照合した。Methodsの探索式はPDF 7ページを画像でも確認。これは2016年論文の構成であり、2017年のAlphaGo Zeroや、李世乭戦の実装の全詳細を確認したものではない。

学習と用途を区別する。pσは人の着手を予測するSL方策、pρはそこから自己対戦で改善するRL方策。vθは両者がpρで継続した期待結果を近似する。探索priorにはpσ、rolloutには高速pπ、深い方策評価待ちの仮priorには高速pτを使う。pρが単体対局で強いことを、探索priorとしても常に優れることへ直結させない。

baselineを含む動画の方策勾配は原論文Methodsに対応するが、本文の第一段ではbaseline=0、第二段で学習済み価値を使う説明がある。最初から未学習の価値を必須にして循環依存させない。価値の学習データは、一ゲームの全局面を同じ結果で大量に埋める方式の過適合を避け、別ゲームから一局面ずつ取る工夫も原論文で確認した。独自補足として、評価分割は元ゲームとその対称変換を同じ側に置き、未来の自己対戦や対戦相手の版を混ぜない。

独自補足: zは各局面の手番側から見た終局結果。勝ち+1・負け−1、途中0、割引1、引分けなしならE[z]=2P(win)−1で、v自体は勝率ではない。引分け0を許すとE[z]=P(win)−P(loss)。手番視点なら一手ごとに符号を反転してbackupし、固定の黒視点の評価値を使うなら色で変換する。負ける側のノードでも根の利益を最大化する実装は、相手も協力する探索になる。

木内の選択は合法手上でQ+U、U=c P sqrt(sum_b N_r(s,b))/(1+N_r(s,a))。Pは着手のpriorで勝率ではなく、Nの代わりでもない。親の総訪問0ならUも0となるため初期値・同率最大の規約を定める。P=0の手や有限の計算予算に全探索の保証を付けない。最終着手は探索中のQ+UやQだけの最大ではなく、根の訪問数を基準にする。

非同期では価値とrolloutの到着回数が異なり得る。Q=(1−λ)W_v/N_v+λW_r/N_rを、合計の和/カウンターの和へ暗黙に置き換えない。λは葉の二評価の混合係数で、適格度トレースのλとは別。各評価を、結果を返した時点の根へ一律に加えるのでなく、元の経路と視点へ対応させる。

virtual lossは未完了rolloutの仮予約。経路の各辺でN_rへn_vl、W_rへ−n_vlを足し、成功時はその予約を取り消して実際の一結果を加える。失敗・取消しでも仮分を取り消す。独自補足として、tokenによる二重完了の抑止と、木の再利用・破棄後の古い結果の扱いを設計する。これは同時探索の重複を避ける工夫で、学習の損失や恒久的な負例ではない。

字幕ではβを逆温度と呼ぶが、原論文はsoftmax temperatureと記す。独自の実装ではexp(logit/T)かexp(b*logit)かを式で示し、b=1/Tという意味を明記する。文字名と0.67という数値だけから倍率を移植しない。盤面の回転・反転を使う場合、着手分布を元座標へ戻してから利用する。

独自の小さい配列と有限ゲームで、方策・価値の勾配、期待値の尺度、符号付きbackup、二種類の平均、priorと探索回数、仮予約の復元を検算した。原著コード・囲碁エンジン・実GPU並列処理・深層モデル訓練・対局性能再現は未実施。

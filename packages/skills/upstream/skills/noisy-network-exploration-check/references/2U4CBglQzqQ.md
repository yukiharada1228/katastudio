# NoisyNetの学習可能な摂動と再抽選

AIcia Solid Project [強化学習第40回](https://www.youtube.com/watch?v=2U4CBglQzqQ)。2026-12-01、取得済み字幕0〜1171秒・558行を全文精読。音声付き全編視聴・動画の全図照合は未実施。自動字幕の誤認識は逐語引用しない。

[64秒](https://www.youtube.com/watch?v=2U4CBglQzqQ&t=64s)から原論文の紹介。[135秒](https://www.youtube.com/watch?v=2U4CBglQzqQ&t=135s)からDQN系と方策勾配系。[157秒](https://www.youtube.com/watch?v=2U4CBglQzqQ&t=157s)からepsilon-greedy。[186秒](https://www.youtube.com/watch?v=2U4CBglQzqQ&t=186s)からentropy bonus。[235秒](https://www.youtube.com/watch?v=2U4CBglQzqQ&t=235s)から従来の探索の課題。[292秒](https://www.youtube.com/watch?v=2U4CBglQzqQ&t=292s)から局所的な行動の乱れ。[332秒](https://www.youtube.com/watch?v=2U4CBglQzqQ&t=332s)からentropyによる目的の変更。[403秒](https://www.youtube.com/watch?v=2U4CBglQzqQ&t=403s)からパラメータへのノイズ。[444秒](https://www.youtube.com/watch?v=2U4CBglQzqQ&t=444s)から平均とノイズ尺度の学習。[517秒](https://www.youtube.com/watch?v=2U4CBglQzqQ&t=517s)からパラメータ摂動による探索。[567秒](https://www.youtube.com/watch?v=2U4CBglQzqQ&t=567s)から平均パラメータへの直感。[637秒](https://www.youtube.com/watch?v=2U4CBglQzqQ&t=637s)から学習パラメータとハイパーパラメータ。[679秒](https://www.youtube.com/watch?v=2U4CBglQzqQ&t=679s)からノイズ尺度の調整。[716秒](https://www.youtube.com/watch?v=2U4CBglQzqQ&t=716s)から状態依存の行動傾向。[766秒](https://www.youtube.com/watch?v=2U4CBglQzqQ&t=766s)から最適解とsigma=0の説明。[803秒](https://www.youtube.com/watch?v=2U4CBglQzqQ&t=803s)からノイズ尺度の推移。[850秒](https://www.youtube.com/watch?v=2U4CBglQzqQ&t=850s)からノイズを加える層。[954秒](https://www.youtube.com/watch?v=2U4CBglQzqQ&t=954s)から再抽選と収集・更新。[1000秒](https://www.youtube.com/watch?v=2U4CBglQzqQ&t=1000s)からreplayでのノイズ。[1043秒](https://www.youtube.com/watch?v=2U4CBglQzqQ&t=1043s)からA3Cのrolloutでの保持。

[Fortunatoほかの原論文v3](https://arxiv.org/html/1706.10295v3)§3–3.2、Appendix A・Cを取得本文で照合。初出2017年に対し、確認したv3は2019年改訂。重みとbiasをμ+σ⊙εで表し、μとσを通常のRL lossの勾配で学ぶ。εは学習パラメータではない。固定したεで∂L/∂μ=∂L/∂w、∂L/∂σ=ε⊙∂L/∂wという経路を使う。

独立Gaussian版は各重み・biasへ独立の標準正規を使う。factorised版は独立な入力・出力側の正規変数をf(x)=sgn(x)sqrt(|x|)へ通し、ε_w[j,i]=f(ε_out[j])f(ε_in[i])、ε_b[j]=f(ε_out[j])とする。factorisedなのはノイズで、μ・σの重み行列を低rankに制約する意味ではない。重みごとのノイズは一般にGaussianでも独立でもなく、単位分散でもない。独自の計算ではE[f(G)²]=sqrt(2/π)、重みノイズの分散2/π、biasノイズの分散sqrt(2/π)となる。σを全方式でそのまま標準偏差と呼ばない。

DQN系の収集用、回帰のonline用、target用のノイズを分ける。Double DQNを組み合わせる選択側も原論文では別のonlineノイズを使う。replayの一batch内ではそれぞれのサンプルを保持し、backwardまで変えない。targetのμ・σが固定でもεを再抽選すれば値は変わる。一方、A3Cは局所snapshotとノイズをrollout・末尾value・勾配計算で一貫させ、更新後に再抽選する。DQNのgreedyと、A3Cのsoftmaxからの行動抽出を混ぜない。

独自補足: σ=0なら元の決定論的ネットワークを表せるが、学習が必ずσ=0、元の大域最適値や最適方策へ到達する証明ではない。固定データ・固定lossでの期待値最小化の性質と、方策・replay・bootstrapが変わるRLを区別する。σは負も取り得る尺度パラメータで、独立標準Gaussianの場合の分散はσ²。非負な再パラメータ化を使うなら追加の連鎖律が必要。

平均μのモデルが常に最良とも、f_μがノイズ付き出力の平均とも限らない。独自のzero-mean二点ε=±1の例でE[ReLU(ε)]=0.5に対しReLU(Eε)=0。ノイズが両行動のQへ同じだけ加わるなら、σが非ゼロでもargmaxは変わらない。逆にGaussian等は裾を持つので、小さい摂動が常に二番手・三番手だけを選ぶ保証もない。

epsilon-greedyやentropy係数を原実験で外したことを、調整項が一切不要という意味にしない。ノイズ分布、独立/因子化、尺度の初期化、対象層、再抽選の頻度が残る。全ネットワークのパラメータ数が必ず2倍というより、置換した層のμ・σが対応して増える。CNNへの不適用は原実験の選択で、NoisyNetの一般的な禁止条件ではない。

収集・学習・評価でノイズを使うか、固定・再抽選・ε=0のどれかを記す。ε=0の評価は学習中のランダム方策と別で、原論文の性能再現と無条件に呼ばない。σの大小はBayes posteriorや校正された不確実性ではなく、十分な探索の証明にもならない。小さい配列で固定ノイズの勾配、因子化、再抽選、σ=0、ノイズ平均と出力平均の違いを検算した。原著コード・Atari・実workerや深層モデルの訓練・性能再現は未実施。

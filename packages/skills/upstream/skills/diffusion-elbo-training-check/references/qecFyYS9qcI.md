# 拡散モデルのELBOを学習目的へ分解する

AIcia Solid Project [生成モデルに潜入 第13回](https://www.youtube.com/watch?v=qecFyYS9qcI)。2026-12-01、字幕0〜2993秒・1274行を全文精読。音声付き全編視聴・全映像と図表の照合は未実施。字幕を逐語転載せず独自に整理した。

[91秒](https://www.youtube.com/watch?v=qecFyYS9qcI&t=91s)から前状態の平均と二乗誤差の学習目標。[213秒](https://www.youtube.com/watch?v=qecFyYS9qcI&t=213s)から前向き過程の復習。[476秒](https://www.youtube.com/watch?v=qecFyYS9qcI&t=476s)から実際の前状態と条件付き平均の違い。[826秒](https://www.youtube.com/watch?v=qecFyYS9qcI&t=826s)から潜在変数と変分下限の復習。[1023秒](https://www.youtube.com/watch?v=qecFyYS9qcI&t=1023s)から軌跡全体を潜在変数とする。[1188秒](https://www.youtube.com/watch?v=qecFyYS9qcI&t=1188s)から逆向きの生成モデルの因数分解。[1360秒](https://www.youtube.com/watch?v=qecFyYS9qcI&t=1360s)から前向き分布と固定スケジュールの説明。[1546秒](https://www.youtube.com/watch?v=qecFyYS9qcI&t=1546s)から軌跡に対するELBO。[1667秒](https://www.youtube.com/watch?v=qecFyYS9qcI&t=1667s)から条件付き逆分布とKLによる分解。[1989秒](https://www.youtube.com/watch?v=qecFyYS9qcI&t=1989s)から対数積を和へ分ける。[2112秒](https://www.youtube.com/watch?v=qecFyYS9qcI&t=2112s)からBayes則による条件付き分布の変形。[2260秒](https://www.youtube.com/watch?v=qecFyYS9qcI&t=2260s)から端点の扱いと相殺。[2417秒](https://www.youtube.com/watch?v=qecFyYS9qcI&t=2417s)から期待値から不要な時刻を周辺化する。[2685秒](https://www.youtube.com/watch?v=qecFyYS9qcI&t=2685s)から負のKLとしての整理。[2754秒](https://www.youtube.com/watch?v=qecFyYS9qcI&t=2754s)から平均の二乗誤差との対応。

動画は前向きのGaussian過程を認識分布として使い、軌跡を潜在変数とするELBOを展開する。元データを条件に追加した逆分布が解析的に得られるため、中間の学習項をGaussianのKLにして平均の二乗誤差へつなげる。固定したノイズスケジュールでの説明が中心で、原論文の学習可能なスケジュールにも触れている。動画の省略をそのまま実装仕様とはしない。

独自整理: α_t=1−β_t、ᾱ_t=∏α_sとし、q(xt|x0)=N(√ᾱ_t x0,(1−ᾱ_t)I)。Gaussianの条件付けによりβ̃_t=β_t(1−ᾱ_(t−1))/(1−ᾱ_t)、μ̃_t=√ᾱ_(t−1)β_t/(1−ᾱ_t)x0+√α_t(1−ᾱ_(t−1))/(1−ᾱ_t)xtを得る。q(x1:T|x0)をq(xT|x0)とt≥2の条件付き逆分布の積に書き直すと、負のELBOは終端KL、中間KLの期待値の和、t=1の復元の負の対数尤度に分かれる。

2260〜2408秒では相殺と端点に言及し、2754秒以降では端点の一部をまとめて省略している。独自補足として、t=1のβ̃=0を正の分散のGaussian KLへ代入してはいけない。終端項は固定q・事前ならθの勾配から除けるが、復元項は通常θに依存するため残す。学習のために省ける項と、ELBOの値から消してよい項も別である。

平均の二乗誤差への変形は分散を固定したときに成立する。分散を学習する場合はlog分散・分散比も含める。動画の「実際の前状態を使うより平均を使う」という説明は、前者が不正な教師であるという意味には採らない。固定分散なら前状態を使う期待損失は平均への損失+Dβ̃で、平均について同じ期待勾配を持つ。解析的な条件付き平均を使うと追加の条件付きばらつきを除ける。

独自補足として時刻の非一様サンプリングには1/ρ(t)の補正が必要である。ノイズ予測へ変換した係数β_t²/[2σ_t²α_t(1−ᾱ_t)]を落とすと、簡略化した別の重みになる。x0は訓練の教師計算に使い、生成器の入力へ漏らさない。

一次資料の補足: [HoらDDPM](https://arxiv.org/abs/2006.11239)の式(5)〜(10)、§3.1–3.2、§3.4の該当本文を確認し、端点・固定分散・解析的KL・重みを外した簡略目的の区別を照合した。動画の2015年の説明と同一の実装と断定せず、ノイズ予測との対応は独自補足としている。論文全編の精読や原著モデルの訓練は未実施。

独自検算は小さい線形Gaussian過程の条件付き分布、ELBOの二通りの計算、平均と分散の勾配、ノイズ予測への変換、時刻の補正を対象とする。画像モデルの学習性能は未検証。

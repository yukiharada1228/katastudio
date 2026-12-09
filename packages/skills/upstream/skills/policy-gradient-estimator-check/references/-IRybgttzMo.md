# 割引・有限期間の勾配とbaselineの導出

AIcia Solid Project [動画](https://www.youtube.com/watch?v=-IRybgttzMo)。2026-12-01、取得済み字幕0〜2548秒を全文精読。音声付き全編視聴・映像の全図照合は未実施。自動字幕の誤認識は逐語引用しない。

[234秒](https://www.youtube.com/watch?v=-IRybgttzMo&t=234s)から割引とエピソードの三つの場合。[305秒](https://www.youtube.com/watch?v=-IRybgttzMo&t=305s)から一様な期間上限。[335秒](https://www.youtube.com/watch?v=-IRybgttzMo&t=335s)から有界報酬と有限の状態行動。[402秒](https://www.youtube.com/watch?v=-IRybgttzMo&t=402s)から実装式と時刻の重み。[510秒](https://www.youtube.com/watch?v=-IRybgttzMo&t=510s)から平均報酬の場合の価値の違い。[637秒](https://www.youtube.com/watch?v=-IRybgttzMo&t=637s)から初期分布での収益。[785秒](https://www.youtube.com/watch?v=-IRybgttzMo&t=785s)からVとQの再帰。[997秒](https://www.youtube.com/watch?v=-IRybgttzMo&t=997s)から積の微分。[1065秒](https://www.youtube.com/watch?v=-IRybgttzMo&t=1065s)から環境側の定数。[1179秒](https://www.youtube.com/watch?v=-IRybgttzMo&t=1179s)からlog微分の変形。[1426秒](https://www.youtube.com/watch?v=-IRybgttzMo&t=1426s)から再帰の展開。[1734秒](https://www.youtube.com/watch?v=-IRybgttzMo&t=1734s)から時刻ごとの和。[1765秒](https://www.youtube.com/watch?v=-IRybgttzMo&t=1765s)から期待値記号への省略。[1883秒](https://www.youtube.com/watch?v=-IRybgttzMo&t=1883s)から無限和・微分の前提への補足。[1975秒](https://www.youtube.com/watch?v=-IRybgttzMo&t=1975s)からbaseline項の期待値0。[2230秒](https://www.youtube.com/watch?v=-IRybgttzMo&t=2230s)から行動に依存しない条件。[2296秒](https://www.youtube.com/watch?v=-IRybgttzMo&t=2296s)から確率の和1の微分。[2346秒](https://www.youtube.com/watch?v=-IRybgttzMo&t=2346s)から証明の要点。

独自補足・修正: 初期分布と環境の遷移・報酬はθに依存しないという設定を明記する。有限期限では時刻を状態へ含めるかQ_tを使う。動画が置く一様な期間上限は十分条件の一つであり、各経路が有限なら必ず同じとはしない。一方、一様上限がない全問題で割引なし収益が発散するとも限らず、可積分な停止時間等を持つ問題を排除しない。

勾配は時刻ごとの期待値の割引和。正規化された確率分布による期待値とは係数が異なる。初期分布からの割引訪問重みdγ(s)=Σ_tγ^t Pr(S_t=s)を使う式と、時刻別にγ^tを掛ける式を対応させる。継続課題で正規化訪問分布(1−γ)dγを使うなら1/(1−γ)が付く。エピソード長の異なるデータを全遷移数で割ることと、各エピソードの勾配和をエピソード数で平均することも区別する。

baselineの打消しはΣ_aπθ(a|s)∇logπθ(a|s)b(s)=b(s)∇Σ_aπθ(a|s)=0。行動非依存、支持と微分・和の交換が条件。θに依存するbaselineでもscoreに掛ける際の値としてこの等式は成立するが、その積全体を微分する代理損失ではbaselineへの追加勾配を止める。

[Suttonほか(1999)](https://proceedings.neurips.cc/paper_files/paper/1999/file/464d828b85b0bed98e80ade0a5c43b0f-Paper.pdf)§1の目的・状態訪問の定義、Theorem 1・付録、§3の状態baselineの注記を照合した。数学的な補足と独自モデルの検算は本リポジトリによる。一般の学習性能・著者コード・実環境・深層モデル訓練は検証していない。

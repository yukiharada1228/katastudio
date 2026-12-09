# 方策勾配の意味とベースライン

AIcia Solid Project [動画](https://www.youtube.com/watch?v=qyWev-rj5gg)。2026-12-01、取得済み字幕0〜1959秒を全文精読。音声付き全編視聴・映像の全図照合は未実施。自動字幕の誤認識は逐語引用しない。

[223秒](https://www.youtube.com/watch?v=qyWev-rj5gg&t=223s)から方策の更新方向とQ。[483秒](https://www.youtube.com/watch?v=qyWev-rj5gg&t=483s)からパラメータの関数としての収益。[679秒](https://www.youtube.com/watch?v=qyWev-rj5gg&t=679s)から勾配を期待値で表す定理。[800秒](https://www.youtube.com/watch?v=qyWev-rj5gg&t=800s)から方策変更が後の訪問へ影響する説明。[1170秒](https://www.youtube.com/watch?v=qyWev-rj5gg&t=1170s)から標本平均と時刻。[1201秒](https://www.youtube.com/watch?v=qyWev-rj5gg&t=1201s)から時間割引の補足。[1240秒](https://www.youtube.com/watch?v=qyWev-rj5gg&t=1240s)からscoreとQ−bへの分解。[1332秒](https://www.youtube.com/watch?v=qyWev-rj5gg&t=1332s)から状態ベースライン。[1401秒](https://www.youtube.com/watch?v=qyWev-rj5gg&t=1401s)から符号による説明。[1636秒](https://www.youtube.com/watch?v=qyWev-rj5gg&t=1636s)から符号の全場合分け。[1849秒](https://www.youtube.com/watch?v=qyWev-rj5gg&t=1849s)からまとめと次回予告。

独自補足・修正: 正しい期待勾配と一つの標本更新を区別する。任意のb(s)で期待値を保てても、bが状態価値でなければQ−bの正負を「平均より良い・悪い」とは呼べない。標本で選んだ行動のlog確率を局所的に増減することから、他の状態や行動も同時に改善するとは言えない。共有パラメータ、推定Qの誤差、有限の学習率にも注意する。低報酬の行動を標本に取り、負の定数ベースラインで重みが正になれば、その行動を強めて真の収益を下げる例がある。

ベースラインによる期待値不変は、現在の状態で行動を平均したscoreが0となることによる。行動に依存するb(s,a)を無補正で引く場合は別。収集方策の異なる標本や同じ標本への過剰適合も、bが式の上で状態関数というだけで無条件に不偏とはしない。時間割引γ^tの要否は目的と標本分布で決まり、二重適用・一律の省略を避ける。定理の成立に深いネットワーク自体は必要なく、微分可能なパラメータ付き方策が対象。

[Suttonほか(1999)](https://proceedings.neurips.cc/paper_files/paper/1999/file/464d828b85b0bed98e80ade0a5c43b0f-Paper.pdf)§1の目的・状態訪問の定義、Theorem 1・付録、§3の状態baselineの注記を照合した。数学的な補足と独自モデルの検算は本リポジトリによる。一般の学習性能・著者コード・実環境・深層モデル訓練は検証していない。

# ベイジアンネットワーク導入

AIcia Solid Project [元動画](https://www.youtube.com/watch?v=knCbMFQJXxY&t=0s)。2026-11-25に日本語自動字幕全文（1〜1638秒）を確認。自動字幕の「米じゃあ」「員が」等を文脈から補正。音声付き全編視聴・全数式照合は未実施。

- [73秒](https://www.youtube.com/watch?v=knCbMFQJXxY&t=73s): 方向が既知という条件でグラフィカルモデルを考える導入。
- [197秒](https://www.youtube.com/watch?v=knCbMFQJXxY&t=197s): 同時確率を条件付き確率の積として書く説明。因数分解だけから因果方向を確定できるわけではない。
- [294秒](https://www.youtube.com/watch?v=knCbMFQJXxY&t=294s): 合流型と分岐型の因数分解を対比。
- [453秒](https://www.youtube.com/watch?v=knCbMFQJXxY&t=453s): 雲・雨・スプリンクラー・濡れた芝の例。字幕の数値を条件付き確率表として検証していないので、原図を見ず数値をそのまま再利用しない。
- [638秒](https://www.youtube.com/watch?v=knCbMFQJXxY&t=638s): 与えられた順序で完全な依存を置き、条件付き独立から親候補を減らす考え方。
- [924秒](https://www.youtube.com/watch?v=knCbMFQJXxY&t=924s): 多変量正規の条件下で偏相関を用いる判定。後続変数まで一律に条件付けしない点を強調する。
- [1055秒](https://www.youtube.com/watch?v=knCbMFQJXxY&t=1055s): この説明の方法では方向を既知と置いており、方向そのものを判定しないという限界。
- [1203秒](https://www.youtube.com/watch?v=knCbMFQJXxY&t=1203s): 動画の長さ→再生→評価等という方向を仮定して分析する例。
- [1388秒](https://www.youtube.com/watch?v=knCbMFQJXxY&t=1388s): 不自然な結果から欠落変数やモデルを再検討する動機。
- [1492秒](https://www.youtube.com/watch?v=knCbMFQJXxY&t=1492s): 再生と評価が循環する問題、時間付きで関係を整理する案。

## 講義と実務手順の差

講義の「因果の方向が既知なら強さや有無を調べる」は、交絡・選択・測定誤差などへの仮定を置いた説明として限定する。方向が分かるだけで介入効果を同定できるとは書かない。通常のBayesian networkは分布を表すDAGであり、因果的意味づけには別の仮定がいる。構造学習のすべてで方向を学べないという一般論にも広げない。講義で使った偏相関の値を因果効果の係数とみなさない。モデル選択後の不自然な結果に対する説明は追加仮説であり、データから確定した事実ではない。

## 補足の一次講義資料

[Stanford CS228: directed models](https://ermongroup.github.io/cs228-notes/representation/directed/)（2026-11-25参照）。分布の因数分解とグラフの定義を補助照合した。動画の出典とは別資料であり、講師の発言として帰属させない。

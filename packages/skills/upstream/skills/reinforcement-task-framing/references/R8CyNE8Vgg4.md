# MDPの状態・遷移・報酬・初期分布を設計する

AIcia Solid Project [動画](https://www.youtube.com/watch?v=R8CyNE8Vgg4)。2026-11-30、取得済み字幕0〜1137秒を全文精読。音声付き全編視聴・映像の全図照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[167秒](https://www.youtube.com/watch?v=R8CyNE8Vgg4&t=167s)から環境を表すMDP、[226秒](https://www.youtube.com/watch?v=R8CyNE8Vgg4&t=226s)から課題の条件を定義する意義を扱う。[362秒](https://www.youtube.com/watch?v=R8CyNE8Vgg4&t=362s)からP(s′|s,a)、[435秒](https://www.youtube.com/watch?v=R8CyNE8Vgg4&t=435s)から推薦後の利用者の状態、[549秒](https://www.youtube.com/watch?v=R8CyNE8Vgg4&t=549s)からP(r|s,a)、[647秒](https://www.youtube.com/watch?v=R8CyNE8Vgg4&t=647s)から状態による報酬の違いを説明する。

[778秒](https://www.youtube.com/watch?v=R8CyNE8Vgg4&t=778s)から状態集合・行動集合・二つの条件付き確率・初期分布という表現、[836秒](https://www.youtube.com/watch?v=R8CyNE8Vgg4&t=836s)から初期状態、[970秒](https://www.youtube.com/watch?v=R8CyNE8Vgg4&t=970s)から状態ごとの合法な行動A(s)を扱う。[1036秒](https://www.youtube.com/watch?v=R8CyNE8Vgg4&t=1036s)から問題をMDPとして組み立てることをまとめる。

独自補足・修正: 次状態と報酬は同じ条件s,aの下でも依存し得る。二つの周辺分布だけでは同時分布は一意に決まらず、標準的なp(s′,r|s,a)またはp(s′|s,a)p(r|s,a,s′)を指定する。マルコフ性は履歴を条件にした未来の分布が現在の状態と行動だけで定まる仮定であり、観測に名前を付けるだけでは成立しない。時間・部分観測・初期分布のずれも点検する。単純な全状態の算術平均は一様な重みの場合に限り、実際の期待値には対象の分布を使う。Sutton・Bartoの同草稿§3.5–3.6の同時遷移則と照合。

補足の定義は[Sutton・Barto, Reinforcement Learning: An Introduction, 第2版の2014–2015年草稿](https://web.stanford.edu/class/psych209/Readings/SuttonBartoIPRLBook2ndEd.pdf)を参照。有限MDPの同時分布・方策の正規化・探索率の独自検算を行った。著者コード・実データ・強化学習モデルの訓練や性能評価は未実施。

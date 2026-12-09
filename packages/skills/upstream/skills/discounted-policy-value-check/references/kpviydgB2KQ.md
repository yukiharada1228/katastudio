# 収益・期待値・割引の定義と条件

AIcia Solid Project [動画](https://www.youtube.com/watch?v=kpviydgB2KQ)。2026-12-01、取得済み字幕0〜2078秒を全文精読。音声付き全編視聴・映像の全図照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[142秒](https://www.youtube.com/watch?v=kpviydgB2KQ&t=142s)からMDPと方策が状態・行動・報酬の系列を定めること、[303秒](https://www.youtube.com/watch?v=kpviydgB2KQ&t=303s)からエピソード・軌跡の用語を扱う。[487秒](https://www.youtube.com/watch?v=kpviydgB2KQ&t=487s)から期待値、[498秒](https://www.youtube.com/watch?v=kpviydgB2KQ&t=498s)から無限和と割引・平均報酬の全体像、[637秒](https://www.youtube.com/watch?v=kpviydgB2KQ&t=637s)から実現値・確率変数・集合の表記を説明する。軌跡を全エピソードの集合とする動画内の用法を一般的定義にはしない。ここでは軌跡を一つの時系列、エピソードを開始から終端までの区間、複数の記録をデータ集合と呼ぶ。

[809秒](https://www.youtube.com/watch?v=kpviydgB2KQ&t=809s)から単発の良い結果と期待収益、[948秒](https://www.youtube.com/watch?v=kpviydgB2KQ&t=948s)からγによる割引、[1046秒](https://www.youtube.com/watch?v=kpviydgB2KQ&t=1046s)からγ=1/2の重み、[1138秒](https://www.youtube.com/watch?v=kpviydgB2KQ&t=1138s)から収束に関する注意、[1173秒](https://www.youtube.com/watch?v=kpviydgB2KQ&t=1173s)から有界性と和・期待値の交換を補足する。[1290秒](https://www.youtube.com/watch?v=kpviydgB2KQ&t=1290s)からγ=0.9と0.99の先読みの目安、[1382秒](https://www.youtube.com/watch?v=kpviydgB2KQ&t=1382s)から終端だけに報酬があるゲーム、[1427秒](https://www.youtube.com/watch?v=kpviydgB2KQ&t=1427s)から現在価値の例、[1795秒](https://www.youtube.com/watch?v=kpviydgB2KQ&t=1795s)から目的関数の方策依存を扱う。

独自補足・修正: 動画のR_t表記から、このSkillでは行動A_tの結果をR_{t+1}として時点を統一。0≤γ<1かつ|R_t|≤Mなら経路ごとの絶対収束と|G_t|≤M/(1−γ)、期待値との交換が得られる。各E[R_t]が有界という条件だけでは不足し、Σγ^k E|R_{t+k+1}|<∞などが必要。共通の符号Z=±1でR_{k+1}=2^k Z、γ=3/4とすると全期待報酬0でも割引和の項が0に近づかず発散する。γ=1は追加条件を要し、有限長でも長さがランダムなら期待収益の可積分性を点検する。

1/(1−γ)は重みの総和の目安で、N手で打ち切る意味ではない。N項以降の絶対誤差はMγ^N/(1−γ)、定数報酬で残る割合はγ^N。γ変更は目的を変え、学習が速いことは元の目的での改善の証明にならない。現在価値の字幕中の金額は転記せず、説明用の算術として1,000,000/1.01≈990,099.01、2年なら約980,296.05と再計算した。実際の金融判断の推奨ではない。期待値の定義から有限標本のばらつきが消えるわけでもない。

定義の照合は[Sutton・Barto, Reinforcement Learning: An Introduction, 第2版の2014–2015年草稿](https://web.stanford.edu/class/psych209/Readings/SuttonBartoIPRLBook2ndEd.pdf)の§3.3–3.4・3.7・4.6。収益・価値の独自数値例を検算した。著者コード・実データ・強化学習モデルの訓練や性能評価は未実施。

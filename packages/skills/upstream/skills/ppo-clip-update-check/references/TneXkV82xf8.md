# PPO-Clipの分岐・旧方策の固定と更新幅の限界

AIcia Solid Project [強化学習第38回](https://www.youtube.com/watch?v=TneXkV82xf8)。2026-12-01、取得済み字幕0〜2308秒・980行を全文精読。音声付き全編視聴・動画の全図照合は未実施。自動字幕の誤認識は逐語引用しない。

[82秒](https://www.youtube.com/watch?v=TneXkV82xf8&t=82s)から原論文の紹介。[306秒](https://www.youtube.com/watch?v=TneXkV82xf8&t=306s)から実験結果の比較。[417秒](https://www.youtube.com/watch?v=TneXkV82xf8&t=417s)から方策勾配の復習。[537秒](https://www.youtube.com/watch?v=TneXkV82xf8&t=537s)から標本による勾配。[571秒](https://www.youtube.com/watch?v=TneXkV82xf8&t=571s)から大きな更新の問題。[631秒](https://www.youtube.com/watch?v=TneXkV82xf8&t=631s)からTRPOの下界という説明。[711秒](https://www.youtube.com/watch?v=TneXkV82xf8&t=711s)から改善保証への説明。[766秒](https://www.youtube.com/watch?v=TneXkV82xf8&t=766s)から確率比とadvantage。[926秒](https://www.youtube.com/watch?v=TneXkV82xf8&t=926s)から新旧方策の変化。[1012秒](https://www.youtube.com/watch?v=TneXkV82xf8&t=1012s)から確率比の記号。[1029秒](https://www.youtube.com/watch?v=TneXkV82xf8&t=1029s)からclip付き代理目的。[1122秒](https://www.youtube.com/watch?v=TneXkV82xf8&t=1122s)からclip幅の設定例。[1171秒](https://www.youtube.com/watch?v=TneXkV82xf8&t=1171s)からclip関数の形。[1257秒](https://www.youtube.com/watch?v=TneXkV82xf8&t=1257s)からminなしの場合。[1292秒](https://www.youtube.com/watch?v=TneXkV82xf8&t=1292s)から収集と複数更新。[1346秒](https://www.youtube.com/watch?v=TneXkV82xf8&t=1346s)から正のadvantage。[1443秒](https://www.youtube.com/watch?v=TneXkV82xf8&t=1443s)からclip外の勾配。[1560秒](https://www.youtube.com/watch?v=TneXkV82xf8&t=1560s)から比が範囲内にとどまるという説明。[1593秒](https://www.youtube.com/watch?v=TneXkV82xf8&t=1593s)から他標本による影響の補足。[1642秒](https://www.youtube.com/watch?v=TneXkV82xf8&t=1642s)からminを含む本来の式。[1670秒](https://www.youtube.com/watch?v=TneXkV82xf8&t=1670s)から未clip代理目的以下になること。[1703秒](https://www.youtube.com/watch?v=TneXkV82xf8&t=1703s)から下界への直感。[1767秒](https://www.youtube.com/watch?v=TneXkV82xf8&t=1767s)から良い行動の確率が減る場合。[1836秒](https://www.youtube.com/watch?v=TneXkV82xf8&t=1836s)からminで勾配が残る理由。[1932秒](https://www.youtube.com/watch?v=TneXkV82xf8&t=1932s)から負のadvantageへの演習。[2008秒](https://www.youtube.com/watch?v=TneXkV82xf8&t=2008s)から複数actorの収集。[2038秒](https://www.youtube.com/watch?v=TneXkV82xf8&t=2038s)からminibatchとepoch。[2107秒](https://www.youtube.com/watch?v=TneXkV82xf8&t=2107s)から同じデータの再利用。[2171秒](https://www.youtube.com/watch?v=TneXkV82xf8&t=2171s)から一次の勾配法による更新。

[Schulmanほかの原論文v2](https://arxiv.org/pdf/1707.06347v2)§2.2–5、式(6)〜(12)・Algorithm 1をPDF本文で照合した。ここで扱う中心はPPO-Clip。適応するKL penalty版も原論文の別方式で、全PPOをclip一種類と同義にしない。旧方策で収集したNT標本からadvantageを作り、同じ旧方策に対する比を使ってK epochsのminibatch更新を行う。

独自の分岐整理: r=exp(logπ_new−logπ_old)、l=min(rA,clip(r,1−ε,1+ε)A)。A>0ならl=A min(r,1+ε)、A<0ならl=A max(r,1−ε)、A=0なら0。A>0かつr<1−ε、A<0かつr>1+εは、悪化方向に動いた状態でも勾配が残る。clipだけの目的へ置き換えると両端で勾配0となり、この違いが失われる。

動画も他標本の影響を補足している通り、clipはrを範囲内へ投影する制約ではない。単一標本の有利方向への勾配を止めても、共有パラメータ、value・entropyのloss、optimizerの状態、一回の大きいstepで他の比が動く。θの距離、全状態・全行動のKL、真の収益の単調改善は保証されない。二行動でold=(0.5,0.5)、new=(1−q,q)なら、第一行動の正のAのclip項は上限で同じでも、q→0でKL(old||new)は無限に増やせる。

L_clip≤L_CPIは同じ標本・advantageに対する代理目的間の大小で、L_clip自体が真のJの大域的な下界という結論ではない。TRPOの理想下界のKL penaltyと定数・基準値を取り除いては使えない。動画の「必ず改善」は理想の正確な下界を改善した場合の非悪化と、標本・平均KL・数値近似を使う実装を区別する。

独自の有限標本例: 一段終端の三行動報酬(1,100,0)、old=(0.5,0.004,0.496)の真のJは0.9、第一行動の真のadvantageは0.1。たまたま第一行動だけを収集したbatchでは、new=(0.61,10^−12,0.39−10^−12)、ε=0.2でclip目的が0.1から0.12へ増えるが、真のJは約0.61へ減る。真のadvantageが分かっても有限標本の代理目的改善だけでは、未収集の行動と真の収益を制御できない例。

実装上の独自補足: old log確率・観測処理の版・advantage・returnを固定し、minibatchごとにoldを上書きして比を1へ戻さない。連続行動の比は同じ実行行動に対するjoint densityで計算し、独立な多次元行動ではlog密度を行動次元で合計する。方策のclip、value予測のclip、勾配ノルムのclipは別の選択として記す。

GAEを使う場合、bootstrapを消す真の終端と、別エピソードへ再帰和を流さない境界を区別する。途中打切りならリセット前の観測からvalueを使えても、リセット後のδを前エピソードへ足さない。標本分布と時刻重みを記し、別目的のγ^tを一律に追加しない。複数epochでの再利用を、任意の古いreplayを無制限に使える保証へ広げない。

独自の小さい配列でadvantage両符号のclip分岐と有限差分、旧方策固定、GAEの境界、joint確率比、更新幅と収益の反例を検算した。原著コード・Atariや連続制御・深層モデル訓練・性能再現は未実施。

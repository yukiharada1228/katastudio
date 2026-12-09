---
name: ppo-clip-update-check
description: PPO-Clipを実装・診断するとき、旧方策の固定、advantage両符号のclip分岐、複数epochの更新、GAEの境界、KLと収益改善の限界を点検する。
---

# PPO-Clipの標本・分岐・更新幅を点検する

DRAFT: AIcia [強化学習第38回](references/TneXkV82xf8.md)の字幕全文を根拠とする非公式Skill。原論文v2の照合と独自の分岐・反例・検算を加えた。原著コード・実環境や深層モデルの訓練は未実施。

## 収集方策を複数epochの間固定する

一回のrolloutを収集した旧方策のlogπ_old(a|s)、行動、観測処理の版、advantageとvalue標的を保存する。候補を更新しても分母や標本を同時に更新しない。oldを現在モデルの別名で参照したり、各minibatchで最新モデルへコピーして比を1へ戻したりしない。

r=exp(logπθ(a|s)−logπ_old(a|s))を、収集した同じ行動上で計算する。離散行動は行動gatherと合法手、連続行動は変換・単位・密度をそろえる。独立な多次元行動ではlog密度を行動次元で合計してjoint ratioを作り、次元別のclipを暗黙に使わない。clip後の実行行動を、clip前のGaussianの通常密度へ無条件に代入しない。

初期候補が収集方策と同じならr≈1になるか確認する。正規化統計、dropoutや再帰state、行動maskの違いだけで比が変わる場合もある。旧確率0・非有限log比を無視せず、支持と数値計算を確認する。

## advantageの符号ごとに分岐を確認する

最大化する代理目的はmean(min(r*A,clip(r,1−ε,1+ε)*A))。下降optimizerならその符号を反転する。Aとold log確率の勾配を止め、現在のlog確率へ必要な経路を残す。

- A>0: A*min(r,1+ε)。上限より上では有利方向の項の勾配0、下限より下でも増加を促す勾配が残る。
- A<0: A*max(r,1−ε)。下限より下では有利方向の項の勾配0、上限より上でも減少を促す勾配が残る。
- A=0: このpolicy項の寄与0。

minを外したclip(r)*A、minを取る位置を変えた式、log比をそのまま1±εへclipする式とは同じではない。折点では微分が一意でない場合があるので、有限差分の勾配検査は折点から離れた値でも行う。ε=0.2は設定例で、全課題の最適値ではない。

## value・entropy・advantageの規約を分ける

policy lossに加え、必要ならvalue回帰lossと−entropy係数*Hを下降する。共有encoderでは他のlossも方策を動かす。valueのclip、policy ratioのclip、勾配ノルムのclipは別の処理として係数と順序を記す。

GAEならδ_t=r_t+γ b_t V_old(next_t)−V_old(s_t)、A_t=δ_t+γλ c_t A_nextを対応させる。b_tは真の終端で0、c_tは別エピソードへ再帰和を流さない境界で0。途中打切りでb_t=1を使うならリセット前の最後の観測を使い、c_t=0としてリセット後のδを足さない。rollout末尾の外側はbootstrapと残るtraceの規約を分ける。

advantage・returnを固定する基本形から始める。標準化を使うなら全rolloutかminibatchか、平均・分散の計算時点を明記する。標準化で標本の符号が変わることもあり、同じ目的の単なる表記変更とはしない。状態・時刻の標本重みを記し、別の導出のγ^tを一律に足し引きしない。

## clipを厳密な信頼領域制約と呼ばない

clipは確率比やパラメータを範囲内へ投影しない。一つの項が平坦でも他標本、value・entropy、momentumや一回のstepで比は外側へ動く。rが全て1±ε内、全状態のKLが一定以下、真のreturnが毎回改善するという保証を付けない。

L_clip≤L_CPIは固定した同じ標本・advantage上の比較。KL penaltyを含む理論下界からpenaltyや基準定数を捨てて、L_clipそのものを真の収益の大域的下界としない。理想的TRPOの非悪化保証を、標本PPOや実装TRPOへそのまま移さない。

K epochsとminibatchサイズを有限に定め、各epochのratio分布、clipされた項の割合、向きを定めたKL、value誤差と実評価returnを別に追う。KLの目標と早期停止を使う場合は追加の運用規約として記録する。平均KLや標本の早期停止も、未観測状態や実収益の保証ではない。PPOには適応KL penalty版もあり、clip版との混合は明記する。

小さい例で両符号・両側の分岐、有限差分、old固定、joint ratio、終端・打切りとGAEを確認する。複数epochの標本再利用を、任意の古いreplayの無制限利用へ広げない。成果物に固定した値、lossと標本の重み、更新予算、KLの規約、評価結果と未実施範囲を残す。

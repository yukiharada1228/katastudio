---
name: double-dqn-target-check
description: 離散行動のDouble DQNを実装・診断するとき、onlineのargmaxとtargetの行動評価、標的の勾配・同期、過大評価を減らす条件と限界を点検する。
---

# Double DQNの選択と評価を点検する

DRAFT: AIcia [強化学習第32回](references/XpP2VllJhBM.md)の字幕全文を根拠とする非公式Skill。原論文の照合と独自の検算・条件の補足を加えた。著者コード・Atari・深層モデル訓練は未実施。

## maxの二つの役割を別のネットワークに割り当てる

DQNの標的はy=r+γ max_a Q_target(s′,a)。Double DQNでは次のようにする。

```text
y = reward
if not terminated:
    a_star = argmax_legal_a Q_online(next_state, a)
    y += gamma * Q_target(next_state, a_star)
q = Q_online(state, recorded_action)
loss = 0.5 * mean((q - stop_gradient(y))**2)
# optimizer updates online parameters only
```

選択はonline、評価はtarget。同じ次状態・合法行動の定義を使い、batchの行動軸と各標本のa_starを対応させる。targetでargmaxを取れば通常のDQNに戻り、onlineで評価する逆の割当てはこのDouble DQNではない。ログの次行動を使うSARSA、二つのQの最小値を使う標的とも区別する。

DQNが既に持つonline・targetを使う。元のDouble Q-learningの二推定器へのランダムな更新を、周期コピーするDouble DQNへ暗黙に混ぜない。真の終端はy=rとし、無効な次観測を評価してから0を掛けない。時間制限でbootstrapを残す場合はリセット前の次観測を保存する。

## 標的側の勾配と値の変化を区別する

onlineを選択にも使うが、標的全体を学習時の定数として扱う。targetのパラメータはoptimizerから外し、独立した保存領域へ初期コピーする。argmaxをsoftmaxに置き換えたり、標的側を微分する損失へ変更したりする場合は別方式として記す。

targetの重みがコピーまで固定でも、onlineの順位が変わればa_starと標的の数値は変わる。標的が全ての更新間で必ず不変とはしない。コピー周期を環境ステップ・フレーム・optimizer更新のどれで数えるか明記する。両ネットワークの出力が一致するコピー直後にはDQNとDouble DQNの標的も一致する。同率最大の選び方やtrain/evalの状態もそろえて確認する。

## 過大評価の抑制と保証を分ける

推定値が誤ると、同じ推定器で選び評価するmaxには上方への選択効果が生じ得る。各行動の推定が不偏ならE[max Q_hat]≥max E[Q_hat]だが、どの標本でも誤差が正とは限らない。元の推定に偏りがある場合も別に調べる。

独立で条件付き平均誤差0の評価器を使う理想例と、onlineを過去にコピーした相関のあるtargetを区別する。Double DQNが必ず不偏、誤差0、収束するとはしない。選択した行動自体が最適でなければ、評価器が正確でも真の最大値より低くなる。状態内の全行動へ同じ定数を足しても順位は変わらないが、行動ごとに違う誤差は順位を変え得る。

関数近似・bootstrap・off-policyの三条件に伴う不安定性を、maxの過大評価だけと同一視しない。選択と評価を分けても、分布の不一致、近似誤差や探索不足への一般保証は得られない。

## 小さい例で役割を見分け、性能を別に評価する

onlineとtargetで最大の行動が違う例を使う。online=(4,1)、target=(2,5)なら、Double DQNのbootstrap値は2、DQNは5。逆の割当てでは1となる。両者が常に同じ行動を選ぶ例だけでは実装の取り違えを検出しにくい。

合法行動mask、行動gather、終端の無効値、標的を固定した回帰勾配、targetの独立性とコピー前後を確認する。評価では同じ条件の方策returnと推定Qを比較し、報酬clip・割引・開始条件・探索率を一致させる。lossやQが大きいことだけで性能改善としない。成果物に標的式、同期・標本化、誤差比較と収益、検証した範囲を残す。

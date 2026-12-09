---
name: a3c-worker-update-check
description: A3Cを実装・診断するとき、worker内の複数ステップreturn、局所snapshotと共有パラメータへの更新、勾配の停止、entropyとoptimizer状態、非同期の遅れを点検する。
---

# A3Cの局所学習と共有更新を点検する

DRAFT: AIcia [強化学習第36回](references/XwYKCiKT7t8.md)の字幕全文を根拠とする非公式Skill。原論文・Algorithm S2の照合と独自の検算を加えた。実マルチworker・原著コード・環境や深層モデルの訓練は未実施。

## workerの局所値と共有値を分ける

workerごとに環境、軌跡、局所の方策・価値パラメータを持つ。区間の開始時に共有値を局所へコピーし、局所gradientを0にする。局所方策で最大t_max手、または終端まで収集し、局所で計算・蓄積した勾配を共有値へ反映する。この間に他のworkerが共有値を変えても、局所値へ意図せず混入しないようsnapshotの独立性を確認する。

各workerが共有値を非同期に更新する方式を、全workerを待って一つのbatchで更新する同期方式と混ぜない。中央で一定件数まで待つ実装は別の規約として記す。16worker、CPU、特定のt_maxは原論文の設定例で、A3Cの定義として固定しない。

A3Cの局所コピーと、DQN型の長期間保持するtarget networkは別。原論文Algorithm S2のbootstrapは局所Vを使う。同じ論文のQ-learning等が持つtargetを、そのままA3Cの必須要件へ追加しない。

## 区間の各局面に異なる長さのreturnを作る

K手の区間について、真の終端ならR=0、それ以外は区間末尾の局所V(s_K)から逆に戻る。

```text
R = 0 if terminated else stop_gradient(V_local(last_observation))
for i in reversed(range(K)):
    R = reward[i] + gamma * R
    return[i] = R
```

最初の局面はK手、最後の局面は一手のreturnとなる。全項へ同じ固定nの標的を流用したり、区間の途中で環境がリセットしたのに別エピソードの報酬を足したりしない。時間制限等の打切りでbootstrapを残す場合は、リセット前の最後の観測を保存する。真の終端の無効次観測は評価しない。

n-stepの期待値の性質と、有限標本の分散・価値近似誤差を分ける。nやworkerを増やせば必ず正確・安定になるとはしない。

## actor・critic・entropyの勾配を対応させる

actor loss=−logπ_local(a_i|s_i)*stop_gradient(return_i−V_local(s_i))、critic loss=1/2*(V_local(s_i)−stop_gradient(return_i))²、entropy loss=−β H(π_local(·|s_i))を基本形として符号と係数を確認する。actorのbaselineやreturn経由へ不要な微分を流さない。共有encoderなら各lossの正当な経路だけを合計する。sum/mean、value係数、clipの順を学習率と合わせて明記する。

離散方策のentropyは合法手上の分布全体から計算し、0 log 0の数値処理を定める。β>0でentropyを増やす方向になっているか確認する。entropy項は全訪問の保証ではない。連続行動では離散entropyと同じ式にせず、採用した分布の密度・制約とentropyを対応させる。

## 古い勾配とoptimizer状態を可視化する

局所方策で収集したことと、共有の最新値に対してその勾配がon-policy・不偏であることは別。workerのsnapshot版、収集区間、反映時の版と遅れを記録する。長い遅延や再利用した軌跡へ同じ保証を付けない。別の補正方式を導入する場合はA3Cの原方式からの変更として記す。

共有optimizerの二乗勾配統計・momentumをworker別にするか共有するかを決め、parameterだけの同期と混同しない。到着順のRMSProp更新は、勾配を足して一回更新する処理と一般に異なる。原論文のlock-free更新を、任意のフレームワークで安全に同じ動作が得られる保証としない。実装の共有メモリ・更新の整合性と停止条件を確認する。

再帰モデルなら区間内のhidden state経由の勾配を保ち、区間間で計算グラフを切る。終端でhidden stateをリセットし、単なるt_maxの区切りで履歴自体を不要に消さない。局所パラメータの更新時に過去hidden stateをどう扱うかも記す。

小さい配列でreturnの直接和と逆算、終端・打切り、actor/critic/entropyの有限差分、snapshotの独立性、古い勾配の反映順を確認する。複数環境でも相関が0になる保証はない。実験では環境ステップと更新数、worker数、wall-clock、得点・seedを分け、単なる並列数倍の速度改善としない。成果物に局所・共有の境界、returnとloss、optimizer状態、遅れ、評価条件と未実施範囲を残す。

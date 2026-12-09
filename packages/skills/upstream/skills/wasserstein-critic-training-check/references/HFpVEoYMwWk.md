# Wasserstein criticの学習を点検する

AIcia Solid Project [生成モデルに潜入 第18回](https://www.youtube.com/watch?v=HFpVEoYMwWk)。2026-12-01、字幕0〜2703秒・1260行を全文精読。音声付き全編視聴・全図表の照合は未実施。自動字幕を逐語転載せず独自に整理した。

[126秒](https://www.youtube.com/watch?v=HFpVEoYMwWk&t=126s)からGANの三つの学習上の課題。[366秒](https://www.youtube.com/watch?v=HFpVEoYMwWk&t=366s)から輸送距離の復習。[534秒](https://www.youtube.com/watch?v=HFpVEoYMwWk&t=534s)から生成分布をデータ分布へ近づける目的。[631秒](https://www.youtube.com/watch?v=HFpVEoYMwWk&t=631s)からKantorovich–Rubinstein双対性。[839秒](https://www.youtube.com/watch?v=HFpVEoYMwWk&t=839s)からLipschitzな関数と期待値差。[1024秒](https://www.youtube.com/watch?v=HFpVEoYMwWk&t=1024s)からcriticと生成器の交互更新。[1160秒](https://www.youtube.com/watch?v=HFpVEoYMwWk&t=1160s)から標本平均への変換。[1284秒](https://www.youtube.com/watch?v=HFpVEoYMwWk&t=1284s)からcriticの制約。[1309秒](https://www.youtube.com/watch?v=HFpVEoYMwWk&t=1309s)から重みのクリップとK倍の説明。[1441秒](https://www.youtube.com/watch?v=HFpVEoYMwWk&t=1441s)から損失と最大化・最小化のまとめ。[1504秒](https://www.youtube.com/watch?v=HFpVEoYMwWk&t=1504s)からcriticを複数回更新する例。[1845秒](https://www.youtube.com/watch?v=HFpVEoYMwWk&t=1845s)からcriticの最適化の解釈。[1916秒](https://www.youtube.com/watch?v=HFpVEoYMwWk&t=1916s)からモード崩壊と品質についての主張。[2154秒](https://www.youtube.com/watch?v=HFpVEoYMwWk&t=2154s)から分布の収束の指標。[2284秒](https://www.youtube.com/watch?v=HFpVEoYMwWk&t=2284s)からコンパクト空間と位相の補足。[2465秒](https://www.youtube.com/watch?v=HFpVEoYMwWk&t=2465s)から有界関数とLipschitz関数の違い。

動画は生成分布とデータ分布のW1を小さくする目的を、Lipschitzな関数の期待値差の上限へ書き換え、criticと生成器を交互に更新する方法を説明する。標本平均、重みクリップ、criticの更新回数、分布の収束の違いも扱う。冒頭の自動字幕は「第28回」だが、出典タイトルと再生リストでは第18回として登録されている。字幕の誤認を出典番号として採用しない。

独自整理: J=E_real f−E_fake f。勾配降下ならcriticのL_C=−J、生成器のL_G=−E_z f(Gθ(z))。fは確率ではなく実数のcriticで、Gを固定する更新とfの入力微分をGへ返す更新を分ける。GANの式からlogだけを外せば済むという実装にはしない。

1309〜1385秒のK倍の説明には条件を補う。全K-Lipschitz関数の上限ならK W1だが、クリップされた有限ネットワーク族が全てを表すとは限らない。学習率からKの大きさを推測する小話も検証済みの定数として使わない。重みの有限範囲、ネットワーク構造、活性化等の仮定と、実際の入力勾配の範囲を確認する。

1845秒以降の「学習バランスを取らなくてよい」「モード崩壊は起こらない」「ロスが減れば安心」は、有限訓練の普遍的保証にはしない。線形criticでは、P=(δ_−1+δ1)/2とQ=δ0の平均が同じなので期待値差は常に0だが、W1=1。criticの近似が小さいことと真の分布の一致は違う。知覚品質も基礎距離と制約に依存する。

収束の補足はコンパクトな基礎空間等の仮定を保持する。非有界空間ではP_n=(1−1/n)δ0+(1/n)δnがTVではδ0へ収束してもW1は1。TVとJSの収束の同値、弱収束とW1の関係、有限ネットワークの学習の収束を混同しない。TVの双対式にも定義による係数2の違いがあるため、ノルムの表記だけを実装の数値へ移さない。

一次資料の補足: [Wasserstein GAN](https://arxiv.org/abs/1701.07875)§2 Theorem 2、§3の双対と容量の仮定、Algorithm 1、§4.2の該当本文を確認した。重みクリップの問題と有限criticの近似を照合し、原論文の実験でモード崩壊が見られなかったことを一般的な不可能性の証明とはしない。原著全編の精読・実験再現は未実施。

独自の後続手法の補足として[Improved Training of Wasserstein GANs](https://arxiv.org/abs/1704.00028)の要旨、§3の該当段落とAlgorithm 1を確認した。WGANでも失敗が残ること、重みクリップに代える入力勾配の罰則の形を照合した。GPをこの動画で説明済みとはせず、有限標本の罰則を大域的なLipschitz性の証明にもしない。

独自検算は有限輸送の双対、制約付きcriticの反例、小さい生成器とcriticの損失と勾配、スコアの平行移動、非有界空間の収束の反例を対象とする。画像生成の訓練性能は未検証。

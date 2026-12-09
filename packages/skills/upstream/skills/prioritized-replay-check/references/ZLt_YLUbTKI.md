# Prioritized Experience Replayの抽出確率と補正

AIcia Solid Project [強化学習第33回](https://www.youtube.com/watch?v=ZLt_YLUbTKI)。2026-12-01、取得済み字幕0〜894秒・393行を全文精読。音声付き全編視聴・映像の全図照合は未実施。自動字幕の誤認識は逐語引用しない。

[36秒](https://www.youtube.com/watch?v=ZLt_YLUbTKI&t=36s)から原論文の紹介。[100秒](https://www.youtube.com/watch?v=ZLt_YLUbTKI&t=100s)からreplayを使わない更新。[128秒](https://www.youtube.com/watch?v=ZLt_YLUbTKI&t=128s)からデータの相関と再利用。[173秒](https://www.youtube.com/watch?v=ZLt_YLUbTKI&t=173s)からバッファからの抽出。[221秒](https://www.youtube.com/watch?v=ZLt_YLUbTKI&t=221s)から優先度の導入。[245秒](https://www.youtube.com/watch?v=ZLt_YLUbTKI&t=245s)からTD誤差による優先。[278秒](https://www.youtube.com/watch?v=ZLt_YLUbTKI&t=278s)から優先する理由。[328秒](https://www.youtube.com/watch?v=ZLt_YLUbTKI&t=328s)から驚きと疎な報酬。[402秒](https://www.youtube.com/watch?v=ZLt_YLUbTKI&t=402s)から非ゼロ報酬の遷移。[440秒](https://www.youtube.com/watch?v=ZLt_YLUbTKI&t=440s)から比例型と順位型の優先度。[485秒](https://www.youtube.com/watch?v=ZLt_YLUbTKI&t=485s)から優先度からの抽出確率。[557秒](https://www.youtube.com/watch?v=ZLt_YLUbTKI&t=557s)から不均一な標本化の偏り。[614秒](https://www.youtube.com/watch?v=ZLt_YLUbTKI&t=614s)から勾配の期待値とのずれ。[634秒](https://www.youtube.com/watch?v=ZLt_YLUbTKI&t=634s)から重要度重み。[652秒](https://www.youtube.com/watch?v=ZLt_YLUbTKI&t=652s)から重みを付けた更新。[707秒](https://www.youtube.com/watch?v=ZLt_YLUbTKI&t=707s)からβ=1の補正。[723秒](https://www.youtube.com/watch?v=ZLt_YLUbTKI&t=723s)からβを増やす考え方。[751秒](https://www.youtube.com/watch?v=ZLt_YLUbTKI&t=751s)からαとβの設定例。[780秒](https://www.youtube.com/watch?v=ZLt_YLUbTKI&t=780s)からまとめ。

[Schaulほかの原論文v4](https://arxiv.org/html/1511.05952v4)§3.2–3.4の式とAlgorithm 1を本文照合。優先度は比例型なら|δ|+ε、順位型なら1/rank、確率はp^αの正規化。抽出に使った確率とバッファ内の有効件数でw=(N P)^−βを作る。原論文は安定化のため重みの最大値で正規化する。新規遷移の高い初期優先度と、再生した遷移のTD誤差更新も区別する。

独自補足: 「優先だからランダムではない」と解釈せず、正の確率による抽出として扱う。replayで時間順の強い相関を緩和しても、全データが独立になる保証はない。大きな|δ|は有用性の代理であり、予測不能な報酬・観測の誤りや部分観測でも増える。バッファに未取得の成功例を作れるわけではない。新規に最大優先度を与えても、有限時間の確率的抽出と上書きの下で全件が必ず再生されるとはしない。

固定したバッファとモデルの各標本勾配g_iについて、復元抽出I〜P、P_i>0、β=1、未正規化ならE[w_I g_I]=(1/N)Σg_i。β<1はこの一様平均への完全補正ではない。全バッファから決まる最大重みmで割ると、期待値は一様平均の1/m倍であって数値として同じ不偏推定量ではない。batch最大値や重み総和で割る自己正規化は、標本に依存する分母を持つので、有限batchで同じ結論を使わない。

独自の三項例P=(0.1,0.2,0.7)、g=((1,0),(0,1),(−1,−1))では一様平均は(0,0)、補正なしは(−0.6,−0.5)。β=1の未正規化と固定した全バッファ最大での正規化は平均(0,0)だが、batch一件のbatch最大正規化は重みを常に1にし、平均(−0.6,−0.5)に戻る。この差を全組合せで検算した。PERの重みはバッファ内の標本化補正であり、行動方策と目標方策の比を補正する重要度重みとは別。

独自の実装上の整理: 優先度pと木に置く質量p^αを混同してαを二重に適用しない。有効件数Nと容量を分け、空スロットの確率は0、全ての有効項は正に保つ。抽出時点の確率を保存し、後の更新後確率で古い標本を補正しない。lossはmean(stop_gradient(w)*個別loss)とし、二乗する残差へwを掛けてw²にしない。priorityを更新するδは重みを掛ける前の値。標的やpriorityを微分する別損失にしない。

α・βの動画中の数値は設定例で、比例型と順位型や問題に関係なく固定する推奨値とはしない。小さい配列の標本化・重み・勾配を検算した。原論文コード・Atari・深層ネットワーク訓練、一般の収束は検証していない。

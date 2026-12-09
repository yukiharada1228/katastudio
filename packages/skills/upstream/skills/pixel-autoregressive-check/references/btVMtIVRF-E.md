# 画素の自己回帰分布と未来の情報の漏洩を点検する

AIcia Solid Project [生成モデルに潜入 第14回](https://www.youtube.com/watch?v=btVMtIVRF-E)。2026-12-01、字幕0〜1064秒・453行を全文精読。音声付き全編視聴・全図表の照合は未実施。自動字幕を逐語転載せず独自に整理した。

[185秒](https://www.youtube.com/watch?v=btVMtIVRF-E&t=185s)から負の対数尤度と評価の紹介。[243秒](https://www.youtube.com/watch?v=btVMtIVRF-E&t=243s)から画素を一つずつ生成する発想。[340秒](https://www.youtube.com/watch?v=btVMtIVRF-E&t=340s)から過去画素を条件とした次の確率。[418秒](https://www.youtube.com/watch?v=btVMtIVRF-E&t=418s)から自己回帰という言葉と系列予測の対応。[498秒](https://www.youtube.com/watch?v=btVMtIVRF-E&t=498s)からDiagonal BiLSTMの紹介。[572秒](https://www.youtube.com/watch?v=btVMtIVRF-E&t=572s)から行優先の画素の番号。[630秒](https://www.youtube.com/watch?v=btVMtIVRF-E&t=630s)から上と左の状態を使う。[721秒](https://www.youtube.com/watch?v=btVMtIVRF-E&t=721s)から左右を反転した方向の状態。[793秒](https://www.youtube.com/watch?v=btVMtIVRF-E&t=793s)から未来の情報が混ざる問題。[819秒](https://www.youtube.com/watch?v=btVMtIVRF-E&t=819s)から一つ上の状態を使う工夫。[886秒](https://www.youtube.com/watch?v=btVMtIVRF-E&t=886s)からRGBと256クラスの分類。[929秒](https://www.youtube.com/watch?v=btVMtIVRF-E&t=929s)から多峰の分布と連続予測との違い。

動画はPixelRNNを自己回帰型の画像生成として説明し、行優先で決めた過去画素を使い、次の画素の確率を予測する方法を紹介する。斜め方向の双方向LSTMを重ねる際に未来の情報を使わない工夫、各色の0〜255を分類する出力にも触れる。現在の製品の内部構造や当時の最高性能についての紹介は、こちらで確認した性能・最新の事実とはしない。

独自補足: 共同分布p(x)=∏p(x_i|x_<i)は連鎖則。RGBの同一画素内の順序も定義し、対象と未来を入力しない。通常の双方向RNNで全体を読むだけでは因果性を守れない。複数層・残差・色の混合や正規化を含めて、正解値からlogitsへ通る全経路を点検する。

185秒以降のNLLの直感的な説明は分散の定義とは区別する。NLLは正解に与える確率の負の対数で、誤った値に集中して分散が小さい予測でも悪くなる。bits/dimensionは自然対数の画像NLL/(D log2)。連続密度と離散値の確率の比較にはbinやdequantizationの条件が必要で、分類が連続予測に常に優越するとはしない。

最尤訓練は正解接頭辞を使えるが、生成では自身の生成接頭辞を使い逐次に標本を取る。訓練の損失をまとめて計算できることを、RNNや生成がすべて並列という意味にしない。argmaxや温度変更も元のモデル分布からの標本とは別になる。

一次資料の補足: [Pixel Recurrent Neural Networks](https://arxiv.org/abs/1601.06759)§2.1–2.2、§3.2、§3.4、評価単位の該当段落を確認し、RGBの条件、Diagonal BiLSTMの右出力を一行下げる処理、mask A/Bと離散尤度の区別を照合した。図の全再現や論文全編の精読、学習実験は未実施。

独自検算は小さい二値自己回帰分布の正規化と条件付き確率、誤った自己参照の反例、因果的な複数層の不変性と損失の勾配を対象とする。PixelRNN実装の再現や画像生成の性能評価とはしない。

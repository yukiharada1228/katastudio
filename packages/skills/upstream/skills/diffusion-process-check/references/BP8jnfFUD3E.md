# 拡散の前向きノイズと逆生成の分布を揃える

AIcia Solid Project [生成モデルに潜入 第12回](https://www.youtube.com/watch?v=BP8jnfFUD3E)。2026-12-01、字幕0〜2306秒・958行を全文精読。音声付き全編視聴・全映像や図表の照合は未実施。自動字幕を逐語転載せず独自に整理した。

[121秒](https://www.youtube.com/watch?v=BP8jnfFUD3E&t=121s)から2015年原論文の紹介。[419秒](https://www.youtube.com/watch?v=BP8jnfFUD3E&t=419s)からノイズを加えた画像と復元の例。[532秒](https://www.youtube.com/watch?v=BP8jnfFUD3E&t=532s)から二乗誤差による学習という直感。[640秒](https://www.youtube.com/watch?v=BP8jnfFUD3E&t=640s)から拡散の物理的な比喩。[808秒](https://www.youtube.com/watch?v=BP8jnfFUD3E&t=808s)から分布が扱いやすい状態からの逆生成。[867秒](https://www.youtube.com/watch?v=BP8jnfFUD3E&t=867s)から状態x0からxTまでの特徴。[1005秒](https://www.youtube.com/watch?v=BP8jnfFUD3E&t=1005s)から標本番号と時刻の整理。[1041秒](https://www.youtube.com/watch?v=BP8jnfFUD3E&t=1041s)からGaussianノイズを用いた前向き過程。[1118秒](https://www.youtube.com/watch?v=BP8jnfFUD3E&t=1118s)から縮小係数とノイズ。[1179秒](https://www.youtube.com/watch?v=BP8jnfFUD3E&t=1179s)からノイズを繰り返し加える。[1244秒](https://www.youtube.com/watch?v=BP8jnfFUD3E&t=1244s)から逆方向を予測するモデルの概略。[1308秒](https://www.youtube.com/watch?v=BP8jnfFUD3E&t=1308s)から新しいノイズからの生成。[1383秒](https://www.youtube.com/watch?v=BP8jnfFUD3E&t=1383s)から実際の学習は次回へ分ける説明。[1464秒](https://www.youtube.com/watch?v=BP8jnfFUD3E&t=1464s)から当初の設計思想。[1591秒](https://www.youtube.com/watch?v=BP8jnfFUD3E&t=1591s)から小さい逆ステップへ分ける利点。[1692秒](https://www.youtube.com/watch?v=BP8jnfFUD3E&t=1692s)から物理と数学を使う発想。[1746秒](https://www.youtube.com/watch?v=BP8jnfFUD3E&t=1746s)から生成の費用とステップ削減。[1793秒](https://www.youtube.com/watch?v=BP8jnfFUD3E&t=1793s)から予測対象や軌道の変更の紹介。[1943秒](https://www.youtube.com/watch?v=BP8jnfFUD3E&t=1943s)から学習目的と理論的な背景。[2061秒](https://www.youtube.com/watch?v=BP8jnfFUD3E&t=2061s)から実践と理論学習への案内。

動画はデータを少しずつノイズへ変える前向き過程と、学習した逆向き過程から新しいデータを生成する発想を説明する。小さい段階へ分けることで扱いやすい局所変化を多数組み合わせること、生成の反復費用、予測対象やステップの変更にも触れる。学習目的の細かな導出は次回へ分けられている。サービスの登場年・普及時期や現在の主流についての紹介全般はSkillの技術的根拠に使わず、生成例・復元例もこちらでの性能再現とはしない。

独自整理として0<β_t<1の固定スケジュール、α_t=1−β_t、ᾱ_t=∏αを定義する。xt=√α_t x_(t−1)+√β_t ε_t、独立ε_t∼N(0,I)なら、逐次代入によりq(xt|x0)=N(√ᾱ_t x0,(1−ᾱ_t)I)。βは分散で、標準偏差は√β。単なる縮小だけなら逆算できるので、それだけで情報が失われるとは説明しない。ノイズを観測できないことを含めて元の状態への不確かさが生じる。

直接生成した各時刻の周辺標本と、一つの連続した軌跡の時間相関は別。逐次ノイズの線形結合から集約εを作れば同じ軌跡の各時刻とも式を合わせられるが、全時刻に新しい独立εを使って生成した配列を同じ軌跡とは扱わない。時刻t=0のᾱ=1と、配列の先頭の対応も独自に点検する。

終端の独自補足: x0∼N(3,4)、ᾱ_T=1/2ならq(xT)=N(3/√2,2.5)で、N(0,1)と一致しない。x0が±1を等確率で取る場合は、終端が平均0・分散1でもGaussianとは限らず、四次モーメントは3−2ᾱ_T²で標準正規の3と違う。有限Tで既知の事前に近いという設計と、厳密に同じという主張を区別する。

真の逆q(x_(t−1)|xt)は学習対象のデータ分布に依存する条件付き分布で、元の画像やノイズの一意な逆関数ではない。x0∈{−1,+1}、β1=1/2なら、x1=0での元の符号は同確率。条件付き平均0を返すことは元データからの標本を返すこととも別になる。前向きがGaussianだからと、任意の有限ステップで逆も単一Gaussianと断定しない。

予測対象・時刻表現・分散・逆更新の式を一組にする。ステップを減らす、元データを直接予測する等の変更は、同じ二乗誤差の形式というだけでは整合性や尤度の保証を保たない。物理やSDEの背景が任意の変更を自動的に守るという説明は直感にとどめる。反復の回数と学習パラメータの独立した層数も別。

一次資料の補足: [Sohl-Dicksteinら原論文](https://arxiv.org/pdf/1503.03585)§2.1–2.2とTable App.1の該当記述を本文で確認し、前向き・逆向きの軌跡、Gaussianとbinomialの区別、小さいステップにおける逆の形式の説明を照合した。固定スケジュールの閉形式と反例は独自の整理で、原論文全編の精読・原著実装の実行はしていない。

独自に小さいGaussian過程の累積係数、逐次と直接の分布、終端のモーメント、既知のGaussianデータに対する厳密な逆過程と開始事前のずれを検算した。画像拡散モデルの訓練、生成性能、ステップ短縮の性能再現は未実施。

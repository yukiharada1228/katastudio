# 変分推論のFlow事後分布を点検する

AIcia Solid Project [生成モデルに潜入 第16回](https://www.youtube.com/watch?v=-qmjI9wnvyQ)。2026-12-01、字幕0〜1307秒・545行を全文精読。音声付き全編視聴・全図表の照合は未実施。自動字幕を逐語転載せず独自に整理した。

[115秒](https://www.youtube.com/watch?v=-qmjI9wnvyQ&t=115s)からVAEと二つの分布。[213秒](https://www.youtube.com/watch?v=-qmjI9wnvyQ&t=213s)から近似事後の表現力の問題。[241秒](https://www.youtube.com/watch?v=-qmjI9wnvyQ&t=241s)から変分下限と対数尤度、KLの関係。[401秒](https://www.youtube.com/watch?v=-qmjI9wnvyQ&t=401s)から単純な分布族の制約。[522秒](https://www.youtube.com/watch?v=-qmjI9wnvyQ&t=522s)から近似事後を豊かにする提案。[589秒](https://www.youtube.com/watch?v=-qmjI9wnvyQ&t=589s)から可逆な変数変換の復習。[815秒](https://www.youtube.com/watch?v=-qmjI9wnvyQ&t=815s)から変換を繰り返して密度を計算する。[963秒](https://www.youtube.com/watch?v=-qmjI9wnvyQ&t=963s)から条件付き分布のFlowによる構成。[994秒](https://www.youtube.com/watch?v=-qmjI9wnvyQ&t=994s)からxから基底と変換のパラメータを出す。[1130秒](https://www.youtube.com/watch?v=-qmjI9wnvyQ&t=1130s)からplanar flowの形。[1208秒](https://www.youtube.com/watch?v=-qmjI9wnvyQ&t=1208s)から可逆性の条件は別途確認する案内。

動画は近似事後q(z|x)が単純なGaussianに限られると真の事後とのKLが残り得る問題を取り上げ、xから基底Gaussianと可逆変換のパラメータを出し、変換を重ねて近似分布を豊かにする方法を紹介する。最後にplanar flowを示すが、可逆性の詳しい条件は原論文等の確認へ委ねている。

独自整理: 固定xでz_k=f_k(z_(k−1))ならlog qK=log q0−Σ log|det J_k|。ELBOの最大化ではこの和が正符号になる。φの勾配は基底の再パラメータ化と各変換を通し、log qの密度評価のJacobianでは条件xを固定する。非線形変換後に元の対角Gaussian用の解析的KLをそのまま使わない。

動画の「尤度を上げながらKLを減らす」という説明は目的の構造であり、同時学習中に両方が毎回改善する保証ではない。恒等変換を含む拡張族の最良値と、有限な学習で到達する値も分ける。潜在変数が必ず低次元・意味的な情報になるという一般化もしない。

独自補足: f(z)=z+u tanh(wᵀz+b)ではdet J=1+(wᵀu)sech²(wᵀz+b)。滑らかな逆と非零detの十分条件にwᵀu>−1を使い、境界の零det、w=0、制約の数値精度に注意する。u=−2,w=1,b=0では非単調なので、任意パラメータのまま可逆とは言えない。基底からの標本上で密度を求められることと、任意点で安く逆を求められることも別である。

一次資料の補足: [Variational Inference with Normalizing Flows](https://arxiv.org/abs/1505.05770)の変数変換、§4.1–4.2、Appendix A.1の該当本文を確認し、planar determinant、負のELBOの符号、可逆性の制約と再パラメータ化を照合した。境界≥−1での一意性と、ここで使う>−1での非零detを区別する。論文全編の精読・学習再現は未実施。

独自検算はplanar flowの非零Jacobianと数値逆、条件付き密度の正規化、固定乱数でのELBO勾配と非可逆の反例を対象とする。VAEの画像学習や推論性能は未検証。

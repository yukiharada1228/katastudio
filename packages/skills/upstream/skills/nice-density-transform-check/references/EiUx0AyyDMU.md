# NICEの加算カップリング・密度変換とスケーリング

AIcia Solid Project [生成モデルに潜入 第11回](https://www.youtube.com/watch?v=EiUx0AyyDMU)。2026-12-01、字幕0〜1946秒・797行を全文精読。音声付き全編視聴・全映像や図表の照合は未実施。自動字幕を逐語転載せず独自に整理した。

[43秒](https://www.youtube.com/watch?v=EiUx0AyyDMU&t=43s)から原論文と略称。[224秒](https://www.youtube.com/watch?v=EiUx0AyyDMU&t=224s)から尤度を直接扱い同次元で変換する特徴。[294秒](https://www.youtube.com/watch?v=EiUx0AyyDMU&t=294s)からデータから潜在へ向かう枠組み。[370秒](https://www.youtube.com/watch?v=EiUx0AyyDMU&t=370s)から逆変換での生成。[430秒](https://www.youtube.com/watch?v=EiUx0AyyDMU&t=430s)から変換後の分布と最尤学習。[461秒](https://www.youtube.com/watch?v=EiUx0AyyDMU&t=461s)から密度の変数変換。[568秒](https://www.youtube.com/watch?v=EiUx0AyyDMU&t=568s)から積分と体積要素による直感。[674秒](https://www.youtube.com/watch?v=EiUx0AyyDMU&t=674s)からlog尤度の最大化。[808秒](https://www.youtube.com/watch?v=EiUx0AyyDMU&t=808s)から基底分布の選択。[878秒](https://www.youtube.com/watch?v=EiUx0AyyDMU&t=878s)からJacobianの計算・表現力・逆変換の条件。[999秒](https://www.youtube.com/watch?v=EiUx0AyyDMU&t=999s)から加算カップリング。[1094秒](https://www.youtube.com/watch?v=EiUx0AyyDMU&t=1094s)からブロック三角Jacobian。[1185秒](https://www.youtube.com/watch?v=EiUx0AyyDMU&t=1185s)から行列式1。[1249秒](https://www.youtube.com/watch?v=EiUx0AyyDMU&t=1249s)から逆変換の計算。[1315秒](https://www.youtube.com/watch?v=EiUx0AyyDMU&t=1315s)から不変側を交換した合成。[1400秒](https://www.youtube.com/watch?v=EiUx0AyyDMU&t=1400s)から合成の逆関数と行列式。[1454秒](https://www.youtube.com/watch?v=EiUx0AyyDMU&t=1454s)から四層の具体的な構成。[1592秒](https://www.youtube.com/watch?v=EiUx0AyyDMU&t=1592s)から指数パラメータによる最後のスケーリング。[1656秒](https://www.youtube.com/watch?v=EiUx0AyyDMU&t=1656s)から体積と実効的次元の説明。[1743秒](https://www.youtube.com/watch?v=EiUx0AyyDMU&t=1743s)からmのネットワークの補足。

動画は同次元のデータxをh=f(x)へ写して基底分布を指定し、逆変換から生成するNICEを説明する。密度の変数変換でlog尤度を直接計算し、加算カップリングでJacobianの行列式と逆を容易にする。不変側を交互に変えた四層の合成と、最後のexp(s)のスケールも紹介する。歴史的なデータセットや生成画像の評価は動画の紹介で、こちらでの画像NICE訓練や性能再現ではない。

独自補足としてf:x→hの一対一性・領域・微分可能性等を明記し、log p_X(x)=log p_H(f(x))+log|det J_f(x)|を使う。同じ次元というだけでは逆関数は存在しない。密度と確率質量の違いも保ち、体積要素の直感を万能の形式的証明として使わない。

加算層y1=x1、y2=x2+m(x1)の逆はx1=y1、x2=y2−m(y1)。ブロックJacobianは単位行列を対角に持ちdet=1。mが可逆でなくても全体は可逆で、mを条件づける側・出力の形・関数の一貫性が重要。単純に非可逆なネットワークを全体へ置いてよいという意味ではない。不変側を交換して合成する際も、逆関数は逆順で適用する。置換のdetの符号と絶対値を分ける。

最後にh=exp(s)⊙uとするならlogdetはΣsで、加算層が0だからとこの寄与を捨てない。標準Gaussian基底ではlog尤度のs微分は1−h²となる。最終スケールは入力によらない定数で、各点に異なる局所体積を自由に与えるものではない。sを大きくしても有限なら次元は変わらず、逆カップリングの増幅を含めて生成への影響を評価する。

数値条件の独自反例: 一次元ずつの加算層y1=x1、y2=x2+kx1の行列式はkにかかわらず1だが、kが大きければ悪条件になり得る。また逆生成の後段がx2=u2−ku1なら、先にu1=exp(−s1)h1と縮小しても∂x2/∂h1=−k exp(−s1)なので、s1の大きさだけで画像への影響が小さいと断定できない。

尤度の独自補足: 離散binを連続密度で評価するにはノイズ・スケール・境界の扱いを定義する。例えばx=(y+u)/256、u∼Uniform([0,1]^D)の一binについて、E_u log p_X((y+u)/256)−D log256は、そのbinの積分質量のlog以下となる（有限性等の条件の下でJensenによる）。これは一回のノイズによる値が常に下限という意味ではない。前処理のJacobianを無視したまま別の尺度の尤度を比較しない。

一次資料の補足: [Dinh・Krueger・BengioのNICE原論文](https://arxiv.org/pdf/1410.8516)§3.2–3.4・§5.1の該当記述を本文で確認した。加算カップリング・合成・対角スケーリング、基底のlog密度、dequantizationと前処理の有無を照合した。原論文全編の精読・原著コードの実行はしていない。

独自に小さい可逆変換の往復、数値Jacobianとlogdet、密度の正規化、スケールの勾配、逆変換の数値条件を検算した。画像NICEの学習、生成性能、ノイズを含む実データの密度推定の再現は未実施。

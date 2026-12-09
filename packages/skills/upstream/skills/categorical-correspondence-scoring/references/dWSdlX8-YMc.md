# 数量化III類の正規化と特異値分解

AIcia Solid Project [動画](https://www.youtube.com/watch?v=dWSdlX8-YMc)。2026-11-30、取得済み字幕0〜1514秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[140秒](https://www.youtube.com/watch?v=dWSdlX8-YMc&t=140s)から正規化された二つの得点の結び付き、[221秒](https://www.youtube.com/watch?v=dWSdlX8-YMc&t=221s)から長方形行列で別の次元へ写して内積を取る解釈、[343秒](https://www.youtube.com/watch?v=dWSdlX8-YMc&t=343s)から周辺和の平方根による変数変換、[407秒](https://www.youtube.com/watch?v=dWSdlX8-YMc&t=407s)から正規化行列を定義する。

[474秒](https://www.youtube.com/watch?v=dWSdlX8-YMc&t=474s)から内積を最大化する向きとノルム、[620秒](https://www.youtube.com/watch?v=dWSdlX8-YMc&t=620s)からSVDの定義、[649秒](https://www.youtube.com/watch?v=dWSdlX8-YMc&t=649s)から左右の特異ベクトル、[831秒](https://www.youtube.com/watch?v=dWSdlX8-YMc&t=831s)から線形写像の表現を扱う。[1082秒](https://www.youtube.com/watch?v=dWSdlX8-YMc&t=1082s)から右特異ベクトルが特異値倍の左特異ベクトルへ写ること、[1323秒](https://www.youtube.com/watch?v=dWSdlX8-YMc&t=1323s)付近から零空間の方向も説明する。

独自補足: 左右の記号U/Vは文献で異なるためSkillはC=U diag(s)Vᵀに統一。[NumPy公式SVD](https://numpy.org/doc/stable/reference/generated/numpy.linalg.svd.html)のVh、降順の特異値、reduced SVDの形状を照合した。正方形の行列にもSVDは使える。正規化した双線形形式の最大化をSVDで扱えても、平均0の条件を省くと自明な定数解を選ぶ点を残した。

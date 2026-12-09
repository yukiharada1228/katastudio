# 対称行列の両側の成分抽出と双線形形式

AIcia Solid Project [動画](https://www.youtube.com/watch?v=F1UcwlLfcfk)。2026-11-30、取得済み字幕0〜1282秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[67秒](https://www.youtube.com/watch?v=F1UcwlLfcfk&t=67s)から実対称Sと直交U、[125秒](https://www.youtube.com/watch?v=F1UcwlLfcfk&t=125s)からaᵀSbを固有成分ごとに計算する問題、[262秒](https://www.youtube.com/watch?v=F1UcwlLfcfk&t=262s)からU⁻¹aとU⁻¹b、[299秒](https://www.youtube.com/watch?v=F1UcwlLfcfk&t=299s)からΛを挟む重み付き積和、[360秒](https://www.youtube.com/watch?v=F1UcwlLfcfk&t=360s)から積の転置と直交性による整理を扱う。

[521秒](https://www.youtube.com/watch?v=F1UcwlLfcfk&t=521s)から成分を内積で抽出する説明、[606秒](https://www.youtube.com/watch?v=F1UcwlLfcfk&t=606s)からUᵀa・Uᵀb、[774秒](https://www.youtube.com/watch?v=F1UcwlLfcfk&t=774s)からまとめ、[946秒](https://www.youtube.com/watch?v=F1UcwlLfcfk&t=946s)からΣλ_iα_iβ_iの計算、[1036秒](https://www.youtube.com/watch?v=F1UcwlLfcfk&t=1036s)から異なる固有方向の交差項が消える意味、[1092秒](https://www.youtube.com/watch?v=F1UcwlLfcfk&t=1092s)から数式の構成要素を総括する。末尾は応用編への案内。

独自補足・修正: 「関係性の強さ」という説明を、一般には符号付きの双線形形式とした。対称性だけで正定値性や内積・距離の条件は保証されない。Uᵀ=U⁻¹と成分抽出、一般基底での合同変換PᵀSPと相似変換P⁻¹SPの違いを補足。[NumPy eigh](https://numpy.org/doc/stable/reference/generated/numpy.linalg.eigh.html)で片側三角の参照・固有値の順序・列の対応を照合。正・負・不定・零・重根の5種類で双線形形式と二次形式の分解を独自検算した。著者コード・実データの関係性の妥当性は未検証。

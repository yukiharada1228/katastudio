# 数量化II類の同定と一般化固有値

AIcia Solid Project [動画](https://www.youtube.com/watch?v=XjirFbccIkQ)。2026-11-30、取得済み字幕0〜1097秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[39秒](https://www.youtube.com/watch?v=XjirFbccIkQ&t=39s)から分母0の問題、[76秒](https://www.youtube.com/watch?v=XjirFbccIkQ&t=76s)から項目別の定数シフト、[197秒](https://www.youtube.com/watch?v=XjirFbccIkQ&t=197s)から基準カテゴリを0に固定する削減、[370秒](https://www.youtube.com/watch?v=XjirFbccIkQ&t=370s)から標本数・rankの留保を扱う。基準列を除いても観測の偏りや列の従属が残れば正定値にはならない。

[431秒](https://www.youtube.com/watch?v=XjirFbccIkQ&t=431s)から分母1への正規化、[552秒](https://www.youtube.com/watch?v=XjirFbccIkQ&t=552s)からLagrange乗数法、[638秒](https://www.youtube.com/watch?v=XjirFbccIkQ&t=638s)から対称性、[686秒](https://www.youtube.com/watch?v=XjirFbccIkQ&t=686s)から固有値問題への変形、[788秒](https://www.youtube.com/watch?v=XjirFbccIkQ&t=788s)から固有値と分散比の一致、[981秒](https://www.youtube.com/watch?v=XjirFbccIkQ&t=981s)から実装のまとめ。

独自補足・修正: [SciPyの一般化対称固有値solver](https://docs.scipy.org/doc/scipy/reference/generated/scipy.linalg.eigh.html)はB正定値でAv=λBvを直接解く。動画の759〜811秒付近のWの逆行列を経由する説明は採用しない。Wは群数でrankが制限され、逆行列が存在するとは限らない。Wa=λVaから左にaᵀを掛ければ、aᵀVa=1のときaᵀWa=λと示せる。後続軸のV直交条件、最大K−1本、退化と残差検査は独自補足。著者コードは未実行。

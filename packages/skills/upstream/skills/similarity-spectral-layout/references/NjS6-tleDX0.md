# 数量化IV類の二次形式と固有値による配置

AIcia Solid Project [動画](https://www.youtube.com/watch?v=NjS6-tleDX0)。2026-11-30、取得済み字幕0〜1149秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[45秒](https://www.youtube.com/watch?v=NjS6-tleDX0&t=45s)から類似度を用いる得点化、[170秒](https://www.youtube.com/watch?v=NjS6-tleDX0&t=170s)から相関・負の距離・指数変換の例、[259秒](https://www.youtube.com/watch?v=NjS6-tleDX0&t=259s)から対象ごとの得点、[324秒](https://www.youtube.com/watch?v=NjS6-tleDX0&t=324s)から類似度で重み付けした座標差の二乗の負の和を最大化する。

[439秒](https://www.youtube.com/watch?v=NjS6-tleDX0&t=439s)から単位長の条件、[528秒](https://www.youtube.com/watch?v=NjS6-tleDX0&t=528s)から二次形式の係数展開、[720秒](https://www.youtube.com/watch?v=NjS6-tleDX0&t=720s)からGの構成と対称性、[843秒](https://www.youtube.com/watch?v=NjS6-tleDX0&t=843s)から大きい固有値の軸を選ぶ。[956秒](https://www.youtube.com/watch?v=NjS6-tleDX0&t=956s)から定数の零固有値方向の除外、[1028秒](https://www.youtube.com/watch?v=NjS6-tleDX0&t=1028s)から非負類似度の注意を説明する。

独自補足: 非対称表の反対称成分が消えること、非負重みと符号付き重みの違い、定数に直交する部分空間での固有分解を補った。非負重みでも非連結なら零固有値が重複し、他の全固有値が負とは限らない。類似度が小さいだけで全組が必ず遠くなるとは保証しない。graph Laplacianとの符号・2倍の関係は本Skillの二重和の規約で導出。実データの配置・原著者コードの検証は未実施。

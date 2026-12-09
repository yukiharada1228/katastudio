# 直交対角化による二次形式の最大化

AIcia Solid Project [動画](https://www.youtube.com/watch?v=aXx9LScCHzY)。2026-11-30、取得済み字幕0〜1632秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[157秒](https://www.youtube.com/watch?v=aXx9LScCHzY&t=157s)から対角な二次形式を単位球面上で最大化する例、[293秒](https://www.youtube.com/watch?v=aXx9LScCHzY&t=293s)から一般の対称Wへ拡張する。[345秒](https://www.youtube.com/watch?v=aXx9LScCHzY&t=345s)から対称性、[461秒](https://www.youtube.com/watch?v=aXx9LScCHzY&t=461s)から直交行列、[550秒](https://www.youtube.com/watch?v=aXx9LScCHzY&t=550s)から列ベクトルの正規直交性を説明する。

[682秒](https://www.youtube.com/watch?v=aXx9LScCHzY&t=682s)からW=UΛU⁻¹、[761秒](https://www.youtube.com/watch?v=aXx9LScCHzY&t=761s)からWu_i=λ_i u_iへの対応、[1093秒](https://www.youtube.com/watch?v=aXx9LScCHzY&t=1093s)からa=Uαという基底の変更でaᵀWa=Σλ_iα_i²へ変える。[1277秒](https://www.youtube.com/watch?v=aXx9LScCHzY&t=1277s)から単位長の制約をΣα_i²=1へ変え、[1334秒](https://www.youtube.com/watch?v=aXx9LScCHzY&t=1334s)から最大固有値の方向の選択を説明する。

独自補足: 対称性だけで固有値が非負になるわけではない。共分散由来の二次形式には半正定値性もある。最大固有値が重複すると最大化する単位ベクトルはその固有空間の任意の方向で、±1本だけに限られない。直交変換は反射を含み得る。正規直交な基底の変換と各座標の縮尺変更は別の操作。[NumPy公式eigh](https://numpy.org/doc/stable/reference/generated/numpy.linalg.eigh.html)で実対称入力、列が固有ベクトル、固有値は昇順という仕様を確認した。著者コード・実データの分析は未実施。

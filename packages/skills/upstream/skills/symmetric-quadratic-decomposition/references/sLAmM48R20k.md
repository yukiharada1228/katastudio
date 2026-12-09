# 球面の極値と直交補空間による対称行列の対角化

AIcia Solid Project [動画](https://www.youtube.com/watch?v=sLAmM48R20k)。2026-11-30、取得済み字幕0〜2238秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[91秒](https://www.youtube.com/watch?v=sLAmM48R20k&t=91s)からq(x)=xᵀSx、[142秒](https://www.youtube.com/watch?v=sLAmM48R20k&t=142s)から交差項の2倍と対称行列の対応、[314秒](https://www.youtube.com/watch?v=sLAmM48R20k&t=314s)から単位球面上の最大化、[349秒](https://www.youtube.com/watch?v=sLAmM48R20k&t=349s)からコンパクト性による最大値の存在、[380秒](https://www.youtube.com/watch?v=sLAmM48R20k&t=380s)から直交する方向への微分を扱う。[519秒](https://www.youtube.com/watch?v=sLAmM48R20k&t=519s)からq(x+y)の展開、[740秒](https://www.youtube.com/watch?v=sLAmM48R20k&t=740s)から交差項の消去、[931秒](https://www.youtube.com/watch?v=sLAmM48R20k&t=931s)からSuがuと平行になる議論を説明する。

[1244秒](https://www.youtube.com/watch?v=sLAmM48R20k&t=1244s)から一つの固有方向の二乗項と残りへの分解、[1478秒](https://www.youtube.com/watch?v=sLAmM48R20k&t=1478s)から既出方向との直交制約を加えて最大化、[1585秒](https://www.youtube.com/watch?v=sLAmM48R20k&t=1585s)から次の固有方向、[1858秒](https://www.youtube.com/watch?v=sLAmM48R20k&t=1858s)からn本の正規直交固有ベクトル、[1947秒](https://www.youtube.com/watch?v=sLAmM48R20k&t=1947s)からq(x)をΣλ_i(u_iᵀx)²へ分解、[2088秒](https://www.youtube.com/watch?v=sLAmM48R20k&t=2088s)から幾何と解析を結ぶまとめを扱う。末尾は特異値分解の案内。

独自補足・修正: 一般の二次関数ではなく同次の二次形式の対応とし、非対称行列では対称部分しかqへ現れないことを補った。u+twは球面上にないので、制約内の曲線γ(t)=(u+tw)/||u+tw||の微分で接線方向の議論を厳密化。[MIT Orloffの対称行列教材§3](https://ocw.mit.edu/courses/es-1803-differential-equations-spring-2024/mites_1803_s24_symmetric_matrices.pdf)と照合し、対称性が直交補空間の不変性を与えること、制限空間で帰納することを明示した。負定値や重複固有値も含む5例で再構成・Rayleigh商・交差項・球面曲線の微分を独自検算。数値検算を全次元の定理の証明とはしない。著者コード・実データの検証は未実施。

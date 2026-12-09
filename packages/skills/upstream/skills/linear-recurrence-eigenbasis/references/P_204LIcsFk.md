# 固有基底の座標と対角化の向き

AIcia Solid Project [動画](https://www.youtube.com/watch?v=P_204LIcsFk)。2026-11-30、取得済み字幕0〜1882秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[202秒](https://www.youtube.com/watch?v=P_204LIcsFk&t=202s)から等比数列と初期値基底の関係、[240秒](https://www.youtube.com/watch?v=P_204LIcsFk&t=240s)から逆行列で基底数列の一般項を求める。[399秒](https://www.youtube.com/watch?v=P_204LIcsFk&t=399s)から行列と列ベクトルの線形結合、[565秒](https://www.youtube.com/watch?v=P_204LIcsFk&t=565s)から逆行列を座標成分の逆算として捉える。[701秒](https://www.youtube.com/watch?v=P_204LIcsFk&t=701s)から二つの基底、[761秒](https://www.youtube.com/watch?v=P_204LIcsFk&t=761s)から固有基底の成分を初期値の成分へ移す式、[950秒](https://www.youtube.com/watch?v=P_204LIcsFk&t=950s)から逆方向の座標変換、[1157秒](https://www.youtube.com/watch?v=P_204LIcsFk&t=1157s)から変換方向を暗記だけに頼らない説明を扱う。

[1268秒](https://www.youtube.com/watch?v=P_204LIcsFk&t=1268s)から対角化、[1383秒](https://www.youtube.com/watch?v=P_204LIcsFk&t=1383s)から固有成分へ移す・固有値倍する・戻すという三段階、[1608秒](https://www.youtube.com/watch?v=P_204LIcsFk&t=1608s)から同じ作用素の複数の表現をまとめる。[1782秒](https://www.youtube.com/watch?v=P_204LIcsFk&t=1782s)から今回は相異なる根の場合であり、重根では別の扱いが必要と補足する。末尾は次回の時系列モデルへの案内。

独自補足・修正: [MIT 18.06の対角化教材p.1〜2](https://ocw.mit.edu/courses/18-06sc-linear-algebra-fall-2011/d05795355f5cbe35356a4a1b39658336_MIT18_06SCF11_Ses2.9sum.pdf)と照合してAP=PΛと座標変換の向きを確認。一般の行列は重根でも対角化可能な場合があり、動画のcompanion行列の設定と区別した。明示的逆行列の代わりに連立方程式を解く実装、近い根での条件数、重根・共役根・零根の例を独自補足。5種類の初期値と20項について反復・行列累乗・固有基底の計算を比較し、重根の(n+1)2^n、共役根による周期列、零根の初期値を検算した。著者コード・データ分析・一般の数値安定性の検証は未実施。

# 数量化III類の特異値と往復変換

AIcia Solid Project [動画](https://www.youtube.com/watch?v=pAOV6RWt-xM)。2026-11-30、取得済み字幕0〜1616秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[42秒](https://www.youtube.com/watch?v=pAOV6RWt-xM&t=42s)から制約と正規化の復習、[118秒](https://www.youtube.com/watch?v=pAOV6RWt-xM&t=118s)から内積と最大ノルム、[188秒](https://www.youtube.com/watch?v=pAOV6RWt-xM&t=188s)から最大特異値を選ぶ手順、[257秒](https://www.youtube.com/watch?v=pAOV6RWt-xM&t=257s)から平均0を満たさない定数軸の除外を説明する。

[580秒](https://www.youtube.com/watch?v=pAOV6RWt-xM&t=580s)から固有値解法との関係、[738秒](https://www.youtube.com/watch?v=pAOV6RWt-xM&t=738s)からMᵀMと右特異ベクトル、[880秒](https://www.youtube.com/watch?v=pAOV6RWt-xM&t=880s)から固有値=特異値の二乗を示す。[1042秒](https://www.youtube.com/watch?v=pAOV6RWt-xM&t=1042s)から転置した内積で逆向きの変換を見る解釈、[1117秒](https://www.youtube.com/watch?v=pAOV6RWt-xM&t=1117s)から左右の交換、[1394秒](https://www.youtube.com/watch?v=pAOV6RWt-xM&t=1394s)付近から往復で倍率が二乗になる説明をする。

独自補足・修正: 転置は逆行列ではなく、往復で元のベクトルを復元する保証はない。長方形の特異値行列は転置で形状も変わるので、元と同じ行列として扱わない。全体定数軸の除去をP−rcᵀの中心化で表現した。非連結の表では定数軸以外にも特異値1が残り得る。重複特異値や零空間の基底は一意ではなく、対応する左右を揃える。これらは独自補足で、実データの推奨品質の検証は未実施。

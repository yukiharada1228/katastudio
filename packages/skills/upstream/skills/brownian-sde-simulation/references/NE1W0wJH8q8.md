# ランダムウォークからブラウン運動への拡散尺度

AIcia Solid Project [動画](https://www.youtube.com/watch?v=NE1W0wJH8q8)。2026-11-30、取得済み字幕0〜2210秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[454秒](https://www.youtube.com/watch?v=NE1W0wJH8q8&t=454s)から独立な対称歩行、[666秒](https://www.youtube.com/watch?v=NE1W0wJH8q8&t=666s)から増分と平均・分散、[905秒](https://www.youtube.com/watch?v=NE1W0wJH8q8&t=905s)から時間刻みを細かくする話、[1078秒](https://www.youtube.com/watch?v=NE1W0wJH8q8&t=1078s)から歩幅を√Δtに比例させる計算を説明する。[1121秒](https://www.youtube.com/watch?v=NE1W0wJH8q8&t=1121s)付近で定義を厳密化していないと明示する。

[1458秒](https://www.youtube.com/watch?v=NE1W0wJH8q8&t=1458s)から固定時刻の分布、[1658秒](https://www.youtube.com/watch?v=NE1W0wJH8q8&t=1658s)から増分と独立性、[1777秒](https://www.youtube.com/watch?v=NE1W0wJH8q8&t=1777s)から形式的な速度、[1911秒](https://www.youtube.com/watch?v=NE1W0wJH8q8&t=1911s)から二乗増分の和の非零な極限、[2024秒](https://www.youtube.com/watch?v=NE1W0wJH8q8&t=2024s)からまとめを扱う。

独自補足・修正: 標準Bと拡散率付きW=σ_B Bを区別。有限のブラウン増分は正規で、±σ_B√Δtは二点歩行の近似。単時刻の中心極限定理だけで連続過程の収束すべてを証明したとしない。「速度が無限」は通常の導関数の存在を意味せず、ほとんど確実な微分不可能性として記述した。(dB)²=dtは有限刻みの恒等式ではなく二次変分の規則。[Highamの数値SDE論文§2](https://epubs.siam.org/doi/full/10.1137/S0036144500378302)で連続性・独立な正規増分と√hのシミュレーションを照合。歴史的な発見や受賞の逸話は採用せず、原著コードは未実行。

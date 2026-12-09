# 標準基底の像と行列の成分の意味

AIcia Solid Project [動画](https://www.youtube.com/watch?v=wVipLySksnE)。2026-11-30、取得済み字幕0〜685秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[96秒](https://www.youtube.com/watch?v=wVipLySksnE&t=96s)から行列の各数値の意味への問い、[143秒](https://www.youtube.com/watch?v=wVipLySksnE&t=143s)から列ベクトル、[184秒](https://www.youtube.com/watch?v=wVipLySksnE&t=184s)から標準単位ベクトル、[213秒](https://www.youtube.com/watch?v=wVipLySksnE&t=213s)からAe_j=a_jを説明する。[231秒](https://www.youtube.com/watch?v=wVipLySksnE&t=231s)から1〜12を並べた4×3行列で列選択、[380秒](https://www.youtube.com/watch?v=wVipLySksnE&t=380s)から行列要素を出力の成分として解釈し、[499秒](https://www.youtube.com/watch?v=wVipLySksnE&t=499s)から第3入力を1にした出力の第2成分が6になる例、[555秒](https://www.youtube.com/watch?v=wVipLySksnE&t=555s)から各単位入力の行き先を列に並べたものが行列とまとめる。末尾は続編案内。

独自補足: 入力・出力の基底とe_iの次元を分け、A_ij=e_iᵀAe_jという成分の読み方を追記。有限次元の線形写像は基底の像で決まることを述べ、ブラックボックスの単位入力だけでは線形性自体を証明できない点も補った。4×3例を単位入力から再構成し、biasのある写像に同じ再構成を無条件に適用できない例を独自検算した。著者コード・実モデルの検証は未実施。

# 逆行列が各列を単位座標へ戻す意味

AIcia Solid Project [動画](https://www.youtube.com/watch?v=Sw9ph4465dg)。2026-11-30、取得済み字幕0〜972秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[60秒](https://www.youtube.com/watch?v=Sw9ph4465dg&t=60s)から正方行列・列・単位ベクトル、[123秒](https://www.youtube.com/watch?v=Sw9ph4465dg&t=123s)からA⁻¹a_j=e_j、[153秒](https://www.youtube.com/watch?v=Sw9ph4465dg&t=153s)から二次元の例を扱う。[232秒](https://www.youtube.com/watch?v=Sw9ph4465dg&t=232s)からAe_j=a_jの両辺へ逆行列を掛ける導出、[339秒](https://www.youtube.com/watch?v=Sw9ph4465dg&t=339s)から式変形の意味を考える学習上の説明、[556秒](https://www.youtube.com/watch?v=Sw9ph4465dg&t=556s)からA⁻¹A=Iの列同士を比較する説明、[717秒](https://www.youtube.com/watch?v=Sw9ph4465dg&t=717s)から逆行列の定義との対応、[784秒](https://www.youtube.com/watch?v=Sw9ph4465dg&t=784s)以降は使いながら式へ慣れることと次回案内を扱う。

独自補足・修正: 動画の存在条件の略説を、正則性・一次独立・rankと解の一意性へ置き換えた。単位ベクトルへ戻すのはノルムの正規化ではない。二つの導出は同じ逆行列の定義の見方を変えたもので、数値算法の独立した二方式ではない。[NumPyのinverseの仕様と悪条件の注意](https://numpy.org/doc/stable/reference/generated/numpy.linalg.inv.html)を照合し、行列式の大きさだけで安定性を判定しない補足を加えた。一般の行列で「だいたいある」を保証としない。著者コードの検証は未実施。

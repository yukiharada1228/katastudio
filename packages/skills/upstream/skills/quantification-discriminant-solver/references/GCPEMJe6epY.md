# 制約の球面化と一般化固有値の関係

AIcia Solid Project [動画](https://www.youtube.com/watch?v=GCPEMJe6epY)。2026-11-30、取得済み字幕0〜1404秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[48秒](https://www.youtube.com/watch?v=GCPEMJe6epY&t=48s)から分母が対角な例、[171秒](https://www.youtube.com/watch?v=GCPEMJe6epY&t=171s)から変数の縮尺を変える工夫、[336秒](https://www.youtube.com/watch?v=GCPEMJe6epY&t=336s)から楕円を円へ変える図形的解釈を説明する。数式の係数は自動字幕で誤認識があるため、その数値を逐語採用しない。

[482秒](https://www.youtube.com/watch?v=GCPEMJe6epY&t=482s)から一般のVでの変換、[680秒](https://www.youtube.com/watch?v=GCPEMJe6epY&t=680s)から固有分解によるVの平方根、[826秒](https://www.youtube.com/watch?v=GCPEMJe6epY&t=826s)からb=V^(1/2)aの長さが1になること、[903秒](https://www.youtube.com/watch?v=GCPEMJe6epY&t=903s)からC=V^(−1/2)WV^(−1/2)という対称行列の最大化へ変える。[985秒](https://www.youtube.com/watch?v=GCPEMJe6epY&t=985s)からV⁻¹Wの固有値問題との同値性、[1117秒](https://www.youtube.com/watch?v=GCPEMJe6epY&t=1117s)から図形と計算の関係をまとめる。

独自補足・修正: Cが対称なのは三つの因子がそれぞれ対称という理由だけでなく、左右が同じV^(−1/2)となる配置で転置しても同じになるため。行列積の順序は交換しない。Vの負べきは正定値の空間で定義する。Cの固有ベクトルbをそのままaとして使わず、a=V^(−1/2)bへ戻す。V⁻¹Wは一般には非対称なので対称行列用solverを直接渡さない。動画の逆行列を明示的に作る方が計算しやすいという説明は普遍的な実装推奨にしない。一般化対称solver、または白色化を通す方法を選ぶ。NumPyの非対角V・Wを用いる小例で変換前後の目的値、制約、固有方程式とV直交性を検算した。著者コードは未実行。

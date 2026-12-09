# 共役事前分布と擬似カウントの解釈

AIcia Solid Project [動画](https://www.youtube.com/watch?v=S9sDKg5hWsk)。2026-11-30、取得済み字幕0〜1026秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[94秒](https://www.youtube.com/watch?v=S9sDKg5hWsk&t=94s)からMAPを人工的なデータ追加として見る主題、[135秒](https://www.youtube.com/watch?v=S9sDKg5hWsk&t=135s)から2/3と60/100のコイン例、[294秒](https://www.youtube.com/watch?v=S9sDKg5hWsk&t=294s)から分子50・分母100を足す形、[404秒](https://www.youtube.com/watch?v=S9sDKg5hWsk&t=404s)から仮想的な50成功・50失敗との対応を説明する。

[607秒](https://www.youtube.com/watch?v=S9sDKg5hWsk&t=607s)から一般のn,k、[654秒](https://www.youtube.com/watch?v=S9sDKg5hWsk&t=654s)から少数標本の縮小、[711秒](https://www.youtube.com/watch?v=S9sDKg5hWsk&t=711s)から固定された事前の影響が減る極限、[818秒](https://www.youtube.com/watch?v=S9sDKg5hWsk&t=818s)から指数型分布族と共役事前分布、[898秒](https://www.youtube.com/watch?v=S9sDKg5hWsk&t=898s)から分布の例を紹介する。

独自補足・修正: この対応はBeta(51,51)の内点MAPで指数の50ずつを加える計算であり、事後平均の擬似カウントとは1ずつ異なる。実測の架空行を追加する指示ではない。共役は指定した尤度と事前の組の性質で、未知のパラメータやパラメータ化も関わる。共役だからすべての推論がMLEへのデータ追加で再現できるとはしない。α<1などでは負の指数を正の架空観測数として解釈できない。固定された適切な事前・独立同分布などの条件下の一致性と、少数標本でのバイアスを分けた。

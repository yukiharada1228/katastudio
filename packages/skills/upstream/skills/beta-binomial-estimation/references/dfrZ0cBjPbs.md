# 連続パラメータのベイズ更新と正規化

AIcia Solid Project [動画](https://www.youtube.com/watch?v=dfrZ0cBjPbs)。2026-11-30、取得済み字幕0〜985秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[95秒](https://www.youtube.com/watch?v=dfrZ0cBjPbs&t=95s)から袋と赤球の例を復習し、[199秒](https://www.youtube.com/watch?v=dfrZ0cBjPbs&t=199s)から観測へ至る経路の重みとして事前と尤度の積を説明する。[272秒](https://www.youtube.com/watch?v=dfrZ0cBjPbs&t=272s)からコインの例、[349秒](https://www.youtube.com/watch?v=dfrZ0cBjPbs&t=349s)からベイズの定理へ当てはめ、[404秒](https://www.youtube.com/watch?v=dfrZ0cBjPbs&t=404s)から事後分布との一致を示す。

[470秒](https://www.youtube.com/watch?v=dfrZ0cBjPbs&t=470s)から連続pから観測回数へ至る図、[595秒](https://www.youtube.com/watch?v=dfrZ0cBjPbs&t=595s)から全体を積分する正規化、[648秒](https://www.youtube.com/watch?v=dfrZ0cBjPbs&t=648s)から一般のθとxの記号、[742秒](https://www.youtube.com/watch?v=dfrZ0cBjPbs&t=742s)からθに依存しない分母を比例式で省く話、[847秒](https://www.youtube.com/watch?v=dfrZ0cBjPbs&t=847s)から生成の階層による解釈を扱う。

独自補足・修正: 連続θの事後は密度であり、点θがその確率で選ばれたと単純に読むのではなく、領域の積分を確率とする。分子は尤度単独ではなく事前密度との積。分母は事前で重み付けした周辺尤度。MAP計算で定数を省けても正規化された区間確率やモデル比較では同じ省略はできない。生成の因子分解を置いたことだけで因果効果が証明されるわけではない。

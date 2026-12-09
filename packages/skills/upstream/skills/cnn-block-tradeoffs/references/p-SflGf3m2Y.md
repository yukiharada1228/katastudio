# GoogLeNetとInception

AIcia Solid Project。[元動画](https://www.youtube.com/watch?v=p-SflGf3m2Y&t=0s)。2026-11-25に日本語自動字幕全文（0〜1482秒）を精読。音声付き全編視聴・コードの実行・全数式の画像照合は未実施。

- [214秒](https://www.youtube.com/watch?v=p-SflGf3m2Y&t=214s): このグラフはtop-5誤り率だと説明。
- [346秒](https://www.youtube.com/watch?v=p-SflGf3m2Y&t=346s): 複数の畳み込み・poolingの分岐をチャネルで結合。
- [914秒](https://www.youtube.com/watch?v=p-SflGf3m2Y&t=914s): 同じ位置の情報を1×1で混ぜる。
- [1041秒](https://www.youtube.com/watch?v=p-SflGf3m2Y&t=1041s): 異なる空間範囲の処理を並列に使う。
- [1072秒](https://www.youtube.com/watch?v=p-SflGf3m2Y&t=1072s): 大きいカーネルの前に1×1で圧縮。
- [1183秒](https://www.youtube.com/watch?v=p-SflGf3m2Y&t=1183s): 直接の5×5と圧縮を挟む場合の重み数を比較。

## 独自補足と適用限界

相関のあるニューロンをまとめる説明は設計の動機であり、1×1が必ず無損失な圧縮を学習する証明ではない。並列の結合に空間サイズの整合が必要。パラメータ削減率は指定した入出力・圧縮幅に依存する。

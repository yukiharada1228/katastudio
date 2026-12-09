# Xceptionと分離畳み込み

AIcia Solid Project。[元動画](https://www.youtube.com/watch?v=9KOb-_oy45g&t=0s)。2026-11-25に日本語自動字幕全文（0〜1044秒）を精読。音声付き全編視聴・コードの実行・全数式の画像照合は未実施。

- [246秒](https://www.youtube.com/watch?v=9KOb-_oy45g&t=246s): Xception論文を紹介。
- [275秒](https://www.youtube.com/watch?v=9KOb-_oy45g&t=275s): パラメータ効率を問題とする。
- [417秒](https://www.youtube.com/watch?v=9KOb-_oy45g&t=417s): 簡略Inceptionを別の視点で読む。
- [656秒](https://www.youtube.com/watch?v=9KOb-_oy45g&t=656s): 空間とチャネル方向を分ける仮説。
- [726秒](https://www.youtube.com/watch?v=9KOb-_oy45g&t=726s): pointwiseを先に置く説明図。
- [784秒](https://www.youtube.com/watch?v=9KOb-_oy45g&t=784s): 通常演算と分離した演算の重み数を比べる。
- [898秒](https://www.youtube.com/watch?v=9KOb-_oy45g&t=898s): 残差を含む全体構成と活性化配置への言及。

## 独自補足と適用限界

810秒の画像を確認。講義図は1×1→チャネル別空間処理だが、[Xception原論文の要旨](https://arxiv.org/abs/1610.02357)はdepthwise→pointwiseと定義する。この差を説明上の導入と実装の区別として残す。バイアスなしC_in=C_out=128、k=3なら通常147456、分離17536。pointwiseを共通に加える講義の比較は163840対17536になるので、同じ比較条件かを確認する。JFTの話をこの字幕だけで物体検出の実験と確定しない。

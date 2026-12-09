# LeNetとLeNet-5

AIcia Solid Project。[元動画](https://www.youtube.com/watch?v=-tWolA2WvFI&t=0s)。2026-11-25に日本語自動字幕全文（0〜1068秒）を精読。音声付き全編視聴・コードの実行・全数式の画像照合は未実施。

- [230秒](https://www.youtube.com/watch?v=-tWolA2WvFI&t=230s): タスク・アーキテクチャ・性能を分けて読む観点。
- [363秒](https://www.youtube.com/watch?v=-tWolA2WvFI&t=363s): 局所的な畳み込みとチャネルを持つ初期の構成。
- [565秒](https://www.youtube.com/watch?v=-tWolA2WvFI&t=565s): 文書認識の論文内でLeNet-5を紹介。
- [740秒](https://www.youtube.com/watch?v=-tWolA2WvFI&t=740s): 入力、畳み込み、subsampling、出力へ進む構成。
- [900秒](https://www.youtube.com/watch?v=-tWolA2WvFI&t=900s): 特定チャネル間だけを結ぶ構造を説明。

## 独自補足と適用限界

自動字幕の480万円などデータ数の表記は不明瞭なので統計値として転記しない。LeNet-5のsubsamplingや出力を、現代の単純なAvgPool/softmaxと同一視しない。ReLUや逆伝播の発明年に関する言及はこの確認では歴史的事実として採用しない。

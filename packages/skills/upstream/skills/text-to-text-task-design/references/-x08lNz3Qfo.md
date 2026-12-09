# 言語タスクをテキスト入出力へ揃える

AIcia Solid Project [動画](https://www.youtube.com/watch?v=-x08lNz3Qfo)。2026-11-30、取得済み字幕0〜1585秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[207秒](https://www.youtube.com/watch?v=-x08lNz3Qfo&t=207s)から異なる出力形式の問題を紹介し、[381秒](https://www.youtube.com/watch?v=-x08lNz3Qfo&t=381s)から分類語・数値もテキストにする方法、[455秒](https://www.youtube.com/watch?v=-x08lNz3Qfo&t=455s)からタスクとフィールドを入力で指定する方法を説明する。

[626秒](https://www.youtube.com/watch?v=-x08lNz3Qfo&t=626s)からencoder/decoder構造と修正、[820秒](https://www.youtube.com/watch?v=-x08lNz3Qfo&t=820s)から構造・目的・データ・更新・混合・規模の比較を紹介。[895秒](https://www.youtube.com/watch?v=-x08lNz3Qfo&t=895s)以降は目的関数とspan破損、[1030秒](https://www.youtube.com/watch?v=-x08lNz3Qfo&t=1030s)以降はコーパスと反復、[1202秒](https://www.youtube.com/watch?v=-x08lNz3Qfo&t=1202s)以降は更新する層とタスクの混合、[1396秒](https://www.youtube.com/watch?v=-x08lNz3Qfo&t=1396s)以降は計算資源の配分を説明する。

[1491秒](https://www.youtube.com/watch?v=-x08lNz3Qfo&t=1491s)付近で組合せ全部は検証していない限界にも触れる。選択した設定を全用途の最適解として配布しない。

独自補足・訂正: [原論文](https://arxiv.org/html/1910.10683v4)のtext-to-textとspan corruptionを照合。動画で省略されたsentinelの入力・targetでの対応を補足。NLIを賛否と同義にしない。複数タスクを同じ形式で学習できることは、教師あり調整なしで任意の指示を解けるという意味ではない。出力の解析、paddingとシフト、混合の検証は実務用の助言。モデル実行は未実施。

# SQLアンチパターンを文脈で判断する

[元動画](https://www.youtube.com/watch?v=mj62B0FlqKI&t=0s)。2026-11-27に日本語自動字幕全文（0〜3571秒）を精読。動画本体・字幕はローカル取得済み。音声付き全編視聴・画面の全操作確認・紹介ツールの実行は未実施。

- [291秒](https://www.youtube.com/watch?v=mj62B0FlqKI&t=291s): データを保持する設計は、UIのように容易に作り直せない。
- [832秒](https://www.youtube.com/watch?v=mj62B0FlqKI&t=832s): 改訂に伴う追加と削除。Active Recordを一律にアンチパターン扱いしない。
- [1058秒](https://www.youtube.com/watch?v=mj62B0FlqKI&t=1058s): 論理設計と、再帰CTEによって変わる階層構造の選択肢。
- [1184秒](https://www.youtube.com/watch?v=mj62B0FlqKI&t=1184s): 正確な小数、外部ファイルの一貫性、無差別な索引追加という物理設計の論点。
- [1317秒](https://www.youtube.com/watch?v=mj62B0FlqKI&t=1317s): NULLと三値論理。外部結合ではNULLが現れうる。
- [1432秒](https://www.youtube.com/watch?v=mj62B0FlqKI&t=1432s): すべてを1本に押し込むSQLへの注意。
- [2023秒](https://www.youtube.com/watch?v=mj62B0FlqKI&t=2023s): 目的、問題、発見の手がかり、適用してよい場合、解決策という構成。
- [2194秒](https://www.youtube.com/watch?v=mj62B0FlqKI&t=2194s): 連絡先の複数化をカンマ区切りのID列で実現する例。
- [2553秒](https://www.youtube.com/watch?v=mj62B0FlqKI&t=2553s): 非正規化等の例外も文脈を検討する。
- [2644秒](https://www.youtube.com/watch?v=mj62B0FlqKI&t=2644s): 交差テーブルと外部キーで関係を表す。
- [3403秒](https://www.youtube.com/watch?v=mj62B0FlqKI&t=3403s): 主な対象はOLTPであり、DWHは主眼ではない。
- [3450秒](https://www.youtube.com/watch?v=mj62B0FlqKI&t=3450s): テスト用DBを用い、SQLや制約・トリガーを検証する。

## 確認範囲と限界

27章の詳細な実装講義ではなく、書籍全体の案内とJaywalkingの具体例、質疑応答を確認した。ストアドプロシージャー等への講演者の評価を、全システムで禁止する規則にはしない。再帰CTEやGROUP BY等の挙動はDB製品・版・設定を確認する。正規表現でインデックスが使えないという説明も、あらゆる索引方式への一般化を避ける。

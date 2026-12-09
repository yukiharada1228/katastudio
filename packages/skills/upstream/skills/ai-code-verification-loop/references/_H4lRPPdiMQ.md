# AI生成コードの検証ループを設計する

[元動画](https://www.youtube.com/watch?v=_H4lRPPdiMQ&t=0s)。2026-11-27に日本語自動字幕全文（0〜4322秒）を精読。動画本体・字幕はローカル取得済み。音声付き全編視聴・画面の全操作確認・紹介ツールの実行は未実施。

- [541秒](https://www.youtube.com/watch?v=_H4lRPPdiMQ&t=541s): 人のレビューを減らすなら検証を別の手段で担保する。
- [654秒](https://www.youtube.com/watch?v=_H4lRPPdiMQ&t=654s): 変更のリスクを検出できるかというレビューの目的。
- [820秒](https://www.youtube.com/watch?v=_H4lRPPdiMQ&t=820s): 変更中・PR後・統合前など複数段階のチェック。
- [1130秒](https://www.youtube.com/watch?v=_H4lRPPdiMQ&t=1130s): 人は環境・意図・満たすべき条件を設計する。
- [1658秒](https://www.youtube.com/watch?v=_H4lRPPdiMQ&t=1658s): 実行による確認、独立したレビュー、決定論的検査という観点。
- [1926秒](https://www.youtube.com/watch?v=_H4lRPPdiMQ&t=1926s): エージェントがログやUIを直接観測できるようにする。
- [2265秒](https://www.youtube.com/watch?v=_H4lRPPdiMQ&t=2265s): 機能の場所や操作・確認方法を記すfeature map。
- [2342秒](https://www.youtube.com/watch?v=_H4lRPPdiMQ&t=2342s): 自作の完了条件ではなく受け入れ条件で成果を確認する。
- [2434秒](https://www.youtube.com/watch?v=_H4lRPPdiMQ&t=2434s): 複数レビューと、過剰な指摘を絞る集約を区別。
- [2777秒](https://www.youtube.com/watch?v=_H4lRPPdiMQ&t=2777s): 多段の検査と、すり抜けへの検知・ロールバック。
- [2908秒](https://www.youtube.com/watch?v=_H4lRPPdiMQ&t=2908s): 確認済みの不具合をレビューア評価の事例に追加。
- [3054秒](https://www.youtube.com/watch?v=_H4lRPPdiMQ&t=3054s): 任せてよい証拠を得ながら段階的に範囲を広げる。
- [3212秒](https://www.youtube.com/watch?v=_H4lRPPdiMQ&t=3212s): 理解や好みとの整合などのトレードオフ。
- [3470秒](https://www.youtube.com/watch?v=_H4lRPPdiMQ&t=3470s): 大量のPRを出すこと自体を目的にしない。
- [4146秒](https://www.youtube.com/watch?v=_H4lRPPdiMQ&t=4146s): まず協働で良い結果を出し、その後自動化を評価する。

## 確認範囲と限界

LLMの数理そのものの解説ではなく、複数の外部事例を紹介する対談。会社別のPR件数、障害率、モデル名、レビューフローの承認人数は、当方で一次資料や母集団を検証しておらず一般事実・導入条件として採用しない。将来の能力や長期保守については話者の見解・未確定の論点として扱う。

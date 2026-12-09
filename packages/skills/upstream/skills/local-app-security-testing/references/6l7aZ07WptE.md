# ローカルアプリのDAST・SASTを準備し判定する

[元動画](https://www.youtube.com/watch?v=6l7aZ07WptE&t=0s)。2026-11-27に日本語自動字幕全文（0〜3517秒）を精読。動画本体・字幕はローカル取得済み。音声付き全編視聴・画面の全操作確認・紹介ツールの実行は未実施。

- [122秒](https://www.youtube.com/watch?v=6l7aZ07WptE&t=122s): 動作中のアプリを調べるDASTとコードを解析するSASTを区別。
- [455秒](https://www.youtube.com/watch?v=6l7aZ07WptE&t=455s): ブラウザの通信をZAPへ通して履歴を収集する。
- [825秒](https://www.youtube.com/watch?v=6l7aZ07WptE&t=825s): Protectedモードと対象範囲を使う。
- [1045秒](https://www.youtube.com/watch?v=6l7aZ07WptE&t=1045s): ログイン後の経路・操作も収集する。
- [1190秒](https://www.youtube.com/watch?v=6l7aZ07WptE&t=1190s): 対象をコンテキストへ入れる。
- [1288秒](https://www.youtube.com/watch?v=6l7aZ07WptE&t=1288s): Server Actionsの認証をスクリプトで扱う例。
- [1745秒](https://www.youtube.com/watch?v=6l7aZ07WptE&t=1745s): ログイン成功の判定、テストユーザー、認証後の経路での確認。
- [1994秒](https://www.youtube.com/watch?v=6l7aZ07WptE&t=1994s): 収集した通信をもとにactive scanを実施。
- [2120秒](https://www.youtube.com/watch?v=6l7aZ07WptE&t=2120s): 41%の時点で結果紹介へ進むため、完全なスキャン完了ではない。
- [2217秒](https://www.youtube.com/watch?v=6l7aZ07WptE&t=2217s): 反射した文字列を実行されたXSSと区別しようとする例。
- [2489秒](https://www.youtube.com/watch?v=6l7aZ07WptE&t=2489s): SonarQubeで静的解析。
- [2978秒](https://www.youtube.com/watch?v=6l7aZ07WptE&t=2978s): コメント中のAPIキーを検出する例。
- [3186秒](https://www.youtube.com/watch?v=6l7aZ07WptE&t=3186s): 発見までの実演で、修正と再検査は扱っていない。

## 確認範囲と限界

active scanは動画内で41%時点。SQL injectionの指摘の真偽や修正はこの動画では未確定。文字列が表示されたというだけではXSSの成立を確定できず、逆に特定の描画APIを使っていないだけで全体の安全を証明できない。Java 17、ポート、SonarQubeの無償版・スキャナー名は撮影時の環境であり、現在の必要条件は採用版の公式仕様で確認する。

# マイクロサービスとイベントソーシング

成瀬允宣（なるセミ）。[元動画](https://www.youtube.com/watch?v=Jtcp9ry8ZcE&t=0s)。2026-11-30に日本語自動字幕全文（0〜2714秒）を精読。動画本体と字幕はローカル取得済み。音声付き全編視聴・コード画面の全行照合・サンプルの実行は未実施。

- [38秒](https://www.youtube.com/watch?v=Jtcp9ry8ZcE&t=38s): イベントソーシング自体ではなく、サービス間の密結合とチームの独立性から課題を置く。
- [184秒](https://www.youtube.com/watch?v=Jtcp9ry8ZcE&t=184s): データストア分離により単一DBのトランザクションがそのまま使えなくなる。
- [231秒](https://www.youtube.com/watch?v=Jtcp9ry8ZcE&t=231s): Sagaと失敗時の補償を説明する。
- [328秒](https://www.youtube.com/watch?v=Jtcp9ry8ZcE&t=328s): 同期呼出しとメッセージブローカー経由の非同期連携。
- [414秒](https://www.youtube.com/watch?v=Jtcp9ry8ZcE&t=414s): データ保存とメッセージ送信の二重書込みの問題。
- [488秒](https://www.youtube.com/watch?v=Jtcp9ry8ZcE&t=488s): 送信トレイを業務データとともに保存しrelayで配信する。
- [556秒](https://www.youtube.com/watch?v=Jtcp9ry8ZcE&t=556s): 分離したストアを横断する検索・整列・ページングの難しさ。
- [674秒](https://www.youtube.com/watch?v=Jtcp9ry8ZcE&t=674s): メッセージからクエリ用のモデルを組み立てるCQRSの説明。
- [782秒](https://www.youtube.com/watch?v=Jtcp9ry8ZcE&t=782s): 後から新しいビューを作るために履歴を残す動機。
- [849秒](https://www.youtube.com/watch?v=Jtcp9ry8ZcE&t=849s): 現在値の保存とイベント列からの再構築を対比。
- [1011秒](https://www.youtube.com/watch?v=Jtcp9ry8ZcE&t=1011s): CDCとイベントジャーナルの関係を説明。
- [1244秒](https://www.youtube.com/watch?v=Jtcp9ry8ZcE&t=1244s): 集約ごとのイベント保存・再生・スナップショットという機能。
- [1355秒](https://www.youtube.com/watch?v=Jtcp9ry8ZcE&t=1355s): スナップショット以降のイベントだけを適用する。
- [1623秒](https://www.youtube.com/watch?v=Jtcp9ry8ZcE&t=1623s): コマンドを処理するprocessとイベントを適用するapplyを分ける。
- [1824秒](https://www.youtube.com/watch?v=Jtcp9ry8ZcE&t=1824s): 集約を復元してコマンドを処理し、追加イベントを保存する。
- [2028秒](https://www.youtube.com/watch?v=Jtcp9ry8ZcE&t=2028s): Cosmos DBでメタデータとイベントをbatchで保存する例。
- [2143秒](https://www.youtube.com/watch?v=Jtcp9ry8ZcE&t=2143s): 版の確認と更新を説明する。
- [2343秒](https://www.youtube.com/watch?v=Jtcp9ry8ZcE&t=2343s): スナップショットと後続イベントから復元。
- [2477秒](https://www.youtube.com/watch?v=Jtcp9ry8ZcE&t=2477s): DynamoDB・JPA/JDBCの別実装も案内する。

## 独自補足と適用限界

字幕にはイベント送信/送信トレイ、集約名、API名等の誤認が多い。イベントソーシングはイベントの保存を正本にする方式で、単にメッセージを送ることではない。Gitの比喩を内部の保存方式が同じだという説明にはしない。CDCでCRUDの履歴を送ることと、業務イベントを正本として保持することを区別する。後から必要になったデータが履歴にない場合、再生だけでは復元できない。

[登壇者のサンプル](https://github.com/nrslib/microservice-with-event-sourcing-sample-kotlin)はREADMEの構成案内を確認した。実行や並行更新の検証はしておらず、本番品質・exactly-onceを確認したとはしない。

[MicrosoftのEvent Sourcing解説](https://learn.microsoft.com/en-us/azure/architecture/patterns/event-sourcing)でも、履歴から状態を作る方式の利点と運用・移行の複雑さを示している。マイクロサービスであるだけで必須としない。Saga・Outbox・CQRSは別々の課題への手段で、全てを同時採用する必然性はない。

[Cosmos DBのTransactional Batch](https://learn.microsoft.com/en-us/azure/cosmos-db/transactional-batch)と[楽観的並行制御](https://learn.microsoft.com/en-us/azure/cosmos-db/nosql/database-transactions-optimistic-concurrency)で実装条件を照合する。batchが任意のpartitionを横断できるとはしない。保存前に版を読み比べるだけでは、その後の競合書込みを防げないため、条件付き書込み等を含めて原子的に検証する必要がある。

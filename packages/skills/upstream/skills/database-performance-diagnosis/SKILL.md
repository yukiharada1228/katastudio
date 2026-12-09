---
name: database-performance-diagnosis
description: 遅いDBやQueryを計測と実行計画から診断し、Index、SQL、全体の資源制約を切り分ける。MySQLとPostgreSQLの性能改善で使う。
---

# DB性能を証拠から切り分ける

DRAFT: 字幕に基づく整理。音声付き全編視聴の検証は未完了。以下は講演の逐語記録ではなく、講演から着想した実務手順であり、補足した判断を含む。

## 出典の読み方

必要な話題の参照を読み、動画の主張とこのSkillで補った手順を区別する。登壇者の公式Skillや監修済み資料と称さない。

- [9gF_4C-EYYk](references/9gF_4C-EYYk.md) — 適用根拠・時刻・講演に固有の条件を確認する。

## 適用する手順
DB製品・バージョン、遅い操作、データ量と分布、発生時刻、接続先、既存の観測を確認する。「遅そうなSQL」を勘で直し始めない。

1. APMのTrace、Slow Query Log、Query統計等で遅延の内訳を特定する。時間だけでなく回数・合計負荷・重要な利用者導線から直す対象を選ぶ。
2. 通常のEXPLAINで推定する計画を見る。MySQLならアクセス方法、利用Index、推定行数、Extraを、PostgreSQLなら各Nodeの推定行数と処理を追う。Scanの名称だけで良し悪しを決めない。
3. 実測が必要ならEXPLAIN ANALYZEを検討する。実際にSQLを実行するため、対象と負荷に適した検証環境を選ぶ。推定行数と実測、loops、I/O、sortの動きを確認する。costは経過ミリ秒ではない。
4. 読む量を減らす仮説を立てる。WHERE、JOIN、ORDER BYへ合わせたIndexを検討し、複合Indexのキー順と検索条件の記述順を混同しない。Covering IndexとIndex Condition Pushdownを区別する。低カーディナリティやSeq Scanが有効な場合もある。
5. N+1、必要以上の列、深いOFFSET、Indexを使いにくい式を確認する。Seek方式に変えるなら順序の一意性、ページ飛越し、更新中の挙動等の仕様を確認する。Indexは書込みと容量のコストも持つ。
6. 時間帯で同じSQLが遅くなる場合、CPUだけでなくロック、I/O QueueとLatency、IOPSと帯域、Bufferへの常駐を関連付けて見る。単一メトリクスだけで資源不足と断定しない。
7. 一つの仮説に対応する変更を行い、同程度の条件と同じ指標で再計測する。読取りの改善だけでなく書込み、利用メモリ、計画の安定性も確認する。

成果物は対象SQLと条件、計測値、推定と実測、根拠のある変更、前後比較、残る限界。バッファの既定値やロックの仕様は製品と版ごとの公式資料で確認する。本番で重いSQL、ANALYZE、DDLを無断実行することをこのSkillは許可しない。

実行計画の追加資料: [PostgreSQL](https://www.postgresql.org/docs/current/using-explain.html)、[MySQL 8.4](https://dev.mysql.com/doc/refman/8.4/en/explain.html)。

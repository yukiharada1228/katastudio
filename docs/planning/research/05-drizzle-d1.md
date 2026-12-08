# 05. Drizzle・D1・マイグレーション・データ復元 調査結果

調査日: 2026-12-09。調査のみ（コード実行・npm install・デプロイなし。`npm view` と PyPI JSON の読み取り、`git clone --depth 1` と読み取りのみ）。
凡例: 【確認】= 一次資料またはソースで確認、【推測】= 資料からの推論で実機未確認、【未検証】= 確認できず。

リポジトリ略記:
- `drizzle@main` = drizzle-team/drizzle-orm main（0.45.4 / kit 0.31.11）
- `drizzle@rc7` = 同 rc7 ブランチ（package.json 上 1.0.0-rc.6）
- `wsdk` = cloudflare/workers-sdk main（wrangler 4.172.0 開発中、npm latest は 4.171.1）
- `ba` = better-auth/better-auth main（1.7.30）

---

## 1. 確認した事実

### 1.1 現行バージョン（npm registry / PyPI、2026-12-09）

| package | latest | 備考 |
|---|---|---|
| drizzle-orm | 0.45.4 | dist-tag `rc` = 1.0.0-rc.6、`beta` = 1.0.0-beta.22。v1 は未 stable |
| drizzle-kit | 0.31.11 | `rc` = 1.0.0-rc.6。MIT |
| eslint-plugin-drizzle | 0.2.3 | `rc` = 1.0.0-rc.5。peer `eslint >=8.0.0`。Apache-2.0 |
| drizzle-seed | 0.3.1 | peer `drizzle-orm >=0.36.4` |
| wrangler | 4.171.1 | peer `@cloudflare/workers-types ^5.20261203.1`。MIT OR Apache-2.0。legacy tag 3.114.17 |
| miniflare | 4.20260730.0 | `beta` = 5.20261203.0-beta |
| @cloudflare/workers-types | 5.20261207.1 | |
| better-auth | 1.7.30 | peer `drizzle-orm ^0.45.2 \|\| >=1.0.0-rc.1 <2.0.0`、`drizzle-kit >=0.31.4 \|\| >=1.0.0-beta.1`。`beta` = 1.8.0-beta.13 |
| @better-auth/drizzle-adapter | 1.7.30 | peer `drizzle-orm ^0.45.2 \|\| >=1.0.0-rc.1 <2.0.0`、`@better-auth/core ^1.7.30` |
| auth（Better Auth CLI） | 1.7.30 | bin: `auth` / `better-auth`（`ba@b4d177e:packages/cli/package.json:2-56`） |
| @better-auth/cli | 1.4.21 | 最終更新 2026-08-19。現行docsは `npx auth@latest generate` を案内しており旧名 |
| fastapi (PyPI) | 0.165.2 | requires_python >=3.11 |
| uv (PyPI) | 0.13.13 | |

### 1.2 Drizzle Kit の migration 出力形式（0.31 系と v1 系で異なる）

- 【確認】0.31.11（npm latest）: `out/0000_<name>.sql` を直下にフラットに出力し、`out/meta/_journal.json` と `out/meta/0000_snapshot.json` を持つ。prefix は config `migrations.prefix`（`index`（既定、4桁ゼロ埋め）/ `timestamp` / `supabase` / `unix` / `none`）。`drizzle@main:drizzle-kit/src/utils/words.ts:5-23`、`drizzle-kit/src/cli/validations/common.ts:75-100`、`drizzle-kit/src/utils.ts:98`。
- 【確認】v1（rc）: `out/<YYYYMMDDHHMMSS>_<name>/migration.sql` と同フォルダの `snapshot.json`。`_journal.json` は廃止。フォルダ名の時刻は生成時刻の UTC（親フォルダより必ず後になるよう +1秒補正）。`--name` 未指定時の suffix はランダム語。`drizzle@rc7:drizzle-kit/src/cli/commands/generate-common.ts`（`writeResult` / `prepareSnapshotFolderName`）、`drizzle-kit/src/utils/words.ts:3-15`。公式docs https://orm.drizzle.team/docs/drizzle-kit-generate と https://orm.drizzle.team/docs/upgrade-v1 も同じツリーを掲載。
- 【確認】公式docsサイトは現在 v1 rc を前提に記述されている（インストール手順が `drizzle-orm@rc` / `drizzle-kit@rc`）。https://orm.drizzle.team/docs/connect-cloudflare-d1 、https://orm.drizzle.team/docs/upgrade-v1
- 【確認】statement-breakpoint: 区切りは `--> statement-breakpoint\n`（SQL の行コメント）。config `breakpoints`（既定 true）。`drizzle@main:drizzle-kit/src/cli/commands/migrate.ts:1354`、`drizzle@rc7:drizzle-kit/src/utils/index.ts:4`。
- 【確認】custom migration: `drizzle-kit generate --custom --name=<name>` が空の SQL を作る。JS/TS の migration スクリプトは未対応（「upcoming release」）。https://orm.drizzle.team/docs/kit-custom-migrations
- 【確認】v1 の generate には `--explain`（dry run、何も書かない）、`--output json`、`--hints` / `--hints-file`（rename 等の曖昧性を非対話で解決）、`--fix-conflicts` がある。`drizzle@rc7:drizzle-kit/src/cli/schema.ts:84-103,346-373`。0.31 系にこれらがあるかは未確認。
- 【確認】v1 で `drizzle-kit drop` は削除、`drizzle-kit up`（旧形式→新形式の変換、DBは変更しない）が追加。`push --strict` 削除。https://orm.drizzle.team/docs/upgrade-v1 、https://orm.drizzle.team/docs/v0-v1-changes
- 【確認】`drizzle-kit check` は SQL ファイルの hash や適用済み migration の改変を検査しない。0.31: snapshot の malformed と collision のみ（`drizzle@main:drizzle-kit/src/cli/commands/check.ts:19-61`）。v1: ブランチ間の非可換（non-commutative）migration の検出で、「DB の適用履歴は検証しない」（https://orm.drizzle.team/docs/upgrade-v1）。
- 【確認】Drizzle Kit は schema を実行して読む。0.31: `require()`（`drizzle@main:drizzle-kit/src/serializer/sqliteImports.ts:28-32`）。v1: `import()` / jiti（`drizzle@rc7:drizzle-kit/src/utils/utils-node.ts:391-411`）。

### 1.3 Wrangler `d1 migrations` の期待形式と Drizzle との互換

- 【確認】`migrations_pattern` は実在する。wrangler 4.98.0 で追加（`wsdk@76cde56:packages/wrangler/CHANGELOG.md` の 4.98.0 節、PR #14089）。glob は wrangler 設定ファイル相対、既定 `${migrations_dir}/*.sql`。`migrations_pattern` を置くなら `migrations_dir` も必須で、pattern は `${migrations_dir}/` で始まる必要がある。`wsdk:packages/wrangler/src/d1/migrations/helpers.ts:60-120`。
- 【確認】公式docsが Drizzle のネスト形式向けの設定例を掲載: `migrations_dir = "migrations"` / `migrations_pattern = "migrations/*/migration.sql"`。https://developers.cloudflare.com/d1/reference/migrations/
- 【確認】一致0件で `*/migration.sql` が存在する場合、Wrangler は drizzle 用 pattern を案内する警告を出す。`helpers.ts:359-382`。
- 【確認】順序: パスの各セグメント先頭の整数（`_` より前を `parseInt`）で数値比較、同値は辞書順、番号なしは後ろ。`wsdk:packages/workers-utils/src/d1-migrations.ts`（`compareMigrationPaths`）。v1 の `YYYYMMDDHHMMSS_` も 0.31 の `0000_` も数値として解釈可能。
- 【確認】0.31 系フラット出力は既定 pattern（`*.sql`、再帰しない）でそのまま拾われ、`meta/` は無視される。v1 系は `migrations_pattern` 指定で `migration.sql` のみが対象になり `snapshot.json` は無視される。
- 【確認】履歴テーブル `d1_migrations` の列は `id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL` のみ。**hash 列はない**。`helpers.ts:146-153`。名前は `migrations_dir` 相対パス（例 `0001_init/migration.sql`）。未適用判定は名前の包含のみ（`helpers.ts:238-251`）。
  - 帰結: 適用済み SQL の内容改変は Wrangler では検出されない。ファイル名／フォルダ名を変えると未適用扱いで再実行される。
- 【確認】適用単位: migration 1件ごとに「ファイル本文 + `INSERT INTO d1_migrations (name) values (...)`」を1回の実行として送る（`helpers.ts:334-351`、`apply.ts:165-243`）。ローカルは文分割後 `db.batch()`（`wsdk:packages/wrangler/src/d1/execute.ts:344-349`）で、Miniflare は batch 全体を1つの storage transaction で実行する（`wsdk:packages/miniflare/src/workers/d1/database.worker.ts:168-215`）。CLI の説明は「失敗した migration は rollback され、直前に成功した migration は適用済みのまま」（`apply.ts:22-34`）。複数 migration 全体は原子的ではない。
- 【確認】`--local` / `--remote` / `--preview`（`preview_database_id` を使う）/ `--persist-to`（`--local` 必須）。`apply.ts:42-75`、`options.ts`。apply の help は local を「(default)」と記載。非対話/CI では確認を省略。
- 【確認】`wrangler d1 migrations create` は `migrations_dir` 直下のファイルしか作らない。ネスト形式は ORM 側の生成器を使う。https://developers.cloudflare.com/d1/reference/migrations/
- 【確認】コメントだけの文は Miniflare が除外し、リモート D1 も行頭 `--` コメントを除外するとソースコメントに記載（`database.worker.ts` `#txn`）。`--> statement-breakpoint` は SQL コメントとして扱われる想定だが、**実機での適用は未検証**（Spike S1）。
- 【確認】Drizzle の D1 migrator（`drizzle-orm/d1/migrator`）は別テーブル `__drizzle_migrations` を使う。0.45: `hash` と `created_at` を持ち、全未適用分を1回の batch で適用（`drizzle@main:drizzle-orm/src/d1/migrator.ts:11-48`）。v1 は `name` / `applied_at` 列を追加しフォルダ名で照合。Wrangler の履歴とは互換性がない。

### 1.4 D1 のトランザクション制約と Drizzle の挙動

- 【確認】D1 は Worker binding / REST API 経由の `BEGIN` `COMMIT` `END` `ROLLBACK` `SAVEPOINT` `RELEASE` `ROLLBACK TO` を拒否する。複数文の原子性は `env.DB.batch([...])`（1つの SQLite トランザクション、失敗時は全体が無効）。https://developers.cloudflare.com/d1/sql-api/sql-statements/ 、https://developers.cloudflare.com/d1/worker-api/d1-database/
- 【確認】`exec()` は prepared でなく bind 不可、「less safe」、保守・単発用途向け。最初のエラーで停止し、batch のような原子性は記載なし。同上。
- 【確認】Drizzle の `db.transaction()` は D1 driver で `begin` / `rollback` / `savepoint` を `run(sql.raw(...))` で発行する実装（`drizzle@main:drizzle-orm/src/d1/session.ts:111-144`、rc7 も同様 `session.ts:127-170`）。
  - 【推測】D1 がこれらを拒否するため `db.transaction()` は D1 で実行時エラーになる。実機未確認（Spike S2）。
- 【確認】Drizzle の `db.batch([...])` は D1 の `client.batch()` に委譲（`drizzle@main:drizzle-orm/src/d1/session.ts:77-96`）。対話的トランザクション（読んだ結果で分岐して書く）は表現できない。
- 【確認】v1 の D1 migrator のソースコメント: 「D1 has no interactive transactions: statements apply atomically as one batch」（`drizzle@rc7:drizzle-orm/src/d1/migrator.ts`）。
- 【確認】Better Auth の Drizzle adapter は `transaction` オプション既定 false（「DBがトランザクション非対応なら false にして逐次実行」）。`ba@b4d177e:packages/drizzle-adapter/src/drizzle-adapter.ts:160-167,1256-1263`。transaction 無効時は、後続ステップが失敗しても先行の DB 変更が残る（`ba:docs/content/docs/concepts/database.mdx:892`）。

### 1.5 外部キー・テーブル再構築

- 【確認】D1 は既定で FK を強制（`PRAGMA foreign_keys = on` 相当）。各クエリは暗黙トランザクション内で動くため「ユーザーのクエリは query / migration の途中でこれを変更できない」。https://developers.cloudflare.com/d1/sql-api/foreign-keys/
- 【確認】`PRAGMA defer_foreign_keys = on` は現在のトランザクション終了まで違反を猶予。終了時に違反が残れば `FOREIGN KEY constraint failed`。**猶予は cascade を無効化しない**（親テーブルを DROP すると子の行が消え得る）と docs が明記。同上。
- 【確認】Drizzle Kit は SQLite のテーブル再構築で `PRAGMA foreign_keys=OFF;` → `__new_<table>` 作成 → コピー → DROP → RENAME → `PRAGMA foreign_keys=ON;` を生成する（0.31: `drizzle@main:drizzle-kit/src/sqlgenerator.ts:3775-3890`、v1: `drizzle@rc7:drizzle-kit/src/dialects/sqlite/convertor.ts:205-224`）。`defer_foreign_keys` は生成しない。
  - 【推測】D1 では上記 `foreign_keys=OFF` が効かないため、`ON DELETE CASCADE` の子を持つ親テーブルの再構築で子の行が削除される、または FK 違反で失敗する可能性がある。設計書9.1「テーブル再構築」の危険分類を裏付ける材料だが実機未確認（Spike S3、最優先）。
- 【確認】D1 がサポートする PRAGMA: `table_list` `table_info` `table_xinfo` `index_list` `index_info` `index_xinfo` `quick_check` `foreign_key_check` `foreign_key_list` `foreign_keys` `defer_foreign_keys` `optimize` ほか。`sqlite_master` も参照可。https://developers.cloudflare.com/d1/sql-api/sql-statements/ 。`integrity_check`、`journal_mode`、`VACUUM INTO`、`ATTACH` は一覧にない（workerd の許可リスト `workerd@d7fcb3b:src/workerd/util/sqlite.c++:576-606` にもない）。

### 1.6 D1 の制限・料金

出典: https://developers.cloudflare.com/d1/platform/limits/ 、https://developers.cloudflare.com/d1/platform/pricing/

| 項目 | Paid | Free |
|---|---|---|
| DB数/アカウント | 1,000,000（10万まで込み、超過 $0.10/DB/月） | 10 |
| 最大DBサイズ | 10 GB（引き上げ不可） | 500 MB |
| アカウント総容量 | 1 TB | 5 GB |
| Worker 1呼出あたりクエリ数 | 1,000 | 50（batch は1クエリ扱い） |
| Time Travel | 30日 | 7日 |
| rows read | 250億/月込み、超過 $0.001/100万 | 500万/日 |
| rows written | 5,000万/月込み、超過 $1.00/100万 | 10万/日 |
| storage | 5 GB込み、超過 $0.75/GB月 | 5 GB |

共通: クエリ最大30秒（batch 全体にも適用）、SQL文 100 KB、bind パラメータ 100/クエリ、列 100/テーブル、文字列・BLOB・行 2 MB、クエリ結果 50 MB、restore は 10回/10分/DB、`d1 execute --file` の import は 5 GB、1 Worker の D1 binding は約5,000。read replica の追加料金なし。

### 1.7 ローカル D1（Miniflare）の保存場所・バックアップ・復元

- 【確認】既定の永続化先は wrangler 設定ファイルのディレクトリ相対 `.wrangler/state`、`--persist-to` は cwd 相対。D1 は `<persist>/v3/d1` 配下。`wsdk:packages/wrangler/src/dev/get-local-persistence-path.ts`、`execute.ts:321-323`。
- 【確認】ローカル D1 は workerd の SQLite-backed Durable Object（class `D1DatabaseObject`、uniqueKey `miniflare-D1DatabaseObject`）としてディスクに保存される。`wsdk:packages/miniflare/src/plugins/d1/index.ts:124-155`。ローカル DB の識別子は `preview_database_id ?? database_id ?? binding`（`execute.ts:318`）。
  - 【未検証】実ファイル名（`<hash>.sqlite`）、`-wal` / `-shm` の有無、journal mode。今回読んだ `sqlite.c++` に journal_mode 設定は見当たらず、別ファイルの可能性がある。
- 【確認】`wrangler d1 export <name> --local --output=<file>` が存在。Miniflare 内の専用 pragma `PRAGMA miniflare_d1_export(?,?,?)` を1クエリで実行し SQL ダンプを得る（`wsdk:packages/wrangler/src/d1/export.ts:187-234`）。ダンプ先頭は `PRAGMA defer_foreign_keys=TRUE;`（`wsdk:packages/miniflare/src/workers/d1/dumpSql.ts`）。`--no-schema` `--no-data` `--table` 対応。`--compatibility sqlite3_cli_only` はローカル不可。
  - 【推測】1クエリ内で生成されるため、その時点の整合したダンプになる。ただし export コマンドは別の Miniflare インスタンスを起動して同じ永続化ディレクトリを開く（`export.ts`、`execute.ts:336-343`）。`wrangler dev` 稼働中に別プロセスから同じ SQLite を開く安全性は未確認。
- 【確認】workerd は独自 VFS とプロセス内ロック管理を持つ（`workerd@d7fcb3b:src/workerd/util/sqlite.c++:2685-2840`）。
  - 【推測】外部の `sqlite3` CLI による `.backup` / `VACUUM INTO` や稼働中ファイルコピーは、workerd とロックを共有できない場合に不整合を起こし得る。設計書9.1「SQLite稼働中のファイルを無条件にコピーしない」と整合。
- 【確認】復元経路: `wrangler d1 execute <name> --local --file=<dump.sql>`（ローカルは全文を1 batch で実行）。import 用 SQL から `BEGIN TRANSACTION` / `COMMIT` と `_cf_KV` テーブル作成文を除く必要がある。https://developers.cloudflare.com/d1/best-practices/import-export-data/
- 【確認】export の制約: virtual table（FTS5等）非対応、int64 は精度低下の可能性、リモート export 中は他リクエストをブロック。同上。
- 【確認】テスト用に Miniflare の `getD1Database` と `applyD1Migrations` が公式に案内されている。https://developers.cloudflare.com/d1/best-practices/local-development/ 。`readD1Migrations` は `migrationsPattern` を受ける（`wsdk:packages/workers-utils/src/d1-migrations.ts:56-102`）。

### 1.8 本番 D1 の Time Travel・export

出典: https://developers.cloudflare.com/d1/reference/time-travel/
- 【確認】常時有効、追加料金なし。分単位で過去 30日（Paid）/ 7日（Free）へ復元可能。
- 【確認】`wrangler d1 time-travel info <DB> [--timestamp]` で bookmark 取得、`wrangler d1 time-travel restore <DB> --bookmark=<..>` または `--timestamp=<..>`。
- 【確認】restore は破壊的な in-place 上書き。実行中のクエリはキャンセルされる。restore は直前の bookmark を返し、それで取り消せる。
- 【確認】**clone / fork は未対応**（別DBへ復元して検証することはできない）。
- 【確認】bookmark は書き込みがなくても保守イベントで進むことがある。
- 【確認】保持期間を超える保管は Workflows による R2 への export が案内されている。旧 alpha の `wrangler d1 backup` は legacy（https://developers.cloudflare.com/d1/reference/backups/）。
- 【確認】`dump()` binding API は alpha DB 専用。https://developers.cloudflare.com/d1/worker-api/d1-database/

### 1.9 read replication / Sessions API

- 【確認】`env.DB.withSession()`（既定 `first-unconstrained`）/ `withSession("first-primary")` / `withSession(bookmark)`。Sessions API を使わない限り全クエリは primary。binding 専用で REST 不可。https://developers.cloudflare.com/d1/best-practices/read-replication/
- 【未検証】Drizzle D1 driver が session オブジェクトを受けられるか。

### 1.10 生SQL禁止の機械検査に関する事実

- 【確認】`eslint-plugin-drizzle` のルールは `enforce-delete-with-where` と `enforce-update-with-where` の2つだけ。生SQLを検出するルールはない。`drizzle@main:eslint-plugin-drizzle/src/`、https://orm.drizzle.team/docs/eslint-plugin 。docs の設定例は legacy `.eslintrc.yml` のみで flat config 対応は記載なし。
- 【確認】Drizzle 側の生SQL経路（検査対象にすべき sink）:
  - `db.run / all / get / values` は `SQLWrapper | string` を受ける。**素の文字列SQLをそのまま渡せる**。`drizzle@main:drizzle-orm/src/sqlite-core/db.ts:533-575`、rc7 `db.ts:180-192`。
  - `sql` タグ、`sql.raw()`、`sql.identifier()` 等（migrator 自身が `sql.raw` を使用: `drizzle@main:drizzle-orm/src/d1/migrator.ts:33-40`）。
  - `db.$client`（元の D1 binding を露出。`drizzle@main:drizzle-orm/src/d1/driver.ts:45`）。
  - `db.session.*`（内部 API）。
- 【確認】D1 binding 側の sink: `prepare` / `batch` / `exec` / `withSession` / `dump`。https://developers.cloudflare.com/d1/worker-api/d1-database/
- 【確認】`sql` タグは Query Builder 内でも正規用途がある（公式 batch 例が ``sql`${products.stock} + ${quantity}` `` を使用。https://orm.drizzle.team/docs/batch-api）。Better Auth CLI 生成 schema も SQLite の既定値等で `sql` を使う可能性がある（未確認）。

### 1.11 Drizzle schema の静的解析に関する事実

- 【確認】`sqliteTable(name, columns, extraConfig?)`。第3引数は `(self) => 配列`（現行）と `(self) => オブジェクト`（deprecated）の両方が型上残っている（main・rc7とも）。`drizzle@main:drizzle-orm/src/sqlite-core/table.ts:66-172`。`sqliteTableCreator` によるテーブル名変換もある（`table.ts:224-225`）。
- 【確認】制約ビルダー: `primaryKey()` `foreignKey()` `unique()` `index()` `uniqueIndex()` `check()`、列単位の `.references(() => t.col, {...})`。`drizzle@main:drizzle-orm/src/sqlite-core/{primary-keys,foreign-keys,unique-constraint,indexes,checks}.ts`、`columns/common.ts:50`。
- 【確認】relations v2: `defineRelations({ users, posts }, (r) => ({ posts: { author: r.one.users({ from: r.posts.ownerId, to: r.users.id }) } }))`、多対多は `.through()`、分割は `defineRelationsPart`。`drizzle({ client, relations })` に渡す。relations はアプリ層のみで FK を作らない。https://orm.drizzle.team/docs/relations-v2
- 【確認】v1 の docs は「RQBv1 has been removed」と記載（https://orm.drizzle.team/docs/v0-v1-changes）。一方 rc7 には `drizzle-orm/src/_relations.ts` が残っている（`git ls-tree origin/rc7`）。公開 export として使えるかは未確認。
- 【確認】v1 の `snapshot.json` は DDL ベース形式に変わった（https://orm.drizzle.team/docs/upgrade-v1）。PostgreSQL は初回が全量・以降が差分とあるが、SQLite の snapshot が全量か差分かは未確認。
- 【確認】Better Auth CLI の Drizzle 生成器は v1 形式の `relations(...)` を出力する（`ba@b4d177e:packages/cli/src/generators/drizzle.ts:568`）。`defineRelations` 出力は CLI ソースに見当たらない。relations v2 用には別 adapter `@better-auth/drizzle-adapter/relations-v2` がある（`ba:docs/content/docs/adapters/drizzle.mdx:250-308`、`packages/drizzle-adapter/package.json:48-51`）。

### 1.12 Better Auth + Drizzle + D1

- 【確認】adapter は `@better-auth/drizzle-adapter` として分離。`drizzleAdapter(db, { provider: "sqlite" })`。schema 生成は `npx auth@latest generate`、適用は Drizzle Kit 側。`ba:docs/content/docs/adapters/drizzle.mdx`。
- 【確認】adapter ソースに D1 固有処理（`meta.changes` の正規化）があり D1 利用を想定（`ba:packages/drizzle-adapter/src/drizzle-adapter.ts:66,116-117`）。
- 【確認】プログラム的 migration `getMigrations` は Kysely adapter 専用で Drizzle adapter では使えない。D1 + Drizzle は Drizzle の d1-http ガイドを参照と案内。`ba:docs/content/docs/concepts/database.mdx:51-121`。
- 【確認】CLI は `cloudflare:workers` 等の仮想モジュールを stub して auth 設定を読み込む（`ba:docs/content/docs/concepts/cli.mdx:210`）。= CLI は設定コードを実行する。
- 【確認】core schema は user / session / account / verification（`ba:docs/content/docs/concepts/database.mdx:326-523`）。CLI 生成の SQLite 日付列は `integer({ mode: "timestamp_ms" })`。`usePlural`、`modelName`、`fields` で名前変更可。
- 【確認】`advanced.database.joins: true` は Drizzle の relations 定義を adapter に渡す必要がある。
- 【確認】Google provider: redirect URI は `<baseURL>/api/auth/callback/google`。`baseURL` 未設定だと localhost になり `redirect_uri_mismatch`。既定 scope は `email` `profile` `openid`（`disableDefaultScope` で無効化可）。`codeVerifier` 必須（PKCE、欠落時は例外）。`include_granted_scopes=true` を既定送信。`accessType: "offline"` を指定しない限り refresh token を常時取得しない。`ba:docs/content/docs/authentication/google.mdx:13-67,217-246`、`ba:packages/core/src/social-providers/google.ts:161-198`。
- 【確認】`account.encryptOAuthTokens`、`account.storeStateStrategy`（`"database"` で state を verification に保存）等のオプションがある。`ba:docs/content/docs/reference/options.mdx:491-526`。

### 1.13 その他

- 【確認】Cloudflare docs に新 CLI `cf`（設定 `cloudflare.config.ts`、ローカル状態 `.cloudflare/state`）が併記されている。`cf d1 migrations apply/list` は DB UUID 指定で**既定が remote**、`cf d1` に export はまだない。d1_migrations のスキーマと順序規則は wrangler と共通。https://developers.cloudflare.com/d1/reference/migrations/ 、https://developers.cloudflare.com/d1/best-practices/local-development/ 。beta であるとの情報は検索結果（二次情報含む）による。
- 【確認】drizzle-kit の `d1-http` driver: `dialect: 'sqlite'`, `driver: 'd1-http'`, `dbCredentials: { accountId, databaseId, token }`、D1 edit 権限の API token が必要。`migrate` `push` `introspect` `studio` が対象。https://orm.drizzle.team/docs/guides/d1-http-with-drizzle-kit

---

## 2. 根拠となる公式資料（確認日はすべて 2026-12-09）

- https://developers.cloudflare.com/d1/reference/migrations/
- https://developers.cloudflare.com/d1/platform/limits/
- https://developers.cloudflare.com/d1/platform/pricing/
- https://developers.cloudflare.com/d1/reference/time-travel/
- https://developers.cloudflare.com/d1/reference/backups/
- https://developers.cloudflare.com/d1/best-practices/local-development/
- https://developers.cloudflare.com/d1/best-practices/import-export-data/
- https://developers.cloudflare.com/d1/best-practices/read-replication/
- https://developers.cloudflare.com/d1/sql-api/foreign-keys/
- https://developers.cloudflare.com/d1/sql-api/sql-statements/
- https://developers.cloudflare.com/d1/worker-api/d1-database/
- https://developers.cloudflare.com/workers/wrangler/commands/d1/
- https://orm.drizzle.team/docs/connect-cloudflare-d1
- https://orm.drizzle.team/docs/drizzle-kit-generate
- https://orm.drizzle.team/docs/drizzle-kit-migrate
- https://orm.drizzle.team/docs/drizzle-kit-check
- https://orm.drizzle.team/docs/kit-custom-migrations
- https://orm.drizzle.team/docs/upgrade-v1
- https://orm.drizzle.team/docs/v0-v1-changes
- https://orm.drizzle.team/docs/relations-v2
- https://orm.drizzle.team/docs/batch-api
- https://orm.drizzle.team/docs/transactions
- https://orm.drizzle.team/docs/eslint-plugin
- https://orm.drizzle.team/docs/guides/d1-http-with-drizzle-kit
- npm registry（`npm view`）: drizzle-orm, drizzle-kit, eslint-plugin-drizzle, drizzle-seed, wrangler, miniflare, @cloudflare/workers-types, better-auth, @better-auth/drizzle-adapter, @better-auth/cli, auth
- PyPI JSON API: fastapi, uv
- Better Auth docs はリポジトリ内 `docs/content/docs/**`（下記 SHA）を参照

注: WebFetch は小型モデルによる要約を経由するため、上記ページの細部の文言は要約ベース。ソースコード由来の項目は直接確認。

## 3. 参照したリポジトリの commit SHA

| repo | branch | SHA | commit日時 |
|---|---|---|---|
| drizzle-team/drizzle-orm | main | 3bcb6a27ec1f4f1602aeeb0af2f5aec61010d72d | 2026-11-13T16:07:33+02:00 |
| drizzle-team/drizzle-orm | rc7 | 12ecd1893eb95cf0d4b8cab0eee34b71784c741d | 2026-12-08T18:27:28+02:00 |
| drizzle-team/drizzle-orm | beta | fc08ea0691a9d09168dbc2921c24ab279fb929b6 | 2026-12-04T18:17:17+02:00（fetch のみ、内容は未読） |
| cloudflare/workers-sdk | main | 76cde5665573d0089801c0bc734e18d5688ff847 | 2026-12-08T18:00:33Z（sparse checkout） |
| better-auth/better-auth | main | b4d177e06246ad8b41e18eb669ed540b7af4a8ef | 2026-12-09T02:56:57+09:00 |
| cloudflare/workerd | main (HEAD) | d7fcb3b07fe1546eca665bb1cae04f2c65a49b2e | `src/workerd/util/sqlite.c++` 1ファイルのみ raw 取得。commit日時は未取得 |

clone 先: `<scratch>/repos/{drizzle-orm,workers-sdk,better-auth}`。注意: workers-sdk main は wrangler 4.172.0（未リリース）で、npm latest 4.171.1 との差分は未確認。

## 4. 技術的な制約

1. **対話的トランザクション不可**: D1 は BEGIN/SAVEPOINT を拒否。原子性は `batch` のみ。read-modify-write は条件付き UPDATE（楽観ロック列）＋ batch、または DO 側の直列化で設計する必要がある。
2. **Wrangler 履歴に hash がない**: 改変検出・順序改変検出は自前の manifest が必須。
3. **Drizzle Kit の check は改変検出をしない**: `db:check` の「hash、順序、SQL検査、schema drift」は大半が自作。
4. **テーブル再構築 SQL が D1 の FK 仕様と合わない**: Drizzle 生成の `PRAGMA foreign_keys=OFF` は D1 で効かない。cascade 削除は defer でも防げない。
5. **v1 のフォルダ名は生成時刻依存**: 同じ schema 差分でも生成のたびに名前が変わる。`--name` を必須にしても prefix は決定的でない。並行ブランチで順序が時刻で決まる。
6. **Drizzle Kit / Better Auth CLI は利用者コードを実行する**: 設計書10の「importやevalでスキーマを実行しない」は解析エンジンには適用できるが、`db:generate` は不可避的に schema を実行する。
7. **ローカル D1 への整合バックアップ API は SQL ダンプのみ**（`d1 export --local`）。`VACUUM INTO` / `ATTACH` は binding 経由では使えない。virtual table は export 不可。
8. **Time Travel は in-place のみ**（fork 不可、30日/7日）。restore 検証を別DBで行うには export→新DBへ import が必要。
9. **クエリ制限**: bind 100個/クエリ（一括 INSERT の行数×列数に上限）、SQL文 100 KB、行 2 MB、30秒。seed・backfill・import の分割設計に影響。
10. **Free プランは DB 10個**: 利用者ごとの本番 D1（P1）や検証用一時 DB をリモートに作る設計は Paid 前提。
11. **eslint-plugin-drizzle は DB-09 に使えない**。`db.run("...")` の素文字列経路があるため、import 検査だけでは不十分で型情報付き検査が必要。

## 5. 未検証事項

- `--> statement-breakpoint` を含む Drizzle 生成 SQL を Wrangler（local / remote）がそのまま適用できるか。
- `db.transaction()` を D1 で呼んだ際の実際のエラー内容（ローカル Miniflare とリモートで同じか）。
- Drizzle のテーブル再構築 SQL を FK・cascade 付きデータに D1 で適用した結果。
- ローカル D1 の実ファイル名、journal mode、`-wal`/`-shm` の有無。`wrangler dev` 稼働中の `d1 export --local` / `d1 execute --local` の安全性。
- リモートの `d1 migrations apply` における1 migration の原子性（CLI 説明文のみ確認）。「backup will be captured」の実体。
- wrangler 4.171.1（npm latest）と読んだ main（4.172.0）の差分。
- drizzle-kit 0.31.11 に `--explain` / `--hints` 相当があるか。0.31 の rename 確認プロンプトの非 TTY 時の挙動。
- v1 の SQLite `snapshot.json` の具体的スキーマ（全量か差分か）、`_relations`（RQB v1）が v1 で公開 API として残るか。
- Drizzle D1 driver と D1 Sessions API（`withSession`）の併用可否。
- Better Auth 1.7.30 + drizzle-orm 1.0.0-rc.6 + D1 の実動作。CLI 生成 schema が `sql` タグを含むか。
- `cf` CLI の正式な位置づけ・安定時期（公式英語告知を未読）。
- Cloudflare Containers での Python（uv/FastAPI）実行の現行仕様は本調査では未確認（担当領域外の資料 `research/cfdocs/containers-llms*.txt` に python の記載は grep で見つからず）。
- D1 料金・制限の数値は WebFetch 要約経由。契約判断の前に原ページを人が再確認すること。

## 6. 設計書 v0.10 との矛盾・要修正点

| # | 設計書の記述 | 事実 | 影響 |
|---|---|---|---|
| C1 | 9.1「Drizzle出力形式とWranglerのmigrations_dir/migrations_pattern対応をSpikeで検証し、必要なら決定的なSQL整形・配置アダプタ…を実装」 | `migrations_pattern` は wrangler 4.98.0 以降に実在し、公式docsが Drizzle 用設定を掲載。0.31 のフラット出力は既定設定で適合 | 配置アダプタは不要の見込み。Spike は「適合確認」に縮小できる。manifest は別理由（hash）で必要 |
| C2 | 9.1「Drizzle生成メタデータ」、29.5 `migrationHead` | 0.31 は `meta/_journal.json`、v1 は journal なし・フォルダ単位 snapshot | メタデータ構造が採用版で変わる。版を先に決めないと E26 の設計が確定しない |
| C3 | 9.1 `db:check`「Drizzle履歴衝突、hash、順序、SQL検査、schema drift」、DB-01/DB-06 | `drizzle-kit check` は hash・改変・DB 履歴を検査しない。Wrangler 履歴にも hash なし | 設計書の「Wranglerの履歴だけでhash保証がない場合は別manifest」の条件が成立。manifest は必須と確定 |
| C4 | 9.1.1「トランザクション相当の処理はDrizzle Query Builder/Relational Query API」 | D1 では `db.transaction()` は使えない見込み（BEGIN 拒否）。使えるのは `db.batch()` | 「未対応のトランザクション能力を仮定しない」とは整合。ただし `db.transaction` を**禁止 API として検査対象に追加**すべき（DB-09 の負例に未記載） |
| C5 | 9.1.1 / DB-09「生SQL（Drizzleのsqlタグ・rawを含む）…原則禁止」 | `sql` タグは Query Builder 内の式（`set`、default、check、generated 列）で正規に必要。公式例も使用 | 全面禁止は Drizzle の通常利用と衝突。「実行 sink へ渡る `sql`」と「ビルダー内の式」を区別する規則に改める必要あり。schema ファイルの扱いも明記が必要 |
| C6 | 9.1.1「ESLint/TypeScript AST…dependency-cruiser等で検査」 | 既存の公式ルールは where 強制の2つのみ | 全て自作。工数見積りに反映 |
| C7 | 10「利用者コードのimportやevalでスキーマを実行しない」 | `drizzle-kit generate` と `auth generate` は schema / 設定を実行する | 解析エンジン（E14）は AST のみで可。ただし migration 生成経路は実行を伴うため、実行場所（開発 Sandbox 内のみ）を設計書に明記すべき |
| C8 | 10.1「relations()による論理的関係」 | v1 は `defineRelations`（v2）が正、docs は RQB v1 を「removed」と記載。Better Auth CLI は v1 `relations()` を生成 | 採用版により解析対象の構文が変わる。v1 採用時は Better Auth 生成 schema と relations-v2 adapter の整合が課題 |
| C9 | 9.1「破壊的変更…テーブル再構築」 | Drizzle の再構築 SQL は D1 の FK 仕様下で子の行を消す可能性（推測、Spike S3） | 危険判定に「FK 参照される側のテーブル再構築」を明示的な最重要カテゴリとして追加すべき |
| C10 | 9.1 `db:backup / db:restore`、29.5「DBの整合backup」 | 公式に確認できた整合 backup 経路は `d1 export --local`（SQL ダンプ）のみ。virtual table 不可 | `dbDigest` はバイナリファイルの hash ではなくダンプの hash になる。ダンプの決定性（行順）は未検証。FTS5 を使うモジュールは保存不可 |
| C11 | 9.1「本番Time Travel/復元方式」、「バックアップ/復元可能性確認」 | Time Travel は in-place のみ、fork 不可、restore は実行中クエリをキャンセル | 「復元可能性確認」を別DBで行うなら export→import が必要。手順に反映 |
| C12 | 9 節 `verification` 等「Better Auth固定版の公式schema」、8.1 | CLI は `auth`（旧 `@better-auth/cli` は 1.4.21 で停滞）。adapter は別パッケージ | 依存名・コマンド名を設計書・Issue に反映 |
| C13 | 9.1 実装例 `wrangler d1 migrations apply DB --local` | 公式は binding 名より database 名の使用を推奨。新 `cf` CLI は既定 remote | 標準コマンドは wrangler に固定し、`--local` を常に明示。`cf` は採用しない旨を ADR に |

## 7. 推奨する解決方法

1. **Drizzle の版を先に決める（人間承認）**。選択肢:
   - A. 0.45.4 / 0.31.11（npm latest、フラット形式、journal あり、RQB v1）。Wrangler 既定設定で適合。将来 `drizzle-kit up` による形式変換が全生成プロジェクトに必要。
   - B. 1.0.0-rc.6 を exact pin（フォルダ形式、`migrations_pattern` 必須 = wrangler >=4.98.0、relations v2、`--explain`/`--hints`/JSON 出力あり）。prerelease であり rc7 ブランチが進行中。
   - 推奨: Spike S1・S5 を A/B 両方で実施し、B が通れば B。理由は、公式docs が既に rc 前提であること、非対話フラグが AI 自律運用（rename 曖昧性の停止と再開）に直接効くこと、後からの形式移行コストを避けられること。B が Better Auth 連携で失敗した場合は A。
2. **適用は Wrangler に一本化し、Drizzle migrator / `drizzle-kit migrate` / `push` を禁止**（設計書どおり）。`__drizzle_migrations` テーブルが存在したら drift として検出。
3. **migration manifest を自前で持つ**: `{name（d1_migrations.name と同一文字列）, sha256(migration.sql), sha256(snapshot), 生成ツール版, 親}` を Git 管理。`db:check` は (a) manifest と実ファイルの hash 照合、(b) `d1_migrations` の name 列が manifest の接頭列であること、(c) 順序、(d) `drizzle-kit check`、を行う。
4. **生成は `--name` 必須**、生成後に manifest へ追記するラッパー（`db:generate`）を通す。v1 の時刻 prefix は「決定的でない」ことを受け入れ、決定性は manifest の hash で担保する。
5. **テーブル再構築の後処理**: 生成 SQL に `PRAGMA foreign_keys=OFF` を検出したら危険に分類し、一時 DB で「適用前後の全テーブル行数・`PRAGMA foreign_key_check`」を比較。必要なら custom migration で `PRAGMA defer_foreign_keys = on` 方式へ書き換える手順を Skill 化（S3 の結果次第）。
6. **トランザクション方針**: `db.batch()` と条件付き更新を標準パターンとして Repository テンプレートに実装。`db.transaction` は lint で禁止。Better Auth adapter は `transaction: false`（既定）を明示。
7. **DB-09 の検査設計（typed lint）**:
   - 型情報付き ESLint カスタムルール（typescript-eslint の parser services）で、受け手の型が Drizzle DB（`BaseSQLiteDatabase` 派生）である `run/all/get/values/transaction/$client/session` へのアクセスと、型が `D1Database` / `D1PreparedStatement` / `D1DatabaseSession` である値へのメンバーアクセス全般を検出。名前でなく型で判定することで alias・再export・別名 import・ラッパーに強くする。
   - `sql` は「永続化 Adapter と schema ディレクトリ内でのみ import 可、かつ `sql.raw` は例外台帳必須」とする段階的規則。import 境界は dependency-cruiser（`drizzle-orm` と `cloudflare:workers` の env 型を Infrastructure 以外から import 禁止、DB-10）。
   - 限界として報告するもの: `any` / 型アサーション経由、computed access（`db["ru"+"n"]`）、`Reflect`、`eval`、動的 import、`env` 全体を別モジュールへ渡すケース。`any` 経由は `no-unsafe-*` 系を必須化して縮小し、残りは「未解決箇所」として出力。実行時の最終防衛は「Sandbox に本番 binding を渡さない」。
8. **schema 静的解析（10.1）**: TypeScript compiler API / ts-morph で `sqliteTable` 呼出を型解決（import 元が `drizzle-orm/sqlite-core` であること）して抽出。対応範囲を明示: 列ビルダーチェーン（`.notNull() .primaryKey() .unique() .references()`）、第3引数の配列形式とオブジェクト形式、`primaryKey/foreignKey/unique/index/uniqueIndex/check`、`relations()` と `defineRelations()`。`sqliteTableCreator`、スプレッドによる共通列、関数で生成した列、条件分岐は「定数畳み込みできる範囲のみ、他は unsupported 診断」。`snapshot.json` は「生成時点の宣言」の照合用（解析結果の自己検査）に限定し、ソース位置を持たないため主入力にしない。
9. **ローカル backup/restore**: 書込み停止（dev サーバ停止またはロック）→ `wrangler d1 export --local` → ダンプ hash と `d1_migrations` の内容を manifest へ → 復元は新しい `--persist-to` ディレクトリへ `d1 execute --local --file` → `PRAGMA quick_check` / `foreign_key_check` / 行数 / 履歴照合 → 世代切替。稼働中ファイルコピーと外部 sqlite3 による直接操作は採用しない（S4 で裏取り）。
10. **本番**: 事前に `time-travel info` で bookmark を記録 → migration → 失敗時は forward fix を基本、restore は別承認。保持期間超の保管は export→R2。
11. **Better Auth**: `auth@<固定版> generate` で schema を生成し Infrastructure に配置、以後は通常の Drizzle schema として migration 管理。Google は `baseURL` 必須、scope は既定3つのみ、`accessType` 未指定（refresh token を取らない）、`encryptOAuthTokens` の採否を ADR に。
12. **Python**: `ast` で `import` / `from` を走査し禁止モジュール（sqlalchemy, alembic, sqlite3, psycopg, psycopg2, asyncpg, pymysql, aiosqlite, duckdb, peewee, tortoise, databases 等）を拒否。`importlib.import_module` / `__import__` の文字列引数は定数なら検査、非定数は「未解決」報告。加えて `uv.lock` の依存一覧を検査（推移依存で入る標準外ドライバの検出）。`sqlite3` は標準ライブラリなので lock では検出できず AST 検査が必須。

## 8. 必要な Spike

### S1. Drizzle 出力 × Wrangler 適用の適合確認（A/B 両版）
- 目的: 9.1 の Spike を確定させる。
- 手順概要: 固定版で schema v1→v2→v3（列追加、index、複合FK、custom migration）を generate。0.31 は既定設定、v1 は `migrations_pattern`。`wrangler d1 migrations list/apply --local` を空DBと旧版DBに実行。`d1_migrations.name` を記録。breakpoint コメント付き SQL、複数文、再実行（二重適用なし）を確認。
- 合否基準: 全 migration が順序どおり適用、再実行で 0 件、`meta/` と `snapshot.json` が実行されない、途中失敗時に当該 migration のみ rollback され履歴に残らない。
- ブロックする判断: Drizzle 版（A/B）、配置アダプタ要否、manifest の name 形式。E26-01 / E26-02。

### S2. D1 トランザクション挙動
- 目的: `db.transaction()` の実エラーと `db.batch()` の rollback を確認。
- 手順概要: ローカル D1 で `db.transaction`、`db.batch`（途中で UNIQUE 違反）、Better Auth サインイン一連（`transaction` 未指定）を実行。
- 合否基準: transaction は明確なエラー、batch は全体 rollback、Better Auth は正常。
- ブロックする判断: Repository テンプレートの原子性パターン、lint 禁止 API 一覧。E29-01 / E29-02 / E05-G02。

### S3. FK 有効下のテーブル再構築（最優先）
- 目的: Drizzle 生成の再構築 SQL が D1 でデータを失うか。
- 手順概要: 親（被参照）テーブルに列型変更・NOT NULL 追加を行い再構築 SQL を生成。子は `ON DELETE CASCADE` / `RESTRICT` / 既定の3通り、データ投入済み。ローカル D1 に Wrangler で適用し、前後の行数・`foreign_key_check` を比較。`PRAGMA defer_foreign_keys=on` に書き換えた版も試す。
- 合否基準: 子の行数が保持される安全な定型手順が1つ以上確立できること。確立できなければ「被参照テーブルの再構築は常に承認必須＋専用手順」とする。
- ブロックする判断: 危険判定規則（E27-01）、DB-03 / DB-14 の表示内容、custom migration テンプレート。

### S4. ローカル D1 の整合 backup / restore
- 目的: 29.5・9.1 の保存手順を固定版で確定。
- 手順概要: `.wrangler/state/v3/d1` の実ファイル構成を記録。(a) dev 停止中、(b) dev 稼働・書込み中 のそれぞれで `d1 export --local`、別 `--persist-to` へ restore、行数・`quick_check`・履歴照合。ダンプを2回取り hash が一致するか（決定性）。書込み負荷中の失敗・破損有無。
- 合否基準: (a) で復元一致。(b) の可否を明確化（不可なら「停止必須」を仕様化）。ダンプ hash の決定性の有無を記録。
- ブロックする判断: `db:backup` の排他方式、`dbDigest` の定義、RPO 5分案の実現性。E27-01 / E41-01 / E41-02。

### S5. Better Auth × Drizzle（A/B）× D1 × Google
- 目的: 認証スタックの成立確認と schema 確定。
- 手順概要: `auth generate` の出力を確認（relations 形式、`sql` 使用有無、index/unique）。A は標準 adapter、B は `relations-v2` adapter。ローカル D1 でセッション作成・取得、Google OAuth は別担当の実機 Spike と合流。
- 合否基準: 生成 schema が Drizzle Kit で migration 化でき、(provider_id, account_id) 一意制約を追加可能、サインイン〜セッション取得が通る。
- ブロックする判断: Drizzle 版、9 節の論理モデルと実 schema の対応。E05-G01 / E05-G02 / E26-01。

### S6. DB-09 typed lint の回避耐性
- 目的: 検査方式の限界を事前に把握。
- 手順概要: 負例 fixture（alias、再export、別名 import、ラッパー関数、`db.run("...")`、`db.$client.prepare`、`env.DB.exec`、computed access、`as any`）を作り、型ベースのルール試作で検出率を測る。
- 合否基準: `any`/computed 以外の全負例を検出、正例（`set({ n: sql`...` })`、schema の default）を誤検出しない。
- ブロックする判断: 9.1.1 の `sql` 規則の文言（C5）、E29-02 の受入条件。

## 9. 人間の承認が必要な事項

1. Drizzle の採用版（0.45/0.31 stable か 1.0.0-rc.x prerelease か）と固定バージョン。
2. Wrangler / Miniflare / Better Auth / `auth` CLI の固定バージョン（wrangler は >=4.98.0 が条件になる場合あり）。`cf` CLI を採用しない判断。
3. 9.1.1 の文言変更（C5）: `sql` タグを「ビルダー内の式」として限定許可するか、全面禁止を維持して例外台帳で運用するか。
4. `db.transaction` を禁止 API に加えること（C4）。
5. 被参照テーブル再構築を常に承認必須とするか（S3 結果後）。
6. ローカル backup で「dev サーバ停止必須」を受け入れるか（S4 結果後）。RPO 5分案への影響。
7. Workers プラン（Free は D1 10個・Time Travel 7日。Paid 前提にするか）。
8. Google OAuth: scope を既定3つに限定、refresh token 不取得、`encryptOAuthTokens` の採否。
9. FTS5 等 virtual table を標準テンプレート・公式モジュールで禁止するか（export 不可のため）。

## 10. Issue 計画への具体的提案

### 既存 Sub-issue の修正

- **E26-01（管理DB migration・空DB/upgrade）**
  - 依存に新規 Spike（下記 E26-S1）を追加。
  - 受入条件に追加: wrangler.jsonc の `migrations_dir`（v1 採用時は `migrations_pattern`）を明示、`d1_migrations.name` と manifest の name が一致、`__drizzle_migrations` が存在しない。
- **E26-02（生成アプリ migrationコマンド・hash検証）**
  - 「hash検証」の実体を明記: Wrangler・Drizzle Kit とも hash を持たないため、自前 manifest（name / sha256 / ツール版）と `db:check` を実装。
  - `db:generate` は `--name` 必須、v1 採用時は `--output json` と `--hints-file` による非対話運用を受入条件に。
  - 分割提案: E26-02a「manifest・db:check」/ E26-02b「db:generate・db:status・db:migrate:local ラッパー」。
- **E27-01（危険migration判定・開発DB復元fixture）**
  - 依存に E26-S3（FK再構築）と E26-S4（backup）を追加。
  - 受入条件に追加: `PRAGMA foreign_keys=OFF` を含む生成 SQL を危険分類、被参照テーブル再構築の fixture（CASCADE 子あり）で行数保持を検証、復元は別 `--persist-to` へ展開して検証後に切替。
  - 規模が大きいため分割提案: E27-01a「危険判定（SQL解析＋一時DB試験）」/ E27-01b「db:backup・db:restore（export/execute、排他、検証）」。
- **E29-01（Drizzle Repositoryと永続化境界）**
  - 受入条件に追加: 原子性は `db.batch()` と条件付き更新で実装、`db.transaction` 不使用。Better Auth adapter は `transaction: false` を明示。
- **E29-02（禁止SQL・driver・import解析）**
  - 依存に E29-S6 を追加。
  - 検出対象を明記: `db.run/all/get/values`（文字列・`sql` とも）、`db.transaction`、`db.$client`、`db.session`、`sql.raw`、`D1Database` / `D1PreparedStatement` / `D1DatabaseSession` 型の全メンバーアクセス、永続化境界外での `sql` import。
  - 「eslint-plugin-drizzle では不可、型情報付きカスタムルールを自作」を範囲に明記。正例 fixture（ビルダー内 `sql` 式）を追加。
- **E29-03（Python DB非依存検査）**: AST import 検査に加え `uv.lock` 検査を受入条件に。`sqlite3`（標準ライブラリ）の負例を必須化。
- **E29-04（SQL例外・migration境界）**: custom migration（`generate --custom`）を例外台帳の対象に含め、manifest に `type: custom` と理由を記録。
- **E14-01（Drizzle ER図・introspection差分）**
  - 受入条件に対応構文の一覧を明記（7.8 の範囲）。`relations()` と `defineRelations()` のどちらを対象とするかは Drizzle 版決定に依存 → 依存に E26-S1 を追加。
  - introspection は D1 がサポートする PRAGMA（`table_list` `table_xinfo` `index_list` `index_xinfo` `foreign_key_list`）と `sqlite_master` のみを使用。これは「読み取り専用DB introspection」の SQL 例外として E29-04 の台帳に登録（依存追加）。
- **E05-G01 / E05-G02**
  - CLI 名を `auth`（`npx auth@<固定版> generate`）、adapter を `@better-auth/drizzle-adapter` に修正。
  - E05-G02 の受入条件に: 生成 schema を Drizzle migration として管理、`baseURL` 設定、既定 scope のみ、`accessType` 未指定。依存に E26-S5 を追加。
- **E41-01（module保存manifestと整合backup）**
  - `dbDigest` を「`d1 export --local` ダンプの sha256（決定性は S4 で確認）」、`migrationHead` を「`d1_migrations` の最終 name + manifest hash」と定義。virtual table を含む DB は保存失敗として扱う負例を追加。
- **E41-02（復元・世代切替・障害注入）**: 復元検証に `PRAGMA quick_check` と `foreign_key_check` を使用（`integrity_check` は D1 のサポート一覧にない）。

### 新規 Issue 案

| ID案 | タイトル | 範囲 | 受入条件 | 依存 |
|---|---|---|---|---|
| E26-S1 | Spike: Drizzle版選定とWrangler適用適合 | S1（A/B 両版） | S1 の合否基準を満たす証跡、採用版 ADR 案 | E03-01 |
| E26-S2 | Spike: D1トランザクション/batch挙動 | S2 | エラー内容・rollback の実測ログ、Repository 原子性パターン案 | E26-S1 |
| E26-S3 | Spike: FK有効下のテーブル再構築 | S3 | 行数保持できる定型手順、または承認必須化の ADR 案 | E26-S1 |
| E26-S4 | Spike: ローカルD1整合backup/restore | S4 | ファイル構成・稼働中可否・ダンプ決定性の実測、`db:backup` 仕様案 | E26-S1 |
| E26-S5 | Spike: Better Auth×Drizzle×D1 schema | S5 | 生成 schema と migration、サインイン成立ログ | E26-S1 |
| E29-S6 | Spike: 型ベース禁止API検査の試作と限界 | S6 | 負例/正例 fixture の検出結果表、9.1.1 文言修正案 | E26-S1 |
| E26-03 | ADR: DBツールチェーン固定版と禁止コマンド | drizzle-orm / drizzle-kit / wrangler / better-auth / auth の exact pin、`push`・`drizzle-kit migrate`・Drizzle migrator・`cf` の禁止、更新手順 | lockfile と CI の版検査、禁止コマンドを scripts と Hooks で拒否 | E26-S1, E26-S5 |
| E25 配下（P1） | 本番D1 migration runbook | bookmark 記録→適用→検証、Time Travel restore の承認手順、export→R2 の長期保管 | staging で restore と取り消しを実施した証跡 | E26-02, E27-01 |

依存の変更まとめ: E26-01 / E26-02 → E26-S1。E27-01 → E26-S3, E26-S4。E29-01 → E26-S2。E29-02 → E29-S6。E05-G02 → E26-S5。E14-01 → E26-S1, E29-04。E41-01 → E26-S4。

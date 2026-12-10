# @katastudio/control-adapters

Studioのローカルサーバの永続化（Infrastructure）。Studio本体（PolyForm Noncommercial 1.0.0、`LICENSING.md`）。Issue E26-01、設計書§9・§9.1、ADR-016（2026-12-10追記）、ADR-050。

現時点の内容は **Studio管理DB** のDrizzle schema、バージョン付きmigration、その適用器である。Repository実装（`@katastudio/control-application` のPortの具象）は後続Issueで追加する。

## Studio管理DB

- 利用者のPC上のSQLiteファイル `<Studioのデータフォルダ>/management.sqlite`。Node 26の `node:sqlite`（`DatabaseSync`）と drizzle-orm 1.0.0-rc.6 の `drizzle-orm/node-sqlite` で開く。D1・Wranglerは使わない。生成アプリのローカルD1とは別ファイル・別履歴で、生成アプリ・テンプレートへ名前も資格情報も渡さない（`test/boundary.test.ts`）。
- データフォルダは0700、DBファイルは0600で作る。既存のものが他の利用者から読める・symlink・他の利用者の所有のときは、権限を変えずに拒否する（脅威モデルT-31、`src/db/open.ts`）。
- 開くだけではDDLを実行しない。migrationの適用は明示的な操作（`applyMigrations`）で、Studioがそれを利用者に示す方法（適用前の復元点を含む）はE19-01・E04-03・E27-02で決める。

### テーブル（`src/db/schema.ts`）

| table | 役割 |
|---|---|
| `projects` | プロジェクト台帳（脅威モデル§5）。Studioが作成したプロジェクトだけを登録し、Studioは登録の無いフォルダを開かない。`root_path` は絶対パスで一意（論理削除した行とも重複不可） |
| `workspaces` | ローカルの開発環境の状態（control-domainの `WorkspaceState`、`StoredWorkspace.version`）。プロジェクトごとに `deleted` 以外は1件 |
| `idempotency_keys` | control-domainの `IdempotencyRecord`。(owner, operation, key) が主キー、応答はJSON |
| `audit_events` | 操作の監査記録。コードのみ（本文・出力・パス・秘密を入れない） |

規約: IDはアプリが決めるopaqueな文字列、時刻はUTCのepochミリ秒（INTEGER）、FKはRESTRICT（CASCADEしない）、プロジェクトは論理削除。金額の列は無い（費用・quotaはホスト提供専用でdeferred）。認証テーブルは無い（Studioにログインが無い。E05-G02はdeferred）。

注意（実測）: SQLiteはINTEGER以外の単一列主キーにNULLを許し、drizzle-kit 1.0.0-rc.6は `.notNull()` を付けても `text PRIMARY KEY` にNOT NULLを出力しない。そのため各表の `<table>_id_check` で `id IS NOT NULL` を検査する。

### migration

```
migrations/
  <YYYYMMDDhhmmss>_<name>/migration.sql   drizzle-kit 1.0.0-rc.6 が生成（手で書き換えない）
  <YYYYMMDDhhmmss>_<name>/snapshot.json
  manifest.json                             名前・順序・SHA-256・生成器の版
```

変更手順: `src/db/schema.ts` を直す → `npm run db:generate -w @katastudio/control-adapters -- --name <name>` → `npm run db:manifest -w @katastudio/control-adapters` → `test/fixtures/upgrade/<migration名>.sql`（その版の合成データ）を追加 → `npm test`。

適用器（`src/db/migrator.ts`）の規則:

- 適用履歴は `__studio_migrations`（name・sha256・applied_at）。Drizzleのmigrator（`__drizzle_migrations`）と `drizzle-kit push` は使わない。
- 次のときは何も適用せず `MigrationRefusedError`: manifestと違う（改変・削除・順序変更・未登録の追加）、同じ秒の時刻プレフィックスが2件（ADR-016条件(1)）、自動適用しない文を含む（`DROP TABLE`・`__new_` 表・`PRAGMA foreign_keys`・`REPLACE`・FK定義の `ON DELETE` 以外の `DELETE`・表の改名。ADR-016条件(3)）、transaction制御文（文頭の `BEGIN`・`END`・`COMMIT`・`ROLLBACK`・`SAVEPOINT`・`RELEASE`）、DBの適用済みmigrationのhashがファイルと違う、DBにこの版の知らないmigrationがある（新しいStudioのDB）。
- migrationは1件ずつ `BEGIN IMMEDIATE` のtransactionで、本文・`foreign_key_check`・履歴行をまとめて適用する。失敗すると `MigrationFailedError`（`applied`＝この実行で適用済み、`failed`＝全体を取り消した1件、`notAttempted`＝未実行）。 本文の実行中はSQLiteのauthorizerでtransaction制御文を拒否し、履歴行の前にtransactionが開いたままか確認するので、手書きのmigrationでも一部だけが確定することはない。
- 再実行は何も変えない（DDL・履歴行を追加しない）。

開発用コマンド（`src/db/cli.ts`）: `npm run db:check`（migrationの検査）、`node src/db/cli.ts status|migrate --data-dir <dir>`。

### 試験

| ファイル | 内容 |
|---|---|
| `test/migrator.test.ts` | 空DBへの全適用とschemaの一致（AT01）、再適用（AT02）、各旧版からのupgradeと行の保持（AT03）、途中の失敗、各拒否 |
| `test/schema.test.ts` | FK・一意・CHECK、control-domainとの値の一致、drizzle-kit generate が差分なし（schemaとmigrationの同期） |
| `test/open.test.ts` | 0700／0600、拒否、開くだけでDDLしない |
| `test/boundary.test.ts` | MITパッケージ（生成アプリ側）が管理DBの名前・本パッケージを参照しない |
| `test/cli.test.ts` | 開発用コマンド |

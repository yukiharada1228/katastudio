# @katastudio/analyzer-db

DrizzleのschemaのAnalyzer（Issue E14-01、ADR-008）。Drizzleの静的な宣言から、対象コードを実行せずに table・column・主キー・FK・unique・not-null・SQL型を抽出し、`relations()`／`defineRelations()` による論理的な関係を物理FKと別の辺として出す。MIT（`LICENSING.md`。生成アプリが依存するもの）。設計書§10.1・§10.4、ADR-008・ADR-052。

依存は `@katastudio/graph-contract`（グラフ契約）、`@katastudio/analyzer-core`（列挙・revision・golden・訪問順の決定性）、`ts6`（`npm:typescript@6.0.3`。`packages/analyzer-ts` と同じくADR-052のとおり別名で完全一致に固定する。`ts6` と TypeScript 7 の `tsc` の衝突は `packages/analyzer-ts/README.md`）。scriptは `tsc` を名前で呼ばず `node ../../node_modules/@typescript/native/bin/tsc` を使う（`npm run check:toolchain`）。

## 使い方

```ts
import { extractDbSchema, toDbGraph } from '@katastudio/analyzer-db';

const report = extractDbSchema(projectRoot, { schema: ['apps/api/src/db-schema.ts'] }); // schema省略時はルート全体
report.tables;      // table・column・制約（複合キーは列の順序を保つ）
report.relations;   // 論理関係（physicalForeignKey: 物理FKが裏付けるか）
report.diagnostics; // unsupported 等。推測した値は出さない
const graph = toDbGraph(report); // graph-contract の GraphEnvelope（schemaVersion 1）
```

- 入力はプロジェクトのルートと、任意のschemaの入口（ファイルまたはディレクトリ。drizzle.configの `schema` に相当）。既定はルート以下の全TypeScriptファイル（analyzer-coreの列挙。symlinkを辿らず、`node_modules` 等の既定の除外に従う）。入口から相対importで届くファイル（別ファイルの列helper等）も読む。
- TS6のProgramを、lib・`types`・解析対象のtsconfigを使わずに作る。相対指定子だけを、ルート内・symlinkでないTypeScriptファイルへ解決する。三重スラッシュ指令（`/// <reference path>`・`<reference types>`・`<reference lib>`）は辿らず、compiler host自体も（getSourceFile・fileExists・readFile）ルート外・`node_modules` 配下・symlink経由のファイルを拒否する。裸の指定子（`drizzle-orm/sqlite-core`）は解決せず、Drizzleの関数はそれを束縛するimportの指定子の文字列で判定する。そのため結果は対象プロジェクトのtsconfigやnode_modulesの導入状態に依存しない。tsconfigの `paths` によるalias経由のhelperは解決されず、unsupportedとして報告される（残余リスク）。
- 対象コードはimport・実行・evalしない（試験: 実行されると印を書くschemaで印が作られない）。

## 対象とする宣言（drizzle-orm 1.0.0-rc.6 の sqlite-core）

| 宣言 | 扱い |
|---|---|
| `const x = sqliteTable('name', columns, extra?)`（`export` の有無、`import * as s` の `s.sqliteTable` を含む） | table。名前が文字列リテラルでない、const宣言の初期化子でない場合は `db.unsupported-table` |
| columns: オブジェクトリテラル、`(t) => ({ ... t.integer() })`、オブジェクトリテラルを持つconst、引数なしで呼ぶ引数0個の関数（宣言・arrow。本体が1つのreturnまたは式）、それらのspread、別ファイルからのimport・`export *` 経由 | 列。starterの `mutationReceiptColumns()` はこの形 |
| 引数を取る関数、`Object.fromEntries` 等の式、computed key、メソッド | `db.unsupported-columns`。その部分の列は出さず、table の `columnsComplete` を false にする |
| 列: `integer`／`int`／`text`／`real`／`numeric`／`blob`（名前の省略はkeyを名前とする。`sqliteTable` にはcasingが無い） | SQL型はdrizzleの `getSQLType()` と同じ（`text` は `length` 付きで `text(n)`）。`mode`・`enum` はリテラルのとき記録 |
| `.notNull()`、`.primaryKey({ autoIncrement })`（notNullも立つ）、`.unique(name?)`、`.references(() => t.c, { onDelete, onUpdate })`、`.default`／`$default`／`$defaultFn`、`$type`、`$onUpdate(Fn)`、`generatedAlwaysAs` | 対応。それ以外のメソッドは `db.unsupported-modifier` で、その列の notNull・primaryKey・unique を不明（graphでnull）にする |
| extra（配列形式と旧オブジェクト形式）: `primaryKey({ columns, name })`／`primaryKey(a, b)`、`foreignKey({ columns, foreignColumns, name }).onDelete().onUpdate()`、`unique(name).on(...)`、`index(name).on(...).where()`、`uniqueIndex(...)`、`check(name, sql)` | 制約。読めない要素は `db.unsupported-constraint` で、tableの `constraintsComplete` を false にする |
| `relations(table, ({ one, many }) => ({ ... }))`（`drizzle-orm/_relations`、1.0より前の `drizzle-orm`） | 論理関係。`fields`・`references`・`relationName` |
| `defineRelations(schema, (r) => ({ t: { k: r.one.u({ from, to, alias }) } }))`（`drizzle-orm`。schemaは `import * as` かオブジェクトリテラル） | 論理関係。`through()` 等の式は `db.unsupported-relation`（関係自体は出し、fieldsをnullにする） |
| `sqliteTableCreator`、`snakeCase.table`／`camelCase.table`、pg-core・mysql-core等の他方言、`defineRelationsPart` | 解析しない（診断を出す） |

参照の解決（FKの参照先、relationsの表、helper）は型検査器のsymbol解決（import・re-exportを辿る）で行う。参照先のtableが無い・列が無いFKは `unresolved`（symbol-not-found）、静的に決まらない参照は `unknown` として辺に残す（黙って落とさない）。

## 出力

### schema report（`extractDbSchema`）

`DbSchemaReport`（`src/types.ts`）。table（宣言順の列、`primaryKeys`・`uniques`・`foreignKeys`・`indexes`・`checks` を宣言順に）、relations、diagnostics、files、revision。名前（PK・FK・unique）は明示されたものだけを入れ、drizzleが導出する既定名は入れない（null）。

ファイルの状態: 構文エラーは `failed`。drizzle-ormをimportするファイルに構文エラーがあれば、schemaは不明として全体を `failed: true` にし、tableを1つも出さない（tableが黙って欠けたschemaを出さない）。drizzle-ormをimportしないファイルの構文エラーは、そのファイルだけ `failed`（graphは `partial`）。

### graph（`toDbGraph`）

| 要素 | 内容 |
|---|---|
| `file` → `db-table` → `db-column`（`contains`） | IDは `db-table:<path>#<変数名>`、`db-column:<tableのpath>#<変数名>.<key>`。列のevidenceは宣言の場所（helperなら別ファイル） |
| `foreign-key`（db-column → db-column、子→親） | 物理FK。列の組ごとに1本。複合FKは同じ `constraintName` を持つ複数の辺（既定名のときはnull） |
| `relation`（db-table → db-table、owner → target） | 論理関係。物理FKとは別の辺種別で、物理FKの有無にかかわらず出る |

列の属性: `primaryKey` は列の `.primaryKey()` とtableの主キーに含まれる列で true。`unique` は単一列のunique（列の `.unique()`、`unique().on(c)`、部分でない `uniqueIndex().on(c)`）だけで true（複合uniqueの列は単独ではuniqueでない）。`notNull` はdrizzleの宣言どおり。決められない値はnull（未知のメソッドを呼ぶ列、制約を読み切れないtableの false）。

契約の不足（`db.contract-gap` で報告する）: schemaVersion 1には制約のnodeが無いため、複合キーの列順と複合uniqueはschema reportにだけある。同じ2つのtableを結ぶ関係が複数あり種類・名前が異なるとき、relationの辺は1本（keyの昇順で最初のもの）になる。SQL識別子でないtable名・列名はnodeにできない。

## 試験

- `test/golden.test.ts`: `tests/fixtures/analyzer/composite-fk`・`db-drift`（§10.4。db-driftは宣言側だけ。実DBとの差分はE14-02）と `tests/fixtures/analyzer-db/*` の、schema report（`expected/analyzer-db.schema.golden.json`）とgraph（`expected/analyzer-db.graph.golden.json`）。訪問順を変えた10回（graphは3回）で同一出力。更新は `UPDATE_GOLDEN=1 npm test --workspace packages/analyzer-db`（CIでは拒否）で、差分を確認してcommitする
- `test/cases.test.ts`: 受入試験 E14-01-AT01〜AT03 とTest Plan（正常・境界・失敗・security）
- `test/starter.test.ts`: `packages/starter` の初期schema（table 0件）とbooking fixture（3 table、`mutation-receipts.ts` のhelper経由の列、`booking_changes` のFK）

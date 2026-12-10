# @katastudio/eslint-plugin-kata

KataStudioのESLintルール。E29-02: ADR-019（Drizzle必須・生SQL例外・永続化依存境界・静的検査の限界）の **型情報つき静的検査**（禁止API、`sql` タグの許容形、DB driverの直接利用、未解決の報告、例外レジストリv1）と、E16-01の規則評価を使う **ORM層境界** の検査。MIT（`LICENSING.md`。生成アプリが依存するもの）。試作は `spikes/e29-07`（E29-07）で、判定の中身はそこから移した。

検査対象のコードは読み込まない（import・実行・evalしない）。typescript-eslintが作ったTypeScript Programの型とシンボルで判定し、識別子名では判定しない。同じ入力からは同じ所見を出す（試験で確認）。

## TypeScriptの版

- ルールは typescript-eslint と **同じ** `typescript` モジュール（TypeScript 6のJS API。このリポジトリとstarterでは `typescript` = `npm:@typescript/typescript6@6.0.2`）を使う。そのため `typescript` と `eslint` は peerDependencies。TypeScript 7（`@typescript/native`）にはJSのchecker APIが無く、このルールは動かない（ADR-019 RISK、ADR-052）
- 型検査とbuildはTypeScript 7をパスで呼ぶ（`node ../../node_modules/@typescript/native/bin/tsc`。`npm run check:toolchain` の規則）
- `ts.TokenFlags.ContainsInvalidEscape` は公開の型定義に無いため、実行時の値（無ければ 2048、TS 6.0の `1 << 11`）を使う。版を上げるときは `test/sql-form.test.ts` と fixture の再検証が要る

## 使い方（flat config）

```js
import { dbPolicy } from '@katastudio/eslint-plugin-kata';

export default [
  // …typescript-eslint（型情報つき: parserOptions.project または projectService）…
  ...dbPolicy({
    files: ['apps/api/src/**/*.ts', 'packages/**/*.ts'],
    ignores: ['**/*.test.ts'],
    persistence: { files: ['packages/modules/*/adapters/**/*.ts', 'packages/platform/db/**/*.ts'], ignores: ['packages/modules/*/adapters/router.ts'] },
    schema: { files: ['packages/modules/*/adapters/schema.ts'] },
    compositionRoot: { files: ['apps/api/src/composition.ts'] },
    // 例外レジストリ（任意）。today は必須（プラグインは時計を読まない）
    registry: JSON.parse(readFileSync('db-policy-exceptions.json', 'utf8')),
    today: '2026-12-10',
  }),
];
```

`dbPolicy` は、全ルールを `error` で有効にするブロックと、ファイルの層（`settings['db-policy'].layer`: `app`・`persistence`・`schema`・`composition`）を決めるブロックを返す。後のブロックが勝つ（persistence → schema → composition root）。`*.d.ts` は常に対象外。プラグインは名前空間 `db-policy` で登録され、ルールIDは `db-policy/<名前>`（例外レジストリの `rules` に書くID）。

**db-policyとして実行するときは `linterOptions.noInlineConfig: true`（または `--no-inline-config`）にする。** ESLintは `// eslint-disable` の注釈でルールを止められ、プラグインからはそれを禁止できない（下の「限界」）。

## ルール

| ルールID | 内容（ADR-019） | 例外で免除 |
|---|---|---|
| `db-policy/driver-import` | DB driver（node:sqlite・better-sqlite3・sqlite3・bun:sqlite・@libsql/client・pg・postgres・mysql2・miniflare・wrangler等）と drizzle-orm の driver entry。`drizzle-orm/d1` は composition root だけ。import宣言・export from・動的import・`import x = require`・`require`／`module.require`・`process.getBuiltinModule`・`createRequire(…)(…)` の文字列リテラル指定子（D-2 (e)） | 可 |
| `db-policy/d1-binding-access` | D1 binding（D1Database・D1DatabaseSession・D1PreparedStatement）のメンバーアクセスと分割代入（D-2 (a)） | 可 |
| `db-policy/d1-binding-escape` | D1 bindingを composition root の `drizzle()` 以外へ渡すこと（D-2 (a)） | 不可 |
| `db-policy/db-forbidden-member` | Drizzle DBの許可リスト外のメンバー（transaction・run・all・get・values・$client・session・dialect・_ 等。D-2 (b)） | 可（transaction・$client は不可） |
| `db-policy/composition-query` | composition root での DBメンバーの利用と、`drizzle-orm/d1` 以外の drizzle-orm の import（E29-01の追記 (4)） | 可 |
| `db-policy/sql-helper` | `sql.raw`・`sql.identifier`・`sql.join`・`sql.empty`・`sql.fromList`・`sql.comment`・`name()`・`.getSQL()`・SQLの `.append()`（D-2 (c)） | 可（sql.raw は不可） |
| `db-policy/sql-escape` | `sql` を値として使うこと（別名・関数呼出・引数渡し）、`new SQL()`・`new Name()`・`new StringChunk()`（D-2 (c)(d)） | 不可 |
| `db-policy/sql-layer` | 永続化アダプタ・Drizzle schema 以外の `sql` 断片（D-3） | 不可 |
| `db-policy/sql-statement` | 文・句のキーワード、CASTの外の AS（D-3） | 可 |
| `db-policy/sql-forbidden-token` | `;` `--` `/*` `"` `` ` `` `[` `]` `?` `:` `@` `$` `.`、未終端の文字列、ソース上のバックスラッシュ（D-3） | 可 |
| `db-policy/sql-unsupported-function` | 許可リスト外の関数（D-3） | 可 |
| `db-policy/sql-bare-identifier` | 裸の識別子（D-3） | 可 |
| `db-policy/sql-db-clock` | `'now'`・`'localtime'`・`'utc'`（schemaのDEFAULTを除く。D-4） | 可 |
| `db-policy/sql-replaceable` | 式Eにも定数Kにも当たらない断片（D-3） | 不可 |
| `db-policy/sql-interpolation` | 列・SQL・placeholder・primitive 以外の補間（D-3） | 可 |
| `db-policy/unresolved` | 解決できないもの: DB・D1 binding（またはそれを公開プロパティ2段・配列に持つ値）が自分の型でない宣言型へ流れること（any／unknown・他の型へのcast、変数の型注釈、代入先、戻り値の型、プロパティ、オブジェクト・配列リテラル、spread `{ ...db }`）、DBを非DB型の引数へ渡すこと、計算キー、rest分割代入、非リテラルのローダー、ローダーを値として扱うこと、eval・new Function、any／unknown型の補間、**型情報の無いファイル**（D-6） | 不可 |

所見は ESLint のメッセージ（ruleId・行・列・終了位置）で、本文は `<説明> [api: <API>]`。APIは例外レジストリの `apis` と照合する値（`D1.prepare`、`db.transaction`、`node:sqlite`、`keyword:SELECT` 等）。メッセージは文字列リテラルの中身・パスを含めない（試験でcanaryと絶対パスが出ないことを確認。SQLのキーワード・関数名・識別子名は出す）。

## ORM層境界（`@katastudio/eslint-plugin-kata/orm-boundary`）

Domain・Application・Presentation から ORM・DB driver・永続化コードへの依存（型のみのimportを含む）は、ESLintルールでは検査しない。依存解析を二重に実装しないため、E16-01の規則評価（`@katastudio/analyzer-ts` の `checkArchitecture`、`architecture/rules.json`）を実行し、永続化に関わる診断だけを選ぶ。

```ts
import { checkOrmBoundary } from '@katastudio/eslint-plugin-kata/orm-boundary';
const r = checkOrmBoundary(projectRoot, { today: '2026-12-10', tsconfig: 'tsconfig.architecture.json' });
if (!r.ok) r.issues;   // rules.json が不正: 何も検査していない＝不合格
else r.findings;       // reason: orm-package | binding-package | persistence-file | binding-file | unresolved
```

- `orm-package`: 外部パッケージへの違反辺のうち、drizzle-orm・drizzle-kit・DB driver への辺
- `binding-package`: DB binding の型のパッケージ（`@cloudflare/workers-types`。D1Database等）への違反辺。bindingsファイル自身からの辺は除く（その層が型パッケージを使ってよいかは E16-01 の externals の問題）
- `binding-file`: アプリの binding を宣言するファイル（既定 `apps/api/src/bindings.ts`・`apps/api/src/worker-configuration.d.ts`。`bindingFiles` で変更）への違反辺
- `persistence-file`: 永続化の層（既定 `adapter`・`db-schema`・`composition`。`persistenceLayers` で変更）のファイルへの違反辺
- `unresolved`: E16-01の `unknown` の診断の全て（解決できないimportはORMへの依存を隠しうるので合格にしない）

ESLintのエントリ（`.`）はAnalyzerを読み込まない。

## 例外レジストリ（ADR-019 D-5、version 1）

`db-policy-exceptions.json` の書式と検証は `validateRegistry`、照合は `findException`（file・ルールID・APIの3つの一致）。プラグインは **有効なエントリ** に一致する所見だけを報告しない。不備・期限切れのエントリは何も免除しない（その所見はlintで失敗する）。`unresolved`・`sql-escape`・`sql-replaceable`・`sql-layer`・`d1-binding-escape` と `db.transaction`・`sql.raw`・`db.$client` は、エントリに書いても一致しない。

プラグインがしないこと: 不備・期限切れ・未使用のエントリでの失敗。未使用は全ファイルの実行後にしか分からないため、実行全体を見る E29-04（例外管理）・E29-05（`db:policy`）が `validateRegistry`・`unusedEntries` を使って行う。

書式の使用例: `tests/fixtures/db-policy/app/db-policy-exceptions.json` の EX-0001 は、E26-05／ADR-017条件(7)の node:sqlite によるローカルD1のbackup（purpose `backup-restore`）を、`packages/platform/db/sqlite-backup.ts` の `db-policy/driver-import`・`node:sqlite` だけに免除する。**fixtureであり承認ではない。** 実際の登録と承認は E27-02 が本書式で行い、それまで実装しない（ADR-019 D-5）。

## 限界（静的には検出しない。ADR-019 D-7）

`tests/fixtures/db-policy/app/packages/modules/users/adapters/limits.ts` の `// limit:` の9行は検出されないことを試験で固定している。

- 最初からDrizzle／D1の型を持たない値（外部の any・JSON由来）に対する `transaction` 等の呼出
- 型の消去の追跡の範囲外: DB・D1 bindingを返す関数を丸ごと any にする（`(() => db) as any`）、private・protected・`#` のメンバー（Repositoryがprivateで持つDB）、公開プロパティ3段以上の入れ子（`{ a: { b: { db } } } as any`）。公開プロパティ2段（`{ db }`、`env.DB`、`c.env.DB` の `c`）と配列・タプルの要素までは `unresolved` になる
- import 辺の無い binding の型（wrangler が生成する大域の `Env` 等）: ORM層境界には現れない。その型の値の利用は型付きルール（`d1-binding-access` 等）が見る
- `Function` の別名（`const F = globalThis.Function`）による動的コード
- 計算された global アクセス（`globalThis['ev' + 'al']`）
- 計算された名前のモジュールローダー（`process['getBuiltin' + 'Module'](…)`）、型の無い値に入ったローダーを別名で呼ぶこと
- 型検査の対象外のファイル（checkJsなしの .js、生成物）、依存パッケージ内部のSQL、許容形の中身の意味の正しさ、承認者の真正性
- typescript-eslint の single run（CI・ESLint CLI）で同じファイルが再parseされる（`--fix` の繰り返し）と、parserは module resolution の無い孤立Programを渡す。そのファイルは検査できないため `unresolved`（api `no-type-information`）になる。型解析の例外も `unresolved`（api `analysis-error`）。db-policyの実行は `--fix` を付けない
- `// eslint-disable` 系の注釈: ESLintの仕組みで、プラグインからは止められない。db-policyの実行は `noInlineConfig` を有効にする（試験で、有効なら注釈が効かず、無効なら所見が隠れることを確認）
- Domain／Application が import なしで推論された drizzle-orm の行の型を使うこと: import辺が無いため ORM層境界には現れない。starterでは E29-01 の型検査器（`packages/starter/test/boundaries/orm-types.test.ts`）が検出する

これらは実行時の境界（生成アプリへは binding だけを渡し資格情報を渡さない。D1は transaction を拒否する）、ESLintの `no-eval`・`no-implied-eval`・`no-new-func`、依存の受入方針（ADR-026）、レビューで扱う。単純な文字列検索で完全性を主張しない。

## starterの暫定ESLint規則との対応（E29-01）

`packages/starter/eslint.config.js` の永続化境界（字句の暫定規則）は、starterがこのプラグインへ切り替えるときに次へ移る。層のglobは同じ（`test/starter.test.ts` の `STARTER_POLICY`）。

| starterの暫定規則 | このプラグイン |
|---|---|
| `FORBIDDEN_DB_MEMBERS`（transaction・$client・sql.raw等・getSQL、プロパティ名で判定） | `db-forbidden-member`・`sql-helper`（型で判定。別名・分割代入・計算キーも） |
| `DRIVER_PATTERNS` と `noDynamicImports`（文字列リテラルの指定子） | `driver-import`（加えて `process.getBuiltinModule`・`createRequire`・`module.require`、非リテラルは `unresolved`） |
| `COMPOSITION_DRIZZLE`・`COMPOSITION_RUNS_NO_QUERY`（composition root） | `composition-query`・`d1-binding-access`・`d1-binding-escape` |
| `NO_DRIZZLE`（drizzle-orm を永続化コード以外で import しない） | ORM層境界（`checkOrmBoundary`、architecture/rules.json の externals と層の許可表） |
| （無し） | `sql-*`（sqlタグの許容形 D-3・D-4）、`unresolved` |

starterでの実行結果（2026-12-10、`packages/starter/node_modules` を入れた環境）: starter本体と booking fixture の型付きルールの所見0件、ORM層境界の所見0件（`test/starter.test.ts`）。CIのルートジョブはstarterの依存を入れないため、型付きルールのstarter実行は skip され、ORM層境界だけが毎回動く。

## 開発

```sh
npm test -w @katastudio/eslint-plugin-kata          # vitest（fixture: tests/fixtures/db-policy/）
npm run typecheck -w @katastudio/eslint-plugin-kata
```

fixtureの型は、ルートの `node_modules` の drizzle-orm 1.0.0-rc.6 と @cloudflare/workers-types 5.20261129.1（このパッケージのdevDependencies、starterと同じ版）から解決する。

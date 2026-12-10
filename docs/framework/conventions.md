# テンプレート規約（静的に抽出できる構成）

生成アプリ（starter）のコードが従う規約。Analyzer（E16-01）と `kata check` が、対象コードをimport・実行せずに、型情報とASTだけで依存規則を検査し、画面→procedure→use-case→Port→Adapter→表の関連を辿れるようにする。Issue E10-03、ADR-041（構成）、ADR-006（規則スキーマ）、設計書§6・§24.5・§29.10。

- 規則の正本: `packages/starter/architecture/rules.json`（版 `architecture-rules@1`）
- スキーマと検証器: `packages/graph-contract/src/rules-schema.ts`（`validateRules`・`classifyFile`・`checkDeclaredLayer`・`effectivePolicy`）
- 本書の「配置」表と規則ID表は `packages/graph-contract/test/conventions.test.ts` が rules.json・規則IDの一覧と照合する

規約は「解析が根拠を持って辿れる形」に限るためのもので、設計の良し悪しは決めない。小さな機能に不要なファイル・抽象化を求めない（use-caseは関数1つでよく、Portは外部副作用か差替えが要る所だけに置く。ADR-041）。

## 1. 2つの軸

ファイルは、パスから **レイヤー**（要素種別）と、`packages/modules/<module>/` の中では **モジュール** の2つを持つ。依存は「どのレイヤーからどのレイヤーへ」（許可表）と「どのモジュールからどのモジュールへ」（許可対）の両方を満たすときだけ許す。

- 分類はレイヤーの並び順に依存しない。2つのレイヤーに一致するファイルは曖昧として不合格（`arch/unknown/unclassified`）。先に書いたパターンが勝つ方式は、パターンの追加が黙って他のレイヤーのファイルを奪うため採らない
- `sources` に含まれ、どのレイヤーにも一致しないファイルは不合格。モジュールの中なら `arch/place/module-layout`、外なら `arch/unknown/unclassified`
- `sources` はJS/TSのコードファイルすべて（`.ts`・`.tsx`・`.mts`・`.cts`・`.js`・`.jsx`・`.mjs`・`.cjs`）を含む。拡張子を変えて規則の外に出ることはできない。モジュールの中のコードファイルは、`sources.include` に一致しなくても（除外されない限り）`arch/place/module-layout` で不合格
- テストとして `sources` から外すのは、固定した場所のテストディレクトリ（`packages/shared/test/**`・`packages/platform/test/**`・`packages/modules/<module>/test/**`）と `*.test.ts`・`*.test.tsx` だけ。レイヤーの中にある `test/` ディレクトリ（`domain/test/x.ts`）は除外せず、そのレイヤーとして検査する
- 対象内のファイルから、`sources` の外にあるプロジェクト内のコードファイル（除外したテスト、`sources` に一致しないファイル、相対パスで指した `node_modules` の中）へのimportは `arch/unknown/unclassified`（不合格。`classifyEdgeTarget`）。除外したファイルを経由して禁止された依存を持ち込めない。`.css`・`.json` 等のコードでないファイルはimportを持たないため対象外
- パスはプロジェクトルートからの正規化したPOSIX相対パスで渡す。`..`・`./`・空のセグメント・絶対パス・`\` を含むパスは分類せず不合格（`invalid-path`、`arch/unknown/unclassified`）。`**` が `..` に一致して別ディレクトリのレイヤーを借りることを防ぐ
- モジュール名はkebab-case（`booking`、`online-payment`）

## 2. 配置

| パス（例） | レイヤー | 内容 |
|---|---|---|
| `packages/shared/result.ts` | `shared` | 純粋な共有型・関数（Result等）。外部パッケージなし |
| `packages/platform/trpc.ts` | `platform` | tRPCのinit・Db型等の技術基盤。業務を持たない |
| `packages/modules/booking/domain/booking.ts` | `domain` | 純粋な型・関数・エラー。外部パッケージなし |
| `packages/modules/booking/application/create-booking.ts` | `application` | use-case |
| `packages/modules/booking/application/ports.ts` | `application` | Port（使う側のモジュールが持つ） |
| `packages/modules/booking/contracts.ts` | `contracts` | Zodの入出力 |
| `packages/modules/booking/adapters/router.ts` | `http-adapter` | tRPC router。use-caseを直接呼ぶ |
| `packages/modules/booking/adapters/drizzle-booking-repository.ts` | `adapter` | Portの実装（Drizzle・インメモリ） |
| `packages/modules/booking/adapters/schema.ts` | `adapter` | そのモジュールの表 |
| `packages/modules/booking/index.ts` | `module-public` | モジュールの唯一の公開入口 |
| `apps/api/src/router.ts` | `api-router` | 各モジュールのrouterの集約と `AppRouter` 型 |
| `apps/api/src/composition.ts` | `composition` | composition root。PortとAdapterを結ぶ唯一の場所。D1 bindingから `drizzle()` を作るのもここだけ |
| `apps/api/src/db-schema.ts` | `db-schema` | drizzle-kitが読む全表の列挙 |
| `apps/api/src/index.ts` | `app-api` | Hono・tRPC handlerのエントリ |
| `apps/web/src/routes.tsx` | `web` | 静的なroute表（C1） |
| `apps/web/src/pages/bookings.tsx` | `web` | 画面 |

P0ではモジュールはnpm workspaceパッケージにせず、1つのTypeScriptプロジェクト内のディレクトリとする（ADR-041）。

## 3. 依存の向き（rules.jsonの許可表の要約）

| from | 実行時に参照してよいレイヤー（自分自身を除く） | 型のみで参照してよいレイヤー | 規則ID |
|---|---|---|---|
| `shared` | なし | — | `arch/dep/domain-pure` |
| `domain` | `shared` | — | `arch/dep/domain-pure` |
| `application` | `domain`、`shared` | — | `arch/dep/application-ports` |
| `contracts` | `shared` | — | `arch/dep/adapter-inward` |
| `platform` | `shared` | — | `arch/dep/adapter-inward` |
| `http-adapter` | `application`、`domain`、`contracts`、`platform`、`shared` | — | `arch/dep/http-adapter-no-persistence` |
| `adapter` | `application`、`domain`、`contracts`、`platform`、`shared`、`module-public`（他モジュールの表の参照。許可対が要る） | — | `arch/dep/adapter-inward` |
| `module-public` | `domain`、`application`、`adapter`、`contracts`、`http-adapter`、`shared` | — | `arch/dep/adapter-inward` |
| `api-router` | `module-public`、`platform` | — | `arch/dep/adapter-inward` |
| `db-schema` | `module-public` | — | `arch/dep/adapter-inward` |
| `app-api` | `composition`、`api-router`、`platform`、`shared` | — | `arch/dep/adapter-inward` |
| `web` | なし | `api-router` | `arch/dep/web-type-only` |
| `composition` | すべて（composition root） | — | — |

外部パッケージはレイヤーごとに列挙したものだけ（`arch/ext/allowed-packages`）。`domain`・`application`・`shared` は外部パッケージを持たない。`node:` の組込みも列挙が要る。

モジュール間の依存は `modules.allowedPairs` に列挙した (from, to) だけを許し（`arch/mod/allowed-pairs`）、モジュール単位の循環を禁止する（`arch/cycle/module`）。他モジュールと `apps/*` はモジュールを `index.ts` からだけimportし（`arch/pub/index-only`）、モジュール内から自分の `index.ts` をimportしない（`arch/pub/no-self-index`）。モジュール間の呼出は、呼ぶ側の `application/ports.ts` のPortをcomposition rootで相手の公開関数に結ぶ（相手のuse-caseを直接importしない）。

## 4. 辺の意味（Analyzerが実装する仕様）

E10-01で修正した抽出器（`spikes/e10-01/src/project.ts`）の意味を正本とする。`rules-schema.ts` の `DEPENDENCY_EDGE_KINDS`・`isTypeOnlyEdge` が同じ意味を持つ。

| 書き方 | 辺の種類 | 型のみ |
|---|---|---|
| `import { a } from './x.ts'`、`import './x.ts'` | `import` | いいえ |
| `import type { A } from './x.ts'`（宣言全体に `type`） | `import` | はい |
| `import { type A } from './x.ts'`（指定子だけに `type`） | `import` | **いいえ**（verbatimModuleSyntaxとNodeのtype strippingで `import {} from './x.ts'` になり、実行時に読み込まれる） |
| `export { a } from './x.ts'`／`export type { A } from './x.ts'` | `reexport` | いいえ／はい |
| `import('./x.ts')`（式） | `dynamic` | いいえ |
| `import x = require('./x')`／`import type x = require('./x')` | `require` | いいえ／はい |
| 型位置の `import('./x.ts').A` | `import-type` | はい |
| JSDocの `@import` | `jsdoc-import` | はい |
| `/// <reference path="./x.d.ts" />` | `reference` | はい |

- 型のみの辺も、層・モジュール・公開入口・モジュール循環の規則の対象とする。型のみを区別するのは、実行時の循環（`arch/cycle/runtime`）と、許可表の「型のみ」列だけ
- 指定子が文字列リテラルでない `import(x)`、解決できないalias・ファイルは `arch/unknown/unresolved`（不合格。推測で補わない）
- 相対指定子・aliasで解決した辺の先は `classifyEdgeTarget` で分類する。`sources` の外のコードファイルへの辺は `arch/unknown/unclassified`（§1）。裸のパッケージ指定子（`drizzle-orm`、`node:fs`）は外部パッケージとして `externals` で検査する
- importだけから実行順序や関数呼出を推測しない

## 5. 静的に抽出できるための規約

### C1. 静的なroute表

画面のrouteは `apps/web/src/routes.tsx` の1つの配列リテラルに書く。

```tsx
import { BookingsPage } from './pages/bookings.tsx';

export const routes = [
  { path: '/', Component: HomePage },
  { path: '/bookings', Component: BookingsPage },
  { path: '/bookings/:id', lazy: () => import('./pages/booking-detail.tsx') },
] as const satisfies RouteObject[];
```

- `path` は文字列リテラル。`Component` は静的importした識別子、`lazy` は文字列リテラルの `import()`
- 配列を関数で組み立てない、スプレッドで別の配列を合成しない、パスを連結で作らない
- これに当たらない書き方のrouteは関連表示でunknownになる（矢印を作らない）

### C2. procedureからuse-caseを直接呼ぶ

tRPC procedure（`adapters/router.ts`）は、importしたuse-case関数をその場で呼ぶ。

```ts
import { createBooking } from '../application/create-booking.ts';

export const bookingRouter = router({
  create: protectedProcedure.input(CreateBookingInput).mutation(({ ctx, input }) => createBooking(ctx.deps.bookings, input)),
});
```

- 文字列キーのuse-case bus（VideoQの `ctx.call('<name>')`）、計算したプロパティ名での呼出、use-caseの表を引く書き方をしない（`arch/chain/procedure-direct-call`）
- Port の実装は `ctx` に composition root が入れる。procedureは永続化Adapterをimportしない（`arch/dep/http-adapter-no-persistence`）

### C3. PortとAdapterの明示宣言

- Portは `application/ports.ts` に `export interface`（または `export type`）で宣言する
- Adapterは実装するPortを型で明示する: `export function createDrizzleBookingRepository(db: Db): BookingRepository { … }` のように戻り値型にPortを書くか、`class DrizzleBookingRepository implements BookingRepository`、または `satisfies BookingRepository`
- PortとAdapterを結ぶのは `apps/api/src/composition.ts` だけ（`arch/place/composition-root`）

### C4. operationの戻り値型注釈

export する use-case・Domainの操作・Adapterのfactory・procedureが呼ぶ関数は、戻り値型を明示する（`Promise<Result<Booking, BookingError>>` 等）。Analyzerが推論に頼らず型から関連を読むため。

### C5. 表の宣言

表は各モジュールの `adapters/schema.ts` に、表名を文字列リテラルで書いて宣言する（`export const bookings = sqliteTable('bookings', { … })`）。`apps/api/src/db-schema.ts` は各モジュールの `index.ts` から表を再exportする。他モジュールの表への外部キーは、参照する側のschemaが参照先の `index.ts` から表をimportし、その向きが許可対と一致する場合だけ許す。

### C6. 動的な依存を書かない

文字列リテラルでない `import()`、`require()` の呼出、`eval`・`new Function`、モジュール名を組み立てる書き方をしない。書いた場合は `arch/unknown/unresolved` になり不合格。

### C7. 公開入口 `index.ts` の範囲（E10-02）

`index.ts` は、外側が結線・参照するものだけを名前を挙げて再exportする。

- `apps/api/src/router.ts` が使う router のfactory（`bookingRouter`）
- `apps/api/src/composition.ts` が使う Adapter のfactory（`createDrizzleBookingRepository`）と、埋める依存・Portの型（`export type { BookingDeps, BookingRepository }`）
- `apps/api/src/db-schema.ts` と参照する側のschemaが使う表（`bookings`）
- 他モジュールのPortに結ぶ公開関数（必要になったモジュールだけ）

Domainの操作・use-case・インメモリAdapter（テストは直接importする）は再exportせず、`export *` を使わない。モジュールに足したファイルが黙って公開されないようにし、`index.ts` のimportで読み込まれる範囲を小さくするため。例は `packages/starter/test/fixtures/booking/packages/modules/booking/index.ts`。

## 6. 規則ID（architecture-rules@1）

| 規則ID | 意味 |
|---|---|
| `arch/place/module-layout` | モジュールの中のファイルは、いずれかのモジュールのレイヤーに一致する |
| `arch/place/composition-root` | composition rootのレイヤーに一致するファイルが存在し、すべてのレイヤーをimportしてよいのはcomposition rootだけ |
| `arch/dep/domain-pure` | Domain（と共有型）は列挙したレイヤーだけを参照する |
| `arch/dep/application-ports` | ApplicationはDomainと共有型だけを参照し、I/OはPort経由 |
| `arch/dep/adapter-inward` | 外側のレイヤーは列挙した内側のレイヤーだけを参照する |
| `arch/dep/http-adapter-no-persistence` | routerは永続化Adapterを参照しない |
| `arch/dep/web-type-only` | 画面はサーバ側を宣言全体の `import type` だけで参照する |
| `arch/ext/allowed-packages` | レイヤーごとに列挙した外部パッケージだけを参照する |
| `arch/mod/allowed-pairs` | モジュール間の依存は列挙した対だけ |
| `arch/pub/index-only` | 他モジュール・appsからは `index.ts` だけを参照する |
| `arch/pub/no-self-index` | モジュール内から自分の `index.ts` を参照しない |
| `arch/cycle/runtime` | 実行時importの循環を禁止する |
| `arch/cycle/module` | モジュール間の循環を禁止する（型のみを含む） |
| `arch/chain/procedure-direct-call` | procedureはuse-case関数を直接呼ぶ |
| `arch/unknown/unclassified` | 未分類・曖昧な分類・正規化していないパス・`sources` の外のコードファイルへのimport（合格扱いしない） |
| `arch/unknown/unresolved` | 解決できないimport（合格扱いしない） |

規則IDは安定とし、意味を変える・名前を変える場合は版（`architecture-rules@2`）を上げる。Analyzerは対応する版以外のrules.jsonを `unsupported-rules-version` で拒否する。

## 7. 例外

例外はファイル単位で、`id`（kebab-case、重複不可）、`rule`、`from`（1ファイル。パターン不可）、`to`（1ファイル、`external:<package>`、または対象の無い規則ならnull）、`reason`、`approvedBy`（役割またはハンドル。メールアドレス不可）、`expires`（最終日、YYYY-MM-DD、UTC）をすべて持つ。

- 期限の無い例外は `exception-without-expiry`、期限を過ぎた例外は `exception-expired` で不合格（rules.json全体が不合格になり、検査は行わない）
- `arch/unknown/*` は例外にできない（`non-waivable-rule`）

## 8. プロジェクト内のrules.jsonと固定policy

- `kata check`（ローカル検査）は、プロジェクト内の `architecture/rules.json` をそのまま使う。利用者とClaude Codeが編集できる
- Studioが表示する「検証済み」（E36-03）は、インストールしたkataパッケージに固定したpolicy（このstarterの rules.json と同じ版）を使い、プロジェクト内の規則は厳格化の方向だけを取り込む（`effectivePolicy`）
  - 許可表・外部パッケージは固定policyとの共通部分（プロジェクトが許可を外すのは有効、足すのは無効）
  - レイヤー・`moduleRoots`・除外パターン・composition root・chainの役割は固定policyのもの（分類の緩和は無効）。対象ファイルの追加（`sources.include`）は有効
  - モジュールの許可対と例外は、Studio側に同じ内容の承認記録がある場合だけ有効（期限を延ばすなど内容を変えたものは無効）
  - 取り込まなかった設定は `ignored` として理由とともに返し、ローカル検査の結果と管理側の結果を分けて表示する
- ローカルの任意コードを完全に拘束できるとは主張しない（Studio側の状態も同じユーザー権限で書き換えうる。脅威モデルT-23）

## 9. モジュールが配置するファイルの分類

公式モジュールのmanifestは、配置する各ファイルのレイヤーを宣言する。`checkDeclaredLayer(rules, path, layer)` が、宣言と rules.json による分類の一致を確かめる（不一致・曖昧・未分類・対象外・正規化していないパスは理由つきで拒否）。

## 10. 残余リスク・未決事項

- `index.ts` がAdapterまで再exportすると、モジュール間の1辺がモジュールをまたぐ実行時の循環になる（ADR-041のRISK）。E10-02で再exportの範囲を §5 C7 のとおり決めた。composition rootがAdapterのfactoryを `index.ts` から読むため（`arch/pub/index-only`）、Adapterの再exportは無くせない。モジュール単位の循環は `arch/cycle/module` が禁止するので、残るのは禁止された辺を注入したときに実行時の循環としても報告される点だけである
- テストファイル（固定した場所のテストディレクトリと `*.test.ts(x)`）は規則の対象外。テストから禁止された依存を持っても検出しない。本番コードからテストへのimportは §1 の規則で不合格になる
- C1〜C6のうち、rules.jsonで表すのは配置・依存・`arch/chain/procedure-direct-call` まで。C1・C3・C4・C5の書き方はAnalyzer（E16-01）と生成CLI（E32）のテストで検査する
- 外部パッケージの許可（`externals`）はstarterの依存許可リスト（`packages/starter/dependency-allowlist.json`）の一部で、starterのコード（E09-02）が揃った時点で過不足を見直す

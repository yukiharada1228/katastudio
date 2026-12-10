# @katastudio/analyzer-ts

TypeScriptのAnalyzer。アーキテクチャ解析（Issue E16-01: import辺の抽出、module×layerの分類、`architecture/rules.json` に対する依存規則違反の検出）と、Domain解析（Issue E15-01、ADR-007: 明示宣言されたentity・value object・state・error・operationと状態遷移候補。下の「Domain解析」）を持つ。MIT（`LICENSING.md`。生成アプリが依存するもの）。設計書§10.3・§24.5、ADR-006・ADR-041・ADR-052、規約は `docs/framework/conventions.md`。

依存は `@katastudio/graph-contract`（規則スキーマ・分類・辺の意味・グラフ契約）、`@katastudio/analyzer-core`（revision・golden・訪問順の決定性）、`ts6`（`npm:typescript@6.0.3`。ADR-052のとおり `typescript` 以外の別名で完全一致に固定し、利用側の `overrides.typescript` に置き換えられないようにする）。解析対象のTypeScriptは読み込まない。対象コードはテキストとしてparseするだけで、import・実行・evalしない。

### `ts6` と `tsc`（TypeScript 7）の衝突

`ts6`（typescript@6.0.3）は `tsc`・`tsserver` というbinを持つ。同じinstallにnativeのTypeScript 7（`@typescript/native`、生成アプリでは `typescript` の名前のこともある）があると、`node_modules/.bin/tsc` にはnpmのbinリンクの順で先に来た方が入る（clean installではパスの昇順で `@typescript/native` → `ts6` → `typescript`、既存のnode_modulesへのinstallでは先にリンクされた方。npm 11.20.0で実測、ADR-052のFIND）。そのため:

- このリポジトリと `packages/starter` のscriptは `tsc` を名前で呼ばない。プロジェクトのルートの `node_modules/@typescript/native/bin/tsc` を `node` で実行する（workspaceでは `node ../../node_modules/@typescript/native/bin/tsc -p …`）。`npm run check:toolchain` が、ルート・全workspace・別プロジェクト（starter）のscriptがこの形だけで `tsc` を呼ぶこと、そのパスがTypeScript 7であること、`ts6` を宣言するパッケージが `npm:typescript@6.0.3` だけで宣言し各パッケージから6.0.3に解決されることを検査する（`scripts/ci/toolchain.ts`、`tests/ci/check-toolchain.test.ts`）。`.bin/tsc` の向きは表示するだけで、合否に使わない
- 手で打つ `npx tsc` は `.bin/tsc` を使うため、`ts6` を指すことがある。TS7は上のパス（またはnpm script）で呼ぶ
- 配布（ADR-053）でAnalyzerを生成アプリの依存にするときは、`ts6` を `bundleDependencies` として同梱したtarballにする。同梱すると `ts6` は `node_modules/@katastudio/analyzer-ts/node_modules/ts6` に入れ子で置かれ、binもその下の `.bin` にだけリンクされ、アプリの `overrides.typescript` も及ばない（実測: アプリが `typescript@7.0.2` と `overrides.typescript` を持つとき、同梱なしは3回とも `.bin/tsc` が6.0.3、同梱ありは3回とも7.0.2で、エンジンはどちらも6.0.3）。ただしworkspaceでは `ts6` がルートへhoistされ、`npm pack --workspace` は同梱する依存を含めない（実測: `bundleDependencies` を付けても3ファイル・6.7kBのtarball）ため、hoistしない作業ディレクトリへinstallしてからpackする手順が要る。この手順は `scripts/pack-distribution.mjs pack` が行う（ADR-053、E32-13）: パッケージをモノレポ外の作業ディレクトリへ展開し、package-lock.jsonのsha512と一致する `typescript@6.0.3` のtarballを `node_modules/ts6` に置いて、配布用のpackage.jsonにだけ `bundleDependencies` を書く（workspaceのpackage.jsonには書かない。hoistされて効かないため）。TS7を `typescript` の名前で持つモノレポ外のアプリで、clean `npm ci` 3回とも `.bin/tsc` が7.0.2、エンジンが同梱の6.0.3であることを `verify-app` で確かめる（CIの `distribution` ジョブ）

## 2段構成

```ts
import { checkArchitecture, evaluateArchitecture, extractImports, toImportGraph } from '@katastudio/analyzer-ts';

const r = checkArchitecture(projectRoot, { today: '2026-12-10' }); // architecture/rules.json を検証→抽出→評価
if (!r.ok) r.issues;            // rules.json が不正（版違い・期限切れの例外など）。何も検査しない＝不合格
else r.report.passed;           // violation と unknown が0件のときだけ true

const extraction = extractImports(projectRoot);               // (1) 規則を使わない辺抽出
const report = evaluateArchitecture(validRules, extraction);  // (2) 純粋関数（CLI・CI・Verificationで同じ実装）
const graph = toImportGraph(extraction);                       // graph-contract の GraphEnvelope（schemaVersion 1）
```

`today` は必須（例外の期限判定。Analyzerは時計を読まない）。

### (1) 辺抽出（`extractImports`）

tsconfigのProgram（ADR-052、TS6 classic API）から、プロジェクト内（`node_modules` 以外）のファイルと依存辺を取る。辺の種類と型のみの判定は `docs/framework/conventions.md` §4 と graph-contract の `DEPENDENCY_EDGE_KINDS`・`isTypeOnlyEdge` のとおり。

| 書き方 | kind | typeOnly |
|---|---|---|
| `import … from`、`import '…'` | `import` | 宣言全体の `import type` だけ true。**`import { type X }` は false**（ADR-006 (3)。verbatimModuleSyntaxとNodeのtype strippingで `import {} from` になり実行時に読み込まれる。E13-03 §7が「ここで決める」とした点は、ADR-006の決定に従った） |
| `export … from` | `reexport` | `export type` だけ true |
| `import('…')` | `dynamic` | false |
| `import x = require('…')`、`require(…)` 呼出（引数の個数によらず第1引数。Nodeは余分な引数を無視して読み込む） | `require` | `import type x = require()` だけ true |
| 型位置の `import('…').T` | `import-type` | true |
| JSDocの `@import` | `jsdoc-import` | true |
| `/// <reference path>` | `reference` | true |

解決（`resolution`）:

| 場合 | 結果 |
|---|---|
| `node:` で始まる | `external`（`node:fs/promises` のまま） |
| `ts.resolveModuleName`（Programと同じ設定・解決モード・キャッシュ）で解決し、指定子が裸で、解決先の実パスがnode_modules内（またはルート外） | `external`。指定子のパッケージ名（`hono/body-limit` → `hono`） |
| 同上で実パスがプロジェクト内（相対、tsconfigの `paths`、node_modulesからルート内のディレクトリへsymlinkされたworkspace package、barrel。TSは後者を `isExternalLibraryImport` とするが、実パスで判定する） | `file`（解決後のファイル。指定子は書かれたまま残す） |
| 未解決の相対指定子で、そのファイルが存在する（`./a.css`） | `file`（ADR-052: TSが解決しない非TSファイル） |
| 未解決の相対指定子 | `unresolved`（file-not-found） |
| 未解決の裸の指定子で、tsconfigの `paths` のキーに一致する | `unresolved`（module-not-found。壊れたalias） |
| その他の未解決の裸の指定子 | `external`、`installed: false`（node_modules未導入でもパッケージ名は指定子から静的に分かる。結果が導入状態で変わらないようにする） |
| 第1引数が無い・文字列リテラルでない `import(x)`・`require(x)`・`require(x, y)`・`require()` | `unknown`（dynamic-expression。指定子はnull、推測しない） |
| 構文エラーのファイルへの辺 | `unknown`（parse-error） |
| ルート外のファイルへ解決した相対指定子 | `unknown`（unsupported-syntax） |

ファイルの状態: 構文エラーは `failed`（そのファイルの辺は出さない）。`maxFileBytes`（既定はanalyzer-coreの1MiB）を超えるファイルはparseせず `skipped`（huge）。symlink（ファイル自体または途中のディレクトリ）はanalyzer-coreの方針で辿らず `skipped`（symlink）、その辺も出さない。Programに無いコードファイル（`.js` 等。analyzer-coreの列挙で見つけたもの、および辺が指す先で、analyzer-coreが既定で無視するディレクトリ（`build`・`dist`・`coverage` 等）にあって列挙されなかったもの）は `otherCodeFiles` に列挙する（評価側で対象内なら `arch/unknown/unresolved`。辺が届くコードは解析されるか報告されるかのどちらか）。

revisionは、Programのファイル・辺の先のファイル・Programに無いコードファイル・tsconfigを `revisionOfFiles` でhashした値（rules.jsonは設定であり入らない）。

### (2) 規則評価（`evaluateArchitecture`）

入力は `validateRules` に合格した規則と抽出結果。入出力以外に何も読まない純粋関数で、同じ入力に同じ出力を返す（辺の順を変えても同じ。試験で確認）。

- 分類: Programのファイルと `otherCodeFiles` を `classifyFile` で分類する。対象内で未分類・曖昧・正規化されていないパスは `arch/place/module-layout` または `arch/unknown/unclassified`
- 解析できなかった対象内のファイル（構文エラー・huge・symlink・Programに無い）は `arch/unknown/unresolved`（検査していないファイルを合格にしない）
- 辺ごと（対象内のファイルからの辺だけ）:
  - 未解決・unknown → `arch/unknown/unresolved`
  - 外部パッケージ → そのレイヤーの `externals` に無ければ `arch/ext/allowed-packages`（型のみの辺も対象。`node:fs/promises` は `node:fs` の列挙でも可）
  - プロジェクト内のファイル → `classifyEdgeTarget`。対象外のコードファイル・未分類の先は `arch/unknown/unclassified`。CSS等の非コードファイルは対象外で検査しない
  - レイヤー: composition root以外は、同じレイヤーか、許可表の `runtime`、型のみの辺なら `typeOnly` 列にあるレイヤーだけ。違反の規則IDは許可表の `rule`
  - モジュール: 他モジュールの公開入口以外への辺は `arch/pub/index-only`（apps・composition rootも対象）、許可対に無いモジュール間の辺は `arch/mod/allowed-pairs`、自モジュールの公開入口への辺は `arch/pub/no-self-index`（型のみの辺も対象）
- 循環: 実行時の辺（型のみを除く）のファイル循環を `arch/cycle/runtime`、モジュール間の辺（型のみを含む）の循環を `arch/cycle/module`。強連結成分ごとに1件、成分の最小のパスから最短の循環を示し、その最初の辺の位置で報告する
- composition rootのレイヤーに一致するファイルが無ければ `arch/place/composition-root`
- 例外: `rule`・`from`（=sourcePath）・`to`（=targetPath。外部は `external:<package>`、循環はnull）が一致する例外があれば `waived`（severity info）。`arch/unknown/*` は例外にしない
- barrel・re-export: barrel自身の `export … from` も辺として検査する（違反はbarrelの行で報告）。importから推移的な依存・実行順序・関数呼出は推測しない
- `arch/chain/procedure-direct-call` は呼出しの解析が要るため評価しない（`notEvaluated` に列挙。E16-03）

### 診断契約

```ts
interface ArchitectureDiagnostic {
  ruleId: RuleId;                 // arch/<group>/<name>（graph-contract RULE_CATALOG）
  severity: 'error' | 'info';     // waived だけ info
  sourcePath: string | null;      // プロジェクト相対。null はプロジェクト単位（composition rootが無い）
  sourceRange: SourceRange | null;// 1始まり、endColumnは最後の文字の次。importの宣言・呼出し全体
  targetPath: string | null;      // ファイル、external:<package>、または null（循環・未解決・ファイル単位）
  edgeKind: DependencyEdgeKind | null;
  revision: string;               // 抽出のrevision
  message: string;                // 平文（HTMLとして描画しない）
  status: 'violation' | 'unknown' | 'waived';
  exceptionId?: string;           // waived のとき
}
```

並び順は sourcePath・sourceRange・ruleId・targetPath・edgeKind・message（UTF-16コード単位順）。出力にはプロジェクト相対パスだけを入れ、絶対パス・ファイル内容・環境変数を入れない（試験でcanaryとルートの絶対パスが出ないことを確認）。

### グラフ（`toImportGraph`）

抽出結果をgraph-contractのenvelopeにする。`imports`／`re-exports` 辺は (kind, from, to) ごとに1本へまとめ、出現ごとのevidenceを持つ（`typeOnly`・`dynamic` は全出現がそうであるときだけ true）。構文エラーは `parse-error`（error）、huge・symlink等は `file-skipped`（warning）の診断で、そのとき `status: partial`。

契約の不足（隠さず記録する）: schemaVersion 1には `node:` 組込みのnode種別が無く、npmのパッケージ名も `NPM_PACKAGE_NAME` に合う必要があるため、それらへの辺は `unknown`（unsupported-syntax、targetに指定子）にする。規則評価は抽出結果を使うため、名前で検査できる。

## Domain解析（`analyzeDomain`、E15-01）

```ts
import { analyzeDomain } from '@katastudio/analyzer-ts';

const report = analyzeDomain(projectRoot);           // tsconfig.json の Program
report.elements;     // entity / value-object / state / error / operation（明示宣言だけ）
report.operations;   // Operation<I, O, E> の宣言された入出力・Result の型
report.transitions;  // { kind: 'candidate', derivation: 'declared-signature', from, to, … }
report.diagnostics;  // 未分類（info）と、導出・読み取りできなかった部分（warning。status: 'partial'）
```

規約はADR-007（設計書§10.2）。推測しない: 一般的なexport関数・判別可能union・命名からは業務要素も遷移も作らない。

- 範囲とコンテキスト: Programのうち `packages/modules/<context>/domain/` のファイル（ADR-041）
- 種別: `packages/shared/domain-kit.ts` のマーカー（`Entity`・`ValueObject`・`State`・`DomainError`・`Operation`）。型参照をcheckerで解決した宣言が、kitがexportするマーカーと同じ宣言（import別名・`export type *` のshimを辿った先）のときだけ種別とする。識別子の文字列では判定しない（名前だけ同じローカル型はマーカーにならない）。`Operation` は `const` の型注釈か `satisfies`、他は `type X = Marker<…>`
- 未分類（`domain/unclassified/*`、info。要素として出さない）: `no-marker`、`function-declaration`（`function` 宣言はマーカーを持てない。業務操作なら `const` で書くよう促す）、`marker-misused`（型別名の `Operation`、`const` 以外の操作、interface・classのheritageのマーカー、`const` の `Entity` 等）、`unresolved-type`（マーカーの位置の型が解決できない。warning）、`outside-domain`（domain外でのマーカー）、`outside-layout`（`domain` という名前のディレクトリだが規約の配置に無いファイルのexport。AT02）
- 遷移候補: `State` 要素の間だけを、`Operation<I, O, E>` の型引数（宣言された型）から導く。unionは要素ごと、括弧・型パラメータ無しのローカル型別名（`.d.ts` 以外）は定義へ辿る（循環は打ち切り）。要素は宣言で識別する（id は `<path>#type:<名前>`／`<path>#value:<名前>`。別コンテキストの同名の型とも、同じファイルの同名の型と値とも混ざらない）。entity → `entity-input`／`entity-output`。型引数付きの参照・型リテラル・配列・インデックスアクセス・`typeof`・`any`・`unknown`・状態かentityを含むか、メンバーを宣言だけから読めないinterface／class（heritage・メソッド・宣言のマージ・型注釈の無いメンバー）・プロジェクト内 `.d.ts` の型・解決できない名前 → `unresolved-input`／`unresolved-output`（同じunionの状態要素からの辺は作る）。入力が既知で状態もentityも含まないとき（primitive・enum・ライブラリの型と、メンバーの型が全てそうであるinterface・class）だけ作成（`from: null`）。型引数が3個でない `Operation` → `undeclared-signature`。状態でない出力の操作は入出力の組だけ
- ガード条件・不変条件は、明示的な宣言の形が決まるまで出さない（`notEvaluated` に列挙）
- 読めないファイル: 構文エラーは `domain/file/parse-error`、huge・symlinkは `domain/file/skipped`、kitがProgramに無いのにdomainがあれば `domain/kit/missing`（いずれもwarning）
- revision: Programのルート内のファイルとtsconfig（ルート内のとき）。ルート外のファイルをProgramが読んだら `revisionPartial: true`
- 出力にはプロジェクト相対パス・宣言名・宣言された型の文字列（1行、200文字まで）だけを入れる。値・ファイル内容・絶対パスは入れない。対象コードはimport・実行しない
- graph-contract（schemaVersion 1）の `state-transition` 辺には `derivation` を持つ属性が無く、Domainの種別のnode属性も無い。グラフへの変換は契約の拡張とビジネスタブ（E20-03）で行い、ここでは `DomainReport` を返す

goldenは `tests/fixtures/analyzer/{reservation-domain,union-states,ambiguous-function}/expected/analyzer-ts.domain.golden.json` と `tests/fixtures/analyzer-domain/<case>/expected/`（`starter-booking` は `packages/starter/test/fixtures/booking` をstarterの `tsconfig.inner.json` で解析したもの）。

## 試験

- `test/golden.test.ts`: 各fixtureのグラフと規則評価の結果が、訪問順（sorted・reverse・shuffle。循環のfixtureは10回）で同一で、goldenと一致する。goldenは `tests/fixtures/analyzer/<case>/expected/analyzer-ts.{imports,architecture}.golden.json`（§10.4のfixture。規則は `<case>/architecture/rules.json`、`project/` の外に置きrevisionのgoldenを変えない）と `tests/fixtures/analyzer-architecture/<case>/`（§10.4に無いcase）
- `test/architecture.test.ts`: 受入試験 AT01〜AT03 と Test Plan（type-only、3ファイルの循環、pathsの未解決、構文エラー、symlink・huge、Programに無いコードファイル、設定エラー、対象コードを実行しないこと・canaryと絶対パスが出ないこと、評価の純粋性）
- `test/domain-golden.test.ts`・`test/domain.test.ts`: Domain解析のgolden（訪問順3通りで同一）と、E15-01の受入試験 AT01〜AT03・Test Plan（Domainが空、解決できない型・構文エラー・huge・symlink、対象コードを実行しないこと・canaryと絶対パスが出ないこと、型の文字列の上限）
- `test/starter-smoke.test.ts`: `packages/starter` を自身の rules.json と `tsconfig.architecture.json`（workerd 用と web 用に分かれた型検査の tsconfig とは別の、規則の対象全体を含む Program。E38-02）で解析し、全ファイルが分類され、未解決が0件で、訪問順に依らないことを確かめる（starterの違反はgoldenにせず、PRに記録する）

更新は `UPDATE_GOLDEN=1 npm test --workspace packages/analyzer-ts`（CIでは拒否）で行い、goldenの差分をレビューしてコミットする。

## 既知の制約

- 解析はtsconfigの1つのProgram。project referencesの先・複数のtsconfigは扱わない（Programに無い対象内のコードファイルは不合格として報告する）
- `node_modules` が無い環境では、裸の指定子は名前だけの外部パッケージ（`installed: false`）。node_modules経由のworkspace packageも、symlinkが導入されていなければ外部パッケージ扱いになり、`externals` だけで検査される（レイヤー表・公開入口・モジュール対・循環は検査されない。`externals` にその名前があれば合格する）。conventions.md §1でP0のモジュールはworkspace packageではないため影響は限られる。導入済みなら実パスでファイルへの辺になる。workspace packageの `exports`/`types` がビルド済みの `dist/*.d.ts` を指す場合、その先はProgramに無いコードファイルとして `arch/unknown/unresolved` になる（不合格側）
- 解析の時間・ファイル数・メモリの上限、Programの再利用はE17-01

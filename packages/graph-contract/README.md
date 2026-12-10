# @katastudio/graph-contract

解析結果（グラフ）の共通契約。Analyzer（`analyzer-ts`・`analyzer-db`・`analyzer-python`）、`kata` CLI、Studioのローカルサーバと画面が、この契約で結果を受け渡す。MIT（`LICENSING.md`。生成アプリが依存するもの）。Issue E13-01、設計書§10・§29.10、ADR-014・ADR-042・ADR-052。

依存は `zod@4.6.7`（MIT、2026-10-12公開）だけ。対象コードのimport・evalはしない（この契約は結果のデータだけを扱う）。

## 使い方

```ts
import { validateEnvelope, serializeEnvelope, canonicalizeEnvelope, makeNodeId, makeEdgeId } from '@katastudio/graph-contract';

const r = validateEnvelope(untrustedJson);
if (!r.ok) for (const i of r.issues) console.error(i.code, i.path.join('.'), i.message);
else writeFileSync(out, serializeEnvelope(r.envelope)); // 同じグラフは常に同じバイト列
```

Analyzerは `makeNodeId`／`makeEdgeId` でIDを作り、`canonicalizeEnvelope` で並べ替えてから出力する。

## 契約（schemaVersion 1）

| 項目 | 内容 |
|---|---|
| `schemaVersion` | 整数。受け入れる形・ID規則を変えたら必ず増やす（互換の小改訂は設けない。未知のkindを黙って捨てる読み手は関係を隠すため）。対応外の版は `unsupported-schema-version` で拒否 |
| `analyzerVersion` | `<パッケージ名>@<semver>` |
| `revision` | 解析したファイル集合の内容hash `sha256:<64桁>`（作業ツリー、未コミット変更を含む。ADR-014）。全node・edge・evidenceはこのrevisionに属する（§29.10の sourceRevision） |
| `verifiedRevision` | 結果を作った時点で最新の、独立検証に合格したrevision（無ければnull）。`revision` と異なる場合、Studioは検証済みの結果と分けて表示する |
| `status` | `complete`（失敗ファイル無し）／`partial`（warning以上の診断で欠落を説明する）／`failed`（nodes・edgesは空、error診断が必須。Studioは直前の正常結果をstale表示する） |
| `stale` | 新しいrevisionが既にある（直前の正常結果を表示している） |
| `coverage` | `filesTotal`・`filesAnalyzed`・`filesFailed`・`filesSkipped`。`files` と一致すること |
| `files` | `{ path, status: analyzed\|failed\|skipped, lineCount }`。evidenceの行範囲の検証に使う。lineCountはLF・CRLF・CRで区切った行数（末尾の改行は行を増やさない。空ファイルは0）。skippedだけnull可 |
| `nodes` | kindは `file`・`external`・`symbol`・`component`・`trpc-procedure`・`route`・`db-table`・`db-column`。kindごとにattributesの型が決まっている（strict） |
| `edges` | 下表。全edgeに `resolutionStatus` と1件以上の `evidence` |
| `diagnostics` | `{ code, severity, message, evidence, relatedIds }` |

レイアウト座標（x・y・position等）は契約に含めない。strictなので余分なフィールドは `unknown-field` で拒否される。

### evidence

`{ path, range: { startLine, startColumn?, endLine, endColumn? }, symbol?, kind }`。行・列は1始まり。`kind` は `declaration`・`import-declaration`・`export-declaration`・`dynamic-import`・`require-call`・`call-expression`・`type-reference`・`jsx-element`・`registration`・`schema-declaration`。node・edgeのevidenceは `analyzed` のファイルだけを指す。診断のevidenceは `failed` のファイルも指せる。

### 安定ID（ADR-014）

| 対象 | 形式 | 例 |
|---|---|---|
| file | `file:<path>` | `file:apps/web/src/main.tsx` |
| external | `external:<ecosystem>/<package>` | `external:npm/react`、`external:npm/@trpc/client` |
| symbol | `symbol:<path>#<qualifiedName>#<space>` | `symbol:src/todo.ts#Todo#value`、`symbol:src/todo.ts#Todo#type` |
| その他のnode | `<kind>:<path>#<qualifiedName>` | `trpc-procedure:apps/api/src/trpc/routers/todo.ts#todoRouter.create` |
| resolvedのedge | `<kind>\|<from>\|<to>` | `imports\|file:a.ts\|file:b.ts` |
| それ以外のedge | `<kind>\|<from>\|?<status>:<specifier>#<symbol>` | `imports\|file:a.ts\|?unresolved:./missing#` |

`<path>`・`<qualifiedName>`・`<specifier>`・`<symbol>` の中の `%`・`#`・`|`・空白・制御文字はUTF-8でパーセントエンコードする。行番号・解析順・レイアウトはIDに入れない。改名するとIDは変わる（ADR-014で受容）。同じ (kind, from, to) の出現は1本のedgeにまとめ、evidenceを並べる。

symbolの `<space>` はTypeScriptの宣言空間で、`symbolKind` から決まる（`SYMBOL_DECLARATION_SPACE`: function・class・variable・enum → `value`、interface・type-alias → `type`、namespace → `namespace`）。TypeScriptは同じスコープで同じ名前を宣言空間ごとに1つ宣言できるため（`export const Todo = z.object(...)` と `export type Todo = z.infer<typeof Todo>`、class＋interface、function＋namespace）、qualifiedNameだけではsymbolを特定できない。TypeScriptが1つの空間で併合する宣言（overload、interface同士、namespace同士、enum同士）は1つのnodeにまとめ、sourcesを並べる。symbolKindでなく空間を使うので、`function f` を `const f = () => ...` に書き換えてもIDは変わらない。同じ空間の同名の別宣言（不正なTypeScript）は `id-collision` になる。

大文字小文字だけが異なるパス（`files` のpath、nodeのpath部分、外部パッケージ名）は `id-case-collision` で拒否する（大文字小文字を区別しないFSで曖昧になるため）。qualifiedNameは比較時に大文字小文字を区別する（識別子は区別されるため、`User` と `user` は別のnode）。

### パス

プロジェクトルートからの相対POSIXパス。拒否するもの: 先頭 `/`・`\`・`~`、ドライブレター（`absolute-path`）、`..`（`path-traversal`）、`\`、`:`、空・`.` のセグメント、末尾 `/`、NFCでないもの（`invalid-path`）、制御文字。ツールの出力は `toContractPath` で正規化できる（絶対パスは変換しない）。

### edgeの方向（固定）

| kind | from → to | attributes |
|---|---|---|
| `imports` | file → file\|external（参照元→参照先） | `specifier`（非リテラルはnull）、`typeOnly`、`dynamic` |
| `re-exports` | file → file\|external | `specifier`、`typeOnly` |
| `contains` | file\|symbol\|db-table → 宣言（親→子）。常にresolved | なし |
| `calls-procedure` | file\|symbol\|component → trpc-procedure（呼出元→procedure） | `callType` |
| `invokes` | trpc-procedure\|route\|symbol\|component → symbol（呼出元→呼出先） | なし |
| `routes-to` | route → component\|symbol | なし |
| `references-table` | file\|symbol\|trpc-procedure → db-table\|db-column | `access` |
| `foreign-key` | db-column → db-column（子→親） | `constraintName`、`onDelete` |
| `relation` | db-table → db-table（`relations()` の論理的関係。物理FKと区別） | `relationKind`、`relationName` |
| `implements` | symbol → symbol（実装→Port） | なし |
| `state-transition` | symbol → symbol（入力→出力） | なし |

### resolutionStatus（ADR-042、E13-03 §7）

| 値 | 意味 | 形 |
|---|---|---|
| `resolved` | 対象がこのenvelopeのnode | `to` にnode ID。矢印として描くのはこれだけ |
| `unresolved` | 対象が存在しない | `to: null`、`target`（specifier／symbol）、`reason`: `module-not-found`・`file-not-found`・`symbol-not-found`・`package-not-installed` |
| `unknown` | 存在し得るが静的に決められない（推測しない） | `to: null`、`target`、`reason`: `needs-type-information`・`dynamic-expression`・`dynamic-dispatch`・`unsupported-syntax`・`parse-error`・`limit-exceeded` |
| `ambiguous` | 候補が複数 | `to: null`、`target`、`reason: multiple-candidates`、`candidates`（2件以上のnode ID） |

外部パッケージは状態ではなくnodeで表す: `react` のimportは `external:npm/react` へのresolvedのedge（specifierのパッケージ名。`@types/react` ではない）。CSS・画像など非TSファイルへのimportは、そのファイルのfile node（`files` では `skipped`）へのresolvedのedge。

### 文字列の制限（任意HTML・実行可能コードの禁止）

label・attributes・evidenceの `symbol` は1行で、`<`・`>`・制御文字・実行可能なURL（`javascript:`・`data:`・`vbscript:`）を含められない（`markup-in-text`）。attributesはkindごとの型付きフィールドだけで、任意の文字列を入れる欄（html・code等）は無い。SQLの型名・識別子・パッケージ名・route patternは文字種を限定している。診断の `message` だけは自由文（タブ・改行可、制御文字不可）で、表示側は必ずテキストとして描画する。

### 互換規則（ADR-014）

`checkCombinable` は、schemaVersionとrevisionが同じで、同じAnalyzer名が1つの版でだけ現れる場合に限り、結果を一緒に表示・統合してよいとする。Studio・`kata` CLI・Verificationで同じAnalyzerの版が異なる結果は混ぜず、別のrevisionの結果として扱う。

### 正規順序

`files` はpath、`nodes`・`edges` はid、evidenceは (path, 行, 列, kind, symbol)、`candidates`・`relatedIds` は文字列順（UTF-16のコード単位。ロケールに依存しない）。検証は正規順序でない配列を `not-sorted` で拒否する。`serializeEnvelope` は `schemaVersion` を先頭に、他のキーを辞書順にして2スペースのJSONを出す。

## 検証の理由コード

`src/issues.ts` の `ISSUE_CODES`。構造（`schema`・`unknown-kind`・`unknown-field`・`absolute-path`・`path-traversal`・`markup-in-text` 等）と、要素間の規則（`id-mismatch`・`id-collision`・`duplicate-*`・`dangling-edge`・`edge-direction`・`line-out-of-range`・`coverage-mismatch`・`status-inconsistent`・`not-sorted` 等）。構造の検証に通った値にだけ要素間の規則を適用する。

## 試験

- `test/fixtures/valid/*.json`: golden（正規形のバイト列で固定）。`complete-app.json` は4種のresolutionStatus、外部パッケージ、CSSへの辺を含む。`empty.json`（0件）、`failed.json`、`partial-stale.json`（日本語・空白・`#` を含むファイル名）
- `test/negative.test.ts`: 負例40件と理由コード。全件の理由・パス・文言を `test/fixtures/invalid-issues.golden.json` で固定（意図した変更のときだけ `UPDATE_GOLDEN=1 npm test` で更新し、差分をレビューする）
- `test/declaration-spaces.test.ts`: 同名のvalue・type（`const Todo`＋`type Todo`）、class＋interface、function＋namespace、大文字小文字だけが異なるsymbol（`User`・`user`）を受け入れ、同じ空間の同名を `id-collision` で拒否する
- `test/property.test.ts`: 乱数（seed固定）で作った200個のグラフ（同名で空間の異なるsymbolと大文字小文字だけが異なるsymbolを含む）で、検証の合格、入力順に依らない直列化、8種の破損の拒否、IDの往復を確かめる
- 上限（ファイル数・ノード数等の `LIMITS`）は契約上の最大値で、解析の時間・メモリの上限はE17-01で決める

## architecture/rules.json の規則スキーマ（`architecture-rules@1`）

`src/rules-schema.ts`。Issue E10-03、ADR-006・ADR-041。生成アプリの依存規則（module×layerの2軸の分類、許可表、型のみの区別、外部パッケージ、モジュール間の対、公開入口、例外）を表すファイルのZodスキーマと検証器。規約の説明は `docs/framework/conventions.md`、starterの規則は `packages/starter/architecture/rules.json`。

```ts
import { validateRules, classifyFile } from '@katastudio/graph-contract';

const r = validateRules(JSON.parse(text), { today: '2026-12-10' });
if (!r.ok) for (const i of r.issues) console.error(i.code, i.path.join('.'), i.message);
else classifyFile(r.rules, 'packages/modules/booking/domain/booking.ts'); // { status: 'classified', layer: 'domain', module: 'booking' }
```

- 版が `architecture-rules@1` でなければ、他の検査より先に `unsupported-rules-version` で拒否する
- 規則IDは `arch/<group>/<name>`（`RULE_CATALOG`、16件）。groupは place・dep・ext・mod・pub・cycle・chain・unknown
- 分類は並び順に依存しない。2つのレイヤーに一致するファイルは `ambiguous`（不合格）
- unknown（未分類・曖昧・未解決）は不合格で、例外にできない。例外は期限（`expires`）必須、期限切れは不合格
- 辺の意味（`DEPENDENCY_EDGE_KINDS`・`isTypeOnlyEdge`）は解析器（E16-01）が実装する仕様。宣言全体の `import type` だけが型のみで、`import { type X }` は実行時依存
- `effectivePolicy(fixed, project, approvals)`: Studioの「検証済み」に使う規則。プロジェクト側は厳格化だけが有効
- 試験: `test/rules-schema.test.ts`（AT01・AT02・負例・分類・固定policy）、`test/conventions.test.ts`（AT03: 規約文書・starterの規則・starterの配置済みソースの照合）

# @katastudio/analyzer-python

PythonとOpenAPIの構造のAnalyzer（Issue E16-02、設計書§10.3・§10.4、ADR-009・ADR-052）。任意追加のPython計算サービス（`packages/starter-python`）について、Pythonのimport文（CPythonの `ast`）と、コミット済みの `openapi.json` とそれから生成したTypeScriptクライアントの対応・不一致を、明示的な宣言だけから出力する。MIT（`LICENSING.md`。生成アプリが依存するもの）。

依存は `@katastudio/graph-contract`（グラフ契約）、`@katastudio/analyzer-core`（列挙・revision・golden・訪問順の決定性）、`ts6`（`npm:typescript@6.0.3`。ADR-052のとおり別名で完全一致に固定。openapi.jsonの位置付きの読取りと生成クライアントの宣言の読取りだけに使う）。Pythonの構文解析には、利用者のPCに導入済みの CPython 3.14 を使う（下記）。

## 使い方

```ts
import { analyzePython, toPythonGraph } from '@katastudio/analyzer-python';

const report = analyzePython(projectRoot, {
  contracts: [{ openapi: 'apps/python/openapi.json', clients: ['packages/adapters/inference-http/schema.d.ts'] }],
}); // contracts省略時は、各Pythonプロジェクト（pyproject.tomlのあるディレクトリ）の openapi.json をクライアントなしで読む
report.imports;          // Pythonのimport文（解決先: ファイル、uv.lockの配布物、未解決、unknown、曖昧）
report.stdlibImports;    // 標準ライブラリのimport（辺にしない。下記）
report.contracts;        // 操作・schema、クライアントの宣言、対応（matched / only-in-openapi / only-in-client）
report.diagnostics;      // 不一致・解析できなかった箇所。推測した値は出さない
const graph = toPythonGraph(report); // graph-contract の GraphEnvelope（schemaVersion 1）
```

## Pythonの構文解析（E16-02の決定。ADR-009・ADR-052）

Pythonは、TypeScript側で独自に構文解析せず、**CPython 3.14 の `ast.parse` だけ**で読む（`PYTHON_PARSER_VERSION`）。文法が1系統になり、構文エラーの判定がCPythonと一致する。

- 解釈系は `uv python find --no-project --no-config --offline --no-python-downloads 3.14` で、導入済みのものを探す（`options.python` で明示もできる）。uvは探すだけで、同期・導入・ネットワーク接続・解析対象のプロジェクト設定の読込みはしない。見つからない、または3.14でない場合はPythonファイルを `failed`（`interpreter-unavailable`）にし、`python.interpreter-unavailable`（error）を出す。別の版や別の方法で読み直さない。導入は `uv python install 3.14`（Pythonモジュールを使う利用者はuvとPythonを導入済みの前提。ADR-009、ADR-050）。
- 補助スクリプト `python/extract_imports.py`（本パッケージの一部）を `python -I -S -B -X utf8` で実行する。隔離モード（`PYTHON*` 環境変数・ユーザーsite・スクリプトとカレントディレクトリを `sys.path` に入れない）、siteモジュールなし、バイトコードを書かない、空の環境変数、作業ディレクトリは一時ディレクトリ。ファイルはAnalyzerが読み（analyzer-coreの列挙。symlinkを辿らず、`.venv`・`__pycache__`・`node_modules`・`.env` 等を読まない）、そのバイト列を標準入力で渡すため、補助スクリプトはファイルを読まない。`ast.parse` だけを呼び、対象コードをimport・compile・実行しない（試験: import時に印を書くコード、`sitecustomize.py`・`conftest.py` があっても印は作られない）。
- 構文エラーは例外のクラス名と行だけを報告する（CPythonのメッセージはソースの一部を引用し得るため渡さない）。NULを含むファイルは `binary` として読まない。
- 1回の解析で解釈系を1回起動する（全ファイルをまとめて渡す）。上限: 60秒、出力256MiB、1ファイル1MiB（analyzer-coreの既定。超えたファイルは `huge` でskipped）。解析の時間・メモリ上限はE17-01で決める。

## Pythonのimport

| 書き方 | 出力 |
|---|---|
| `import a.b`、`from a.b import c`（`a` がプロジェクトのモジュール） | `imports`（resolved）→ `a/b/__init__.py`（パッケージ）または `a/b.py`。探す場所は、そのファイルを含むPythonプロジェクトのルート（pyproject.tomlのあるディレクトリ。無ければプロジェクトのルート）と `<ルート>/src`。両方にあれば `ambiguous` |
| `from pkg import mod`（`mod` が `pkg` のサブモジュール） | `pkg/__init__.py` と `pkg/mod.py` の両方への辺 |
| 相対import（`from .models import X`、`from . import x`） | 同上。ルートより上へ出るものは `unresolved`（module-not-found） |
| ローカルにも標準ライブラリにも無く、ルートの `uv.lock` に同名（PEP 503の正規化）の配布物があるもの | `external:pypi/<配布物名>` への辺（`pydantic_core` → `pydantic-core`） |
| 標準ライブラリ（解釈系の `sys.stdlib_module_names`） | 辺にしない（schemaVersion 1に標準ライブラリのnodeが無い）。reportの `stdlibImports` に列挙 |
| ローカルのパッケージに無いサブモジュール | `unresolved`（module-not-found） |
| どこにも無いもの（uv.lockに無い） | `unresolved`（package-not-installed）。import名と配布物名が異なる配布物（例: `opentelemetry` 名前空間）もここに入る（残余リスク） |
| 列挙で見えなかった部分（読めないディレクトリ、symlink、大小文字衝突・深さ上限、ファイル数上限）に在り得るもの | `unknown`（limit-exceeded）。「見つからない」とは推測しない |
| 名前空間パッケージ自体（`__init__.py` の無いディレクトリ） | `unknown`（unsupported-syntax） |
| `importlib.import_module`、`__import__`、`importlib.__import__`、`runpy.run_module`／`run_path`、`importlib.util.spec_from_file_location`（別名importを含む） | `unknown`（dynamic-expression）。引数が文字列リテラルでも解決しない（§10.3「動的importは未解決」）。リテラルはspecifierとして残す |
| `if TYPE_CHECKING:` の中 | `typeOnly: true` |
| 構文エラーのファイルへのimport | `unknown`（parse-error）。analyzer-tsと同じ |

文字列の中のimport文、URLの文字列（TypeScriptの `fetch('http://…/v1/summary')`）は辺にしない。

## OpenAPIと生成クライアント

- `openapi.json`: OpenAPI 3.x。`paths` の各操作（method＋path、`operationId`）と、`components.schemas` のオブジェクトschema（`properties` の名前と `required`。`allOf` 等の合成は比較しない）を読む。不正なJSON・3.xでない文書は `failed`（`contract.openapi-invalid`）、path itemの `$ref`・重複キーは `contract.openapi-unsupported`（warning）。
- 生成クライアント: openapi-typescript が出力する形（`export interface paths { "/v1/summary": { post: operations["summarize"]; get?: never; … } }` と `export interface components { schemas: { … } }`）。型が `never` のmethodは無いものとする。E11-02 は生成器を starter の `scripts/compute/generate-client.ts`（依存なし、Zodのschemaと実行時の操作記述子を出す）とし、その出力はこの形の `paths`・`components`・`operations` 型宣言を併せて出す（`test/starter-compute-client.test.ts` が starter の compute fixture で全件 matched を確かめる）。この形だけを認識する（認識できない形は `contract.client-unrecognized`、warning）。
- 比較（クライアントごと）: クライアントにだけある操作 `contract.operation-not-in-openapi`（error）、openapi.jsonにだけある操作 `contract.operation-not-in-client`（warning。古いクライアント）、operationIdの違い `contract.operation-id-mismatch`（error）、schemaの有無 `contract.schema-not-in-client`（warning）／`contract.schema-not-in-openapi`（error）、プロパティ名と必須の違い `contract.schema-mismatch`（error）。型そのものは比較しない（残余リスク）。

## グラフ（`toPythonGraph`）

| 要素 | 内容 |
|---|---|
| `file`（language: python／json／typescript） | Pythonファイル、openapi.json、クライアント |
| `imports`（file → file\|external、importer → imported） | 上表。evidenceは `import-declaration`／`dynamic-import` |
| `route`（routeKind: http） | openapi.jsonの操作ごとに1つ。IDは `route:<openapi.jsonのpath>#<METHOD> <path>`。sourcesは openapi.json の宣言と、一致したクライアントの宣言 |
| `contains`（openapi.json → route） | 操作の宣言 |

契約の不足（`contract.gap`、info）: schemaVersion 1には、TypeScriptのファイルからrouteへの辺の種類が無い（`calls-procedure` はtRPCのprocedureにしか向かず、種類の追加はschemaVersionの更新になる。graph-contractの互換規則）。そのため、生成クライアントと契約の対応は、routeのsourcesにクライアントの宣言を並べることと、reportの `correspondences` で表す。issueのスコープ「openapi.jsonとTS生成クライアントの対応edge」は辺としては未達（部分達成）で、辺の種類を追加するか（graph-contract、ADR-014）はオーナー判断のフォローアップとする。TRACE、route patternに使えない文字を含むpathの操作もreportだけに出し、`contract.gap` で報告する。

status: 解析できなかった入力（`failed`・`skipped` のファイル、列挙できなかった部分とgraphに出せない名前の対象ファイル（`enumeration-incomplete` 警告。名前は表示せず `\u003c` 等に置換）、解釈系なし、読めない契約・クライアント、`.python-version` が3.14以外）があれば `partial`。契約の不一致は解析の欠落ではないため、それだけでは `complete`（診断で示す）。Pythonファイルも契約も無い（Pythonモジュール未導入）場合は、空の `complete` に `python.no-target`（info、「対象なし」）。

## 試験

- `test/golden.test.ts`: `tests/fixtures/analyzer/python-optional`・`cross-language-contract-mismatch`（§10.4）と `tests/fixtures/analyzer-python/*`（`module-installed`・`dynamic-import`・`syntax-error`）の、report（`expected/analyzer-python.report.golden.json`）とgraph（`expected/analyzer-python.graph.golden.json`）。訪問順を変えた10回（graphは3回）で同一出力。CIのdeterminismジョブがLinux・macOSで実行する。更新は `UPDATE_GOLDEN=1 npm test --workspace packages/analyzer-python`（CIでは拒否）で、差分を確認してcommitする。契約の設定は `<case>/analyzer-python.json`（`project/` の外。revisionを変えない）
- `test/cases.test.ts`: 受入試験 E16-02-AT01・AT02 とTest Plan（正常・境界・失敗・security）
- `test/starter.test.ts`: `packages/starter-python` の実テンプレート（全ファイル解析、未解決0件、openapi.jsonの操作ごとのroute）
- 試験はCPython 3.14を必要とし、無ければ失敗する（skipしない）。CIは `astral-sh/setup-uv` と `uv python install 3.14` で導入する

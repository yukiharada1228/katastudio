# tests/fixtures/analyzer/

設計書§10.4の検証fixtureの雛形（Issue E13-02）。Analyzer（`analyzer-ts`・`analyzer-db`）が同じ入力から同じ出力を出すことを、golden JSONとの差分試験で確かめるための入力を置く。

## 構成

```
<case>/
  fixture.json   # 項目名（§10.4）、対象Analyzer、期待出力を作るIssue、期待する結果の説明
  project/       # 解析対象のプロジェクト（revision hashはこのディレクトリから計算する）
revisions.golden.json   # 全caseのファイル列挙とrevision（packages/analyzer-core の試験が比較する）
```

| case | §10.4の項目 | 期待出力を作るIssue |
|---|---|---|
| `reservation-domain` | 正常な予約ドメイン | E15-01、E16-01 |
| `forbidden-import` | 違反import | E16-01 |
| `path-alias` | alias | E16-01 |
| `type-only-import` | type-only | E16-01 |
| `import-cycle` | 循環 | E16-01 |
| `dynamic-import` | 動的import | E16-01 |
| `composite-fk` | 複合FK | E14-01 |
| `db-drift` | 宣言と実DBの差分 | E14-02 |
| `union-states` | union状態 | E15-01 |
| `ambiguous-function` | 曖昧な関数 | E16-03 |
| `syntax-error` | 構文エラー | E16-01、E17-01 |
| `huge-file` | 巨大ファイル | E17-01 |
| `symlink` | symlink | E13-02（列挙の方針はここで確定） |
| `python-optional` | Python optional | E16-02 |
| `cross-language-contract-mismatch` | クロス言語契約不一致 | E16-02 |

`status: skeleton` は、入力だけがあり、グラフのgolden（`<case>/expected/<analyzer>.golden.json`）が未作成であることを示す。各Analyzerの実装Issueが、`@katastudio/analyzer-core` の `formatEnvelopeGolden` と `checkGolden` でgoldenを追加し、statusを更新する。

E16-01（`packages/analyzer-ts` のアーキテクチャ解析）は、`reservation-domain`・`forbidden-import`・`path-alias`・`type-only-import`・`import-cycle`・`dynamic-import`・`syntax-error`・`symlink`・`huge-file` に、規則 `<case>/architecture/rules.json`（`project/` の外。revisionのgoldenを変えない）と、golden `<case>/expected/analyzer-ts.imports.golden.json`（抽出結果のグラフ）・`<case>/expected/analyzer-ts.architecture.golden.json`（規則評価の結果）を追加した。statusは他のAnalyzer（E15-01等）のgoldenが揃うまで `skeleton` のままとする。§10.4に無いcase（alias・barrel経由の違反、3ファイルの循環など）は `tests/fixtures/analyzer-architecture/`。

E14-01（`packages/analyzer-db` のDrizzle schema解析）は、`composite-fk` と `db-drift` に、golden `<case>/expected/analyzer-db.schema.golden.json`（table・列・制約の抽出結果）と `<case>/expected/analyzer-db.graph.golden.json`（グラフ）を追加した。`db-drift` のgoldenは宣言（`src/db/schema.ts`）の側だけで、実DB（`actual-db.sql`）との差分はE14-02が追加する。statusは `skeleton` のままとする。§10.4に無いcase（動的な列、relations()だけの関係、自己参照FK、table 0件、構文エラー、別ファイルの列helper等）は `tests/fixtures/analyzer-db/`。

E15-01（`packages/analyzer-ts` のDomain解析、ADR-007）は、`reservation-domain`・`union-states`・`ambiguous-function` にgolden `<case>/expected/analyzer-ts.domain.golden.json` を追加した。3件ともkitのマーカーもADR-041の配置も持たないため要素は0件で、`src/domain/` のexportは「規約外の場所」として未分類に列挙される（`fixture.json` の期待を更新した。`project/` は変えていない）。マーカーで書いたfixtureは `tests/fixtures/analyzer-domain/`。

E16-02（`packages/analyzer-python` のPython・OpenAPI解析）は、§10.4の「Python optional」（`python-optional`。Pythonモジュール未導入のTypeScriptだけのアプリ）と「クロス言語契約不一致」（`cross-language-contract-mismatch`。openapi.jsonと生成クライアント `schema.d.ts` が食い違う）を追加し、golden `<case>/expected/analyzer-python.report.golden.json`・`analyzer-python.graph.golden.json` を置いた。契約の設定（openapi.jsonとクライアントの組）は `<case>/analyzer-python.json`（`project/` の外）。statusは `skeleton` のままとする。§10.4に無いcase（Pythonモジュール導入済み、動的import・解決の境界、構文エラー）は `tests/fixtures/analyzer-python/`。

## 規則

- `project/` の中身はバイト単位でhashされる。改行コードの変換を止めるため、ルートの `.gitattributes` で `-text` を指定している。
- fixtureのコードは型検査・Lint・命名検査の対象外（ルートの `tsconfig.json`・`eslint.config.js` が `tests/fixtures/**` を除外）。依存パッケージ（`drizzle-orm` 等）は導入しない。Analyzerは静的に解析し、fixtureのコードをimport・実行しない。
- `symlink/project/src/link.ts`・`outside.ts` はsymlinkとしてコミットしている（Linux・macOSのcheckoutでsymlinkになる）。`outside.ts` はプロジェクト外（`../../fixture.json`）を指し、列挙が辿らないことを確かめる。ディレクトリへのsymlinkは、リポジトリの検査（`check:secrets` 等が追跡ファイルを読む）を壊さないよう、試験の一時ディレクトリで作る。
- 大文字小文字だけが異なる名前は、大文字小文字を区別しないFS（macOSの既定）でcheckoutできないため、試験の一時ディレクトリで作る（区別するFSでだけ実行）。
- 秘密情報・個人情報を置かない。

## 更新手順

1. fixtureを変更する。
2. `UPDATE_GOLDEN=1 npm test --workspace packages/analyzer-core` を手元で実行する（`CI` が設定された環境では更新を拒否する）。
3. `git diff tests/fixtures/analyzer/revisions.golden.json` で、変わったのが意図したcaseだけであることを確認してコミットする。

# tests/fixtures/analyzer-db/

`packages/analyzer-db`（Issue E14-01）の試験fixtureのうち、設計書§10.4に無いもの（§10.4の `composite-fk`・`db-drift` は `tests/fixtures/analyzer/`）。各caseの `project/` が解析対象、`expected/` がgolden（`analyzer-db.schema.golden.json`: schema report、`analyzer-db.graph.golden.json`: グラフ）。

| case | 内容 | 対応する試験 |
|---|---|---|
| `constraints` | 列の `.unique()`、複合unique、index・部分uniqueIndex、check、`length`・`enum`・`mode`、名前の省略、builderコールバック形式、namespace import、旧オブジェクト形式のextra config、export文でのexport | E14-01-AT01 |
| `dynamic-columns` | 引数を取る関数のspread、`Object.fromEntries`、computed key、文字列リテラルでない列名・table名 | E14-01-AT02 |
| `relations-only` | `relations()` だけで物理FKの無い関係と、物理FKのある関係 | E14-01-AT03 |
| `define-relations` | drizzle-orm 1.0の `defineRelations()`（schemaのnamespace import、`from`/`to`、`alias`） | E14-01-AT03 |
| `self-reference` | 自己参照FK（列の `references` とextraの `foreignKey`）、存在しない列への参照 | Test Plan Edge |
| `empty` | table 0件 | Test Plan Edge |
| `syntax-error` | 構文エラーのschema（全体が `failed`） | Test Plan Failure |
| `helper-columns` | 別ファイルの列helper（引数0個の関数・const・`export *` 経由。starterの `mutation-receipts.ts` と同じ形） | Test Plan Normal |

規則は `tests/fixtures/analyzer/README.md` と同じ: バイト単位でhashされるため改行コードを変換しない（`.gitattributes`）、型検査・Lintの対象外、`drizzle-orm` は導入しない（Analyzerは静的に解析しimport・実行しない）、秘密情報・個人情報を置かない。goldenの更新は `UPDATE_GOLDEN=1 npm test --workspace packages/analyzer-db`（CIでは拒否）で行い、差分を確認してcommitする。

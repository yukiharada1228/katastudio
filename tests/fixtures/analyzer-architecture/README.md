# tests/fixtures/analyzer-architecture/

設計書§10.4に無い、アーキテクチャ解析（Issue E16-01、`packages/analyzer-ts`）用のfixture。§10.4の13件は `tests/fixtures/analyzer/`（analyzer-coreの試験が件数を固定している）。

```
<case>/
  fixture.json                 # 目的と期待する結果
  project/                     # 解析対象（tsconfig.json とソース）
  architecture/rules.json      # 規則（architecture-rules@1）
  expected/analyzer-ts.imports.golden.json        # 抽出結果のグラフ（graph-contract envelope）
  expected/analyzer-ts.architecture.golden.json   # 規則評価の結果
```

| case | 内容 |
|---|---|
| `alias-barrel` | tsconfigのalias経由・barrel経由の禁止依存（受入試験AT02）、`import { type X }` と `import type` |
| `cycle-three` | 3ファイルの実行時循環と、型のみの循環（循環にしない） |
| `unresolved` | 解決できないalias・ファイル、未導入の外部パッケージ、`node:` 組込み、CSS |
| `modules` | module×layer: 公開入口、許可対、自モジュールの入口、モジュール循環、配置、外部パッケージ、例外、composition root、除外したテストへのimport |
| `edge-kinds` | conventions.md §4 の全7種の辺と型のみの判定 |

- fixtureのコードは型検査・Lintの対象外（ルートの設定が `tests/fixtures/**` を除外）。依存パッケージは導入しない。`kata-fixture-*` は存在しないパッケージ名として使う
- 改行コードは変換しない（ルートの `.gitattributes`）。秘密情報・個人情報を置かない
- goldenの更新: `UPDATE_GOLDEN=1 npm test --workspace packages/analyzer-ts`（CIでは拒否）。差分をレビューしてコミットする

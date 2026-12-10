# packages/module-registry

公式モジュールの配置物（`<name>/<version>/manifest.json`、`templates/`、`integration/`）を置く場所。MIT（`LICENSING.md`。生成アプリに入るもの）。P0ではこのディレクトリを `kata` CLI（`packages/cli`）に同梱し、CLIは同梱した索引と各manifest・各ファイルを sha256 で照合してから計画する。任意URL・外部manifest・任意shell hookは受け付けない（ADR-023、設計書§22.3）。

現時点ではモジュール本体は無く、契約だけがある（Issue E32-01）。

- `schema/manifest.schema.json`: manifestのJSON Schema（draft 2020-12）。**生成物**で、正本は `packages/cli/src/contracts/manifest.ts` のZodスキーマ。変更したら `npm run generate:schema -w @katastudio/cli` で作り直す。`packages/cli/test/json-schema.test.ts` が、ファイルと生成結果の一致を検査する。
- JSON Schemaが表せない項目間の規則（重複、大文字小文字を畳んだパスの衝突、配置先と層の対応、禁止場所、NFC等）はZodにだけあり、`$comment` に列挙している。manifestの検査はZodスキーマ（`@katastudio/cli/contracts` の `ModuleManifestSchema`）で行う。

このディレクトリはnpm workspaceではない（`package.json` を持たない）。モジュールを置く時点（E32-05以降）で、CLIへの同梱方法とあわせて扱いを決める。

# tests/fixtures/compat/

依存更新のPRが通すべき互換fixture（E38-07、ADR-048）。手順は `docs/operations/dependency-update.md`。

- `cases.json` が全ケースの一覧で、`tests/ci/compat-fixtures.test.ts`（`npm test` に含まれる）が各ケースのコマンドを実際に実行し、終了コードと出力を比べる。ここに置いたファイルは必ずどれかのケースから使う（使われないfixtureがあると試験が失敗する）。
- 現行の依存に対するケース: `starter-current`（テンプレートの固定版と許可リストの一致、`packages/starter/scripts/check-dependencies.mjs`）、`root-peers`（ルートの依存木の `npm ls` の問題が既知の1件だけ）、`typescript/`（固定したTypeScriptが、このリポジトリが書く構文を受け付け、Nodeの型除去で動かせない構文を拒否し続けること）。
- 手順の負例・リハーサル用のケース: `patch-update/`・`peer-linked/`・`vulnerable-stop/`。パッケージ名 `@compat-fixture/*`、脆弱性勧告 `GHSA-0000-e387-0000` は架空で、インストールしない（lockfileのintegrityも架空の値）。勧告の形は `npm audit --json`（npm 11.20.0）の出力に合わせた。
- 期待値を変える場合は、PR本文に理由を書く。

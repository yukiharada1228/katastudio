# tests/fixtures/db-policy/

E29-02（ADR-019）の db-policy 検査器 `packages/eslint-plugin-kata` の入力。試験は `packages/eslint-plugin-kata/test/`。

- `app/`: ESLintルール（型情報つき）の fixture。starterと同じ配置（`apps/api/src`、`packages/modules/<m>/adapters|domain`、`packages/platform/db`）。負例の行は `// expect: <ruleId> …` を持ち、所見がこの印と完全に一致することを試験する（余分も漏れも不可）。`adapters/user-repository.ts`・`schema.ts`・`reexport.ts`、`apps/api/src/composition.ts` は正例（所見0件）。`adapters/neg-erasure.ts` は型注釈・代入・戻り値・プロパティ・リテラル・spreadによる型の消去の負例（末尾の `kept` は正例）。`adapters/limits.ts` の `// limit:` の行は検出されない限界（ADR-019 D-7）。`db-policy-exceptions.json` の EX-0001 は例外レジストリの書式の使用例で、承認ではない（node:sqlite backup の候補。E27-02が登録する）。`migrations/` の SQL と `*.d.ts` は対象外の確認用。`neg-canary.ts` の canary は文字列の中身がメッセージに出ないことの確認用で、秘密情報ではない。
- `boundary/`: ORM層境界（E16-01の規則評価、`architecture/rules.json` は starter の写し）の fixture。負例ファイルの1行目に `expect: <ruleId> <reason>` を書く。

型は、ルートの `node_modules` の drizzle-orm と @cloudflare/workers-types から解決する。対象コードは import・実行しない。

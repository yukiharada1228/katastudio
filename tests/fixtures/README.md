# tests/fixtures/

テストの入力データとgolden（期待出力）を置く。

- 配置: `tests/fixtures/<対象>/<ケース名>/`。golden は `tests/fixtures/golden/<名前>`。
- golden の比較は `tests/helpers/golden.ts` の `matchGolden()` を使う。更新は `UPDATE_GOLDEN=1 npx vitest run` で行い、差分をレビューしてからコミットする。CIでは `UPDATE_GOLDEN` を設定しない。
- 一時的な木構造が必要なテストは、fixtureを増やす代わりに `tests/helpers/tmp-repo.ts` で実行時に作ってよい。
- fixture は型検査・Lint・命名検査の対象外。秘密情報の形をした偽の値は `tests/fixtures/secrets/` にだけ置く（`npm run check:secrets` の除外対象）。本物の秘密情報・個人情報は置かない。
- 生成アプリのテンプレートなど、fixture自体が利用者に配布されるものはここに置かない（各パッケージ内に置く）。

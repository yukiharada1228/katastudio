# @katastudio/design-tokens

生成アプリのテーマトークン（非機密の表示値）だけを持つパッケージ。MIT（`LICENSING.md`。生成アプリに入るもの）。Issue E39-02、ADR-032 (4)、ADR-043 (2)。

- `src/tokens.ts` だけを持つ。`tokens` は Neutral テーマ（`@astryxdesign/theme-neutral@0.7.20`）のトークンへの上書きで、初期値は空（Neutral のまま）。値は1つ（light・dark共通）か `[light, dark]`。
- トークン名は Astryx の `TokenName` 型で検査する（`import type` だけ。実行時コード・UI部品は持たない）。`--_` で始まる内部変数は上書きしない。URL・スクリプト・鍵のような値は入れない（`test/tokens.test.ts`）。
- 生成アプリへは `packages/starter-ui/scripts/sync-starter.ts` が `packages/starter/apps/web/src/ui/design-tokens.ts` として同じ内容を複製する。テーマへの適用は starter-ui の `src/theme.ts`、light・dark のコントラスト検査は starter-ui の `scripts/check-theme-contrast.ts`。
- `@astryxdesign/core` は型のための peer（同じ固定版 0.7.20）。`studio-ui` には依存しない（`npm run check:license`）。

# @katastudio/starter-ui

生成アプリへソースとして配るUI。MIT（`LICENSING.md`。生成アプリに入るもの）。Issue E39-02、ADR-032、ADR-043。

KataStudioが書いたソースだけを持ち、Astryx（MIT、`@astryxdesign/core`・`@astryxdesign/theme-neutral` 0.7.20）のコンパイル済み部品と className・style・Tailwind だけで画面を作る。StyleXのソースAPI（`stylex.create` 等）、`@stylexjs/stylex` の直接import、`xstyle`、swizzle・テンプレート由来のソース、`source` 条件は使わない（`docs/design-system/astryx-contract.md` 第2節）。Astryx・StyleX・Figtree は同梱しない（ADR-032 (11)。生成アプリが npm registry から固定版を取得する）。

| パス | 内容 | 生成アプリでの複製先 |
|---|---|---|
| `src/app.css` | CSSエントリ。先頭の `@layer reset, theme, base, astryx-base, astryx-theme, components, utilities;` と分割import（ADR-032 (3)） | `apps/web/src/ui/app.css` |
| `src/app-theme.tsx` | ルートのテーマProvider `AppTheme`（mode: system・light・dark） | `apps/web/src/ui/app-theme.tsx` |
| `src/theme.ts` | アプリのテーマ（Neutral、または design-tokens の上書きで拡張） | `apps/web/src/ui/theme.ts` |
| `src/welcome-panel.tsx` | ウェルカム画面のパネル | `apps/web/src/ui/welcome-panel.tsx` |
| `src/design-tokens.ts` | このパッケージ内での `@katastudio/design-tokens` の再export（生成アプリでは design-tokens の `src/tokens.ts` の複製に置き換わる） | `apps/web/src/ui/design-tokens.ts` |
| `scripts/check-css-layers.ts` | CSSエントリの形と、ビルド出力のレイヤ順（ページが読む順）の静的検査（ADR-032 (13)。参考実装は `spikes/e39-06/lib.mjs`） | `scripts/check-css-layers.ts` |
| `scripts/check-theme-contrast.ts` | テーマの light・dark のコントラスト検査（WCAG、文字 4.5:1） | `scripts/check-theme-contrast.ts` |
| `scripts/sync-starter.ts` | 上の複製を書く（`--check` は差分の検査。試験 `test/sync.test.ts` が実行） | （複製しない） |

- `npm run build` は `demo/` を Vite（PostCSS経由のTailwind）でビルドし、CSSエントリと `dist` のレイヤ順を検査する。
- 続けて `npm run build-storybook` が `stories/` を Storybook 10.6.9（`@storybook/react-vite`、`.storybook/`、telemetry off）で `storybook-static/` へビルドし、その出力のレイヤ順も検査する。Storybook の設定と Story は `tsconfig.storybook.json`（`skipLibCheck: true`、ADR-032 (14)）で型検査する。`stories/` と `.storybook/` は生成アプリへ複製しない。
- 変更したら `node packages/starter-ui/scripts/sync-starter.ts` で `packages/starter` へ複製し、starter の検査（型検査・lint・試験・build・Storybook）を通す。
- 依存の向き: Studio用のパッケージ・管理API・Studioのsessionに依存しない（`test/references.test.ts`、`npm run check:license`）。

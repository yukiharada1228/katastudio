# @katastudio/studio-ui

Studio本体の画面部品。PolyForm Noncommercial 1.0.0（`LICENSING.md`。Studio本体）。Issue E39-02、ADR-032、ADR-043。Studioの画面そのもの（E18-*）はここでは作らない。

- `src/studio-theme.tsx`: Studioのルートのテーマ `StudioTheme`（Neutral、mode: system・light・dark）。1ドキュメントに1つで、Studioの `<html>` にだけ `data-theme` を書く。
- `src/preview-frame.tsx`・`src/preview-url.ts`: 生成アプリを別ドキュメントとして表示する iframe。loopback（127.0.0.1・localhost・[::1]）の http(s) で、Studioと**別origin**のURLだけを表示する（同一originは文書の文脈を共有するため拒否）。Studioからスタイル・スクリプト・メッセージを渡さない（postMessage の契約は設計書§29.4、E18）。
- `src/studio.css`: StudioのCSSエントリ。生成アプリと同じ形（ADR-032 (3)）。`npm run build` が `demo/` をビルドし、starter-ui の `check-css-layers.ts` でエントリと出力のレイヤ順を検査する（PolyForm対象がMIT対象に依存するのは可）。
- `stories/`・`.storybook/`: Storybook 10.6.9（`@storybook/react-vite`、telemetry off）。`npm run build` の最後に `npm run build-storybook` が `storybook-static/` へビルドし、その出力のレイヤ順も検査する。型検査は `tsconfig.storybook.json`（`skipLibCheck: true`、ADR-032 (14)）。
- `scripts/probe-preview-isolation.mjs`: 実ブラウザでStudio（dark）と iframe 内の生成アプリ（light）が同時に別テーマで表示され、CSSが干渉しないことの手動プローブ（packages/starter の Playwright・Chromium を借りるため CI では動かさない）。
- Astryx は pre-built 部品・className・Tailwind だけで使う（`docs/design-system/astryx-contract.md`）。Studioの UI の外枠に「Meta」「Astryx」の名前・ロゴを使わない（ADR-032 (9)）。

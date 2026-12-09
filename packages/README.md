# packages/

ライブラリ・CLI・テンプレート・Skills等のパッケージ（npm workspace）を置く。構成は設計書§5に従う。生成アプリに入るもの・生成アプリが依存するもの（MIT）は、PolyForm Noncommercialのパッケージに依存しない。

- 1ディレクトリ = 1 package（`package.json` を持つ）。名前は `@katastudio/<dir>`。
- パッケージを作る前に、`LICENSING.md` の「パス別の区分」にパスを追加し、`package.json` の `license` とパッケージ直下の `LICENSE`（ルートの `LICENSE` または `LICENSE-MIT` の複製）を区分に合わせる。`npm run check:license` が検査する。
- `typecheck`・`lint`・`test`・`build` のnpm scriptを持つと、ルートの同名scriptから実行される（`scripts/ci/run-workspaces.ts`）。

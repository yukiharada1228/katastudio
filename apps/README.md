# apps/

KataStudio本体のアプリケーション（npm workspace）を置く。構成は設計書§5に従う。ローカル実行版（ADR-050）では、利用者のPCで動くStudioの画面とローカルサーバをここに置く。

- 1ディレクトリ = 1 package（`package.json` を持つ）。名前は `@katastudio/<dir>`。
- パッケージを作る前に、`LICENSING.md` の「パス別の区分」にパスを追加し、`package.json` の `license` とパッケージ直下の `LICENSE`（ルートの `LICENSE` または `LICENSE-MIT` の複製）を区分に合わせる。`npm run check:license` が検査する。
- `typecheck`・`lint`・`test`・`build` のnpm scriptを持つと、ルートの同名scriptから実行される（`scripts/ci/run-workspaces.ts`）。

# apps/

KataStudio本体のアプリケーション（npm workspace）を置く。構成は設計書§5に従う。ローカル実行版（ADR-050）では、利用者のPCで動くStudioの画面とローカルサーバをここに置く。

- 1ディレクトリ = 1 package（`package.json` を持つ）。名前は `@katastudio/<dir>`。
- パッケージを作る前に、`LICENSING.md` の「パス別の区分」にパスを追加し、`package.json` の `license` とパッケージ直下の `LICENSE`（ルートの `LICENSE` または `LICENSE-MIT` の複製）を区分に合わせる。`npm run check:license` が検査する。
- 各パッケージは `typecheck`・`lint`・`test`・`build` のnpm scriptを持つ。ルートの同名scriptから実行される（`scripts/ci/run-workspaces.ts`）。持たない場合は `package.json` の `"kata": { "skipScripts": { "<script>": "<理由>" } }` で理由を明記する。どちらも無いとCIが失敗する（新しいパッケージが検査から漏れないようにするため）。
- ライセンス境界の検査は `package.json` の依存宣言（`npm:` alias、`file:`／`link:` を含む）だけを見る。宣言せずにhoistされた他パッケージをimportすることは、現時点では検出しない（import規則の検査はE36で追加する）。

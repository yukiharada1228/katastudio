# 依存の供給網ポリシー（E03-04、ADR-048）

- Issue: E03-04（#60）。決定: ADR-048（2026-12-10、委任に基づく決定。`docs/planning/delegation.md`）
- 対象: このリポジトリ（モノレポ）のnpm依存。KataStudioはローカルツール（ADR-050）であり、利用者のPCで動くStudio・`kata` CLI・Analyzer・テンプレートの依存を対象にする
- 対象外: Sandboxイメージのスキャン（E06-01、ホスト提供とともにdeferred）、依存更新の運用手順（E38-07）、生成アプリ側のinstall scriptの扱い（E30-02）
- 設定と実装: `.npmrc`、`scripts/ci/dependency-policy.json`（許可リスト・例外）、`scripts/ci/check-lockfile.ts`、`scripts/ci/check-install-scripts.ts`、`scripts/ci/check-forbidden-deps.ts`、`scripts/ci/audit-deps.ts`、`scripts/ci/sbom.ts`、`.github/workflows/supply-chain.yml`、試験は `tests/ci/`

## 1. 検査の一覧

| 検査 | コマンド | ネットワーク | `npm run check` | CI |
|---|---|---|---|---|
| lockfileの取得元とintegrity | `npm run check:lockfile` | 不要 | 含む | `ci`・`supply-chain` |
| lockfileだけの変更（自分のpackage.jsonの依存欄の変更なし） | `node scripts/ci/check-lockfile.ts --base origin/develop` | 不要（git履歴） | 含まない（比較対象がないため） | `supply-chain`（pull_request） |
| install scriptの許可リスト | `npm run check:install-scripts` | 不要 | 含む | `ci`・`supply-chain` |
| 禁止依存（LLM SDK、ClaudeのOAuth／APIエンドポイント） | `npm run check:forbidden-deps` | 不要 | 含む | `ci`・`supply-chain` |
| SBOM（CycloneDX 1.5） | `npm run check:sbom`（検証のみ）／`node scripts/ci/sbom.ts --out sbom.cdx.json` | 不要 | 含む（検証のみ） | `supply-chain`（成果物 `sbom-cyclonedx` として90日保存） |
| 脆弱性スキャン | `npm run audit:deps` | 必要（registry.npmjs.org） | 含まない | `supply-chain`（PR・develop・毎週月曜） |
| registry署名・attestation | `npm audit signatures` | 必要 | 含まない | `supply-chain` |

`npm run check:supply-chain` はネットワーク不要の4検査をまとめて実行する。

## 2. lockfile

- npm以外のlockfile（`yarn.lock`、`pnpm-lock.yaml`、`bun.lock(b)`）は置かない。
- 追跡されている全ての `package-lock.json`（ルート、`spikes/*` を含む。`tests/fixtures/` は除く）で、インストールされる全パッケージの `resolved` が `https://registry.npmjs.org/` で始まり、`sha512-` のintegrityを持つこと。git・http・`file:`・tarball URL・他のregistryは、パッケージのパスと共に報告して失敗する。ワークスペースへのリンクは `apps/` か `packages/` の下だけを指すこと。
- `.npmrc` で `registry=` または `@scope:registry=` を公式以外に変えない。
- pull requestで、lockfileが変わったのに、そのlockfileが記録する `package.json`（lockfileと同じディレクトリの `package.json` と、それが `workspaces` で宣言するワークスペース。ルートのlockfileならルートと `apps/*`・`packages/*` の `package.json`）のどれも依存欄（`dependencies`・`devDependencies`・`peerDependencies`・`peerDependenciesMeta`・`optionalDependencies`・`bundle(d)Dependencies`・`overrides`・`workspaces`）を変えていない場合は失敗する（依存を気づかれずに差し替える経路のため）。`spikes/*`・`tests/fixtures/**` 等の無関係な `package.json` や、`scripts`・`description` だけの変更では外れない。ただし、lockfileのインストール済み項目（`node_modules/` を含むパス。ワークスペースへのリンクを含む）が変更前後で同一で、ワークスペースとルートの項目（npmが `package.json` から写す name・version・license・bin・engines・依存範囲）だけが変わった場合は失敗にしない（例: ワークスペースに `bin` を追加。写し元の `package.json` は同じ差分でレビューされる）。
  - この規則は検知の目印であり、証明ではない。ある依存を1つ変えたPRが、同じlockfileの無関係な項目（推移的な依存を含む）も差し替えることは防げない。依存を変えるPRのレビューでは、lockfileの差分で変わったパッケージが `package.json` の変更で説明できるかを確かめる。推移的な依存だけの更新（脆弱性修正等）が必要な場合は、PR本文に理由と変わったパッケージを書き、レビューのうえ `deps:lockfile-only` ラベルを付ける。ラベルで外れるのはこの規則だけで、取得元とintegrityの検査は外れない。

## 3. install script

- ルートの `.npmrc` に `ignore-scripts=true` を置き、依存の `preinstall`・`install`・`postinstall` を既定で実行しない（`npm ci` も `npm install` も同じ）。CIは念のため `npm ci --ignore-scripts` と明示する。
  - npmは `.npmrc` の同じキーを後の行で上書きする（npm 11.20.0で、`ignore-scripts=true` の後に `ignore-scripts=false` を置くと `npm config get ignore-scripts` は false。2026-12-10に実測）。このため検査は、セクション外の `ignore-scripts` の行が1つ以上あり、その全てが厳密に `true` であることを求める（`false`・`"false"`・`0`・値なし等が1行でもあれば失敗）。検査が通る `.npmrc` で npm自身が true と解釈することを `tests/ci/check-install-scripts.test.ts` が `npm config get` で確かめる。
  - `npm run <script>`・`npm test` のように明示したスクリプトは実行される。`pre<name>`／`post<name>` は実行されないため、ルートとワークスペースの `package.json` には pre／post スクリプトとinstall系のlifecycle（`preinstall`・`install`・`postinstall`・`prepare` 等）を置かない（`npm run check:install-scripts` が検出して失敗する）。
- ルートの `package-lock.json` と、ルートの workspaces から否定パターンで外した独立プロジェクト（`!packages/starter`。自前の `package.json`・`package-lock.json`・`.npmrc` を持つ）の `package-lock.json` で `hasInstallScript` を持つパッケージは、`scripts/ci/dependency-policy.json` の `installScripts` に理由付きで載っていなければ失敗する。どのlockfileのパッケージにも当たらない古い項目も失敗にする。独立プロジェクトにも `ignore-scripts=true` の `.npmrc` を求める（npmは実行したプロジェクトの `.npmrc` を読む）。
  - `run: false`: スクリプトを確認し、実行しなくても動くと判断したもの。現在は `fsevents`（vite経由。gypfileから `node-gyp rebuild` が推定されるが、ビルド済みの `fsevents.node` を同梱している）、`esbuild`・`workerd`（`packages/starter`。プラットフォーム別パッケージを確認し、無ければlockfile外で取得する `install.js`。実行時は同じパッケージを解決し、starterの試験とbuildはスクリプトなしで通る）、`@swc/core`（`packages/starter`、`@vitejs/plugin-react-swc` 経由。プラットフォーム別のbindingを読めない場合だけlockfile外で `@swc/wasm` を入れる `postinstall.js`。bindingはスクリプトなしで読め、starterのjsdom試験・Storybook build・Storybookのブラウザ試験が通る。E38-03）、`@astryxdesign/core`（`packages/starter` とルートのUIパッケージ。`astryx init` を促す1行を出すだけの `postinstall.mjs` で、書込・spawn・通信なし。UIパッケージとstarterのbuild・試験がスクリプトなしで通る。E39-02）。
  - `run: true`: 実行が必要なもの。`node scripts/ci/check-install-scripts.ts --run-allowed` が、そのパッケージだけを `npm rebuild <name> --ignore-scripts=false` で実行する（CIの `supply-chain` ジョブで実行。開発者のPCでも同じコマンドを使う）。現在は該当なし。
- `spikes/*` はワークスペースではなく、CIでインストールしない。Spikeで依存を入れる場合も `npm ci --ignore-scripts` を使い、必要なスクリプトは報告書に書いて明示的に実行する。

### 許可リスト外のscriptが必要なパッケージでbuildが失敗した場合の手順

1. 失敗したパッケージと、そのパッケージに `hasInstallScript` があることを確かめる（`npm run check:install-scripts` が許可リスト外として名前とパスを出す）。
2. そのパッケージの `package.json` の `preinstall`／`install`／`postinstall`（または `binding.gyp`）を読み、何をするか（ネイティブビルド、バイナリのダウンロード、ファイル生成）と、ダウンロード先を確認する。不明な外部への送信・資格情報の読み取り・難読化されたコードがあれば採用しない。
3. スクリプトなしで代替できるか検討する（ビルド済みバイナリを同梱する版、`optionalDependencies` でのプラットフォーム別パッケージ、別のパッケージ）。
4. 実行が必要なら、`scripts/ci/dependency-policy.json` の `installScripts` に `{ "run": true, "reason": "<何をするか・なぜ必要か・確認した版>" }` を追加し、同じPRで `--run-allowed` による実行と試験の成功を確かめる。版を上げるたびにスクリプトを再確認する。
5. 実行しなくて済むと確認した場合は `run: false` で登録する。

## 4. 脆弱性スキャン

- `npm audit --json` をルートと `packages/starter`（`--prefix`）で実行し、`scripts/ci/dependency-policy.json` の `audit` を適用する。開発依存も対象にする（開発者のPCとCIで実行されるため）。
  - Critical／High: 失敗（exit 1）。マージしない。リリースの仕組み（E32-13・E44-02）は、このジョブが成功していることを新規配布の条件にする（Critical／Highがある間は新しい版を配布しない）。
  - Moderate: 警告として表示し、失敗にしない。修正版があれば通常の依存更新（E38-07）で取り込む。
  - Low／Info: 件数のみ。
- 例外: 到達しない経路である等の理由で一時的に受け入れる場合は、`audit.exceptions` に `{ "id": "GHSA-xxxx-xxxx-xxxx", "reason": "...", "expires": "YYYY-MM-DD" }` を登録する。期限を過ぎた例外は無効になり、再び失敗する。期限は最長90日を目安にする。
- 脆弱性DB（registryのbulk advisory API）に到達できない、エラーを返した、監査報告の形をしていない場合は、**成功にしない**。「NOT VERIFIED」と表示してexit 2で失敗する。到達できるようになってから再実行する。
- CIの負例対照: `supply-chain` ジョブは、Critical（GHSA-xvch-5gv4-984h）を持つ `minimist@1.2.5` に固定したlockfileを一時ディレクトリに作り（インストールはしない）、スキャンがexit 1で失敗することを毎回確かめる。リポジトリに脆弱な版のlockfileを置かないのは、GitHubの依存グラフが警告を出すため。
- `npm audit signatures` で、インストールした全パッケージのregistry署名（と、あればattestation）を検証する。ルートだけが対象: `packages/starter` では registry が `wrangler@4.167.0` のattestationに `OK`（JSONでない本文）を返し npm が `FETCH_ERROR` で止まるため（2026-12-10に実測）、対応するまで starter の署名検証は行っていない。
- スケジュール実行（毎週）で、マージ後に公開された勧告を検出する。

## 5. SBOM

- CycloneDX 1.5（JSON）を、ルートの `package-lock.json` と `packages/starter/package-lock.json` から（lockfileごとに1つ）`scripts/ci/sbom.ts` で生成する。新しい依存は追加しない。
- `npm sbom` を使わない理由: npm 11.20.0 は、このリポジトリの依存木に対して `ESBOMPROBLEMS`（typescript-eslintの任意peer `@typescript/native` が7.1の開発版を求め、リポジトリが意図して7.0.2に固定しているため invalid と判定）と `EINVALIDPURLTYPE`（非公開のルート `package.json` に version が無い）で停止する（2026-12-10に実測）。生成器は npm の `lib/utils/sbom-cyclonedx.js` と同じ規則（bom-ref `<name>@<version>`、purl、lockfileのintegrity由来のSHA-512、scope、`cdx:npm:package:development` 等）に従い、`tests/ci/sbom.test.ts` が npm の受け付ける依存木で `npm sbom` の出力（components・purl・hash・scope・依存グラフ）と一致することを確かめる。
- CIの `supply-chain` ジョブが `sbom.cdx.json` と `sbom-starter.cdx.json` を成果物 `sbom-cyclonedx` として保存する（90日）。配布物への添付はE32-13で扱う。

## 6. 禁止依存

KataStudioは独自のエージェント・独自のOAuth・認証の仲介を作らない（ADR-050。利用者が自分で導入した未改変のClaude Codeを使う）。これを機械的に確かめるため、次を禁止する。

- 対象: ルート・全ワークスペース・独立プロジェクト（`packages/starter`）の `package.json`（dependencies・devDependencies・peerDependencies・optionalDependencies。`npm:` 別名を含む）、ルートと独立プロジェクトの `package-lock.json`（推移的な依存を含む）、`apps/` と `packages/` の下の追跡ファイル。`packages/skills/upstream/` は無改変で同梱する第三者の文書のため走査しない。
- 禁止パッケージ: `@anthropic-ai/*`（Anthropic SDK、Claude Agent SDK、Claude Code本体を含む。StudioはClaude Codeを同梱しない）、`anthropic`、`claude-code`、`openai`、`@openai/*`、`@google/generative-ai`、`@google/genai`、`@google-cloud/vertexai`、`@aws-sdk/client-bedrock-runtime`、`@aws-sdk/client-bedrock-agent-runtime`、`@mistralai/*`、`cohere-ai`、`groq-sdk`、`ollama`、`replicate`、`together-ai`、`@huggingface/inference`、`ai`、`@ai-sdk/*`、`langchain`、`@langchain/*`、`llamaindex`。一覧は `scripts/ci/check-forbidden-deps.ts` の `FORBIDDEN_PACKAGES`。
- 禁止するコード上の参照: Anthropic API（`api.anthropic.com`）、claude.ai／claude.com／anthropic.com の OAuth のURL、他社LLMのAPIエンドポイント、Claudeの資格情報（`.claude/.credentials.json`、`ANTHROPIC_API_KEY`、`ANTHROPIC_AUTH_TOKEN`、`CLAUDE_CODE_OAUTH_TOKEN`）、上記SDKのimport（JS/TS・Python）。
- 例外: 生成アプリの公式aiモジュール（P1）等は、別の承認（ADR）を得てから、`forbiddenPackageExceptions`（`package`・対象の `paths`・`approval`・`reason`）と `forbiddenSourceExceptions`（`file`・`rule`・`approval`・`reason`）に登録する。承認のない登録は、レビューで差し戻す。
- 限界: 文字列の組み立て・動的import・難読化は検出できない。検査は意図しない混入の検出であり、悪意あるコードの検出ではない。

## 7. 依存の追加・更新（ADR-048の決定）

- 依存は完全固定（`.npmrc` の `save-exact=true`）し、lockfileをコミットする。
- 自動更新はしない（Dependabot等による自動マージを置かない）。更新は、変更理由を書いたPRで `package.json` と `package-lock.json` を同時に変え、上記の全検査と既存の試験（golden fixtureを含む）を通してからマージする。
- 新しい版を配布する場合（E32-13）は、互換fixtureでの確認と所有者の明示的な承認（公開は所有者に残す判断）を経る。手順の詳細はE38-07。

## 8. 残余リスク

- `npm audit` はGitHub Advisory Databaseに登録された勧告しか見ない。未登録の悪意ある版（乗っ取り直後の公開等）は検出できない。署名検証はregistryが配布したことの確認であり、内容の安全性は保証しない。
- 脆弱性スキャンはネットワークが必要なため `npm run check` に含めない。ローカルで確認するには `npm run audit:deps` を実行する。
- lockfileだけの変更の検査は、pull request上でのみ評価される。developへの直接pushはブランチ保護で防ぐ前提である。
- install scriptを止めても、依存のコードはimport・実行時に動く。install scriptの停止は、インストール時点での任意コード実行を防ぐだけである。
- SBOMの生成器は自前のため、npmの出力規則の変更に追随しない可能性がある。npmの更新時は `tests/ci/sbom.test.ts` の照合試験で差を検出する。

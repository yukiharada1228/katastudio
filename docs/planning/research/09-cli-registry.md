# 09. CLI・モジュールレジストリ・生成エンジン 調査結果

調査日: 2026-12-09 / 対象: 設計書 v0.10 第22節・24.2・29.8・30節、要求 MOD-01〜10 / CLI-01 / ARC-01、Issue E32-01〜04 / E35-01〜04 / E36-02 ほか
凡例: 【確認済】= 一次資料（ソース・公式docs・npm registry・GitHub API）で今回確認。【推測】= 確認済み事実からの推論。【未検証】= 今回確認できなかった。

略記: `shadcn@c666d3c` = `shadcn-ui/ui@c666d3cf934de461faf5ebfb24717cf06ab3bbd5`

---

## 1. 確認した事実

### 1.1 名称・識別子の利用状況（設計書30節に直結）

| 対象 | 事実 | 根拠 |
|---|---|---|
| npm `kata`（unscoped） | **取得済み**。v1.0.3「Generate HTML from template literal」、AGPL-3.0-only、作成 2014-09-05、最終更新 2022-06-19。binなし | `npm view kata`（2026-12-09実行） |
| npm `@katastudio/cli` `/framework` `/analyzer` `/registry`、`katastudio` | いずれも **404（未公開）**。`scope:katastudio` の検索結果は0件 | `npm view`、`https://registry.npmjs.org/-/v1/search?text=scope%3Akatastudio` |
| npm scope `@katastudio` 自体の空き | 404で分かるのは「公開パッケージがない」ことだけ。scope（npm org/user名 `katastudio`）が登録済みかどうかは **未検証**（`https://www.npmjs.com/org/katastudio` は403で判定不能） | 同上 |
| **bin名 `kata` を登録している既存npmパッケージ** | `kata-cli@2.7.2`（Kata AI、bin `kata`、最終更新2022）、`@kata-sh/cli@0.17.1`（bin `kata` と `kata-cli`、2026-07更新）、`@katahq/cli@0.13.0`（bin `kata`、「One tool to configure all your AI harnesses / agents」、2026-07更新） | `npm view <pkg> bin` |
| **Homebrew formula `kata`** | **存在する**。v0.25.0「Local-first, federated issue tracker for humans and coding agents」（kenn-io/kata、GitHub 554 stars、2026-12-08 push）。`brew install kata` で `kata` コマンドが入る | `https://formulae.brew.sh/api/formula/kata.json`、`gh api repos/kenn-io/kata` |
| Kata Containers | 実行ファイルは `kata-runtime`、`containerd-shim-kata-v2`、`kata-monitor`、`kata-ctl` 等。**`kata` 単体のバイナリは確認されず**（`src/runtime/cmd/` は3ディレクトリ、Makefileの `TARGET = $(BIN_PREFIX)-runtime`） | `kata-containers/kata-containers@5914332c01e397027c24d3705bb030afac38479f:src/runtime/cmd`, `src/runtime/Makefile:71,331,335`, `src/tools/` |
| **GitHub org `katastudio`** | **既に存在する**（type=Organization、表示名「Kata Studio Click」、2022-11-11作成、公開repo 3件: elevenboard / TinyMont / rss-server、最新push 2026-10-09）。`katastudio/katastudio` リポジトリは404 | `gh api users/katastudio`、`gh api orgs/katastudio/repos` |

要点: `kata` というbin名は**npm上に少なくとも3件、Homebrewに1件**の先行利用があり、うち2件（kenn-io/kata、@katahq/cli）は「AIコーディングエージェント向けCLI」で領域が近い。Kata Containers とは bin 名レベルでは衝突しない。GitHub org `katastudio` は第三者が保有している。

### 1.2 shadcn/ui CLI・registry の現行実装（shadcn@c666d3c、`shadcn` 4.24.1 / `@shadcn/registry` 0.3.1）

構成
- CLI本体 `packages/shadcn`（commander ^14、Node `>=20.18.1`、MIT）。コマンド: init / apply / add / diff / docs / view / search / migrate / eject / info / build / mcp / preset / registry。`shadcn@c666d3c:packages/shadcn/src/index.ts:33-47`、`packages/shadcn/package.json`
- 解決・取得・適用ロジックは別パッケージ `@shadcn/registry`（`packages/registry`）に分離済み。`packages/registry/package.json`
- `diff` は非推奨（「Use `add [component] --diff` instead」）。`packages/shadcn/src/commands/diff.ts:43`

registry スキーマ
- registry-item は `name / type / dependencies / devDependencies / registryDependencies / files[{path,content,type,target}] / tailwind / cssVars / css / envVars / meta / docs / categories`。**version・integrity(sha256)・互換範囲・conflicts・provides のフィールドは無い**。`packages/registry/src/registry/schema.ts:119-195`
- namespaced registries は `components.json` の `registries: {"@name": "https://…/{name}.json" | {url, params, headers}}`。名前空間は非中央集権。版は「URLのquery param」で表現する運用。`schema.ts:6-31`、`apps/v4/content/docs/registry/namespace.mdx:36-56,642-656`
- GitHub リポジトリを直接 registry にでき、`owner/repo/item#ref` で branch/tag/**full commit SHA** を指定できる（SHAならそのまま使用）。`packages/registry/src/registry/github-ref.ts:35-38,108`

適用の実装（KataStudio要件との差）
- 適用順は `updateDependencies → updateTailwindConfig → updateEnvVars → updateFonts → updateFiles → updateCss`。**依存installが最初、各段は対象ファイルへ直接 `fs.writeFile`**。staging領域、journal、全体rollback、排他ロックは無い。`packages/registry/src/add-components.ts:98-141`、`packages/registry/src/updaters/update-files.ts:283`
- 既存ファイル: 変換後内容が同一なら skip（冪等）。差分ありで `--overwrite` なし・非対話なら **skip（黙って上書きしない）**、対話時は確認。`update-files.ts:200-256`
- 「lock」相当は無い。grepで `sha256/createHash` は fetch キャッシュキーと依存解決の識別子（8桁）にのみ使用、`journal / rollback / lock` 該当なし。導入来歴は残らず、drift は「現在のregistry内容との再比較」でしか分からない。`packages/registry/src/registry/resolver.ts:625-636`、`fetcher.ts:126`
- backup は `components.json` 等の単一ファイルを rename し `process.on("exit")` で戻す方式のみ。`packages/shadcn/src/utils/file-helper.ts:15-37,71-87`
- dirty worktree / git 状態の検査は無い（git呼び出しは `init` のテンプレート作成と ls-remote のみ）。`packages/shadcn/src/templates/create-template.ts:249-313`
- dry-run: `add --dry-run`（`--diff` `--view` は dry-run を含意）。適用時と同じ transformer を別経路で再実行して `{files[{path,action:create|overwrite|skip,content}],dependencies,devDependencies,css,envVars,fonts,docs}` を作る。**plan hash は無く、dry-run結果と実適用を束縛しない**。apply側（`update-files.ts`）と dry-run側（`dry-run.ts`）に同じ変換列が二重実装されている。`packages/shadcn/src/utils/dry-run.ts:35-70,132-250`、`packages/shadcn/src/commands/add.ts:74-76,87`
- `--json` は docs / info / preset / search のみ。**`add` に `--json` は無い**。`packages/shadcn/src/commands/{docs,info,preset,search}.ts`
- 終了コードは実質 `process.exit(1)` の1種類。`packages/shadcn/src/utils/handle-error.ts:102`
- 依存解決: registryDependencies をトポロジカルソート。**循環は拒否せず全itemを返す**。`packages/registry/src/registry/resolver.ts:679,779-780`
- パス安全性: `isSafeTarget` が null byte、URLエンコード多重デコード、`..`、制御文字、Windowsドライブ、絶対パスのroot外を拒否。**symlink（realpath/lstat）検査は無い**（grep 0件）。`packages/registry/src/is-safe-target.ts:3-98`、呼出 `add-components.ts:468`
- 依存install: パッケージマネージャを検出し `npm install --no-audit --no-fund -- <deps>` / `<pm> add -- <deps>` を実行。**`--ignore-scripts` は付けない**。npm＋React19＋非対話では自動で `--force`。`-` 始まりの依存名を拒否（引数注入対策）し `--` を二重防御に置く。bare名は既に宣言済みなら skip（再実行で range を書き換えないため、#10525）。`packages/registry/src/updaters/update-dependencies.ts:16,57-59,156-166,279-295,306-371`

AST変換
- **`@shadcn/registry` は 0.1.3 で ts-morph 依存を撤去**（「Drop the ts-morph dependency」「Load ts-morph only for addRegistryItems, so the read-only API bundles about 6 MB smaller」→ 全transformerを ts-morph なしへ）。現在は `@babel/parser`（errorRecovery）＋位置ベースのテキスト編集を自前 `codemod/` 層（約4,000行）で実装、JSX→JS変換だけ recast。ts-morph は devDependencies のみ。`packages/registry/CHANGELOG.md`（0.1.3節）、`packages/registry/package.json:83,100`、`packages/registry/src/codemod/parse.ts:1-32`
- CLI本体 `packages/shadcn` の migrate 系・preset は引き続き ts-morph ^28 を使用。`packages/shadcn/package.json:116`
- 変換できない設定は「壊れたファイルを書かず warning で skip」に倒す方針（tailwind.config、Next layout）。`CHANGELOG.md` 0.1.3 #12177 #12160

MCP
- `shadcn mcp` が stdio MCPサーバ（`@modelcontextprotocol/server` ^2.3.1）。tool は `get_project_registries / list_items_in_registries / search_items_in_registries / view_items_in_registries / get_item_examples_from_registries / get_add_command_for_items / get_audit_checklist` の7つで**全て読み取り系**。適用はCLIコマンド文字列を返してエージェントに実行させる。`packages/shadcn/src/mcp/index.ts:149-408`、`apps/v4/content/docs/registry/mcp.mdx`

### 1.3 生成・スキャフォールドエンジンの比較

| ツール | 現行版（npm, 2026-12-09） | 確認できた設計 | 根拠 |
|---|---|---|---|
| Nx generators | nx / @nx/devkit 24.1.1 | `FsTree` が `recordedChanges`（メモリ上）に書込を蓄積、`listChanges()` で CREATE/UPDATE/DELETE を列挙。`flushChanges(root, changes)` は**各ファイルを順に `writeFileSync` / `rmSync` する単純ループで、原子的でも rollback 付きでもない**。dry-run は flush を呼ばないだけ。`NX_DRY_RUN` 環境変数あり | `nrwl/nx@f4709b5f53735427509bedbb54ba43a48e9ef7ca:packages/nx/src/generators/tree.ts:124-131,444-460`、nx.dev/docs/reference/devkit/Tree、nx.dev/docs/reference/environment-variables |
| Angular Schematics | @angular-devkit/schematics 22.3.0（Node ^22.22.3 ほか） | Tree は base＋staging area。「transformations are recorded in memory, and only applied in the real file system once they're confirmed to be valid」 | angular.dev/tools/cli/schematics-authoring |
| copier | （PyPI、版は未確認） | `update` は「旧版テンプレートで新規生成 → 現プロジェクトとのdiff取得 → 新版で上書き → diffを再適用」。`.copier-answers.yml` が来歴。**git管理かつ `git status` clean が前提**。競合は `--conflict inline`（既定、マーカー）/ `rej`。ローカルで消したファイルは以後更新対象外 | copier.readthedocs.io/en/stable/updating/ |
| Turborepo gen | @turbo/gen 2.11.14 | 「built on top of Plop」。dry-run・冪等の記載なし | turborepo.dev/docs/guides/generating-code |
| Plop | 4.0.5（最終publish 2026-01） | 版のみ確認 | npm |
| Hygen | 6.2.11（**最終publish 2022-09**、4年更新なし） | 版のみ確認 | npm |
| Yeoman | yeoman-generator 10.3.1（Node ^22.18 / >=24.11） | 版のみ確認 | npm |
| create-t3-app | 7.40.0（最終publish 2025-11） | 版のみ確認 | npm |
| better-t-stack | create-better-t-stack 3.49.3（Node >=22.12） | 版のみ確認 | npm |
| giget / degit / tiged | 3.3.1 / 3.10.1 / 2.12.8 | 版のみ確認（テンプレート取得専用で更新機構なし、は【推測】） | npm |
| Projen | 0.105.26（Apache-2.0、Node >=22.13） | 版のみ確認 | npm |

KataStudio要件への対応:
- 「dry-run無変更保証」に最も近いのは Nx / Angular の**仮想Tree**（書込を記録し、flushしなければ無変更）。ただし Nx の flush 自体は非原子的で、journal・preimage照合・rollback は KataStudio 側で追加実装が必要【確認済＋推測】。
- 「3-way update」に最も近いのは copier 方式（来歴＝テンプレート版＋回答から base を再生成して diff3）。shadcn には base を再現する手段が無い【確認済】。
- plan hash・journal・クラッシュ復旧を備えた既存スキャフォールダは今回の調査範囲では見つからなかった（「存在しない」ことの証明ではない）。

### 1.4 CLIフレームワーク

| 候補 | 版 / Node要件 / 最終更新 | 備考 |
|---|---|---|
| commander | 15.1.0 / **>=22.12.0** / 2026-11 | shadcn は ^14 を使用 |
| citty | 0.2.2 / 指定なし / 2026-08 | 0.x |
| clipanion | 4.0.0-rc.4 / 指定なし / **2024-09**（RCのまま2年） | |
| yargs | 18.2.1 / ^20.19 \|\| ^22.12 \|\| >=23 / 2026-12 | |
| @oclif/core | 5.1.17 / >=22 / 2026-12 | |
| cac | 7.1.1 / >=20.19 / 2026-11 | |
| @clack/prompts | 1.9.0 / >=20.12 / 2026-11 | 対話UI専用 |

根拠: `npm view <pkg> version engines.node time.modified`（2026-12-09）。
`--json` スキーマ、終了コード体系、stdout/stderr分離はいずれのフレームワークも「アプリ側で実装する」領域であり、フレームワーク選定で自動的に得られるものではない【推測、各フレームワークのJSON出力機能の詳細は未検証】。

単一バイナリ: `bun build --compile` は公式docsページを取得できず（404）詳細未検証。Deno compile、Node SEA も未検証。

### 1.5 コード統合（integration point）の手段

- ts-morph 28.0.0（最終publish 2026-04）、jscodeshift 17.4.1、recast 0.24.4（Node >=22）、magicast 0.5.5、@ast-grep/napi 0.51.3、oxc-parser 0.162.0。`npm view`
- magicast: 「Built on top of the AST parsed by recast and babel」、書式保持をうたう一方「CAN NOT cover all possible cases」「always wrap the code in a try/catch block」。高水準helperは experimental。`unjs/magicast` README
- shadcn は ts-morph の bundle サイズ（約6MB）を理由に registry 層から外し、Babel parser＋位置編集へ移行した（1.2参照）。
- `import.meta.glob`: 「This is a Vite-only feature and is not a web or ES standard」、引数は literal 必須。vite.dev/guide/features
  - 生成プロジェクトの `apps/web` は Vite（設計書5節）だが、`apps/api`（Hono/tRPC、`wrangler.jsonc`）が Vite でビルドされるかは設計書から確定できない。wrangler 単体（esbuild）で `import.meta.glob` が使えるかは**未検証**。

package manager（生成プロジェクトは `package-lock.json` = npm、設計書5節）
- npm 12.2.3: `--ignore-scripts`「If true, npm does not run scripts specified in package.json files」（`npm run` 等の明示実行は対象外）。`--package-lock-only`「the current operation will only use the package-lock.json, ignoring node_modules」。`--dry-run` あり。docs.npmjs.com/cli/v11/commands/npm-install（v11のページ。v12固有の差分は未確認）
- pnpm 12.26.0: `--lockfile-only`「only updates pnpm-lock.yaml and package.json. Nothing gets written to the node_modules directory」、`--ignore-scripts`、依存のbuild許可は `allowBuilds`（`pnpm-workspace.yaml`）。pnpm.io/cli/install（既定で依存postinstallが走るかはページから確定できず未検証）
- bun 1.4.5: `--lockfile-only`、`--ignore-scripts`、「Unlike other npm clients, Bun does not execute arbitrary lifecycle scripts like postinstall for installed dependencies」、`minimumReleaseAge` あり。bun.com/docs/pm/cli/install

### 1.6 排他・journal・復旧の部品

- proper-lockfile 4.1.2（**最終publish 2022-06、リポジトリ最終commit 2021-01**）。`mkdir` 戦略、mtime を定期更新して stale 判定。「lockfile が手動削除され直後に他者が取得したケースは検知しない」と明記。`moxystudio/node-proper-lockfile@9f8c303c91998e8404a911dc11c54029812bca69:README.md`（Design / Compromised節）
- write-file-atomic 8.0.0（Node ^22.22.2 / ^24.15 / >=26）。npm
- git 2.50.1（調査端末）で `git merge-file [--diff3|--zdiff3] <file1> <orig> <file2>`、`git apply --3way --check --index`、`git stash create` / `git stash store` が利用可能。`git merge-file -h` 等の出力
- 純JSの3-way: node-diff3 4.0.0、diff 9.0.0。isomorphic-git 1.45.3。npm

### 1.7 registry完全性

- npm provenance: GitHub Actions / GitLab CI のクラウドホストrunner限定、public な `repository` 一致が必要、npm CLI 9.5.0+。trusted publishing（OIDC）では `--provenance` なしで自動生成。検証は `npm audit signatures`。「does not guarantee the package has no malicious code」。docs.npmjs.com/generating-provenance-statements（SLSAレベルはページに記載なし）
- @sigstore/verify 4.1.4（Node ^22.22.2 ほか）。npm
- shadcn の registry-item には完全性フィールドが無い一方、GitHub registry は full commit SHA 固定が可能（1.2）。

### 1.8 Claude Code から見たCLI

- 公式best practices: 「If that system has a CLI, that's usually the easiest way in. … For a CLI it hasn't seen before, pointing it at `--help` is enough.」「For systems without a CLI, there's MCP.」 code.claude.com/docs/en/best-practices（"Tell Claude what it can't see" 節）
- 同: CLAUDE.md / skill は non-deterministic（「there's no *guarantee* that it'll follow your instructions」）。必ず実行させたいものは hook / deny rule / managed setting。
- 同: Stop hook は「exits with code 2」でClaudeを作業に戻し、stderr が理由として渡る。8回連続ブロックで上書きされる（`CLAUDE_CODE_STOP_HOOK_BLOCK_CAP`）。
- hooks reference: exit 0 = 成功、**exit 2 = blocking error、その他の終了コード = non-blocking error**（`onFailure: "block"` 指定時を除く）。`research/cc-docs/hooks.md:809-819`
- features-overview: Skills は「Descriptions at start, full content when used」、MCP は「Tool names; full schemas on demand」「Connected servers add their tool names and instructions to the context even when you're not using them」。CLAUDE.md は200行未満推奨。副作用のあるskillは `disable-model-invocation: true` 推奨。code.claude.com/docs/en/features-overview

### 1.9 モジュール別の外部仕様

| module | 確認した事実 | ローカルfixtureのみで受入可能か |
|---|---|---|
| auth（Better Auth 1.7.30, MIT） | Drizzle adapter は**別パッケージ `@better-auth/drizzle-adapter`**、provider `"sqlite" \| "pg" \| "mysql"`。schema生成CLIは **`npx auth@latest generate`**（パッケージ名 `auth`、bin `auth` / `better-auth`）→ `drizzle-kit generate` → `drizzle-kit migrate`。Cloudflare guide: `node:crypto` と `AsyncLocalStorage` を使用、compat date `2026-08-04` 未満は `nodejs_compat` 必須、env は `import { env } from "cloudflare:workers"`。core型に `D1Database` あり、drizzle-adapter は D1 の `meta.changes` を正規化。根拠: better-auth.com/docs/adapters/drizzle、`better-auth@b4d177e06246ad8b41e18eb669ed540b7af4a8ef:docs/content/docs/guides/cloudflare.mdx:9-30`、`packages/cli/package.json`、`packages/drizzle-adapter/src/drizzle-adapter.ts:66,116`、`packages/core/src/types/init-options.ts:30,631` | 【推測】email/password＋ローカルD1なら可。Google OAuth は外部設定が必要（設計書22.5どおり）。`auth generate` がbindings依存のconfigを読めるかは未検証 |
| storage（R2） | bindings表で R2 は local simulation **Supported**。developers.cloudflare.com/workers/development-testing/bindings-per-env/ | 【推測】可（Miniflare）。署名付きURL等のローカル挙動は未検証 |
| python（FastAPI+uv） | 今回未調査 | 未検証 |
| ai（Workers AI） | **local simulation: Not supported / remote: Supported**。Miniflare の AI plugin は remote proxy のみを生成。bindings表、`cloudflare/workers-sdk@76cde5665573d0089801c0bc734e18d5688ff847:packages/miniflare/src/plugins/ai/index.ts` | **binding経由では不可**。Port＋mock adapter のfixtureに限れば可（設計書22.5の「mockを明示表示」と整合） |
| billing（stripe-node 23.2.0, Node >=20） | `constructEventAsync`、`generateTestHeaderString` / `generateTestHeaderStringAsync`、`DEFAULT_TOLERANCE: 300`（5分）。同期 `constructEvent` が非同期cryptoで失敗すると「Use `await constructEventAsync(...)`」と案内。README に署名テスト例。重複イベントは event ID 記録で防ぐ（公式best practice）。`stripe/stripe-node@69bde36b597a4aaf071308257e269f62d420c843:src/Webhooks.ts:106,135,153,182`、`README.md:429-454`、docs.stripe.com/events/manage-webhook-endpoints | 【推測】署名検証・冪等性・tolerance は完全オフラインで可。checkout session 作成は API mock が必要（stripe-mock 等は未検証）。Workers上での実動作は未検証 |
| queue（Cloudflare Queues） | local simulation **Supported**、remote 非対応（`remote: true` でも producer はローカルqueueへ）。別Workerのconsumerは `wrangler dev -c a -c b`（experimental）。「Consumer concurrency is not supported while running locally」。Miniflare broker は `maxRetries`・`retryDelay`・個別/一括 retry・**`deadLetterQueue` への移送**を実装。developers.cloudflare.com/queues/configuration/local-development/、`workers-sdk@76cde566…:packages/miniflare/src/workers/queues/broker.worker.ts:300,329-385` | 【推測】retry / DLQ / 重複配送の冪等性は可。consumer concurrency は不可 |

### 1.10 Issue計画との照合（`pkg/planning/issues.json` 108件を機械検索）

- `issues.json` 全文に対する文字列検索で `init` / `doctor` / `search` / `list` / `generate` / `--json` / `--help` / `終了コード` / `planHash` / `planDigest` を含むIssueは **0件**。`inspect` は E32-03 のみ、`kata check` は E36-02 のみ、`graph` は E13-01 / E36-02 / E31-01。
- MOD-01（init/list/search/doctor/check/add）の担当は E32-01 / E32-04 / E34-00 / E34-03 と要求側で割当済みだが、各Issueの title / acceptance にコマンド名が現れない。
- `kata init` が必要とする starter テンプレート（`packages/starter`）の供給元は E09-02 / E38-02 / E38-03（R1）だが、E32-01〜04 はこれらに依存していない（E32-01 dep = E10-02 のみ）。E34-00（starterへCLI同梱）は E32-04 / E12-01 / E35-04 / E33-04 に依存、E30-01（versioned starter manifest、R2）は E34-00 に依存。
- E36-02（`kata check/graph`）は R2。一方 E33-01〜04・E35-02〜04（R1）の受入は「導入後の型・テスト・依存規則」（MOD-06）や「生成が型検査・依存規則を通過」（ARC-01）を要求し、設計書22.4手順7・24.3手順5は `kata check` を前提にする。

---

## 2. 根拠となる公式資料（確認日はすべて 2026-12-09）

- shadcn registry docs（リポジトリ内 mdx）: `apps/v4/content/docs/registry/{namespace,mcp,github,registry-item-json,registry-json}.mdx`
- Nx Tree: https://nx.dev/docs/reference/devkit/Tree 、https://nx.dev/docs/reference/environment-variables 、ソース `packages/nx/src/generators/tree.ts`
- Angular Schematics: https://angular.dev/tools/cli/schematics-authoring
- copier update: https://copier.readthedocs.io/en/stable/updating/
- Turborepo generators: https://turborepo.dev/docs/guides/generating-code
- npm install: https://docs.npmjs.com/cli/v11/commands/npm-install
- npm provenance: https://docs.npmjs.com/generating-provenance-statements
- pnpm install: https://pnpm.io/cli/install （pnpm 12.x のページ）
- bun install: https://bun.com/docs/pm/cli/install
- Vite glob import: https://vite.dev/guide/features.html
- magicast README: https://raw.githubusercontent.com/unjs/magicast/main/README.md
- proper-lockfile README（GitHub API経由）
- Claude Code: https://code.claude.com/docs/en/best-practices.md 、https://code.claude.com/docs/en/features-overview.md 、hooks reference（`research/cc-docs/hooks.md` の取得済みコピー）
- Better Auth Drizzle adapter: https://www.better-auth.com/docs/adapters/drizzle
- Cloudflare: https://developers.cloudflare.com/queues/configuration/local-development/ 、https://developers.cloudflare.com/workers/development-testing/bindings-per-env/
- Stripe: https://docs.stripe.com/events/manage-webhook-endpoints （`/webhooks/signature` からの遷移先）、stripe-node README / `src/Webhooks.ts`
- Homebrew: https://formulae.brew.sh/api/formula/kata.json
- npm registry: `npm view` 各種、https://registry.npmjs.org/-/v1/search
- GitHub API: `users/katastudio`、`orgs/katastudio/repos`、`repos/kata-containers/kata-containers`、`repos/kenn-io/kata` ほか

取得できなかったページ: https://nx.dev/docs/extending-nx/creating-files （404）、https://bun.com/docs/bundler/executables （404）、https://pnpm.io/settings （項目名のみで本文なし）。

---

## 3. 参照したリポジトリのcommit SHA

| repo | SHA | branch | commit日時 | 取得方法 |
|---|---|---|---|---|
| shadcn-ui/ui | `c666d3cf934de461faf5ebfb24717cf06ab3bbd5` | main | 2026-12-08T01:07:39+04:00 | `repos/shadcn-ui` に shallow clone（今回作成） |
| better-auth/better-auth | `b4d177e06246ad8b41e18eb669ed540b7af4a8ef` | main | 2026-12-09T02:56:57+09:00 | 既存clone `repos/better-auth` を再利用 |
| cloudflare/workers-sdk | `76cde5665573d0089801c0bc734e18d5688ff847` | main | 2026-12-08T18:00:33Z | 既存cloneは一部ディレクトリのみだったため、同SHAを GitHub contents API で読取 |
| nrwl/nx | `f4709b5f53735427509bedbb54ba43a48e9ef7ca` | master | 2026-12-08T17:47:02Z | GitHub contents API（`tree.ts` のみ、cloneなし） |
| kata-containers/kata-containers | `5914332c01e397027c24d3705bb030afac38479f` | main | 2026-12-08T17:57:44Z | GitHub contents API |
| stripe/stripe-node | `69bde36b597a4aaf071308257e269f62d420c843` | master | 2026-12-07T22:30:38Z | GitHub contents API |
| moxystudio/node-proper-lockfile | `9f8c303c91998e8404a911dc11c54029812bca69` | master | 2021-01-25T18:54:55Z | GitHub contents API |

contents API は取得時点のデフォルトブランチHEADを返すため、上表SHAは同じ時間帯に `commits/<branch>` で取得した値であり、ファイル取得とSHA取得の間にpushが挟まった可能性は排除していない。clone内のコード・スクリプトは実行していない。

---

## 4. 技術的な制約

1. **shadcn の実装は「設計思想（ソース配置・registry-item・namespaced registry）」は参考になるが、適用エンジンは KataStudio 要件を満たさない**。plan hash、lock/来歴、journal、staging、dirty保護、symlink検査、循環拒否、複数終了コード、`add --json` のいずれも無い（1.2）。`@shadcn/registry` をライブラリとして流用しても E32 の中核は自作になる。
2. **仮想Treeだけでは原子性は得られない**。Nx の flush は逐次書込（1.3）。複数ファイルの「全部か無か」は、(a) 同一FS上のstagingディレクトリ＋ファイル単位 rename＋journal によるroll-forward/rollback、または (b) git の index/commit を復元点にする、のいずれかを自前で組む必要がある。ファイル単位の rename は原子的でも、複数ファイルにまたがる原子性はFSが提供しない【推測、一般的なPOSIX挙動に基づく】。
3. **3-way merge には base の再現が必須**。copier は「旧版テンプレート＋回答」から base を再生成する。設計書の lock（配置時ファイルhash）だけでは base の**内容**が復元できないため、MOD-08（P1）を後から足すには、P0の時点で「registry版から base を決定的に再生成できる」か「base内容を保存する」かのどちらかを満たしておく必要がある。
4. **依存installは変更計画の外側で任意コードを実行しうる**。npm は既定で依存の lifecycle script を実行する（`--ignore-scripts` で抑止）。shadcn は抑止していない。設計書29.1の負例「依存install script」と22.4手順5が直接関係する。
5. **Workers AI はローカルsimulationが無い**。ai モジュールの「ローカルfixtureで契約を検証」（MOD-07）は Port＋mock に限定され、`env.AI` binding を通す経路はアカウント接続なしでは動かない。
6. **`import.meta.glob` は Vite 専用**。API側（Hono/Workers）の自動発見に使う場合はビルド経路が Vite であることが前提になる。
7. **Claude Code hook は exit 2 だけが blocking**。設計書22.2の終了コード案（2=入力・非互換、4=検証失敗）を hook の command にそのまま使うと、「検証失敗(4)」は non-blocking、「入力エラー(2)」が blocking になる。
8. **Node要件が上がっている**: commander 15 は Node >=22.12、wrangler 4.171.1 は >=22.12、miniflare は >=22、write-file-atomic 8 は ^22.22.2。CLIの最低Nodeは実質22系になる。
9. proper-lockfile は機能上は要件に合うが4年以上更新が無い。Sandbox内の同一ホスト上でしか使わないなら、`mkdir` / `O_EXCL` ＋ PID・開始時刻・heartbeat の自前実装で足りる規模【推測】。

---

## 5. 未検証事項

- npm org/user名 `katastudio` の登録有無（scopeを実際に取得できるか）。
- bin名衝突時の実挙動（同一PATH上で `brew install kata` と `npm i -g @katastudio/cli` が共存した場合の優先順位、Sandboxイメージ内での衝突有無）。
- `bun build --compile` / Deno compile / Node SEA による単一バイナリ化の現行制約（バイナリサイズ、ts-morph等の同梱可否）。
- citty / clipanion / oclif / cac の JSON出力・終了コード周りの組込み機能。
- Plop / Hygen / Yeoman / create-t3-app / better-t-stack / giget / Projen の内部設計（版と更新日のみ確認）。copier の現行版番号。
- pnpm 12 で依存 postinstall が既定で実行されるか。npm 12 と docs v11 ページの差分。
- wrangler（esbuild）単体ビルドで `import.meta.glob` 相当が使えるか。生成プロジェクトの `apps/api` のビルド経路。
- `npx auth@latest generate` が `cloudflare:workers` の env に依存する auth 設定を CLI から読み込めるか（D1構成でのschema生成手順）。
- Better Auth を D1＋Drizzle で動かす実機確認、R2 のローカル署名URL、FastAPI+uv の現行仕様、Stripe SDK の Workers 上の実動作、stripe-mock の現状。
- Workers AI をローカル開発で呼んだ場合の課金有無（bindings表には記載なし）。
- code-server の保存と CLI の rename が競合した場合の実挙動（エディタ側が古い内容で上書きするか、変更検知ダイアログが出るか）。
- SLSA レベル、sigstore-js で任意ファイル（registry tarball）を検証する手順。
- shadcn の `registry build` / `registry validate` サブコマンドの詳細（ファイル一覧のみ確認）。

---

## 6. 設計書v0.10との矛盾

| # | 節・要求ID | 設計書の記述 | 事実 | 種別 |
|---|---|---|---|---|
| C1 | 30節 | 「CLIの公開コマンド `kata`」「npm scope・CLI名・GitHub名…の利用可能性は未確認」「GitHubリポジトリ名 `katastudio`（owner未指定）」 | bin `kata` は npm 3件＋Homebrew 1件が先行利用。GitHub org `katastudio` は第三者保有。npm unscoped `kata` は取得済み（`@katastudio/*` は未公開） | 未確認事項が「衝突あり」に確定。30節自身が「衝突時は無断で別名へ変更せずADRとユーザー承認」と定めるため、**承認待ち事項に昇格** |
| C2 | 22.1「shadcn/uiに近いソース配置方式」、22.3 | shadcn 相当を前提に lock・hash・版・conflicts・3-way を上乗せ | shadcn の registry-item に version / hash / conflicts / lock は存在しない。3-way も無い（`diff` は現行registryとの2-way、かつ非推奨） | 用語上の矛盾ではないが、「shadcn方式」で得られるのは配置思想のみ。E32の工数見積で再利用を当てにできない |
| C3 | 22.2 終了コード「0成功、2入力・非互換、3競合、4検証失敗、5復旧必要」＋ 24.4 Hooks | `kata check` を Stop hook 等で使う想定 | hook は exit 2 のみ blocking、他は non-blocking | 終了コード2の意味が hook 契約と逆向き。wrapper で写像するか、CLI側の割当を見直す必要 |
| C4 | 22.3「integration pointは型付き登録ファイルや限定AST変換」 | 手段未確定 | shadcn は ts-morph を registry 層から撤去済み（サイズ・壊れた出力の回避）。magicast は「全ケースは扱えない」と明記 | 矛盾ではないが、「AST変換」を第一選択にする根拠が弱い。7節参照 |
| C5 | 22.4 手順5「依存installは既存のネットワーク/実行権限に従う」、29.2「依存取得は固定registry・lockfile」 | install script の扱いが未規定 | npm は既定で lifecycle script 実行。shadcn も抑止なし | 29.1 の負例（依存install script）と突き合わせると、`kata add` の install 段の既定が未定義 |
| C6 | 22.5 ai「Workers AI/外部API adapter、mock」、MOD-07「ローカルfixtureで契約を検証」 | — | Workers AI は local simulation 非対応 | 設計書は mock を明記しており矛盾ではないが、「Workers AI adapter をローカルで受入」は不可能と明記すべき |
| C7 | 22.3 manifest例 `dependencies: {"better-auth": …}`、22.5 auth | 単一パッケージ想定 | Drizzle adapter は `@better-auth/drizzle-adapter` に分離、CLIは `auth` パッケージ | manifest例の依存が不足。schema生成に外部CLI（`auth generate`）を挟むなら「任意shell hookをP0で受け入れない」（22.3）との整合を決める必要 |
| C8 | 22.2 `kata list`「導入履歴・版・drift」、29.8 `kata inspect`「module drift」 | 両方が drift を返す | — | 設計書内の責務重複（外部事実との矛盾ではない）。JSON契約で片方を他方の部分集合と定義しないと二重実装になる |
| C9 | 22.2「planHash」、24.2「planHash」、29.8「planDigest」 | 名称が2種類 | — | 設計書内の表記ゆれ。JSON契約のフィールド名を一つに固定する必要 |
| C10 | MOD-01「Studio外のローカル環境でも init/list/search/doctor/check/add が動作」（R1想定）、E36-02（R2） | `kata check` は MOD-01 に含まれる | `kata check` を title に持つ唯一のIssue E36-02 は R2、E32-04 より後 | 計画内の段階逆転の疑い（10節 P-3） |
| C11 | 22.4 手順1「workspaceの排他lease…を記録」→手順4「復元点」→手順5 staging | 先に排他を取り、その中で install・検証まで行う読み | 29.8 は「stagingで検証後に**短時間の**協調排他を取得し、再照合して適用」 | 22.4 と 29.8 で排他の取得タイミングが異なる。29節が規範なので 29.8 が優先だが、22.4 の手順番号を引用する Issue は読み替えが必要 |

---

## 7. 推奨する解決方法

以下は調査結果に基づく提案であり、採否はADRで決める前提。

### 7.1 名称（C1）
- 配布名は `@katastudio/cli`（未公開を確認済み）を第一候補のまま、**npm org の実取得可否を人間が確認**する。
- bin 名 `kata` は先行利用が複数あるため、(a) `kata` を維持し衝突を既知リスクとして文書化（Sandboxイメージ内は自前管理なので衝突しない。ローカル利用者の環境でのみ発生）、(b) `kata` に加えて衝突しない別名（例 `katastudio`）も bin 登録し、CLAUDE.md / Skills / hooks は別名側を正とする、のどちらかをADRに載せて承認を得る。30節は無断変更を禁じているので、調査側では決めない。
- GitHub は org 名 `katastudio` が使えないため、owner を別途決める（30節は owner 未指定なので矛盾はしない）。

### 7.2 エンジン構成（C2, C11, 制約1〜3）
三層に分ける。
1. **Plan層（純粋）**: 入力 = registry（同梱・固定）＋ manifest ＋ 現在の lock ＋ 対象ファイルの preimage hash ＋ baseRevision。出力 = 正規化した操作列（create / modify / skip / dep / migration-required / requires-approval）。`planDigest = sha256(canonical JSON)`。Nx/Angular と同じ仮想Tree上で生成し、実FSへは一切書かない。dry-run はこの層だけを実行する。**dry-run と apply が同じ Plan 関数を通る**こと（shadcn の二重実装を避ける）。
2. **Stage層**: プロジェクトと同一FS上の `.studio/tmp/<operationId>/` に成果物を作り、型検査等を staging 上で実行。ここまで排他は取らない（29.8）。
3. **Commit層**: 短時間の排他 → 全対象の preimage hash と baseRevision を再照合 → journal `applying` を fsync → ファイル単位に rename → lock 更新 → journal `committed`。クラッシュ時は journal の操作列と各ファイルの現hash（preimage / postimage / それ以外）を突き合わせ、「自分が書いたpostimage」だけを戻し、どちらでもないものは他者変更として触らず `recovery-required`。

来歴: lock には配置時hashに加えて「registry版＋module版＋生成パラメータ」を記録し、**同梱registryから base を決定的に再生成できること**を P0 の受入条件に入れる（copier方式。MOD-08 の 3-way を後付け可能にするため）。3-way 自体は `git merge-file --diff3` か node-diff3 で足りる。

### 7.3 integration point（C4）
優先順位を「変換しない > 追記専用の登録ファイル > 限定AST」の順にする。
- 第一: starter 側に**CLI所有の生成ファイル**（例: `apps/api/src/generated/modules.ts`、`packages/infrastructure/database/schema/index.generated.ts`）を置き、CLIはそのファイルを毎回 lock から全再生成する。利用者所有ファイルは編集しない。再生成は冪等で、3-way も不要。
- 第二: 利用者所有ファイルへの挿入が避けられない箇所だけ限定AST。パーサは Babel/oxc 系＋位置編集（shadcn の現行方式）を第一候補、ts-morph は「型解決が要る Analyzer 側」に限定する案を Spike で比較。
- 変換に失敗したら「書かずに診断を返す」（shadcn の skip-with-warning と同じ方針、ただし KataStudio では exit 4 か 3 で止める）。
- `import.meta.glob` 自動発見は Vite 専用なので、API側で採るならビルド経路の確定後。

### 7.4 依存install（C5）
- `kata add` の Plan に依存差分（package.json patch）を含め、install は既定 `npm install --ignore-scripts --no-audit --no-fund`、版は manifest の exact 固定。script が必要な依存は manifest で明示宣言し Plan に `requires-approval` として出す。
- dry-run では install しない。lockfile の差分予測が必要なら `--package-lock-only` を**一時ディレクトリのコピー上**で実行（プロジェクトは無変更）。ネットワークを使うため「dry-runは外部サービスへの変更なし」は満たすが「ネットワーク不要」ではない点を JSON の diagnostics に出す。

### 7.5 registry 配布（P0）
- **P0 は公式registryをCLIパッケージに同梱**（オフライン・決定的・`search` がネットワーク不要）。完全性は CLI パッケージ自体の npm provenance（trusted publishing）＋同梱 `registry.manifest.json`（各ファイル sha256）を起動時に自己検証。
- リモート取得は P2（MOD-10）まで実装しない。採る場合も full commit SHA 固定＋digest 検証（shadcn の `#<sha>` 方式が参考）。
- トレードオフ: 同梱は「モジュール更新 = CLI更新」になる。29.14 の「依存版は template/registry/lockfile に固定」とは整合する。

### 7.6 CLI契約（C3, C8, C9）
- フィールド名は `planDigest` に統一（29節が規範）。`planHash` は別名として受理するかをADRで決める。
- `kata list` は `kata inspect` の `modules[]` の射影と定義し、実装を共有。
- 終了コードは 22.2 案を維持する場合、hook 用に `kata check --hook`（または専用 wrapper script）を用意し「検証失敗 → exit 2＋stderrに診断」「CLI自体の入力エラー → exit 1（non-blocking）＋未検証表示」へ写像。CLI本体の 2 を別番号に移す案と比較してADR化。
- フレームワークは commander（shadcn・wrangler系と同系、Node >=22.12）を第一候補。JSON envelope・終了コード・stderr分離は共通ラッパを1箇所に実装し、全コマンドの golden test で固定。
- stdout 純度: `--json` 時は ora 等のスピナーや依存installの子プロセス出力が stdout に漏れないことをテストで固定（子プロセスは stderr へパイプ）。

### 7.7 Claude Code 連携
- 公式ガイダンス（CLIがあるならCLIが最も簡単、未知CLIは `--help`）に沿い、**MCP化は不要**という設計書24.3の判断は一次資料と整合する。
- `--help` をエージェントが読む前提で、各サブコマンドの help に「JSON例・終了コード・dry-run→applyの手順」を載せる。CLAUDE.md には短いコマンド表だけ置き（200行未満推奨）、詳細は Skill へ。
- 「必ず check を通す」は CLAUDE.md では保証できないので Stop hook（E37側）に寄せる。

### 7.8 モジュール別
- auth: manifest 依存に `@better-auth/drizzle-adapter` を追加。schema は `auth generate` を導入時に実行せず、**検証済みの生成結果を template として同梱**し、CI で上流CLI出力との差分を検査する案を Spike で確認（22.3「任意shell hookを受け入れない」と整合）。
- ai: 受入は Port＋mock のみ。Workers AI adapter は「未設定」状態で型検査・起動が通ることまでをローカル受入とし、実呼出は別承認。
- billing: 署名検証（`constructEventAsync`＋`generateTestHeaderStringAsync`）、tolerance、event ID 冪等を完全オフラインfixtureに。
- queue: Miniflare で retry / DLQ / 重複配送を受入。concurrency は対象外と明記。

---

## 8. 必要なSpike

### S9-1 Plan/Stage/Commit エンジンの障害注入
- 目的: 7.2 の三層で「dry-run無変更」「同一入力→同一planDigest」「各journal段階でkillしても整合復旧」「他者変更を消さない」が成立するか。
- 手順概要: 3ファイル＋package.json差分のダミーmoduleで、(1) dry-run 前後のツリーhash一致、(2) 2回実行で planDigest 一致・2回目 no-op、(3) planned/prepared/applying/verifying の各境界で SIGKILL → 再起動時の復旧、(4) applying 中に対象1ファイルを外部から書換え、(5) 同時2プロセス、(6) symlink / `..` / 大文字小文字衝突の target。
- 合否基準: (1)(2) 100%一致。(3) 全境界で「完全適用」か「完全未適用」か `recovery-required`（半適用を正常表示しない）。(4) 外部変更が保持され exit 3。(5) 片方が exit 3、破損なし。(6) 全拒否。
- ブロックする設計判断: ADR-024（排他・journal）、ADR-040（inspectと競合復旧）、E32-03 / E35-04 の設計。

### S9-2 code-server 保存との競合
- 目的: IDEで開いている（未保存変更あり／なし）ファイルを CLI が rename で置換したときの挙動と、preimage hash 照合で検出できる範囲の確定。
- 手順概要: code-server 固定版で、未保存バッファあり・自動保存ON/OFF・format on save の各条件下で `kata add` を実行。
- 合否基準: 利用者の未保存内容が黙って失われるケースが無い、または失われうる条件を特定して回避策（保存前検知不可なら適用後の再照合・警告）を定義できる。
- ブロックする設計判断: 29.8「IDE保存は完全にロックできると仮定しない」の具体化、E32-03 受入条件。

### S9-3 integration point 方式比較
- 目的: 「CLI所有の生成登録ファイル」「Babel/oxc＋位置編集」「ts-morph」「magicast」を、API composition root・Drizzle schema index・tRPC router 登録の3箇所で比較。
- 手順概要: 利用者が手編集（コメント、並べ替え、別名import、条件分岐追加）した10パターンのfixtureに対し、auth→storage→python の全6順列で追加。
- 合否基準: 6順列で最終ファイルが意味的に同一、手編集が保持される、失敗時は無変更で診断。CLI bundle サイズと起動時間を記録。
- ブロックする設計判断: ADR-023（manifest/ソース配置）、22.3 の integrationPoints schema、E33-04 の6順列試験の実現性。

### S9-4 依存installの封じ込め
- 目的: `npm install --ignore-scripts` で auth/storage/python の依存が動作するか、script 必須の依存（native build等）が無いか。dry-run での lockfile 差分予測手段。
- 手順概要: 候補依存を固定版で `--ignore-scripts` install → typecheck / test / `wrangler dev` 起動。一時コピー上の `--package-lock-only` で差分取得し、実installの結果と比較。
- 合否基準: script なしで全checkが通る、または必要なscriptを列挙できる。予測差分と実差分が一致。
- ブロックする設計判断: 22.4 手順5 の既定、manifest の `dependencies` schema（script許可宣言の要否）、29.1 負例。

### S9-5 base再生成による3-way（P1前倒しの設計確認のみ）
- 目的: lock 記録から base を再生成し `git merge-file --diff3` / node-diff3 で update できることの確認。
- 手順概要: module v1 を導入 → 手編集 → v2 へ。git 無し環境でも動くか。
- 合否基準: 非競合は自動マージ、競合は停止し原ファイル無変更。base が registry 版から bit 一致で再現。
- ブロックする設計判断: lock schema（P0で確定が必要）、ADR-026。

### S9-6 Better Auth＋D1＋Drizzle の schema 供給方式
- 目的: `auth generate` を導入時に走らせず template 同梱で済むか、`cloudflare:workers` env 依存configでCLIが動くか。
- 手順概要: 固定版で `npx auth@<pinned> generate` の出力を取得、template と比較するCIスクリプトを試作。ローカルD1で sign-up / sign-in / session。
- 合否基準: 同梱schemaで E2E が通り、上流出力との差分検査が決定的。
- ブロックする設計判断: E33-01、manifest の `migration` / hook 禁止方針。

### S9-7 終了コードと hook の写像
- 目的: `kata check` を Stop / PostToolUse hook から呼ぶ際の終了コード・stderr・JSON の最適形。
- 手順概要: E37-01 の Spike に相乗り。exit 2 / 4 / 1 と stdout JSON `decision: "block"` の各組合せで Claude 側の挙動を記録。
- 合否基準: 検証失敗が必ず Claude に診断付きで戻り、CLI内部エラーは「未検証」と表示される。
- ブロックする設計判断: 22.2 終了コード表、ADR-028。

### S9-8 配布形態
- 目的: npm配布（Node >=22）と単一バイナリの比較。
- 手順概要: 最小CLI＋同梱registryを npm pack / `bun build --compile` 等で作り、Sandboxイメージと macOS で起動時間・サイズ・ts-morph同梱可否を計測。
- 合否基準: Sandbox image 内とローカル clone の両方で同一 `kata --version --json` と同一 planDigest。
- ブロックする設計判断: ADR-025（CLI独立実行）、E32-04、E34-00。

---

## 9. 人間の承認が必要な事項

1. **bin名 `kata` の継続可否**（npm 3件・Homebrew 1件の先行利用あり）。維持／別名併設／変更のいずれか。30節により ADR＋ユーザー承認が必須。商標判断は本調査の範囲外。
2. **GitHub owner の決定**（org `katastudio` は第三者保有）。
3. **npm org `katastudio` の取得**（実際に作成を試みる操作はアカウント操作のため未実施）。
4. 終了コード表の確定（hook 契約との関係、C3）。
5. P0で registry を CLI 同梱にする方針（7.5）と、それに伴う「モジュール更新=CLI更新」の運用。
6. 依存 install の既定を `--ignore-scripts` にすること、および script 必須依存の承認フロー。
7. `kata check` の段階（R1に最小版を前倒しするか、R1の受入を npm scripts 直呼びで代替するか）。
8. lock schema に「base再生成に必要な情報」を P0 で含めること（P1機能のための先行投資）。
9. auth モジュールで上流CLI（`auth generate`）を導入時に実行しない方針。
10. 本書10節のIssue修正・追加案の採否（29.7 により登録前に人間の承認が必要）。

---

## 10. Issue計画への具体的提案

### 10.1 コマンド担当の照合結果

| コマンド | 設計書の優先度 | 明示的に担当するIssue（title/acceptanceにコマンド名） | 要求側の割当から推定される担当 | 判定 |
|---|---|---|---|---|
| `kata init` | P0 | なし | MOD-01 → E32-01 / E32-04 / E34-00 | **曖昧**。starter供給（E09-02 / E38-02 / E38-03）への依存が E32 系に無い。E30-0x は Studio側初期化で別物 |
| `kata search` | P0 | なし | MOD-01 → E32-01 / E32-04 | **曖昧** |
| `kata list` | P0 | なし | MOD-01 → E32-01 / E32-04 | **曖昧**。drift表示は inspect（E32-03）と重複 |
| `kata doctor` | P0 | なし | MOD-01 → E32-04 | **曖昧**。「runtime/lock/設定/DB状態」の診断項目を定義するIssueが無い |
| `kata inspect` | P0 | E32-03 | CLI-01 → E32-03 / E34-03 | 担当あり。ただし「解析status/coverage、policy診断、migration head/pending/drift」は E13 / E36 / E26-02 の成果に依存するが E32-03 の dep は E32-02 / E27-01 のみ |
| `kata add` | P0 | なし（E32-02 / E32-03 が実質） | MOD-02 / 03 | 実質担当あり |
| `kata generate` | P0 | E35-02 / E35-03（title に generator） | ARC-01 | 担当あり |
| `kata check` | P0 | E36-02（R2） | — | **段階の問題**。R1 の E33 / E35 受入と MOD-01 が check を必要とする |
| `kata graph` | P0 | E36-02（R2） | — | 担当あり。Analyzer（E13-01, E16-01）依存は妥当 |
| `--help` / `--json` envelope / 終了コード / stdout純度 | 全コマンド | なし（E32-01「CLI JSON契約」が近い） | — | **受入条件に未記載** |
| bin登録・旧仮称 `studio` 残存検査（30節） | P0 | なし | — | **担当なし**（README は「既存Issueの受入条件に適用」とするが個別Issueに現れない） |

### 10.2 既存Issueへの修正案

- **P-1（E32-01 修正）**: acceptance に追加 —「全コマンド共通の JSON envelope（schemaVersion / operationId / status / diagnostics / revision / planDigest）と終了コード表を JSON Schema で固定」「`--json` 時 stdout は単一JSONのみ、ログは stderr（golden test）」「全サブコマンドの `--help` スナップショット」「フィールド名 `planDigest` に統一」「lock schema に base 再生成に必要な registry版・module版・生成パラメータを含む」。
- **P-2（E32-01 分割）**: `E32-01a manifest/lock/registry schema・同梱registry自己検証` と `E32-01b CLI共通ランタイム（envelope・終了コード・help・非対話）` に分ける。E35-01 は E32-01b に依存。
- **P-3（E36-02 分割・前倒し）**: `E36-02a kata check 最小統一入口（typecheck / lint / test / build / db:verify の集約と診断envelope）` を R1 に新設し dep = E32-01b, E03-01。既存 E36-02 は `E36-02b 依存規則診断・graph統合`（R2、dep = E36-01, E35-04, E36-02a）とする。E33-01〜03 と E35-02 は E36-02a に依存。
- **P-4（E32-02 修正）**: acceptance に「循環は拒否（shadcn は許容している点を負例に）」「同一入力で planDigest 一致」「dry-run 前後でプロジェクトツリーの hash 一致（node_modules・lockfile含む）」「symlink / realpath / 大文字小文字衝突の拒否」。
- **P-5（E32-03 修正）**: acceptance に「29.8 の journal 6状態それぞれで kill」「自己変更と他者変更の区別（postimage hash）」「排他は commit 直前の短時間のみ」「IDE同時保存fixture（S9-2の結果を反映）」。dep に S9-1 / S9-2 の Spike Issue を追加。`inspect` の migration / 解析項目は「未実行は unknown」を返すことで E13 / E36 完了前でも受入可能、と明記。
- **P-6（E32-04 修正）**: title を「standalone CLI（init / search / list / doctor）・外部権限制限」に変更。acceptance に「空ディレクトリへの `kata init`、非空ディレクトリは無断上書きせず exit 3」「`kata search` はネットワークなしで動作」「`kata doctor` の診断項目一覧（Node版、lock整合、registry自己検証、wrangler / drizzle 設定、ローカルDB接続可否=unknown許容）」「依存installは `--ignore-scripts` 既定」「bin名と旧仮称 `studio` 非残存の検査（30節）」。dep に **E09-02, E38-02, E38-03**（starter供給元）を追加。
- **P-7（E34-00 修正）**: 「Sandbox image 内CLIとnpm配布CLIが同一版・同一 planDigest」を追加。
- **P-8（E33-01 修正）**: 「`@better-auth/drizzle-adapter` を含む依存固定」「schema は同梱template、上流CLI出力との差分をCIで検査」「導入時に外部CLIを実行しない」。dep に S9-6。
- **P-9（E33-05 修正）**: 「Workers AI binding はローカルsimulation非対応のため、受入は Port＋mock adapter。binding未設定で typecheck・起動が通る」。
- **P-10（E33-06 / E33-07 修正）**: billing「`constructEventAsync`、`generateTestHeaderStringAsync`、tolerance超過・改ざん・重複event IDの負例をオフラインで」。queue「Miniflare で maxRetries 超過→DLQ、重複配送の冪等、consumer concurrency は対象外」。
- **P-11（E34-04 修正）**: 「base は lock＋同梱registryから再生成」「`git merge-file --diff3` 相当、git 無し環境でも動作」「競合時は原ファイル無変更で exit 3」。
- **P-12（E37-01 / E37-03 修正）**: 「`kata check` の終了コードを hook の exit 2 / その他へ写像する方式を実証」（S9-7）。

### 10.3 新規Issue案

| 仮ID | タイトル | 段階 | 範囲 | 受入条件 | 依存 |
|---|---|---|---|---|---|
| E32-S1 | Spike: Plan/Stage/Commit 障害注入（S9-1）＋IDE競合（S9-2） | R0 | 最小エンジン試作、kill・並行・symlink・code-server保存 | S9-1 / S9-2 の合否基準。結果を ADR-024 / 040 に反映 | E03-01, E02-01（code-server環境） |
| E32-S2 | Spike: integration point 方式比較（S9-3）＋依存install封じ込め（S9-4） | R0 | 4方式×3箇所×6順列、`--ignore-scripts` 検証 | S9-3 / S9-4 の合否基準。ADR-023 に方式と manifest schema を記載 | E03-01, E09-01 |
| E32-05 | 命名・配布識別子の確定ADR | R0 | bin名、npm scope、GitHub owner、単一バイナリ要否（S9-8） | 本書1.1の事実を添えてユーザー承認を取得。衝突時の扱いを文書化 | E01-01 |
| E32-06 | 公式registryの同梱・完全性・リリース手順 | R1 | `registry.manifest.json`（sha256）、起動時自己検証、npm trusted publishing / provenance、改ざんfixture | 1バイト改変で CLI が exit 5 かつ無変更。`npm audit signatures` で attestation 確認（公開後） | E32-01a |
| E36-02a | `kata check` 最小統一入口 | R1 | P-3 参照 | 各checkの成否・未実行(unknown)を envelope で返す。CLI / CI で同一結果 | E32-01b, E03-01 |

依存の変更まとめ: E32-01 → (E32-01a, E32-01b)。E32-02 dep += E32-S1, E32-S2。E32-04 dep += E09-02, E38-02, E38-03, E32-06。E33-01〜03 / E35-02 dep += E36-02a。E36-02b dep += E36-02a。E33-01 dep += S9-6 を含む Spike（E32-S2 に含めるか別Issueかは要判断）。変更後は `validate-plan.py` を再実行し、循環（特に E38-04 → E32-04 と E32-04 → E38-02 / E38-03 の間）が生じないことを確認する。E38-04 は E38-02 と E32-04 の両方に依存しているため、E32-04 → E38-02 / E38-03 を足しても循環にはならない見込みだが、未実行。

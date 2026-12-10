# VideoQ 抽出inventory（core／optional／excluded）

- Issue: E09-01（#66）
- 対象: `videoq-jp/videoq@65e242ef48c6c46226ec3aea920aedfa115fe52d`（commit日時 2026-12-07T02:52:55Z、追跡ファイル 4,670、履歴 4,578 commit）。https://github.com/videoq-jp/videoq/tree/65e242ef48c6c46226ec3aea920aedfa115fe52d
- 作成日: 2026-12-09（以下の事実はすべてこの日に、上記commitのcloneで確認した）。2026-12-10にレビュー指摘（全体抽出ファイルのimport閉包、MCP用OAuthの分類の矛盾）を受けて分類を改訂した（第2.1節）
- 機械可読版: `tests/fixtures/videoq-inventory.json`（パス→分類、依存→分類、版の差分、作者以外の寄与）。本書の表はJSONから生成した。食い違う場合はJSONを正とし、本書を直す。
- 位置づけ: VideoQから汎用基盤を抽出する（要求ST-01）ための分類表。**コードの複製は行っていない**（複製はE09-02）。VideoQリポジトリは読み取り専用で扱い、変更・pushしていない。
- 法的結論ではない。作者以外の寄与の扱い（第8節）は所有者の判断事項として残す。

凡例:

| 分類 | 意味 |
|---|---|
| core | 初期スターターへ抽出する汎用基盤 |
| optional | 任意moduleとして必要時に抽出する汎用部品 |
| excluded | 抽出しない（業務固有・PostgreSQL経路・デジタル庁DS由来・運用・生成物など） |
| 未確定（JSONでは `undetermined`） | 判断材料が足りない。**抽出対象に含めない**（E09-02は複製しない） |

| 抽出 | 意味 |
|---|---|
| 全体 | ファイル（ディレクトリ）全体を抽出してよい |
| 分割して抽出 | 1ファイルに汎用部分と業務固有部分が混在する。汎用部分だけを切り出す（理由欄に除く部分を書いた） |
| — | 抽出しない |

パスの照合規則: 各ファイルは、そのファイルに一致するか接頭辞となる**最も長い**パス行の分類に従う（`/` で終わる行はディレクトリ）。例: `apps/api/src/middleware/auth.ts` は `apps/api/src/middleware/`（core・全体）ではなく、自身の行（core・分割）に従う。

## 1. 結果の要約

- パス行 333（core 125、optional 94、excluded 99、未確定 15）。固定commitの追跡ファイル 4,670件すべてがいずれかの行に該当し、**未分類のファイルは0件**（第2節のスクリプトで確認）。ファイル数では core 128、optional 107、excluded 4,353、未確定 82。
- 「分割して抽出」の行は130、「全体」は89。「全体」の行に該当するソースファイル78件は、相対・`@/`・`@videoq/*` のimportとvi.mockの対象がすべてcore・optionalのファイルに解決する（import閉包。第2.1節）。
- トップレベルパッケージ 18（npm workspace 7、workspace外のnpm・Python manifest 10、git submodule 1）。すべてに分類と理由がある（第3節）。
- npmの直接依存 133（workspace 7個のmanifestの dependencies・devDependencies・optionalDependencies。peerDependenciesは無い）: core 55、optional 34、excluded 44、**未分類・未確定 0**（第6節）。
- 設計書§26.2/26.4/26.5の宣言版とmanifestの宣言は全件一致。lockfileの解決版が宣言の下限と異なるものは設計書記載分で10件、設計書外を含む全直接依存で15件（第7節）。
- core・optionalの235ファイルのうち、固定commit時点で作者以外の行が残るファイルは25（AIエージェント用とみられるアカウント `Codex` が18ファイル、bot が9ファイル。重複あり）。**作者以外の人（人間）のアカウントによる寄与は0件**（第8節）。第三者のライセンス・著作権表示は0件。

## 2. 方法・環境・コマンド

環境: macOS 26.5（Darwin 25.5.0、arm64）、git 2.50.1（Apple Git-155）、Python 3.14.2、Node.js 26.13.1。

```sh
# VideoQを作業ツリーの外に読み取り専用でclone（全履歴。pushしない・変更しない）
git clone --no-checkout https://github.com/videoq-jp/videoq.git "$TMPDIR/videoq"
git -C "$TMPDIR/videoq" checkout 65e242ef48c6c46226ec3aea920aedfa115fe52d

# inventoryを固定commitと照合（KataStudioのリポジトリ直下で実行）
python3 -I scripts/framework/check_videoq_inventory.py "$TMPDIR/videoq"
```

照合スクリプト `scripts/framework/check_videoq_inventory.py` が確かめる内容:

1. inventoryの全パスが固定commitに実在する
2. 追跡ファイルがすべて、いずれかのパス行に該当する（未分類0）。各行の該当ファイル数がJSONと一致する
3. workspaceの全manifestの直接依存がJSONと一致する（範囲、lockfile解決版、lockfile内の全版）
4. 版の差分表・複数版の表がlockfileと一致する
5. core・optionalの全ファイルについて、作者以外のcommit（`git log --follow`）と、固定commit時点で残る作者以外の行（`git blame -M -C`）がJSONと一致する
6. core・optionalの全ファイルにライセンス・著作権表示が無い（第8.4節の正規表現）
7. import閉包: 抽出が「全体」のcore・optionalのソースファイル（`.ts`・`.tsx`・`.js`・`.mjs`・`.cjs`・`.jsx`・`.css`）について、相対import・`@/`（apps/web）・`@videoq/*`（workspaceのexports）・動的import・`require`・CSSの `@import`・`vi.mock` の対象がすべてcore・optionalのファイルに解決する（excluded・未確定・解決不能が1件でもあれば失敗）。外部パッケージは3.で扱う

`--tree` を付けると、`.git` の無い固定commitの書き出し（GitHubのtarball）に対して1〜4・6・7を確かめる。5.はgit履歴が要るため省き、core・optionalのファイル数と総行数（＝blameの総行数）だけを確かめる。

gitからは名前（`%an`、Co-authored-byの名前部分）だけを読み、メールアドレスは要求も記録もしない。

実行結果（2026-12-09、改訂前のJSONに対して。秘密情報なし。改訂後の結果は第2.1節）:

```text
commit 65e242ef48c6c46226ec3aea920aedfa115fe52d: 4670 tracked files, 330 inventory paths, 133 direct npm dependencies, 239 core/optional files, non-author authors ['Codex', 'dependabot[bot]', 'videoq-dependency-bot[bot]'], surviving non-author lines in 25 files
OK
```

負例（スクリプトが食い違いを検出すること）: JSONから `apps/api/src/` の行と依存 `pg` を消し、実在しないパス `apps/api/src/does-not-exist.ts` を加えたコピーで実行すると、次のとおり終了コード1で失敗した。

```text
MISMATCH: path not at commit: apps/api/src/does-not-exist.ts
MISMATCH: covered_files apps/api/: 396 != 0
MISMATCH: dependency set differs: missing ['pg'] extra []
FAILED (3)
```

### 2.1 改訂（2026-12-10）: import閉包とMCP用OAuth

レビューで、「全体」とした行の一部が除外対象のコードを含む（PostgreSQL分岐、MCPのヘッダ、LTI経路の分岐、excludedのモジュールのimport）こと、MCP用OAuth認可サーバを除外としながら同じ機能のRepositoryとテストをoptionalとしていたことの指摘を受けた。固定commitの書き出しで確認し、次のとおり改訂した。

- 全体→分割して抽出（16行。除く部分は各行の理由欄）: `apps/api/src/persistence/auth.ts`（PostgreSQL分岐）、`apps/api/tsconfig.application.json`（LTI等の業務ファイルの列挙）、`apps/api/src/persistence/contracts/user-repository.ts`（excludedの `application/account-summary.ts` の `CurrentUser`）、`apps/api/src/application/csv.ts`・`apps/api/src/shared/csv.ts`（チャット履歴export）、`apps/api/src/lib/mail.ts`（未確定の `lib/deployment.ts`）、`apps/web/vitest.setup.ts`（excludedのi18n翻訳・AppNav・api関数のmock）、`apps/web/src/lib/document-logout.test.tsx`（excludedの `DocumentNavigation`）、`apps/api/test/billing-redirects.test.ts`（excludedの `repositories/billing-repository.ts`）、`apps/api/src/persistence/d1/idempotency-retention-repository.ts`（excludedの `modern.ts` の `mcpIdempotencyRecords`）、`apps/api/src/application/creation-idempotency.ts`（動画・YouTube・講座のaction）、`apps/api/src/shared/log-path.ts`・`apps/api/test/log-path.test.ts`（講座招待のpath）、`apps/web/src/env.d.ts`・`apps/web/.storybook/vite.config.ts`・`apps/web/vitest.unit.config.ts`（動画storageの `VITE_USE_S3_STORAGE`）
- 行を追加（core・分割して抽出）: `apps/api/src/middleware/cors.ts`（MCPのヘッダとMCP/OAuth公開経路の分岐）、`apps/api/src/middleware/security-headers.ts`（LTI・Classroom経路の分岐）。`apps/api/src/middleware/`（core・全体）は残る3ファイル（request-id、logger、error-handler）になった
- optional→excluded（4行）: `apps/api/src/persistence/contracts/oauth-grant-repository.ts`、`apps/api/src/persistence/d1/oauth-grant-repository.ts`、`apps/api/test/persistence/contracts/oauth-grant.contract.ts`、`apps/api/test/oauth-grant.integration.test.ts`。D1実装が削除する `oauthConsent`・`oauthAccessToken`・`oauthRefreshToken` は `@better-auth/oauth-provider`（MCP用OAuth認可サーバ）のテーブルで、providerを除外する理由（MCPは除外対象）がそのまま当てはまるため。providerの除外は変えない。併せて `persistence/d1/auth.ts`・`db/schema/sqlite/better-auth.ts` の理由欄の「oauth-grant・oauth*はoptional」を除外に直した

上の判断に使った事実（2026-12-10、固定commitの書き出しで確認）: `persistence/auth.ts` は `persistenceBackend(env) === "postgres"` のとき `../db/pool` と `./postgres/auth` を動的importする。`middleware/cors.ts` は `Mcp-Session-Id` 等4種のヘッダと `isMcpProtocolPath`（`/api/mcp`、`/api/auth/oauth2/` 等）の分岐を持つ。`middleware/security-headers.ts` は `/api/lti/`・`/api/classroom/` のHTMLだけframe埋め込み禁止を外す。`persistence/d1/oauth-grant-repository.ts` は `db/schema/sqlite` から `oauthConsent`・`oauthAccessToken`・`oauthRefreshToken` をimportして削除する。

確認方法と結果: 改訂時の作業環境ではVideoQのgit cloneに対するgit操作を行えなかったため、固定commitのtarball（`https://codeload.github.com/videoq-jp/videoq/tar.gz/65e242ef48c6c46226ec3aea920aedfa115fe52d`、2026-12-10取得。ファイル4,669件＋submodule 1件＝追跡ファイル4,670件と一致）を作業ツリーの外に展開し、`--tree` で照合した。

```sh
mkdir -p "$TMPDIR/vq" && curl -sSL https://codeload.github.com/videoq-jp/videoq/tar.gz/65e242ef48c6c46226ec3aea920aedfa115fe52d | tar xz -C "$TMPDIR/vq"
python3 -I scripts/framework/check_videoq_inventory.py --tree "$TMPDIR/vq/videoq-65e242ef48c6c46226ec3aea920aedfa115fe52d"
```

```text
NOTE: --tree: git log/blame checks of (5) skipped
commit 65e242ef48c6c46226ec3aea920aedfa115fe52d: 4670 tracked files, 332 inventory paths, 133 direct npm dependencies, 235 core/optional files, 79 whole-extracted source files import-checked, non-author authors (skipped), surviving non-author lines in (skipped) files
OK
```

負例: 改訂前のJSON（2026-12-09版）で同じコマンドを実行すると、import閉包の検査が17件の食い違い（`persistence/auth.ts` → `db/pool.ts`・`persistence/postgres/auth.ts`、`user-repository.ts` → `account-summary.ts`、`vitest.setup.ts` → i18n翻訳JSON等、`mail.ts` → 未確定の `lib/deployment.ts` を含む）を報告し、終了コード1で失敗した（17件には改訂前の `oauth-grant.contract.ts` → excludedの `test/helpers/login-fixture.ts` も含まれる）。

作者以外の寄与（第8節）への影響: 抽出対象から外れたのはoauth-grantの4ファイルだけで、どれも作者以外のcommit・残存行の一覧（第8.2節）に含まれていなかった。core・optionalのファイル数は239→235、総行数は15,788→15,511（4ファイルの行数 5＋61＋99＋112＝277を引いた。`--tree` の行数検査で一致を確認）。4ファイルのblame（GitHub GraphQL APIの `blame`、`gh api graphql`、2026-12-10）はすべて作者のcommitで、Co-authored-byを持つcommitの行は0だったため、Co-authored-byの行数（2,768行・79ファイル）は変えていない。ただしGitHubのblameは `-M -C` のコピー検出をしないため、この0件はgit blame -M -Cでの再計算ではない（第11節）。

E09-02での修正（2026-12-10、ADR-005 条件(3)、`docs/spikes/E09-03.md` 第5節）: `packages/trpc/src/contracts.ts` を excluded（`packages/trpc/` の行）から core・分割の自身の行へ、`apps/api/src/db/errors.ts` を core・全体から excluded へ変えた。core・optionalのファイル数は235のまま（1件入れ替え）、総行数は15,511→15,530（`contracts.ts` 26行を足し `db/errors.ts` 7行を引いた）。どちらも作者以外のcommit・残存行・Co-authored-byは無い。固定commitのclone（履歴あり）で全項目（5.のgit log・blameを含む）を照合した:

```text
$ python3 -I scripts/framework/check_videoq_inventory.py <videoqのclone>
commit 65e242ef48c6c46226ec3aea920aedfa115fe52d: 4670 tracked files, 333 inventory paths, 133 direct npm dependencies, 235 core/optional files, 78 whole-extracted source files import-checked, non-author authors ['Codex', 'dependabot[bot]', 'videoq-dependency-bot[bot]'], surviving non-author lines in 25 files
OK
```

CIにはVideoQのcloneが無いため、CIで走るのは `tests/framework/videoq-inventory.test.ts`（JSONの形、全行の分類と理由、除外依存がcoreに無いこと、版の差分の整合、未確定行が抽出対象に入らないこと、本書との対応、メールアドレス・UUID・canaryが無いこと）である。固定commitとの照合は上記スクリプトを手で実行し、結果を本節に記録する。

テストの負例（2026-12-09に一時的にJSONを書き換えて実行し、元に戻した）: `pg` をcoreに、未確定の `apps/api/src/domain/operations/` の抽出を「全体」に、`apps/api/src/app.ts` の理由を空に、第三者表示の検出を1件に変えると、AT01・AT02・未確定・AT04の4テストが失敗した。

## 3. トップレベルパッケージ

| パス | manifest | 分類 | 抽出 | 理由 |
|---|---|---|---|---|
| `package.json` | `videoq (root)`（npm workspaces root） | core | 分割して抽出 | devDependencies・overrides・engines・workspacesの型。docs・demo-video関連の設定を除く |
| `apps/api` | `@videoq/api`（npm workspace） | core | 分割して抽出 | Hono + tRPC + D1(Drizzle) + Better AuthのAPI。D1経路と汎用基盤だけを分割抽出し、動画・RAG・LMS・LTI・MCP・PostgreSQL経路は除外 |
| `apps/web` | `@videoq/web`（npm workspace） | core | 分割して抽出 | React + React Router + TanStack Query + tRPCのSPA。統合方式と品質基盤だけを分割抽出し、業務画面・デジタル庁DS由来物は除外 |
| `packages/domain` | `@videoq/domain`（npm workspace） | core | 分割して抽出 | 共有カーネルの形と汎用ファイルのみ（大半は業務固有で除外）。改名する |
| `packages/trpc` | `@videoq/trpc`（npm workspace） | core | 分割して抽出 | 契約パッケージ（router + Zod入出力 + ctx.call）の構造のみ。手続きはVideoQ業務のため作り直す。改名する |
| `apps/docs` | `@videoq/docs`（npm workspace） | excluded | — | Docusaurus文書サイト |
| `apps/demo-video` | `@videoq/demo-video`（npm workspace） | excluded | — | Remotionによる宣伝動画（動画固有、Remotion独自ライセンス） |
| `.github/deploy-tools` | `.github/deploy-tools/package.json`（npm (workspace外)） | excluded | — | VideoQのデプロイ補助ツール（npm、workspace外） |
| `.github/operations-tools` | `.github/operations-tools/package.json`（npm (workspace外)） | excluded | — | VideoQの運用補助ツール（npm、workspace外） |
| `.github/runtime-tools` | `.github/runtime-tools/package.json`（npm (workspace外)） | excluded | — | runtime更新の補助ツール（npm、workspace外） |
| `.github/runtime-tools` | `.github/runtime-tools/requirements.txt`（pip/uv） | excluded | — | runtime更新の補助ツール（Python） |
| `infra/db-maintenance/runtime` | `infra/db-maintenance/runtime/package.json`（npm (workspace外)） | excluded | — | PostgreSQL保守runtime（npm、workspace外） |
| `infra/ansible` | `infra/ansible/requirements.txt`（pip/uv） | excluded | — | オンプレ構築（Ansible、Python） |
| `infra/scripts` | `infra/scripts/requirements.txt`（pip/uv） | excluded | — | インフラ補助（Python） |
| `scripts/onprem` | `scripts/onprem/requirements-verify.txt`（pip/uv） | excluded | — | オンプレ検証（Python） |
| `apps/worker` | `apps/worker/pyproject.toml`（pip/uv） | excluded | — | Python worker（psycopg、openai、boto3等。uv.lockあり） |
| `apps/inference/whisper` | `apps/inference/whisper/pyproject.toml`（pip/uv） | excluded | — | whisper推論（fastapi、uvicorn等。uv.lockあり） |
| `whisper.cpp` | `ggml-org/whisper.cpp (git submodule)`（git submodule） | excluded | — | 推論（動画の文字起こし） |

`apps/inference/` の whispercpp・llamacpp・vllm と `apps/security/` はmanifestを持たないディレクトリで、パス行（第5.1節）でexcludedに分類した。

## 4. D1経路とPostgreSQL経路の区別

VideoQはD1とPostgreSQLの二重バックエンドで、本番設定は `PERSISTENCE_BACKEND=d1`（`apps/api/wrangler.jsonc`）。**抽出するのはD1経路だけ**で、PostgreSQL経路はすべてexcludedとした（ADR-005の推奨A）。

| 区分 | D1経路（抽出対象） | PostgreSQL経路（excluded） |
|---|---|---|
| Drizzle schema | `apps/api/src/db/schema/sqlite/columns.ts`（core）、`better-auth.ts`（core・分割）、`index.ts`（core・分割）、`mutation-receipts.ts`（optional）。他の業務テーブルはexcluded | `apps/api/src/db/schema/*.ts`（pgTable） |
| migration | `apps/api/drizzle.d1.config.ts`（core）。`apps/api/drizzle-d1/`（26 migration）は業務schemaのためexcludedとし、抽出後のschemaから作り直す | `apps/api/drizzle.config.ts`、`apps/api/drizzle/`（72 SQL） |
| 接続・query補助 | `apps/api/src/db/d1/`（core）、`db/materialized-cte.ts`（core） | `apps/api/src/db/pool.ts`、`db/postgres/`、`db/errors.ts`（PostgreSQLのエラーコード専用。E09-02でexcludedへ修正） |
| Repository | `persistence/d1/auth.ts`・`user-repository.ts`（core・分割）、auth・billing・admin・冪等性の一部（optional）。業務Repositoryはexcluded | `apps/api/src/persistence/postgres/`、`*-policy-sql.ts`（billing・adminを除く） |
| composition | `persistence/backend.ts`・`factory.ts`・`auth.ts`（core・分割。PostgreSQL・onprem分岐を除く） | 同ファイルのPostgreSQL分岐 |
| 契約テスト | `apps/api/vitest.workers.config.ts`（core・分割、workerd/Miniflare上でD1 migrationを適用）、`test/persistence/d1-fixture.ts`（core・分割）、`test/workers/` の基盤（core） | `*.postgres.integration.test.ts`、`test/persistence/isolated-postgres.ts` 等（excluded） |
| 依存 | `drizzle-orm`、`drizzle-kit`、`@better-auth/drizzle-adapter`、`wrangler`、`@cloudflare/vitest-plugin`、`miniflare`（core） | `pg`、`@types/pg`、`@langchain/langgraph-checkpoint-postgres`、`@videoq-jp/langchainjs-postgres`（excluded） |
| 移行運用 | — | `apps/api/scripts/d1-*.ts`（PG→D1移行ツール）、`tsconfig.d1-tools.json`、`wrangler.d1-*.jsonc`（excluded） |

## 5. 除外対象の列挙

動画・RAG・LangChain・OpenAI・MCP・mediabunny・Python worker・推論:

- ディレクトリ: `apps/worker/`（Python worker）、`apps/inference/`（whisper、whispercpp、llamacpp、vllm）、submodule `whisper.cpp`、`apps/security/`、`apps/demo-video/`（Remotion）、`apps/docs/`（Docusaurus）
- api: `apps/api/src/` の既定をexcludedとし、汎用部分だけを個別の行でcore・optionalにした。したがって `features/`（videos、chat、media、lti、lms、classroom、teaching、courses、course-*、evidence、qa、tags、material-management、mcp、worker-internal、maintenance 等）、`domain/`（media、search、conversation、lms、learning、qa）、`tools/`（MCP tools）、`workflows/`、`lib/`（rag*、llm、embeddings、openai、youtube、mcp-auth 等）、`durable-objects/`（chat-execution、task-scheduler）、`runtime/`（node・LLM・embedding）はexcluded。MCPは本Issueのscopeに従い除外とし、MCP用のOAuth認可サーバ（`@better-auth/oauth-provider`、`application/identity/oauth-consent.ts`、`web/src/lib/oauthResume.ts`）と、そのテーブル（`oauthConsent`・`oauthAccessToken`・`oauthRefreshToken`）を操作するgrant取り消しのRepository・契約・テスト（`persistence/contracts/oauth-grant-repository.ts`、`persistence/d1/oauth-grant-repository.ts`、`test/persistence/contracts/oauth-grant.contract.ts`、`test/oauth-grant.integration.test.ts`）も除外した
- npm依存: `@langchain/core`、`@langchain/langgraph`、`@langchain/langgraph-checkpoint`、`@langchain/langgraph-checkpoint-postgres`、`@langchain/openai`、`langchain`、`langsmith`、`@videoq-jp/langchainjs-cloudflare`、`@videoq-jp/langchainjs-postgres`、`openai`、`js-tiktoken`、`@modelcontextprotocol/sdk`、`@hono/mcp`、`@better-auth/oauth-provider`、`mediabunny`、`pg`、`@types/pg`、`aws4fetch`、`undici`、Docusaurus系、Remotion系
- Python（workspace外）: `apps/worker/pyproject.toml`（psycopg、openai、boto3 等）、`apps/inference/whisper/pyproject.toml`（fastapi、uvicorn 等）ほか（第3節）

デジタル庁デザインシステム由来物（継承しない。UIはAstryxで作り直す）:

- `apps/web/src/components/ui/`（31ファイル）、`apps/web/src/lib/digital-agency/`、`apps/web/src/styles/`（`digital-agency.css`、`digital-agency.tokens.json`、`digital-site.css` ほか）、`apps/web/components.json`、`apps/web/scripts/sync-digital-agency-ui.mjs`・`check-design.mjs`（`apps/web/scripts/` の既定でexcluded）、`apps/web/NOTICE`、`apps/web/THIRD_PARTY_LICENSES.md`、`apps/web/src/__tests__/digitalAgencyRegistry.test.ts`（`apps/web/src/` の既定でexcluded）
- それにのみ使われる依存: `@radix-ui/react-checkbox`・`react-select`・`react-slot`（importは `components/ui` のみ）、`class-variance-authority`（同、18ファイル）、`tailwind-merge`・`clsx`（importは `lib/digital-agency/cn.ts` のみ）。すべてexcluded
- 混在ファイル: `apps/web/src/components/common/FeedbackProvider.tsx`（表示が `components/ui` と `cn` に依存）、`apps/web/src/index.css`（デジタル庁CSSをimport）、`.storybook/main.ts`・`preview.tsx` は「分割して抽出」とし、デジタル庁由来の部分を除く

その他のexcluded: PostgreSQL経路（第4節）、VideoQの運用（`.github/`、`infra/`、`charts/`、`scripts/` のbrand・gitops・gpu・onprem、Docker・nginx・Caddy）、ブランド資産（`assets/`、`apps/web/public/`）、本番識別子を含む設定（`r2-cors.production.json`、`wrangler.d1-*.jsonc`、`.env.production`）、生成物（`apps/api/worker-configuration.d.ts`、`.storybook/public/` の mockServiceWorker）、VideoQのライセンス文（`LICENSE`）。

## 5.1 パス別の分類表

#### リポジトリ直下・非抽出のapps（30行）

| パス | 分類 | 抽出 | ファイル数 | 理由 |
|---|---|---|---:|---|
| `.dockerignore` | excluded | — | 1 | VideoQのコンテナ運用設定（オンプレ・Python worker向け） |
| `.env.example` | excluded | — | 1 | VideoQ運用の環境変数一覧（動画・RAG・PostgreSQL・LTI等を含む）。生成アプリでは新規に定義する |
| `.github/` | excluded | — | 472 | VideoQの運用CI・依存自動化・デプロイ・Moodle/オンプレ検証。CI手順は参照のみで、KataStudioのCIは別途設計する |
| `.github/workflows/ci.yml` | optional | 分割して抽出 | 1 | 主CI。hono-test・frontend-*ジョブの手順（npm ci --ignore-scripts、typecheck、lint、test、workers test、build）だけを参照・分割して取り込む。動画・Python・Terraform等のジョブは除外 |
| `.gitignore` | excluded | — | 1 | VideoQ固有の無視パターン（Python・Terraform・動画成果物等）。生成アプリでは新規作成する |
| `.gitmodules` | excluded | — | 1 | whisper.cpp submoduleの定義（推論、除外対象） |
| `.node-version` | core | 全体 | 1 | Node.jsの版固定（26.14.0）。生成アプリの実行環境の版固定の前例 |
| `.nvmrc` | core | 全体 | 1 | .node-versionと同じNode.jsの版固定 |
| `.python-version` | excluded | — | 1 | Python worker・推論用のPython版固定（除外対象）。生成アプリのPython版はKataStudio側で別途決める |
| `Caddyfile.dev` | excluded | — | 1 | VideoQのローカル開発用リバースプロキシ（オンプレ・PostgreSQL構成） |
| `LICENSE` | excluded | — | 1 | VideoQのPolyForm Noncommercial 1.0.0。抽出物はMITで提供されるため持ち込まない（docs/legal/third-party-licenses.md §2.1） |
| `README.md` | excluded | — | 1 | VideoQ製品の説明 |
| `apps/README.md` | excluded | — | 1 | VideoQのapps構成の説明 |
| `apps/demo-video/` | excluded | — | 73 | Remotionによる宣伝動画制作（Remotion独自ライセンス）。動画固有 |
| `apps/docs/` | excluded | — | 70 | Docusaurusの製品文書サイト |
| `apps/inference/` | excluded | — | 73 | 推論サーバ（whisper、whispercpp、llamacpp、vllm）。動画・RAG固有 |
| `apps/security/` | excluded | — | 16 | OpenSSL等のセキュリティパッチ管理（推論・worker用コンテナ） |
| `apps/worker/` | excluded | — | 174 | Python worker（SQS/Lambda、psycopgで直接DBアクセス、OpenAI）。動画・RAG固有 |
| `artifacts/` | excluded | — | 417 | VideoQの計測・検証成果物 |
| `assets/` | excluded | — | 7 | VideoQのブランド資産（ロゴ等。商標） |
| `charts/` | excluded | — | 46 | Helm chart（オンプレ・推論の運用） |
| `docker-compose.yml` | excluded | — | 1 | オンプレ・PostgreSQL構成のローカル環境 |
| `docs/` | excluded | — | 577 | VideoQの設計・運用文書。事実確認の参照にのみ使い、複製しない |
| `eslint.shared.mjs` | core | 全体 | 1 | 共有ESLint flat config（@eslint/js + typescript-eslint型情報ルール + react-hooks）。業務依存なし |
| `infra/` | excluded | — | 203 | Terraform・Ansible・DB保守等のVideoQ運用インフラ |
| `package-lock.json` | excluded | — | 1 | 解決版の照合に使う証跡（本書の差分表）。生成アプリのlockfileは抽出後の依存で再生成する |
| `package.json` | core | 分割して抽出 | 1 | workspaces・devDependencies（native TypeScript 7 + TypeScript 6 alias）・overrides（typescript: $typescript等）を分割して抽出。apps/docs・apps/demo-video・docusaurus/mermaid/sockjs/serve-handler由来のoverridesは除外 |
| `scripts/` | excluded | — | 54 | VideoQの運用スクリプト（brand、gitops、gpu、onprem） |
| `scripts/test-eslint.mjs` | core | 全体 | 1 | native tsc とTypeScript 6 API・型情報lintルールが実際に動くことを確かめるprobe。業務依存なし |
| `whisper.cpp` | excluded | — | 1 | ggml-org/whisper.cppのsubmodule（推論、除外対象） |

#### packages/domain（9行）

| パス | 分類 | 抽出 | ファイル数 | 理由 |
|---|---|---|---:|---|
| `packages/domain/` | excluded | — | 17 | VideoQの共有カーネル。大半が動画・チャット・講座固有 |
| `packages/domain/eslint.config.mjs` | core | 全体 | 1 | 共有カーネルのESLint設定（eslint.shared.mjsを利用） |
| `packages/domain/package.json` | core | 分割して抽出 | 1 | ワークスペース共有カーネルのmanifestの形（依存ゼロ、exports）。名前@videoq/domainは改名する |
| `packages/domain/src/billing-catalog.ts` | optional | 分割して抽出 | 1 | billing moduleの料金カタログ。VideoQのプラン定義（業務値）を除き形だけ取り込む |
| `packages/domain/src/deployment.ts` | 未確定 | — | 1 | cloud/onpremのedition判定。KataStudioの生成アプリにeditionの概念が要るか未決定（E09-02で判断） |
| `packages/domain/src/share-slug.ts` | optional | 全体 | 1 | 共有リンクのslug検証。共有リンク機能を持つ生成アプリ向けの任意部品 |
| `packages/domain/src/text-value.ts` | core | 全体 | 1 | 文字列値オブジェクトの汎用ヘルパ（業務語彙なし） |
| `packages/domain/tsconfig.eslint.json` | core | 全体 | 1 | 共有カーネルのlint用型検査設定 |
| `packages/domain/tsconfig.json` | core | 全体 | 1 | 共有カーネルの型検査設定 |

#### packages/trpc（22行）

| パス | 分類 | 抽出 | ファイル数 | 理由 |
|---|---|---|---:|---|
| `packages/trpc/` | excluded | — | 28 | tRPC契約パッケージのうちVideoQ業務の手続き・schema |
| `packages/trpc/eslint.config.mjs` | core | 全体 | 1 | 契約パッケージのESLint設定 |
| `packages/trpc/package.json` | core | 分割して抽出 | 1 | 契約パッケージのmanifestの形（runtime依存は@trpc/server・zod・共有カーネルのみ）。名前@videoq/trpcは改名する |
| `packages/trpc/src/admin-user-limits.ts` | optional | 分割して抽出 | 1 | 管理者ユーザー一覧の上限定数（admin module） |
| `packages/trpc/src/context.ts` | core | 分割して抽出 | 1 | TrpcContext型とctx.call注入の形。VideoQの手続き名の型は除く |
| `packages/trpc/src/contracts.ts` | core | 分割して抽出 | 1 | ctx.call注入の型（RpcCaller・ProcedureHandlers・RpcInputMap・RpcOutputMap）。coreの context.ts・trpc/handlers/shared.ts が依存する（E09-03で判明、E09-02で修正）。手続き名の写像（excludedの outputs.ts・未確定の inputs/index.ts）は除く |
| `packages/trpc/src/index.ts` | core | 分割して抽出 | 1 | 公開exportの形。業務schemaのexportは除く |
| `packages/trpc/src/init.ts` | core | 全体 | 1 | initTRPCとerrorFormatter（ApplicationErrorをapplicationCodeへ写す） |
| `packages/trpc/src/inputs/account.ts` | optional | 分割して抽出 | 1 | アカウント手続きの入力schema（auth module） |
| `packages/trpc/src/inputs/admin.ts` | optional | 分割して抽出 | 1 | 管理者手続きの入力schema（admin module） |
| `packages/trpc/src/inputs/billing.ts` | optional | 分割して抽出 | 1 | billing手続きの入力schema |
| `packages/trpc/src/inputs/index.ts` | 未確定 | — | 1 | 入力schemaの集約export。業務schemaと汎用schemaの境界をE09-02で決める |
| `packages/trpc/src/public-demo.ts` | excluded | — | 1 | VideoQ公開デモの定数（lib/rate-limitが参照するため分割時に切り離す） |
| `packages/trpc/src/resource-id.ts` | core | 全体 | 1 | リソースID入力のZod部品（業務語彙なし） |
| `packages/trpc/src/router.ts` | core | 分割して抽出 | 1 | appRouterの組立の形。VideoQ業務のrouter群は除く |
| `packages/trpc/src/routers/account.ts` | optional | 分割して抽出 | 1 | アカウント手続き（auth module）。VideoQ固有の項目を除く |
| `packages/trpc/src/routers/admin.ts` | optional | 分割して抽出 | 1 | 管理者向けユーザー管理手続き（admin module）。VideoQの利用枠・フラグを除く |
| `packages/trpc/src/routers/billing.ts` | optional | 分割して抽出 | 1 | billing module（Stripe）の手続き |
| `packages/trpc/src/schema.ts` | core | 分割して抽出 | 1 | 汎用のZod入出力部品。業務schemaは除く |
| `packages/trpc/src/text-value.ts` | core | 全体 | 1 | 文字列入力のZod部品（業務語彙なし） |
| `packages/trpc/src/transport-limits.ts` | core | 全体 | 1 | httpBatchLink等の転送上限の共有定数 |
| `packages/trpc/tsconfig.eslint.json` | core | 全体 | 1 | 契約パッケージのlint用型検査設定 |
| `packages/trpc/tsconfig.json` | core | 全体 | 1 | 契約パッケージの型検査設定 |

#### apps/api（src・test以外）（39行）

| パス | 分類 | 抽出 | ファイル数 | 理由 |
|---|---|---|---:|---|
| `apps/api/` | excluded | — | 0 | VideoQ API固有 |
| `apps/api/.dev.vars.example` | optional | 分割して抽出 | 1 | ローカル秘密値の雛形。Better Auth・Google OAuth等の汎用変数のみ取り込み、動画・RAG・LTI・PostgreSQLの変数は除く |
| `apps/api/.gitignore` | excluded | — | 1 | VideoQ API固有の無視パターン |
| `apps/api/Dockerfile` | excluded | — | 1 | オンプレ（Node・PostgreSQL）用コンテナ |
| `apps/api/Dockerfile.local` | excluded | — | 1 | オンプレのローカル用コンテナ |
| `apps/api/README.md` | excluded | — | 1 | VideoQ APIの説明 |
| `apps/api/drizzle-d1/` | excluded | — | 53 | D1経路のmigration（VideoQ業務schemaの26 migration + meta）。生成アプリでは抽出したschemaからdrizzle-kit generateで作り直す |
| `apps/api/drizzle.config.ts` | excluded | — | 1 | PostgreSQL経路のDrizzle Kit設定 |
| `apps/api/drizzle.d1.config.ts` | core | 全体 | 1 | D1経路のDrizzle Kit設定（dialect sqlite、out drizzle-d1） |
| `apps/api/drizzle/` | excluded | — | 139 | PostgreSQL経路のmigration（72 SQL + snapshot）。D1経路のみを扱うため抽出しない |
| `apps/api/eslint.config.mjs` | core | 分割して抽出 | 1 | レイヤー境界のno-restricted-imports allowlist（domain/application/persistence/featuresの依存方向）。VideoQのcontext名と業務例外を除いて分割抽出 |
| `apps/api/package.json` | core | 分割して抽出 | 1 | API workspaceのmanifest。hono・tRPC・drizzle・better-auth・wrangler・vitest等の汎用依存とscript（typecheck、test:workers、db:d1:*）のみ取り込む |
| `apps/api/prototype/` | excluded | — | 2 | DB無しprototypeのVideoQ業務シナリオデータ |
| `apps/api/r2-cors.production.json` | excluded | — | 1 | 本番R2のCORS設定（本番識別子を含む） |
| `apps/api/scripts/` | excluded | — | 130 | PostgreSQL migration・PG→D1移行・受入試験・運用のスクリプト |
| `apps/api/scripts/check-migrations.mjs` | 未確定 | — | 1 | migration検査。PostgreSQL・D1のどちら（または両方）を対象とするかを読み切っていない |
| `apps/api/scripts/run-use-case.mjs` | optional | 分割して抽出 | 1 | use caseをprototype runtimeで実行する補助。生成CLIの前例 |
| `apps/api/scripts/scaffold-use-case.mjs` | optional | 分割して抽出 | 1 | use case雛形生成（contracts/service/composition/fixture/回帰テストを生成）。生成CLIの前例。出力テンプレートのVideoQ固有部分を除く |
| `apps/api/security/` | excluded | — | 2 | APIコンテナのSBOM・脆弱性例外（オンプレ） |
| `apps/api/skills/` | excluded | — | 1 | VideoQ開発用のAgent Skill |
| `apps/api/tsconfig.acceptance.json` | excluded | — | 1 | VideoQ受入試験スクリプト用 |
| `apps/api/tsconfig.application.json` | core | 分割して抽出 | 1 | application/domainだけをDOM・Node型無しで型検査する設定（内側の純度の強制）。includeに列挙されたVideoQ業務のファイル（`src/features/lti/*`・lms・courses・chat・videos、`src/application/lti-authorization.ts` 等）を除き、設定の形だけを残す |
| `apps/api/tsconfig.d1-tools.json` | excluded | — | 1 | PG→D1移行ツール用 |
| `apps/api/tsconfig.eslint.json` | core | 全体 | 1 | lint用型検査設定 |
| `apps/api/tsconfig.json` | core | 分割して抽出 | 1 | API workspaceの型検査設定。PG・オンプレ用のpathを除く |
| `apps/api/type-tests/` | excluded | — | 4 | VideoQ業務モデルの型テスト |
| `apps/api/type-tests/use-case-bus.ts` | core | 全体 | 1 | use-case-busの型テスト |
| `apps/api/vitest.config.ts` | core | 分割して抽出 | 1 | Node上のunitテスト設定。PostgreSQL統合テスト用の設定を除く |
| `apps/api/vitest.ownership.config.ts` | excluded | — | 1 | VideoQのdomain rule ownership検査用 |
| `apps/api/vitest.workers.config.ts` | core | 分割して抽出 | 1 | @cloudflare/vitest-plugin（workerd/Miniflare）でD1 migrationを適用して契約テストを走らせる設定。VideoQのbinding（Vectorize・Queue・DO等）を除く |
| `apps/api/worker-configuration.d.ts` | excluded | — | 1 | wrangler typesの生成物（Cloudflare/MicrosoftのApache-2.0ヘッダーを含む）。生成アプリ側で再生成する |
| `apps/api/wrangler.d1-edge-benchmark-replica.jsonc` | excluded | — | 1 | D1性能計測用 |
| `apps/api/wrangler.d1-edge-benchmark-tokyo.jsonc` | excluded | — | 1 | D1性能計測用 |
| `apps/api/wrangler.d1-edge-benchmark.jsonc` | excluded | — | 1 | D1性能計測用（本番識別子を含む） |
| `apps/api/wrangler.d1-staging.jsonc` | excluded | — | 1 | VideoQのD1 staging環境 |
| `apps/api/wrangler.d1-staging.v1.jsonc` | excluded | — | 1 | VideoQのD1 staging環境 |
| `apps/api/wrangler.d1-staging.v2.jsonc` | excluded | — | 1 | VideoQのD1 staging環境 |
| `apps/api/wrangler.d1-visual-staging.jsonc` | excluded | — | 1 | VideoQの画像検索staging環境 |
| `apps/api/wrangler.jsonc` | core | 分割して抽出 | 1 | Workers設定の構造（D1 binding DB、migrations_dir drizzle-d1、PERSISTENCE_BACKEND）。本番ID・route・R2・Vectorize・Queue・DO・Workflowsは除く |

#### apps/api/src（103行）

| パス | 分類 | 抽出 | ファイル数 | 理由 |
|---|---|---|---:|---|
| `apps/api/src/` | excluded | — | 396 | 動画・RAG・LMS等のVideoQ業務固有 |
| `apps/api/src/app.ts` | core | 分割して抽出 | 1 | Honoの組立（共通middleware、/api/trpc、health、onError）。動画・chat・MCP・LTI・LMS・billingのroute登録を除いて分割抽出 |
| `apps/api/src/application/creation-idempotency.ts` | optional | 分割して抽出 | 1 | 作成操作の冪等性キーの検証と結果判定。action の列挙（`request_video_upload`・`create_youtube_video`・`create_course`）は業務固有のため除き、生成アプリで定義する |
| `apps/api/src/application/csv.ts` | optional | 分割して抽出 | 1 | CSVの安全な行生成（数式injection対策・quote）。チャット履歴の列定義（`CHAT_HISTORY_HEADER`・`chatHistoryCsvRow`、excludedの `chat-history.ts` に依存）を除く |
| `apps/api/src/application/errors.ts` | core | 全体 | 1 | ApplicationErrorとFailureKind（業務依存なし） |
| `apps/api/src/application/identity/account-registration.ts` | optional | 分割して抽出 | 1 | アカウント登録の規則（auth module）。VideoQのsignup quota連携を除く |
| `apps/api/src/application/identity/google-account.ts` | core | 全体 | 1 | Googleアカウント連携の規則（Better Auth Google social loginに使う） |
| `apps/api/src/application/identity/oauth-consent.ts` | excluded | — | 1 | MCP用OAuth認可サーバの同意（MCPは除外対象） |
| `apps/api/src/application/identity/username.ts` | optional | 全体 | 1 | username pluginの規則（auth module） |
| `apps/api/src/application/scenario.ts` | core | 全体 | 1 | prototype/テスト用のシナリオ型（業務依存なし） |
| `apps/api/src/application/use-case-bus.ts` | core | 全体 | 1 | 型付きuse case registryによるdispatch（業務依存なし） |
| `apps/api/src/application/user-id.ts` | optional | 全体 | 1 | ユーザーIDの正規化（auth module） |
| `apps/api/src/db/d1/` | core | 全体 | 2 | D1経路の接続（drizzle(database)）とbatch等のquery builder補助 |
| `apps/api/src/db/errors.ts` | excluded | — | 1 | PostgreSQLのエラーコード（23505）だけを見るUNIQUE違反判定。利用箇所は persistence/postgres/ だけで、D1のUNIQUE違反は判定できない（E09-03で判明、E09-02で修正。ADR-005） |
| `apps/api/src/db/materialized-cte.ts` | core | 全体 | 1 | db/d1/query-builders.tsが参照するCTE補助（Drizzleのみに依存） |
| `apps/api/src/db/schema/` | excluded | — | 6 | PostgreSQL経路のDrizzle schema（pgTable） |
| `apps/api/src/db/schema/sqlite/` | excluded | — | 10 | D1経路のVideoQ業務テーブル（動画・RAG・LMS・scene index等） |
| `apps/api/src/db/schema/sqlite/better-auth.ts` | core | 分割して抽出 | 1 | Better AuthのSQLiteテーブル（user/session/account/verification等）。apikey・jwksはoptional、oauth*（MCP用OAuth認可サーバのテーブル）は除外、modern.tsへの参照は分割時に切り離す |
| `apps/api/src/db/schema/sqlite/columns.ts` | core | 全体 | 1 | D1経路の共通column型（customType） |
| `apps/api/src/db/schema/sqlite/index.ts` | core | 分割して抽出 | 1 | D1 schemaの集約export。業務テーブルのexportを除く |
| `apps/api/src/db/schema/sqlite/mutation-receipts.ts` | optional | 分割して抽出 | 1 | 冪等性レコード（mutation receipt）のテーブル。D1の原子性パターンで使う |
| `apps/api/src/db/sql-like.ts` | optional | 全体 | 1 | LIKEパターンのescape（検索を持つ生成アプリ向け） |
| `apps/api/src/domain/billing/` | optional | 分割して抽出 | 3 | billing module（Stripe）の業務規則。VideoQの利用枠（AI消費・signup quota）の部分を除く |
| `apps/api/src/domain/billing/ai-consumption.ts` | excluded | — | 1 | AI回答の消費量（RAG固有） |
| `apps/api/src/domain/billing/quota-policy.ts` | excluded | — | 1 | 動画・AIの利用枠（VideoQ固有） |
| `apps/api/src/domain/billing/signup-quota.ts` | excluded | — | 1 | VideoQのsignup枠 |
| `apps/api/src/domain/identity/` | optional | 分割して抽出 | 3 | 認証周りの業務規則（auth module） |
| `apps/api/src/domain/identity/google-account.ts` | core | 全体 | 1 | Googleアカウント連携の業務規則（core authで使う） |
| `apps/api/src/domain/identity/oauth-consent.ts` | excluded | — | 1 | MCP用OAuth同意（除外対象） |
| `apps/api/src/domain/operations/` | 未確定 | — | 10 | job・retention・throttle・maintenanceの運用規則。動画処理jobと汎用job基盤が混在し、汎用部分の切り出し可否を判断していない |
| `apps/api/src/durable-objects/rate-limiter.ts` | optional | 全体 | 1 | Durable Objectによるレート制限（rate limit module） |
| `apps/api/src/features/account/` | optional | 分割して抽出 | 1 | アカウント管理service（auth module）。動画・利用枠の集計を除く |
| `apps/api/src/features/admin/` | optional | 分割して抽出 | 2 | 管理者のユーザー管理（admin module）。onprem-users.tsは除外 |
| `apps/api/src/features/admin/onprem-users.ts` | excluded | — | 1 | オンプレのユーザー作成 |
| `apps/api/src/features/billing/` | optional | 分割して抽出 | 8 | billing module（Stripe checkout・webhook）。AIのcost ledgerを除く |
| `apps/api/src/features/billing/cost-ledger.ts` | excluded | — | 1 | AI回答のコスト台帳（RAG固有） |
| `apps/api/src/features/health/` | core | 全体 | 1 | health/ready route |
| `apps/api/src/index.ts` | core | 分割して抽出 | 1 | Workers entry（fetch）。Queue・scheduled・Durable Object・Workflowのexportを除く |
| `apps/api/src/integrations/account-billing-deletion.ts` | optional | 分割して抽出 | 1 | アカウント削除時のbilling後始末（billing module） |
| `apps/api/src/integrations/account-credentials.ts` | optional | 分割して抽出 | 1 | アカウント資格情報のcomposition（auth module） |
| `apps/api/src/integrations/admin.ts` | optional | 分割して抽出 | 1 | admin moduleのcomposition |
| `apps/api/src/integrations/billing.ts` | optional | 分割して抽出 | 1 | billing moduleのcomposition |
| `apps/api/src/integrations/generated/` | optional | 分割して抽出 | 1 | use case registry（scaffold-use-caseの出力先）。VideoQのuse case登録を除く |
| `apps/api/src/integrations/operational-policy/` | 未確定 | — | 2 | 運用ポリシーの観測・通知。domain/operationsと同じく汎用部分の切り出し可否が未判断 |
| `apps/api/src/integrations/prototype/` | optional | 分割して抽出 | 2 | DB・binding無しでtRPC手続きを起動するprototype composition（生成CLIの前例） |
| `apps/api/src/integrations/stripe-gateway.ts` | optional | 全体 | 1 | Stripe SDKのadapter（billing module） |
| `apps/api/src/lib/api-key-policy.ts` | optional | 全体 | 1 | api-key pluginの設定値（auth module） |
| `apps/api/src/lib/auth-access.ts` | optional | 分割して抽出 | 1 | Bearer/JWT等によるアクセス判定。LMS resource-access・MCP用oauthProviderの部分を除く |
| `apps/api/src/lib/auth-error-log.ts` | core | 全体 | 1 | 認証エラーのログ整形 |
| `apps/api/src/lib/auth-security.ts` | optional | 分割して抽出 | 1 | admin・管理操作の認可補助。LMS・MCP同意の部分を除く |
| `apps/api/src/lib/auth.ts` | core | 分割して抽出 | 1 | Better Auth組立（createAuthWithPersistence）。core はGoogle social login + drizzle adapterのみ。magicLink・username・apiKey・admin・jwtはoptional、oauthProvider（MCP用）とdomain/lms参照は除外 |
| `apps/api/src/lib/deployment.ts` | 未確定 | — | 1 | edition判定（packages/domain/src/deployment.tsと同じく未決定） |
| `apps/api/src/lib/mail.ts` | optional | 分割して抽出 | 1 | メール送信（transactional）。未確定の `lib/deployment.ts` の `requireFeature(env, "emailDelivery")`（edition判定）を除く。editionの要否はE09-02で決める |
| `apps/api/src/lib/rate-limit-history.ts` | optional | 全体 | 1 | レート制限の履歴計算（rate limit module） |
| `apps/api/src/lib/rate-limit.ts` | optional | 分割して抽出 | 1 | レート制限（rate limit module）。公開デモ用の定数参照を除く |
| `apps/api/src/lib/request-timeout.ts` | core | 全体 | 1 | 外部fetchのtimeout補助 |
| `apps/api/src/lib/secret-encryption.ts` | optional | 全体 | 1 | 利用者の秘密値の暗号化保存 |
| `apps/api/src/lib/url.ts` | core | 全体 | 1 | URL組立の汎用補助 |
| `apps/api/src/middleware/` | core | 全体 | 3 | 共通middleware（request-id、logger、error-handler）。cors・security-headersは個別の行（分割） |
| `apps/api/src/middleware/auth.ts` | core | 分割して抽出 | 1 | session取得・認証要求のmiddleware。MCP（mcp-auth）・Bearer経路を除く |
| `apps/api/src/middleware/cors.ts` | core | 分割して抽出 | 1 | CORS（credentials付きのSPA向け許可）。MCPのヘッダ（`Mcp-Session-Id`・`Mcp-Protocol-Version`・`Mcp-Method`・`Mcp-Name`）とMCP/OAuth公開経路（`isMcpProtocolPath`）の分岐を除く |
| `apps/api/src/middleware/security-headers.ts` | core | 分割して抽出 | 1 | APIレスポンス共通のセキュリティヘッダ（nosniff、frame埋め込み禁止、Referrer-Policy）。LTI・Classroom経路（`/api/lti/`・`/api/classroom/`）のHTMLだけframe埋め込みを許す分岐を除く |
| `apps/api/src/middleware/upload-session-auth.ts` | excluded | — | 1 | 動画アップロードsession（動画固有） |
| `apps/api/src/persistence/` | excluded | — | 25 | VideoQ業務のRepositoryと、PostgreSQLへ写すpolicy SQL |
| `apps/api/src/persistence/admin-policy-sql.ts` | optional | 分割して抽出 | 1 | admin規則のSQL写像（admin module） |
| `apps/api/src/persistence/auth.ts` | core | 分割して抽出 | 1 | Better Authの永続化をbackend別に選ぶcomposition。PostgreSQL分岐（`db/pool`・`postgres/auth` の動的import）を除き、D1分岐だけを残す |
| `apps/api/src/persistence/backend.ts` | core | 分割して抽出 | 1 | PERSISTENCE_BACKENDの判定。PostgreSQL・onprem分岐を除きD1のみにする |
| `apps/api/src/persistence/billing-policy-sql.ts` | optional | 分割して抽出 | 1 | billing規則のSQL写像（billing module） |
| `apps/api/src/persistence/contracts/` | excluded | — | 57 | VideoQ業務のRepository Port |
| `apps/api/src/persistence/contracts/admin-user-repository.ts` | optional | 分割して抽出 | 1 | admin Repository Port |
| `apps/api/src/persistence/contracts/billing-repository.ts` | optional | 分割して抽出 | 1 | billing Repository Port |
| `apps/api/src/persistence/contracts/creation-idempotency.ts` | optional | 全体 | 1 | 作成冪等性のPort |
| `apps/api/src/persistence/contracts/credential-repository.ts` | optional | 分割して抽出 | 1 | 資格情報Repository Port |
| `apps/api/src/persistence/contracts/idempotency-retention-repository.ts` | optional | 全体 | 1 | 冪等性レコード保持のPort |
| `apps/api/src/persistence/contracts/oauth-grant-repository.ts` | excluded | — | 1 | MCP用OAuth認可サーバ（`@better-auth/oauth-provider`）のgrant取り消しPort（MCPは除外対象） |
| `apps/api/src/persistence/contracts/user-repository.ts` | core | 分割して抽出 | 1 | 利用者Repository Port。`CurrentUser` をexcludedの `application/account-summary.ts`（video_count・upload quota等を持つ）からimport・re-exportしているため、その型を除き汎用の利用者型を新たに定義する |
| `apps/api/src/persistence/contracts/user-secrets.ts` | optional | 全体 | 1 | 秘密値Repository Port |
| `apps/api/src/persistence/d1/` | excluded | — | 69 | D1経路のVideoQ業務Repository（動画・RAG・LMS等） |
| `apps/api/src/persistence/d1/admin-user-repository.ts` | optional | 分割して抽出 | 1 | admin moduleのD1 Repository |
| `apps/api/src/persistence/d1/auth.ts` | core | 分割して抽出 | 1 | Better Auth drizzle adapter（provider sqlite、transaction false）。oauth-grant上書き（MCP用OAuth認可サーバ）は除く |
| `apps/api/src/persistence/d1/billing-repository.ts` | optional | 分割して抽出 | 1 | billing moduleのD1 Repository |
| `apps/api/src/persistence/d1/credential-repository.ts` | optional | 分割して抽出 | 1 | 資格情報のD1 Repository（auth module） |
| `apps/api/src/persistence/d1/idempotency-retention-repository.ts` | optional | 分割して抽出 | 1 | 冪等性レコードの保持期間管理（期限切れの有界削除）。対象テーブル `mcpIdempotencyRecords`（excludedの `db/schema/sqlite/modern.ts`、MCP作成ツール用）を、抽出後に定義する冪等性テーブルへ差し替える |
| `apps/api/src/persistence/d1/oauth-grant-repository.ts` | excluded | — | 1 | MCP用OAuth認可サーバのgrant取り消し。provider pluginが定義する `oauthConsent`・`oauthAccessToken`・`oauthRefreshToken` を削除する（MCPは除外対象） |
| `apps/api/src/persistence/d1/user-repository.ts` | core | 分割して抽出 | 1 | D1のユーザーRepository。account-summary（動画・利用枠の集計）参照を除く |
| `apps/api/src/persistence/d1/user-secrets.ts` | optional | 全体 | 1 | 利用者の秘密値のD1保存（secret-encryptionと組で使う） |
| `apps/api/src/persistence/factory.ts` | core | 分割して抽出 | 1 | backend判定 + 動的importでAdapterを生成するcompositionの形。業務Repositoryの生成を除く |
| `apps/api/src/persistence/memory/` | excluded | — | 1 | prototype用のin-memory course Repository（VideoQ業務） |
| `apps/api/src/persistence/postgres/` | excluded | — | 64 | PostgreSQL経路のRepository実装（抽出しない） |
| `apps/api/src/repositories/` | excluded | — | 23 | 旧Repository層の残存。新規の抽出はpersistence/contracts・d1を正とする |
| `apps/api/src/runtime/prototype-app.ts` | optional | 分割して抽出 | 1 | prototype runtimeのHono組立 |
| `apps/api/src/runtime/prototype.ts` | optional | 分割して抽出 | 1 | DB無しprototype runtimeのentry（生成CLIの前例） |
| `apps/api/src/shared/crypto.ts` | optional | 全体 | 1 | 乱数・ハッシュの汎用ヘルパ |
| `apps/api/src/shared/csv.ts` | optional | 分割して抽出 | 1 | CSVのstreaming出力の形。チャット履歴export（`streamChatHistoryCsv`、excludedの `chat-repository.ts` に依存）を除き、`csvRow` の再exportだけを残す |
| `apps/api/src/shared/datetime.ts` | optional | 全体 | 1 | 日時の汎用ヘルパ |
| `apps/api/src/shared/errors.ts` | core | 全体 | 1 | HTTPエラーとZodエラーの共通表現 |
| `apps/api/src/shared/log-path.ts` | core | 分割して抽出 | 1 | ログに出すpathの正規化（tokenを含むsegmentの伏せ字）。講座招待（`/course-invitations/`）のパターンを除き、Better Authのreset-password・verify-emailを残す |
| `apps/api/src/trpc/context.ts` | core | 分割して抽出 | 1 | リクエスト毎にhandlerを束ねてTrpcContext.callへ注入する形。VideoQ業務handlerの登録を除く |
| `apps/api/src/trpc/handlers/account.ts` | optional | 分割して抽出 | 1 | account手続きのhandler（auth module） |
| `apps/api/src/trpc/handlers/admin.ts` | optional | 分割して抽出 | 1 | admin手続きのhandler（admin module） |
| `apps/api/src/trpc/handlers/billing.ts` | optional | 分割して抽出 | 1 | billing手続きのhandler |
| `apps/api/src/trpc/handlers/shared.ts` | core | 分割して抽出 | 1 | handler共通部品（認証済みユーザー取得、エラー写像） |
| `apps/api/src/types/bindings.ts` | core | 分割して抽出 | 1 | Workers bindingの型。pg・LTI・RAG用のbindingを除く |

#### apps/api/test（45行）

| パス | 分類 | 抽出 | ファイル数 | 理由 |
|---|---|---|---:|---|
| `apps/api/test/` | excluded | — | 593 | VideoQ業務・PostgreSQL・移行運用のテスト |
| `apps/api/test/account-registration.test.ts` | optional | 分割して抽出 | 1 | アカウント登録のテスト |
| `apps/api/test/admin-role-policy.test.ts` | optional | 全体 | 1 | admin role規則のテスト |
| `apps/api/test/architecture-boundaries.test.ts` | core | 分割して抽出 | 1 | レイヤー境界の検査テスト。VideoQのcontext一覧を除く |
| `apps/api/test/auth-google.test.ts` | core | 分割して抽出 | 1 | Google social loginのテスト |
| `apps/api/test/better-auth-schema.test.ts` | core | 分割して抽出 | 1 | Better Auth schemaとDrizzle schemaの整合テスト |
| `apps/api/test/billing-catalog.test.ts` | optional | 分割して抽出 | 1 | billing catalogのテスト |
| `apps/api/test/billing-redirects.test.ts` | optional | 分割して抽出 | 1 | 課金のredirect先検証のテスト。excludedの `repositories/billing-repository.ts` のimport・mockと、動画・storage・文字起こしのquota fixtureを除く |
| `apps/api/test/billing-routes.test.ts` | optional | 分割して抽出 | 1 | billing routeのテスト |
| `apps/api/test/billing-state-policy.test.ts` | optional | 全体 | 1 | billing state規則のテスト |
| `apps/api/test/billing-stripe-sdk.test.ts` | optional | 全体 | 1 | Stripe SDK adapterのテスト |
| `apps/api/test/billing-subscription-policy.test.ts` | optional | 全体 | 1 | subscription規則のテスト |
| `apps/api/test/billing-webhook.integration.test.ts` | optional | 分割して抽出 | 1 | Stripe webhookの統合テスト |
| `apps/api/test/contracts/rate-limit.contract.ts` | optional | 分割して抽出 | 1 | rate limitの契約定義 |
| `apps/api/test/error-handler.test.ts` | core | 全体 | 1 | error-handler middlewareのテスト |
| `apps/api/test/google-account-policy.test.ts` | core | 全体 | 1 | Googleアカウント規則のテスト |
| `apps/api/test/health.test.ts` | core | 全体 | 1 | health routeのテスト |
| `apps/api/test/helpers/auth.ts` | 未確定 | — | 1 | 認証テスト補助。VideoQ業務fixtureへの依存の有無を読み切っていない |
| `apps/api/test/helpers/persistence-error.ts` | 未確定 | — | 1 | 永続化エラーのテスト補助。同上 |
| `apps/api/test/helpers/trpc.ts` | 未確定 | — | 1 | tRPCテスト補助。同上 |
| `apps/api/test/log-path.test.ts` | core | 分割して抽出 | 1 | log-pathのテスト。動画・講座・講座招待のpathを使う例を除く |
| `apps/api/test/mail.test.ts` | optional | 全体 | 1 | mailのテスト |
| `apps/api/test/oauth-grant.integration.test.ts` | excluded | — | 1 | MCP用OAuth grant Repositoryの統合テスト（MCPは除外対象） |
| `apps/api/test/persistence/admin-users.integration.test.ts` | optional | 分割して抽出 | 1 | admin Repositoryの統合テスト（D1側） |
| `apps/api/test/persistence/backend.test.ts` | core | 分割して抽出 | 1 | backend判定のテスト（D1のみにする） |
| `apps/api/test/persistence/billing.integration.test.ts` | optional | 分割して抽出 | 1 | billing Repositoryの統合テスト（D1/PGの対のうちD1側） |
| `apps/api/test/persistence/contracts/credential.contract.ts` | optional | 分割して抽出 | 1 | 資格情報Repositoryの契約定義 |
| `apps/api/test/persistence/contracts/oauth-grant.contract.ts` | excluded | — | 1 | MCP用OAuth grant Repositoryの契約定義（MCPは除外対象。excludedの `test/helpers/login-fixture.ts` にも依存） |
| `apps/api/test/persistence/contracts/user-secrets.contract.ts` | optional | 全体 | 1 | 秘密値Repositoryの契約定義 |
| `apps/api/test/persistence/d1-fixture.ts` | core | 分割して抽出 | 1 | workerd上でD1 migrationを適用する契約テスト用fixture |
| `apps/api/test/persistence/idempotency-retention.integration.test.ts` | optional | 分割して抽出 | 1 | 冪等性保持の統合テスト（D1側） |
| `apps/api/test/prototype.test.ts` | optional | 分割して抽出 | 1 | prototype runtimeのテスト |
| `apps/api/test/rate-limit-contract.test.ts` | optional | 分割して抽出 | 1 | rate limitの契約テスト |
| `apps/api/test/rate-limit.test.ts` | optional | 分割して抽出 | 1 | rate limitのテスト |
| `apps/api/test/scaffold-use-case.test.mjs` | optional | 分割して抽出 | 1 | scaffold-use-caseのテスト |
| `apps/api/test/secret-encryption.test.ts` | optional | 全体 | 1 | secret-encryptionのテスト |
| `apps/api/test/setup.ts` | 未確定 | — | 1 | テストsetup。PostgreSQL統合テスト向けの処理を含むか読み切っていない |
| `apps/api/test/shared/errors.test.ts` | core | 全体 | 1 | shared/errorsのテスト |
| `apps/api/test/use-case-bus.test.ts` | core | 全体 | 1 | use-case-busのテスト |
| `apps/api/test/username-policy.test.ts` | optional | 全体 | 1 | username規則のテスト |
| `apps/api/test/workers/durable-objects.test.ts` | 未確定 | — | 1 | Durable Objectのテスト。rate-limiter以外（chat-execution、task-scheduler）との分離可否を読み切っていない |
| `apps/api/test/workers/env.d.ts` | core | 全体 | 1 | workers test環境の型 |
| `apps/api/test/workers/rate-limit-contract.test.ts` | optional | 分割して抽出 | 1 | rate limitのworkerd契約テスト |
| `apps/api/test/workers/tsconfig.json` | core | 全体 | 1 | workers testの型検査設定 |
| `apps/api/test/workers/worker.ts` | core | 分割して抽出 | 1 | workers test用のentry |

#### apps/web（src以外）（47行）

| パス | 分類 | 抽出 | ファイル数 | 理由 |
|---|---|---|---:|---|
| `apps/web/` | excluded | — | 0 | VideoQ web固有 |
| `apps/web/.env.production` | excluded | — | 1 | VideoQ本番の公開設定値 |
| `apps/web/.gitignore` | excluded | — | 1 | VideoQ web固有の無視パターン |
| `apps/web/.storybook/` | excluded | — | 23 | Storybookのmock・fixture（VideoQ業務データ） |
| `apps/web/.storybook/main.ts` | core | 分割して抽出 | 1 | Storybook設定（react-vite、addon docs/a11y/vitest、msw-storybook-addon、telemetry無効）。デジタル庁テーマ・VideoQ固有addon設定を除く |
| `apps/web/.storybook/preview.tsx` | core | 分割して抽出 | 1 | Storybook preview（MSW初期化・Provider）。デジタル庁CSS・VideoQ mockを除く |
| `apps/web/.storybook/public/` | excluded | — | 1 | msw initの生成物（mockServiceWorker.js）。生成アプリで再生成する |
| `apps/web/.storybook/vite.config.ts` | core | 分割して抽出 | 1 | Storybook用のVite設定。`VITE_USE_S3_STORAGE`（動画storage）のdefineを除く |
| `apps/web/Dockerfile` | excluded | — | 1 | オンプレ（nginx）用コンテナ |
| `apps/web/Dockerfile.dev` | excluded | — | 1 | オンプレ開発用コンテナ |
| `apps/web/NOTICE` | excluded | — | 1 | デジタル庁デザインシステム由来部品の告知（デジタル庁DS由来物は継承しない） |
| `apps/web/README.md` | excluded | — | 1 | VideoQ webの説明 |
| `apps/web/STORYBOOK.md` | excluded | — | 1 | VideoQのStorybook運用文書 |
| `apps/web/THIRD_PARTY_LICENSES.md` | excluded | — | 1 | デジタル庁デザインシステム由来部品のライセンス表示（同上） |
| `apps/web/components.json` | excluded | — | 1 | shadcn設定（デジタル庁DSレジストリ同期用） |
| `apps/web/deployment-aliases.ts` | 未確定 | — | 1 | cloud/onpremのbuild alias。editionの扱い（deployment.ts）と同じく未決定 |
| `apps/web/eslint.config.js` | core | 分割して抽出 | 1 | web workspaceのESLint設定（src/applicationの依存制限を含む）。デジタル庁UI向け例外を除く |
| `apps/web/index.html` | core | 分割して抽出 | 1 | SPAのHTML。VideoQのmeta・OGP・analyticsを除く |
| `apps/web/index.onprem.html` | excluded | — | 1 | オンプレ用HTML |
| `apps/web/javascript-budgets.json` | optional | 分割して抽出 | 1 | バンドル予算。値はVideoQのchunk構成に依存するため形だけ取り込む |
| `apps/web/nginx.conf` | excluded | — | 1 | オンプレ配信設定 |
| `apps/web/package.json` | core | 分割して抽出 | 1 | web workspaceのmanifest。core/optionalに分類した依存とscriptのみ。Radix・cva・tailwind-merge・mediabunny・ui:sync等を除く |
| `apps/web/postcss.config.mjs` | core | 全体 | 1 | Tailwind 4（@tailwindcss/postcss）設定 |
| `apps/web/public/` | excluded | — | 30 | VideoQのアイコン・OG画像・デモ動画・mediabunnyの告知 |
| `apps/web/scripts/` | excluded | — | 23 | SEO・prerender・nginx・性能計測・デジタル庁UI同期 |
| `apps/web/scripts/csp-audit.mjs` | optional | 分割して抽出 | 1 | build成果物のCSP監査 |
| `apps/web/scripts/install-storybook-browser.mjs` | core | 全体 | 1 | Storybook browser test用のPlaywright browser導入補助 |
| `apps/web/scripts/javascript-budget.mjs` | optional | 全体 | 1 | バンドル予算の検査 |
| `apps/web/scripts/test-csp-audit.mjs` | optional | 分割して抽出 | 1 | CSP監査のテスト |
| `apps/web/scripts/test-javascript-budget.mjs` | optional | 全体 | 1 | バンドル予算検査のテスト |
| `apps/web/security/` | excluded | — | 1 | webコンテナのSBOM・脆弱性例外 |
| `apps/web/tsconfig.app.json` | core | 分割して抽出 | 1 | アプリの型検査設定。@/ alias等 |
| `apps/web/tsconfig.application.json` | core | 全体 | 1 | src/applicationをDOM無しで型検査する設定 |
| `apps/web/tsconfig.eslint.json` | core | 全体 | 1 | lint用型検査設定 |
| `apps/web/tsconfig.json` | core | 全体 | 1 | web workspaceの型検査設定（project references） |
| `apps/web/tsconfig.node.json` | core | 全体 | 1 | Vite等の設定ファイル用の型検査設定 |
| `apps/web/tsconfig.storybook.json` | core | 全体 | 1 | Storybook用の型検査設定 |
| `apps/web/vite.config.ts` | core | 分割して抽出 | 1 | Vite設定（plugin-react-swc、/api proxy、manualChunks）。onprem HTML差替・deploymentAliases・prerenderを除く |
| `apps/web/vitest.config.ts` | core | 全体 | 1 | Vitest projects（unit + storybook） |
| `apps/web/vitest.setup.ts` | core | 分割して抽出 | 1 | unitテストのsetup（jest-dom・QueryClient・FeedbackProvider・react-router等のmock）。excludedのi18n翻訳JSON（`src/i18n/locales/`）のimport、`AppNav`・`lib/i18n`・`lib/api`（動画URL・チャット・アップロード関数）のmockを除く |
| `apps/web/vitest.storybook.config.ts` | core | 全体 | 1 | Storybook browser test（@vitest/browser-playwright）設定 |
| `apps/web/vitest.unit.config.ts` | core | 分割して抽出 | 1 | unit（jsdom + Testing Library）設定。`VITE_USE_S3_STORAGE`（動画storage）の環境変数を除く |
| `apps/web/worker/` | excluded | — | 2 | 配信WorkerのうちLP計測・LP media（マーケ固有） |
| `apps/web/worker/env.d.ts` | optional | 全体 | 1 | 配信Workerの型 |
| `apps/web/worker/index.ts` | optional | 分割して抽出 | 1 | Workers Static Assetsの配信Worker（run_worker_first）。SEO・legal・LPの処理を除く |
| `apps/web/worker/tsconfig.json` | optional | 全体 | 1 | 配信Workerの型検査設定 |
| `apps/web/wrangler.jsonc` | optional | 分割して抽出 | 1 | 配信Workerの設定。route・本番識別子を除く |

#### apps/web/src（37行）

| パス | 分類 | 抽出 | ファイル数 | 理由 |
|---|---|---|---:|---|
| `apps/web/src/` | excluded | — | 353 | VideoQ業務画面（動画・チャット・LP・SEO・Moodle等） |
| `apps/web/src/App.tsx` | core | 分割して抽出 | 1 | React Router declarative mode（Routes + lazy）の構成。VideoQのページ・SEO・deployment分岐を除く |
| `apps/web/src/AppRoot.tsx` | core | 全体 | 1 | Provider構成（i18n、AuthProvider、FeedbackProvider） |
| `apps/web/src/application/` | excluded | — | 25 | React非依存の業務workflow（動画・チャット・講座等）。構造（DOM無し型検査）の前例のみtsconfig.application.jsonで継承 |
| `apps/web/src/components/auth/AuthProvider.tsx` | core | 分割して抽出 | 1 | セッション切替時にQueryClientを丸ごと差し替えるProvider。SEO・lib/api（動画等を含む）参照を除く |
| `apps/web/src/components/auth/__tests__/AuthProvider.test.tsx` | core | 分割して抽出 | 1 | AuthProviderのテスト |
| `apps/web/src/components/common/FeedbackProvider.tsx` | core | 分割して抽出 | 1 | 通知・確認dialogのProviderの挙動。表示はデジタル庁UI（components/ui、cn）に依存するためAstryxで作り直し、挙動だけを分割抽出 |
| `apps/web/src/components/common/__tests__/FeedbackProvider.test.tsx` | core | 分割して抽出 | 1 | FeedbackProviderの挙動テスト |
| `apps/web/src/components/common/feedback.ts` | core | 全体 | 1 | Feedback contextの型とhook |
| `apps/web/src/components/ui/` | excluded | — | 31 | デジタル庁デザインシステム由来のshadcn形式UI部品（継承しない。Astryxで置き換え） |
| `apps/web/src/env.d.ts` | core | 分割して抽出 | 1 | Viteの環境変数型。`VITE_USE_S3_STORAGE`（動画storage）と `VITE_DEPLOYMENT_EDITION`（edition、未確定）を除く |
| `apps/web/src/hooks/__tests__/` | 未確定 | — | 22 | hooksのテスト群。useAuth等の汎用hookと業務hookのテストが混在し、ファイル単位の振り分けをしていない |
| `apps/web/src/hooks/useAuth.ts` | core | 分割して抽出 | 1 | 認証状態のhook。lib/api（動画等を含む）からauth部分だけを使う形に分割 |
| `apps/web/src/hooks/useAuthForm.ts` | core | 全体 | 1 | useState + FormData + useMutationのフォーム補助 |
| `apps/web/src/hooks/useInfiniteScroll.ts` | optional | 全体 | 1 | 無限スクロールのhook |
| `apps/web/src/i18n/config.ts` | core | 分割して抽出 | 1 | i18next初期化（ja既定、静的import）。VideoQの翻訳リソースは除く |
| `apps/web/src/index.css` | core | 分割して抽出 | 1 | Tailwind 4・tw-animate-cssのimport。デジタル庁CSS（styles/digital-*）のimportを除く |
| `apps/web/src/lib/__tests__/` | 未確定 | — | 37 | web libのテスト群。core対象（trpc・queryClient・cacheInvalidation等）と業務テストが混在し、ファイル単位の振り分けをしていない |
| `apps/web/src/lib/api-error.ts` | core | 全体 | 1 | TRPCClientErrorからapplicationCodeを取り出す |
| `apps/web/src/lib/apiConfig.ts` | core | 全体 | 1 | API base URL |
| `apps/web/src/lib/auth-client.ts` | core | 分割して抽出 | 1 | better-auth/react client。core はGoogle social loginのみ、api-key等のpluginはoptional、oauthProvider（MCP用）は除外 |
| `apps/web/src/lib/authConfig.ts` | 未確定 | — | 1 | 認証方式の表示設定。deployment（edition）判定に依存するため未決定 |
| `apps/web/src/lib/authRedirect.ts` | core | 全体 | 1 | ログイン後のredirect先の検証 |
| `apps/web/src/lib/authSession.ts` | core | 全体 | 1 | session取得 |
| `apps/web/src/lib/cacheInvalidation.ts` | core | 分割して抽出 | 1 | cancelQueries→invalidateQueriesの規約。VideoQ手続きのkeyを除く |
| `apps/web/src/lib/digital-agency/` | excluded | — | 1 | デジタル庁DS用のclass結合（extendTailwindMerge） |
| `apps/web/src/lib/document-logout.test.tsx` | core | 分割して抽出 | 1 | document-logoutのテスト。excludedの `DocumentNavigation`（文書・料金ページのnavigation）を描画する検証を除く |
| `apps/web/src/lib/document-logout.ts` | core | 全体 | 1 | ログアウト時の文書遷移 |
| `apps/web/src/lib/jsonFetch.ts` | core | 全体 | 1 | 非RPCのJSON fetchラッパ（Accept-Language付与） |
| `apps/web/src/lib/oauthResume.ts` | excluded | — | 1 | MCP用OAuth認可フローの再開（MCPは除外対象） |
| `apps/web/src/lib/queryClient.ts` | core | 全体 | 1 | appQueryClientとreplaceAppQueryClient（既定retry false等） |
| `apps/web/src/lib/session-events.ts` | core | 全体 | 1 | 401等のsessionイベント |
| `apps/web/src/lib/trpc.ts` | core | 分割して抽出 | 1 | createTRPCOptionsProxy + httpBatchLink/splitLink + unauthorizedLink。@videoq/trpcの名前を改める |
| `apps/web/src/lib/utils/__tests__/errorHandling.test.ts` | core | 全体 | 1 | errorHandlingのテスト |
| `apps/web/src/lib/utils/errorHandling.ts` | core | 全体 | 1 | エラーメッセージの取り出し |
| `apps/web/src/main.tsx` | core | 分割して抽出 | 1 | React entry（BrowserRouter、QueryClient devtools）。MeasuredRoot（性能計測）を除く |
| `apps/web/src/styles/` | excluded | — | 6 | デジタル庁デザインシステムのCSS・トークン、LP・料金ページのCSS（継承しない） |

## 6. npm依存の分類表

workspace 7個（root、apps/api、apps/web、apps/docs、apps/demo-video、packages/domain、packages/trpc）のmanifestにある直接依存の全件。宣言欄は「manifest: 区分（dep＝dependencies、dev＝devDependencies、opt＝optionalDependencies）範囲 → そのmanifestから解決されるlockfileの版」。「lockfile内の全版」は同名パッケージがlockfileに持つ全版（間接依存を含む）。

root `overrides`（固定commitの `package.json`）: `vitest`・`@vitest/browser`・`@vitest/coverage-v8`・`@vitest/ui` → `^5.0.3`、`@esbuild-kit/core-utils` の `esbuild` → `^0.25.0`、`serialize-javascript` → `^7.1.4`、`sockjs` の `uuid` → `^11.1.1`、`@docusaurus/core` の `tinypool` → `^2.1.2`、`mermaid` の `katex` → `^0.18.6`、`miniflare` の `sharp` → `~0.35.5`、`postcss-selector-parser` → `^7.1.6`、`undici@7` → `^7.30.1`、`fast-uri` → `3.1.9`、`qs` → `6.16.2`、`zod` → `^4.6.5`、`typescript` → `$typescript`、`minimatch` → `^11.0.7`、`serve-handler` の `minimatch` → `3.1.5`、`glob` → `^14.0.6`、`ws@8` → `8.23.0`、`ws@7` → `7.5.14`、`websocket-driver` → `^0.8.2`。docusaurus・mermaid・sockjs・serve-handler・miniflare(sharp) 由来の項目は除外対象の依存に付随する（E38-01で採否を決める）。

| パッケージ | 分類 | 宣言（manifest: 区分 範囲 → lockfile解決版） | lockfile内の全版 | 理由 |
|---|---|---|---|---|
| `@better-auth/drizzle-adapter` | core | apps/api: dep `^1.7.18` → 1.7.29 | 1.7.29 | Better AuthとDrizzle（sqlite、transaction false）の接続（§26.5） |
| `@cloudflare/vitest-plugin` | core | apps/api: dev `^1.9.0` → 1.9.0 | 1.9.0 | workerd/Miniflare上のD1契約テスト |
| `@cloudflare/workers-types` | core | apps/api: dev `^5.20261123.1` → 5.20261129.1<br>apps/web: dev `5.20261129.1` → 5.20261129.1 | 5.20261129.1 | Workersの型 |
| `@eslint/js` | core | package.json: dev `^10.0.1` → 10.0.1<br>apps/web: dev `^10.0.1` → 10.0.1 | 10.0.1 | ESLint recommended設定 |
| `@hono/trpc-server` | core | apps/api: dep `^0.4.2` → 0.4.2 | 0.4.2 | HonoへtRPCを載せる（§26.5） |
| `@storybook/addon-a11y` | core | apps/web: dev `^10.6.9` → 10.6.9 | 10.6.9 | Storybook（§26.4） |
| `@storybook/addon-docs` | core | apps/web: dev `^10.6.9` → 10.6.9 | 10.6.9 | Storybook（§26.4） |
| `@storybook/addon-vitest` | core | apps/web: dev `^10.6.9` → 10.6.9 | 10.6.9 | Storybook test（§26.4） |
| `@storybook/react-vite` | core | apps/web: dev `^10.6.9` → 10.6.9 | 10.6.9 | Storybook（§26.4） |
| `@tailwindcss/postcss` | core | apps/web: dev `^4.3.5` → 4.3.5 | 4.3.5 | Tailwind 4（§26.2） |
| `@tanstack/react-query` | core | apps/web: dep `^5.108.3` → 5.108.3 | 5.108.3 | server state（§26.2） |
| `@testing-library/jest-dom` | core | apps/web: dev `^7.0.1` → 7.0.1 | 6.9.1, 7.0.1 | Testing Library（§26.4） |
| `@testing-library/react` | core | apps/web: dev `^16.3.3` → 16.3.3 | 16.3.3 | Testing Library（§26.4） |
| `@testing-library/user-event` | core | apps/web: dev `^14.6.12` → 14.6.13 | 14.6.13 | Testing Library（§26.4） |
| `@trpc/client` | core | apps/web: dep `^11.32.2` → 11.32.2 | 11.32.2 | tRPC client（§26.2） |
| `@trpc/server` | core | apps/api: dep `^11.32.2` → 11.32.2<br>apps/web: dep `^11.32.2` → 11.32.2<br>packages/trpc: dep `^11.32.2` → 11.32.2 | 11.32.2 | tRPC server（§26.2/26.5）。webは型importのみで使う |
| `@trpc/tanstack-react-query` | core | apps/web: dep `11.32.2` → 11.32.2 | 11.32.2 | tRPCとTanStack Queryの統合（§26.2） |
| `@types/node` | core | apps/api: dev `^26.6.6` → 26.6.6<br>apps/web: dev `^26.6.6` → 26.6.6<br>apps/docs: dev `^26.6.6` → 26.6.6 | 17.0.45, 18.19.130, 26.5.1, 26.6.6 | Node.jsの型（設定ファイル・script用） |
| `@types/react` | core | apps/web: dev `^19.2.5` → 19.3.0 | 19.3.0 | Reactの型 |
| `@types/react-dom` | core | apps/web: dev `^19.3.0` → 19.3.0 | 19.3.0 | React DOMの型 |
| `@typescript/native` | core | package.json: dev `npm:typescript@^7.0.2` → 7.0.2<br>apps/api: dev `npm:typescript@^7.0.2` → 7.0.2<br>apps/web: dev `npm:typescript@^7.0.2` → 7.0.2<br>apps/docs: dev `npm:typescript@^7.0.2` → 7.0.2<br>apps/demo-video: dev `npm:typescript@^7.0.2` → 7.0.2<br>packages/trpc: dev `npm:typescript@^7.0.2` → 7.0.2 | 7.0.2 | native TypeScript 7（npm:typescript）。tscの実体（§26.4） |
| `@videoq/domain` | core | apps/api: dep `0.1.0` → link:packages/domain<br>apps/web: dep `0.1.0` → link:packages/domain<br>packages/trpc: dep `0.1.0` → link:packages/domain |  | workspace内の共有カーネル（link）。汎用部分のみ抽出し改名する（§26.2 Internal） |
| `@videoq/trpc` | core | apps/api: dep `0.1.0` → link:packages/trpc<br>apps/web: dep `0.1.0` → link:packages/trpc |  | workspace内の契約パッケージ（link）。構造のみ抽出し改名する（§26.2 Internal） |
| `@vitejs/plugin-react-swc` | core | apps/web: dev `^4.3.3` → 4.3.3 | 4.3.3 | Vite React plugin（§26.2） |
| `@vitest/browser` | core | apps/web: dev `^5.0.5` → 5.0.5 | 5.0.5 | Vitest browser mode（§26.4） |
| `@vitest/browser-playwright` | core | apps/web: dev `^5.0.5` → 5.0.5 | 5.0.5 | Vitest browser provider（§26.4） |
| `@vitest/coverage-v8` | core | apps/web: dev `^5.0.5` → 5.0.5 | 5.0.5 | coverage（§26.4） |
| `better-auth` | core | apps/api: dep `^1.7.25` → 1.7.29<br>apps/web: dep `^1.7.7` → 1.7.29 | 1.7.29 | 認証（§26.2/26.5） |
| `drizzle-kit` | core | apps/api: dev `^0.31.11` → 0.31.11 | 0.31.11 | migration生成（§26.5）。D1経路はdrizzle.d1.config.tsで使う |
| `drizzle-orm` | core | apps/api: dep `^0.45.4` → 0.45.4 | 0.45.4 | ORM（§26.5）。D1経路で使う |
| `eslint` | core | package.json: dev `^10.15.0` → 10.15.0<br>apps/web: dev `^10.15.0` → 10.15.0 | 10.15.0 | lint（§26.4） |
| `eslint-plugin-react-hooks` | core | package.json: dev `^7.1.1` → 7.1.1<br>apps/web: dev `^7.1.1` → 7.1.1 | 7.1.1 | React hooksのlint（§26.4） |
| `eslint-plugin-react-refresh` | core | apps/web: dev `^0.5.8` → 0.5.8 | 0.5.8 | Vite HMRのlint（§26.4） |
| `globals` | core | package.json: dev `^17.14.0` → 17.14.0<br>apps/web: dev `^17.14.0` → 17.14.0 | 17.14.0 | ESLintのglobals定義 |
| `hono` | core | apps/api: dep `^4.13.19` → 4.13.21 | 4.13.21 | HTTP framework（§26.5） |
| `i18next` | core | apps/web: dep `^27.2.4` → 27.2.4 | 27.2.4 | i18n（§26.2） |
| `jsdom` | core | package.json: dev `^31.0.1` → 31.0.1<br>apps/web: dev `^31.0.1` → 31.0.1 | 31.0.1 | unitテストのDOM環境（設計書§26.4） |
| `lucide-react` | core | apps/web: dep `^1.77.0` → 1.77.0 | 1.77.0 | icon（§26.2 core） |
| `miniflare` | core | apps/api: dev `^5.20261101.0-beta` → 5.20261101.0-beta | 5.20261101.0-beta, 5.20261119.0-beta, 5.20261127.1-beta | D1契約テストのfixture（test/persistence/d1-fixture.ts）が直接importする。lockfileにはwrangler 2版・api直接依存の計3版が共存 |
| `msw` | core | apps/web: dev `^3.0.6` → 3.0.8 | 3.0.8 | Storybookのmock（§26.4）。VideoQではStorybook専用 |
| `msw-storybook-addon` | core | apps/web: dev `^3.0.3` → 3.0.3 | 3.0.3 | StorybookとMSWの統合（§26.4） |
| `playwright` | core | apps/api: dev `^1.65.1` → 1.65.1<br>apps/web: dev `^1.65.1` → 1.65.1 | 1.64.0, 1.65.1 | Vitest browser provider（Storybook test）で使う。E2Eスイートは無い（§26.4、調査01のC3） |
| `react` | core | apps/web: dep `19.3.1` → 19.3.1<br>apps/docs: dep `^19.3.1` → 19.3.1<br>apps/demo-video: dep `^19.3.1` → 19.3.1 | 19.3.1 | UI（§26.2） |
| `react-dom` | core | apps/web: dep `19.3.1` → 19.3.1<br>apps/docs: dep `^19.3.1` → 19.3.1<br>apps/demo-video: dep `^19.3.1` → 19.3.1 | 19.3.1 | UI（§26.2） |
| `react-i18next` | core | apps/web: dep `^18.0.3` → 18.0.3 | 18.0.3 | i18n（§26.2） |
| `react-router` | core | apps/web: dep `8.5.3` → 8.5.3 | 5.3.4, 8.5.3 | Router（§26.2。declarative modeで使用） |
| `storybook` | core | apps/web: dev `^10.6.1` → 10.6.9 | 10.6.9 | Storybook（§26.4） |
| `tailwindcss` | core | apps/web: dev `^4.1.18` → 4.3.5 | 4.3.5 | styling（§26.2） |
| `tw-animate-css` | core | apps/web: dev `^1.4.0` → 1.4.0 | 1.4.0 | CSS animation（§26.2 core） |
| `typescript` | core | package.json: dev `npm:@typescript/typescript6@^6.0.2` → 6.0.2<br>apps/api: dev `npm:@typescript/typescript6@^6.0.2` → 6.0.2<br>apps/web: dev `npm:@typescript/typescript6@^6.0.2` → 6.0.2<br>apps/docs: dev `npm:@typescript/typescript6@^6.0.2` → 6.0.2<br>apps/demo-video: dev `npm:@typescript/typescript6@^6.0.2` → 6.0.2<br>packages/trpc: dev `npm:@typescript/typescript6@^6.0.2` → 6.0.2 | 6.0.2 | TypeScript 6 API（npm:@typescript/typescript6）のalias。ESLint・typescript-eslint等が使う（§26.4） |
| `typescript-eslint` | core | package.json: dev `^8.73.0` → 8.73.0<br>apps/web: dev `^8.73.0` → 8.73.0 | 8.73.0 | 型情報lint（§26.4） |
| `vite` | core | apps/api: dev `^8.3.8` → 8.3.8<br>apps/web: dev `^8.3.8` → 8.3.8 | 8.3.4, 8.3.8 | build（§26.2） |
| `vitest` | core | apps/api: dev `^5.0.5` → 5.0.5<br>apps/web: dev `^5.0.5` → 5.0.5 | 5.0.5 | test runner（§26.4） |
| `wrangler` | core | apps/api: dev `^4.166.0` → 4.166.0<br>apps/web: dev `4.169.1` → 4.169.1<br>apps/docs: dev `^4.166.0` → 4.166.0 | 4.166.0, 4.169.1 | Workers・ローカルD1（§26.5） |
| `zod` | core | apps/api: dep `^4.6.7` → 4.6.7<br>packages/trpc: dep `^4.6.5` → 4.6.7 | 4.6.7 | 入出力schema（§26.5） |
| `@better-auth/api-key` | optional | apps/api: dep `^1.7.29` → 1.7.29<br>apps/web: dep `^1.7.29` → 1.7.29 | 1.7.29 | Better Auth api-key plugin（auth module） |
| `@dnd-kit/core` | optional | apps/web: dep `^6.3.1` → 6.3.1 | 6.3.1 | drag and drop（§26.2 optional） |
| `@dnd-kit/sortable` | optional | apps/web: dep `^10.0.0` → 10.0.0 | 10.0.0 | drag and drop（§26.2 optional） |
| `@dnd-kit/utilities` | optional | apps/web: dep `^3.2.2` → 3.2.2 | 3.2.2 | drag and drop（§26.2 optional） |
| `@esbuild/linux-arm64` | optional | apps/web: opt `0.28.2` → 0.28.2 | 0.25.12, 0.28.1, 0.28.2 | web optionalDependenciesでlinux用native binaryを版固定（CIのnpm ci --ignore-scripts対策とみられる。推測）。生成アプリは対象platformを決めてから同じ方式を採るか判断する |
| `@esbuild/linux-x64` | optional | apps/web: opt `0.28.2` → 0.28.2 | 0.25.12, 0.28.1, 0.28.2 | web optionalDependenciesでlinux用native binaryを版固定（CIのnpm ci --ignore-scripts対策とみられる。推測）。生成アプリは対象platformを決めてから同じ方式を採るか判断する |
| `@hono/node-server` | optional | apps/api: dep `^2.1.8` → 2.1.11 | 2.1.11 | DB無しprototype runtime（runtime/prototype.ts、optional）をNodeで起動する。オンプレ用途（runtime/node.ts）は除外 |
| `@rollup/rollup-linux-arm64-gnu` | optional | apps/web: opt `4.68.8` → 4.68.8 | 4.68.8 | web optionalDependenciesでlinux用native binaryを版固定（CIのnpm ci --ignore-scripts対策とみられる。推測）。生成アプリは対象platformを決めてから同じ方式を採るか判断する |
| `@rollup/rollup-linux-arm64-musl` | optional | apps/web: opt `4.68.8` → 4.68.8 | 4.68.8 | web optionalDependenciesでlinux用native binaryを版固定（CIのnpm ci --ignore-scripts対策とみられる。推測）。生成アプリは対象platformを決めてから同じ方式を採るか判断する |
| `@rollup/rollup-linux-x64-gnu` | optional | apps/web: opt `4.68.8` → 4.68.8 | 4.68.8 | web optionalDependenciesでlinux用native binaryを版固定（CIのnpm ci --ignore-scripts対策とみられる。推測）。生成アプリは対象platformを決めてから同じ方式を採るか判断する |
| `@rollup/rollup-linux-x64-musl` | optional | apps/web: opt `4.68.8` → 4.68.8 | 4.68.8 | web optionalDependenciesでlinux用native binaryを版固定（CIのnpm ci --ignore-scripts対策とみられる。推測）。生成アプリは対象platformを決めてから同じ方式を採るか判断する |
| `@swc/core-linux-arm64-gnu` | optional | apps/web: opt `1.16.22` → 1.16.22 | 1.16.13, 1.16.22 | web optionalDependenciesでlinux用native binaryを版固定（CIのnpm ci --ignore-scripts対策とみられる。推測）。生成アプリは対象platformを決めてから同じ方式を採るか判断する |
| `@swc/core-linux-arm64-musl` | optional | apps/web: opt `1.16.22` → 1.16.22 | 1.16.13, 1.16.22 | web optionalDependenciesでlinux用native binaryを版固定（CIのnpm ci --ignore-scripts対策とみられる。推測）。生成アプリは対象platformを決めてから同じ方式を採るか判断する |
| `@swc/core-linux-x64-gnu` | optional | apps/web: opt `1.16.22` → 1.16.22 | 1.16.13, 1.16.22 | web optionalDependenciesでlinux用native binaryを版固定（CIのnpm ci --ignore-scripts対策とみられる。推測）。生成アプリは対象platformを決めてから同じ方式を採るか判断する |
| `@swc/core-linux-x64-musl` | optional | apps/web: opt `1.16.22` → 1.16.22 | 1.16.13, 1.16.22 | web optionalDependenciesでlinux用native binaryを版固定（CIのnpm ci --ignore-scripts対策とみられる。推測）。生成アプリは対象platformを決めてから同じ方式を採るか判断する |
| `@tailwindcss/oxide-linux-arm64-gnu` | optional | apps/web: opt `4.3.5` → 4.3.5 | 4.3.5 | web optionalDependenciesでlinux用native binaryを版固定（CIのnpm ci --ignore-scripts対策とみられる。推測）。生成アプリは対象platformを決めてから同じ方式を採るか判断する |
| `@tailwindcss/oxide-linux-arm64-musl` | optional | apps/web: opt `4.3.5` → 4.3.5 | 4.3.5 | web optionalDependenciesでlinux用native binaryを版固定（CIのnpm ci --ignore-scripts対策とみられる。推測）。生成アプリは対象platformを決めてから同じ方式を採るか判断する |
| `@tailwindcss/oxide-linux-x64-gnu` | optional | apps/web: opt `4.3.5` → 4.3.5 | 4.3.5 | web optionalDependenciesでlinux用native binaryを版固定（CIのnpm ci --ignore-scripts対策とみられる。推測）。生成アプリは対象platformを決めてから同じ方式を採るか判断する |
| `@tailwindcss/oxide-linux-x64-musl` | optional | apps/web: opt `4.3.5` → 4.3.5 | 4.3.5 | web optionalDependenciesでlinux用native binaryを版固定（CIのnpm ci --ignore-scripts対策とみられる。推測）。生成アプリは対象platformを決めてから同じ方式を採るか判断する |
| `@tanstack/react-query-devtools` | optional | apps/web: dev `^5.108.3` → 5.108.3 | 5.108.3 | Query devtools（設計書に記載なし。開発時のみ） |
| `@vitest/ui` | optional | apps/web: dev `^5.0.5` → 5.0.5 | 5.0.5 | Vitest UI（設計書に記載なし。開発時のみ） |
| `eventsource-parser` | optional | apps/web: dep `4.1.3` → 4.1.3 | 3.1.0, 4.1.3 | SSE（§26.2 optional）。VideoQではchat streamで使用 |
| `jose` | optional | apps/api: dep `^6.2.18` → 6.2.18 | 6.2.18 | JWTの解析。importの大半はLTI・LMS連携（除外）だが、lib/auth-access.ts（optional）とtest/auth-google.test.ts（core、分割）も使う |
| `katex` | optional | apps/web: dep `^0.19.1` → 0.19.1 | 0.18.10, 0.19.1 | 数式表示（§26.2 optional） |
| `lightningcss-linux-arm64-gnu` | optional | apps/web: opt `1.33.0` → 1.33.0 | 1.33.0 | web optionalDependenciesでlinux用native binaryを版固定（CIのnpm ci --ignore-scripts対策とみられる。推測）。生成アプリは対象platformを決めてから同じ方式を採るか判断する |
| `lightningcss-linux-arm64-musl` | optional | apps/web: opt `1.33.0` → 1.33.0 | 1.33.0 | web optionalDependenciesでlinux用native binaryを版固定（CIのnpm ci --ignore-scripts対策とみられる。推測）。生成アプリは対象platformを決めてから同じ方式を採るか判断する |
| `lightningcss-linux-x64-gnu` | optional | apps/web: opt `1.33.0` → 1.33.0 | 1.33.0 | web optionalDependenciesでlinux用native binaryを版固定（CIのnpm ci --ignore-scripts対策とみられる。推測）。生成アプリは対象platformを決めてから同じ方式を採るか判断する |
| `lightningcss-linux-x64-musl` | optional | apps/web: opt `1.33.0` → 1.33.0 | 1.33.0 | web optionalDependenciesでlinux用native binaryを版固定（CIのnpm ci --ignore-scripts対策とみられる。推測）。生成アプリは対象platformを決めてから同じ方式を採るか判断する |
| `parse5` | optional | apps/web: dev `8.1.1` → 8.1.1 | 7.3.0, 8.1.1 | HTML解析。importはscripts/javascript-budget.mjs（optional）と、除外対象のhtml-text.mjs・public-document.mjs |
| `react-markdown` | optional | apps/web: dep `^10.1.0` → 10.1.0 | 10.1.0 | Markdown表示（§26.2 optional） |
| `recharts` | optional | apps/web: dep `^3.11.0` → 3.11.0 | 3.11.0 | chart（§26.2 optional） |
| `remark-cjk-friendly` | optional | apps/web: dep `^2.3.4` → 2.3.4 | 2.3.4 | Markdown（§26.2 optional） |
| `remark-gfm` | optional | apps/web: dep `^4.0.1` → 4.0.1 | 4.0.1 | Markdown（§26.2 optional） |
| `stripe` | optional | apps/api: dep `^23.2.0` → 23.2.0 | 23.2.0 | billing module（§26.5「必要時追加」） |
| `@better-auth/oauth-provider` | excluded | apps/api: dep `^1.7.29` → 1.7.29<br>apps/web: dep `^1.7.29` → 1.7.29 | 1.7.29 | MCP用OAuth認可サーバのplugin（MCPは除外対象） |
| `@docusaurus/core` | excluded | apps/docs: dep `3.10.2` → 3.10.2 | 3.10.2 | apps/docs（文書サイト） |
| `@docusaurus/module-type-aliases` | excluded | apps/docs: dev `3.10.2` → 3.10.2 | 3.10.2 | apps/docs |
| `@docusaurus/plugin-content-docs` | excluded | apps/docs: dev `3.10.2` → 3.10.2 | 3.10.2 | apps/docs |
| `@docusaurus/preset-classic` | excluded | apps/docs: dep `3.10.2` → 3.10.2 | 3.10.2 | apps/docs |
| `@docusaurus/theme-mermaid` | excluded | apps/docs: dep `3.10.2` → 3.10.2 | 3.10.2 | apps/docs |
| `@docusaurus/tsconfig` | excluded | apps/docs: dev `3.10.2` → 3.10.2 | 3.10.2 | apps/docs |
| `@docusaurus/types` | excluded | apps/docs: dev `3.10.2` → 3.10.2 | 3.10.2 | apps/docs |
| `@easyops-cn/docusaurus-search-local` | excluded | apps/docs: dep `0.55.3` → 0.55.3 | 0.55.3 | apps/docs |
| `@hono/mcp` | excluded | apps/api: dep `^0.3.5` → 0.3.5 | 0.3.5 | MCP server（除外対象） |
| `@langchain/core` | excluded | apps/api: dep `^1.5.1` → 1.5.1 | 1.5.1 | LangChain系（RAG固有。§26.5でcoreへ導入しない） |
| `@langchain/langgraph` | excluded | apps/api: dep `^1.7.5` → 1.7.5 | 1.7.5 | LangChain系（RAG固有） |
| `@langchain/langgraph-checkpoint` | excluded | apps/api: dep `^1.2.3` → 1.2.3 | 1.2.3 | LangChain系（RAG固有） |
| `@langchain/langgraph-checkpoint-postgres` | excluded | apps/api: dep `^1.1.3` → 1.1.4 | 1.1.4 | LangChain系かつPostgreSQL（除外対象） |
| `@langchain/openai` | excluded | apps/api: dep `^1.8.5` → 1.8.5 | 1.8.5 | LangChain系・OpenAI（除外対象） |
| `@mdx-js/react` | excluded | apps/docs: dep `^3.0.1` → 3.1.1 | 3.1.1 | apps/docs |
| `@mermaid-js/layout-elk` | excluded | apps/docs: dep `0.1.9` → 0.1.9 | 0.1.9 | apps/docs（elkjs EPL-2.0を含む） |
| `@modelcontextprotocol/sdk` | excluded | apps/api: dep `^1.32.2` → 1.32.2 | 1.32.2 | MCP（除外対象） |
| `@radix-ui/react-checkbox` | excluded | apps/web: dep `^1.4.1` → 1.4.1 | 1.4.1 | デジタル庁DS由来のcomponents/uiだけが使う（§26.2 excluded） |
| `@radix-ui/react-select` | excluded | apps/web: dep `^2.4.1` → 2.4.1 | 2.4.1 | デジタル庁DS由来のcomponents/uiだけが使う |
| `@radix-ui/react-slot` | excluded | apps/web: dep `^1.2.3` → 1.5.0 | 1.5.0 | デジタル庁DS由来のcomponents/uiだけが使う |
| `@remotion/bundler` | excluded | apps/demo-video: dep `4.0.547` → 4.0.547 | 4.0.547 | apps/demo-video（Remotion独自ライセンス） |
| `@remotion/cli` | excluded | apps/demo-video: dep `4.0.547` → 4.0.547 | 4.0.547 | apps/demo-video |
| `@remotion/renderer` | excluded | apps/demo-video: dep `4.0.547` → 4.0.547 | 4.0.547 | apps/demo-video |
| `@types/pg` | excluded | apps/api: dev `^8.23.1` → 8.23.1 | 8.23.1 | pgの型（PostgreSQL経路） |
| `@videoq-jp/langchainjs-cloudflare` | excluded | apps/api: dep `^0.1.3` → 0.1.3 | 0.1.3 | LangChain系（RAG固有） |
| `@videoq-jp/langchainjs-postgres` | excluded | apps/api: dep `^0.3.3` → 0.3.3 | 0.3.3 | LangChain系かつPostgreSQL（除外対象） |
| `acorn` | excluded | apps/web: dev `8.18.0` → 8.18.0 | 8.18.0 | importはscripts/retain-versioned-assets.mjs（VideoQ配信の旧asset保持）とそのテストのみ |
| `aws4fetch` | excluded | apps/api: dep `^1.0.20` → 1.0.20 | 1.0.20 | S3/SQS署名（動画アップロード・worker連携） |
| `class-variance-authority` | excluded | apps/web: dep `^0.7.1` → 0.7.1 | 0.7.1 | importはcomponents/ui（デジタル庁DS由来）のみ。§26.2はoptionalだが、旧UI除去後は参照0（調査01のC9） |
| `clsx` | excluded | apps/web: dep `^2.1.1` → 2.1.1 | 2.1.1 | importはlib/digital-agency/cn.ts経由のみ。§26.2はoptionalだが、旧UI除去後は参照0（調査01のC9） |
| `dotenv` | excluded | apps/api: dev `^18.0.10` → 18.0.10 | 16.3.1, 17.3.1, 18.0.10 | apps/apiのscript（PG migration・移行運用）用 |
| `esbuild` | excluded | apps/api: dev `^0.28.2` → 0.28.2 | 0.25.12, 0.28.1, 0.28.2 | apps/apiのNode build（オンプレ、scripts/build-node.mjs）用 |
| `js-tiktoken` | excluded | apps/api: dep `1.0.21` → 1.0.21 | 1.0.21 | LLMのtoken計数（RAG固有） |
| `langchain` | excluded | apps/api: dep `^1.6.8` → 1.6.8 | 1.6.8 | LangChain系（RAG固有） |
| `langsmith` | excluded | apps/api: dep `0.13.1` → 0.13.1 | 0.13.1 | LangChainの計測（RAG固有） |
| `mediabunny` | excluded | apps/web: dep `^1.66.2` → 1.66.2 | 1.66.0, 1.66.2 | 動画処理（MPL-2.0。§26.2 excluded） |
| `openai` | excluded | apps/api: dep `^7.62.0` → 7.62.0 | 7.62.0 | OpenAI SDK（除外対象） |
| `pg` | excluded | apps/api: dep `^8.23.1` → 8.23.1 | 8.23.1 | PostgreSQL client（PostgreSQL経路は抽出しない） |
| `remotion` | excluded | apps/demo-video: dep `4.0.547` → 4.0.547 | 4.0.547 | apps/demo-video |
| `tailwind-merge` | excluded | apps/web: dep `^3.7.1` → 3.7.1 | 3.7.1 | importはlib/digital-agency/cn.tsのみ。§26.2はoptionalだが、旧UI除去後は参照0（調査01のC9） |
| `tsx` | excluded | apps/api: dev `^4.23.15` → 4.23.15 | 4.23.13, 4.23.15 | apps/apiのTypeScript script（PG migration・移行運用）の実行用 |
| `undici` | excluded | package.json: dev `^8.13.1` → 8.13.1<br>apps/api: dep `8.13.1` → 8.13.1 | 7.30.1, 7.30.2, 8.13.1 | importはruntime/llm-transport.ts（Node上のLLM通信）とそのテストのみ。RAG・オンプレ固有 |
| `yaml` | excluded | apps/api: dev `^2.9.1` → 2.9.1 | 2.9.1 | apps/apiのscript（受入試験・運用）でYAMLを読むため |

## 7. 宣言版とlockfile解決版の差分

### 7.1 設計書§26.2/26.4/26.5の記載

設計書（`docs/architecture/katastudio-design-v0.10.md` §26.2/26.4/26.5）に版付きで書かれたパッケージの全件。「設計書の宣言版」と「manifestの宣言」は全件一致した。「解決版が宣言の下限と異なる」は、範囲の下限（`^`・`~` を除いた版）とlockfileの解決版が違うもの。

| 節 | パッケージ | manifest | 設計書の宣言版 | manifestの宣言 | lockfile解決版 | 差異 |
|---|---|---|---|---|---|---|
| §26.2 | `react` | apps/web | `19.3.1` | `19.3.1` | 19.3.1 | なし |
| §26.2 | `react-dom` | apps/web | `19.3.1` | `19.3.1` | 19.3.1 | なし |
| §26.2 | `react-router` | apps/web | `8.5.3` | `8.5.3` | 8.5.3 | なし |
| §26.2 | `@tanstack/react-query` | apps/web | `^5.108.3` | `^5.108.3` | 5.108.3 | なし |
| §26.2 | `@trpc/client` | apps/web | `^11.32.2` | `^11.32.2` | 11.32.2 | なし |
| §26.2 | `@trpc/server` | apps/web | `^11.32.2` | `^11.32.2` | 11.32.2 | なし |
| §26.2 | `@trpc/tanstack-react-query` | apps/web | `11.32.2` | `11.32.2` | 11.32.2 | なし |
| §26.2 | `vite` | apps/web | `^8.3.8` | `^8.3.8` | 8.3.8 | なし |
| §26.2 | `@vitejs/plugin-react-swc` | apps/web | `^4.3.3` | `^4.3.3` | 4.3.3 | なし |
| §26.2 | `tailwindcss` | apps/web | `^4.1.18` | `^4.1.18` | 4.3.5 | **解決版が宣言の下限と異なる** |
| §26.2 | `@tailwindcss/postcss` | apps/web | `^4.3.5` | `^4.3.5` | 4.3.5 | なし |
| §26.2 | `@radix-ui/react-checkbox` | apps/web | `^1.4.1` | `^1.4.1` | 1.4.1 | なし |
| §26.2 | `@radix-ui/react-select` | apps/web | `^2.4.1` | `^2.4.1` | 2.4.1 | なし |
| §26.2 | `@radix-ui/react-slot` | apps/web | `^1.2.3` | `^1.2.3` | 1.5.0 | **解決版が宣言の下限と異なる** |
| §26.2 | `class-variance-authority` | apps/web | `^0.7.1` | `^0.7.1` | 0.7.1 | なし |
| §26.2 | `clsx` | apps/web | `^2.1.1` | `^2.1.1` | 2.1.1 | なし |
| §26.2 | `tailwind-merge` | apps/web | `^3.7.1` | `^3.7.1` | 3.7.1 | なし |
| §26.2 | `lucide-react` | apps/web | `^1.77.0` | `^1.77.0` | 1.77.0 | なし |
| §26.2 | `tw-animate-css` | apps/web | `^1.4.0` | `^1.4.0` | 1.4.0 | なし |
| §26.2 | `i18next` | apps/web | `^27.2.4` | `^27.2.4` | 27.2.4 | なし |
| §26.2 | `react-i18next` | apps/web | `^18.0.3` | `^18.0.3` | 18.0.3 | なし |
| §26.2 | `recharts` | apps/web | `^3.11.0` | `^3.11.0` | 3.11.0 | なし |
| §26.2 | `@dnd-kit/core` | apps/web | `^6.3.1` | `^6.3.1` | 6.3.1 | なし |
| §26.2 | `@dnd-kit/sortable` | apps/web | `^10.0.0` | `^10.0.0` | 10.0.0 | なし |
| §26.2 | `@dnd-kit/utilities` | apps/web | `^3.2.2` | `^3.2.2` | 3.2.2 | なし |
| §26.2 | `react-markdown` | apps/web | `^10.1.0` | `^10.1.0` | 10.1.0 | なし |
| §26.2 | `remark-gfm` | apps/web | `^4.0.1` | `^4.0.1` | 4.0.1 | なし |
| §26.2 | `remark-cjk-friendly` | apps/web | `^2.3.4` | `^2.3.4` | 2.3.4 | なし |
| §26.2 | `katex` | apps/web | `^0.19.1` | `^0.19.1` | 0.19.1 | なし |
| §26.2 | `eventsource-parser` | apps/web | `4.1.3` | `4.1.3` | 4.1.3 | なし |
| §26.2 | `better-auth` | apps/web | `^1.7.7` | `^1.7.7` | 1.7.29 | **解決版が宣言の下限と異なる** |
| §26.2 | `@better-auth/api-key` | apps/web | `^1.7.29` | `^1.7.29` | 1.7.29 | なし |
| §26.2 | `@better-auth/oauth-provider` | apps/web | `^1.7.29` | `^1.7.29` | 1.7.29 | なし |
| §26.2 | `mediabunny` | apps/web | `^1.66.2` | `^1.66.2` | 1.66.2 | なし |
| §26.2 | `@videoq/domain` | apps/web | `0.1.0` | `0.1.0` | link:packages/domain | なし |
| §26.2 | `@videoq/trpc` | apps/web | `0.1.0` | `0.1.0` | link:packages/trpc | なし |
| §26.4 | `@typescript/native` | package.json | `npm:typescript@^7.0.2` | `npm:typescript@^7.0.2` | 7.0.2 | なし |
| §26.4 | `typescript` | package.json | `npm:@typescript/typescript6@^6.0.2` | `npm:@typescript/typescript6@^6.0.2` | 6.0.2 | なし |
| §26.4 | `eslint` | package.json | `^10.15.0` | `^10.15.0` | 10.15.0 | なし |
| §26.4 | `typescript-eslint` | package.json | `^8.73.0` | `^8.73.0` | 8.73.0 | なし |
| §26.4 | `eslint-plugin-react-hooks` | package.json | `^7.1.1` | `^7.1.1` | 7.1.1 | なし |
| §26.4 | `eslint-plugin-react-refresh` | apps/web | `^0.5.8` | `^0.5.8` | 0.5.8 | なし |
| §26.4 | `vitest` | apps/web | `^5.0.5` | `^5.0.5` | 5.0.5 | なし |
| §26.4 | `@vitest/browser` | apps/web | （記載なし） | `^5.0.5` | 5.0.5 | 設計書に版の記載なし |
| §26.4 | `@vitest/browser-playwright` | apps/web | （記載なし） | `^5.0.5` | 5.0.5 | 設計書に版の記載なし |
| §26.4 | `@vitest/coverage-v8` | apps/web | （記載なし） | `^5.0.5` | 5.0.5 | 設計書に版の記載なし |
| §26.4 | `playwright` | apps/web | `^1.65.1` | `^1.65.1` | 1.65.1 | なし |
| §26.4 | `@testing-library/react` | apps/web | `^16.3.3` | `^16.3.3` | 16.3.3 | なし |
| §26.4 | `@testing-library/jest-dom` | apps/web | `^7.0.1` | `^7.0.1` | 7.0.1 | なし |
| §26.4 | `@testing-library/user-event` | apps/web | `^14.6.12` | `^14.6.12` | 14.6.13 | **解決版が宣言の下限と異なる** |
| §26.4 | `jsdom` | package.json | `^31.0.1` | `^31.0.1` | 31.0.1 | なし |
| §26.4 | `msw` | apps/web | `^3.0.6` | `^3.0.6` | 3.0.8 | **解決版が宣言の下限と異なる** |
| §26.4 | `storybook` | apps/web | `^10.6.1` | `^10.6.1` | 10.6.9 | **解決版が宣言の下限と異なる** |
| §26.4 | `@storybook/react-vite` | apps/web | `^10.6.9` | `^10.6.9` | 10.6.9 | なし |
| §26.4 | `@storybook/addon-a11y` | apps/web | `^10.6.9` | `^10.6.9` | 10.6.9 | なし |
| §26.4 | `@storybook/addon-docs` | apps/web | `^10.6.9` | `^10.6.9` | 10.6.9 | なし |
| §26.4 | `@storybook/addon-vitest` | apps/web | `^10.6.9` | `^10.6.9` | 10.6.9 | なし |
| §26.4 | `msw-storybook-addon` | apps/web | `^3.0.3` | `^3.0.3` | 3.0.3 | なし |
| §26.5 | `hono` | apps/api | `^4.13.19` | `^4.13.19` | 4.13.21 | **解決版が宣言の下限と異なる** |
| §26.5 | `@hono/trpc-server` | apps/api | `^0.4.2` | `^0.4.2` | 0.4.2 | なし |
| §26.5 | `@trpc/server` | apps/api | `^11.32.2` | `^11.32.2` | 11.32.2 | なし |
| §26.5 | `zod` | apps/api | `^4.6.7` | `^4.6.7` | 4.6.7 | なし |
| §26.5 | `zod` | packages/trpc | `^4.6.5` | `^4.6.5` | 4.6.7 | **解決版が宣言の下限と異なる** |
| §26.5 | `drizzle-orm` | apps/api | `^0.45.4` | `^0.45.4` | 0.45.4 | なし |
| §26.5 | `drizzle-kit` | apps/api | `^0.31.11` | `^0.31.11` | 0.31.11 | なし |
| §26.5 | `better-auth` | apps/api | `^1.7.25` | `^1.7.25` | 1.7.29 | **解決版が宣言の下限と異なる** |
| §26.5 | `@better-auth/drizzle-adapter` | apps/api | `^1.7.18` | `^1.7.18` | 1.7.29 | **解決版が宣言の下限と異なる** |
| §26.5 | `wrangler` | apps/api | `^4.166.0` | `^4.166.0` | 4.166.0 | なし |
| §26.5 | `wrangler` | apps/web | `4.169.1` | `4.169.1` | 4.169.1 | なし |
| §26.5 | `stripe` | apps/api | `^23.2.0` | `^23.2.0` | 23.2.0 | なし |

### 7.2 設計書外を含む全直接依存の差分

範囲の下限とlockfileの解決版が異なる直接依存の全件（workspace内のlinkを除く）。設計書記載分の10件に、設計書に記載の無い5件（`@cloudflare/workers-types`、`@hono/node-server`、`@langchain/langgraph-checkpoint-postgres`、`@mdx-js/react`、`@types/react`）を加えた15件。

| パッケージ | 分類 | manifest | 区分 | 宣言 | lockfile解決版 |
|---|---|---|---|---|---|
| `@better-auth/drizzle-adapter` | core | apps/api | dep | `^1.7.18` | 1.7.29 |
| `@cloudflare/workers-types` | core | apps/api | dev | `^5.20261123.1` | 5.20261129.1 |
| `@hono/node-server` | optional | apps/api | dep | `^2.1.8` | 2.1.11 |
| `@langchain/langgraph-checkpoint-postgres` | excluded | apps/api | dep | `^1.1.3` | 1.1.4 |
| `@mdx-js/react` | excluded | apps/docs | dep | `^3.0.1` | 3.1.1 |
| `@radix-ui/react-slot` | excluded | apps/web | dep | `^1.2.3` | 1.5.0 |
| `@testing-library/user-event` | core | apps/web | dev | `^14.6.12` | 14.6.13 |
| `@types/react` | core | apps/web | dev | `^19.2.5` | 19.3.0 |
| `better-auth` | core | apps/api | dep | `^1.7.25` | 1.7.29 |
| `better-auth` | core | apps/web | dep | `^1.7.7` | 1.7.29 |
| `hono` | core | apps/api | dep | `^4.13.19` | 4.13.21 |
| `msw` | core | apps/web | dev | `^3.0.6` | 3.0.8 |
| `storybook` | core | apps/web | dev | `^10.6.1` | 10.6.9 |
| `tailwindcss` | core | apps/web | dev | `^4.1.18` | 4.3.5 |
| `zod` | core | packages/trpc | dep | `^4.6.5` | 4.6.7 |

### 7.3 同一パッケージの複数版（直接依存のうちlockfileに2版以上あるもの）

| パッケージ | lockfile内の版 |
|---|---|
| `undici` | 7.30.1, 7.30.2, 8.13.1 |
| `@types/node` | 17.0.45, 18.19.130, 26.5.1, 26.6.6 |
| `dotenv` | 16.3.1, 17.3.1, 18.0.10 |
| `esbuild` | 0.25.12, 0.28.1, 0.28.2 |
| `miniflare` | 5.20261101.0-beta, 5.20261119.0-beta, 5.20261127.1-beta |
| `playwright` | 1.64.0, 1.65.1 |
| `tsx` | 4.23.13, 4.23.15 |
| `vite` | 8.3.4, 8.3.8 |
| `wrangler` | 4.166.0, 4.169.1 |
| `eventsource-parser` | 3.1.0, 4.1.3 |
| `katex` | 0.18.10, 0.19.1 |
| `mediabunny` | 1.66.0, 1.66.2 |
| `react-router` | 5.3.4, 8.5.3 |
| `@testing-library/jest-dom` | 6.9.1, 7.0.1 |
| `parse5` | 7.3.0, 8.1.1 |
| `@esbuild/linux-arm64` | 0.25.12, 0.28.1, 0.28.2 |
| `@esbuild/linux-x64` | 0.25.12, 0.28.1, 0.28.2 |
| `@swc/core-linux-arm64-gnu` | 1.16.13, 1.16.22 |
| `@swc/core-linux-arm64-musl` | 1.16.13, 1.16.22 |
| `@swc/core-linux-x64-gnu` | 1.16.13, 1.16.22 |
| `@swc/core-linux-x64-musl` | 1.16.13, 1.16.22 |

設計書§26.5は wrangler の2版（4.166.0／4.169.1）だけを書いているが、vite（8.3.4／8.3.8）、miniflare（3版）、playwright（1.64.0／1.65.1）、esbuild（3版）等も共存する。

## 8. 作者以外の寄与と第三者由来コード（AT04）

### 8.1 方法

- 対象: core・optionalの行に該当する235ファイル（2026-12-10の改訂でoauth-grantの4ファイルを除いた。第2.1節）。
- 作者の識別: commitのauthor名が `yukiharada1228` または `Yuki Harada`（LICENSEのRequired Notice `Copyright (c) 2026 Yuki Harada` と同じ名前）。
- (a) 履歴: `git log --follow --format=<SHA, author名, Co-authored-byの名前>` で、作者以外がauthorのcommitを列挙した。
- (b) 残存行: `git blame -M -C --line-porcelain` で、固定commit時点の各行のauthor名を数えた（移動・コピーされた行は元のcommitに帰属させる）。
- GitHubのアカウント種別は `gh api repos/videoq-jp/videoq/commits/<sha>` の `author.login`・`author.type` で確認した（2026-12-09）。

### 8.2 結果

- **作者以外の人（人間）のアカウントによる寄与: 0件**。リポジトリ全体には `tktkymym`（GitHub User）による1 commit（`a2dbc77760ed`、動画の文字起こし編集）と、GitHubアカウントに紐付かない名前 `原田優輝` による1 commit（`9b4e39081ffd`、Python依存管理）があるが、どちらもcore・optionalのファイルに触れていない（(a)(b)とも0）。`原田優輝` が作者本人かは確認していない（名前からの推測にとどまる）。
- **AIエージェント用とみられるアカウント `Codex`**（GitHub上は `codex`、type User。AIエージェント用という判断はアカウント名からの推測）: 21 commitがcore・optionalの21ファイルに触れ、固定commit時点で18ファイルに行が残る（下表）。
- **bot**: `dependabot[bot]`（78 commit）と `videoq-dependency-bot[bot]`（6 commit）。残存行は9ファイル（`package.json` 3個、`ci.yml`、`.node-version`、`.nvmrc`、`apps/web/vite.config.ts`、`apps/web/.storybook/vite.config.ts`）。大半は依存の版番号・Node.jsの版・GitHub ActionsのSHA固定の更新だが、**版の更新以外の行もある**: `ci.yml` の frontend-coverage job（`b3e940fe9`「chore(ci): upgrade actions and fix Dependabot checks (#940)」、squash mergeでauthorが `dependabot[bot]` になっている）、`apps/web/vite.config.ts` と `.storybook/vite.config.ts` の型キャスト各3行（`2a75f3a9ee93`「fix: compatibility after dependency update (#1220)」、author `videoq-dependency-bot[bot]`）。作者の修正がsquash mergeや自動化の名義でbotに帰属した可能性がある（推測。リポジトリに `.github/workflows/claude-dependency-worker.yml` がある）。`coderabbitai[bot]`（5 commit）と `yuki-dependency-patches-20261022[bot]`（3 commit）はcore・optionalのファイルに行を残していない。
- **Co-authored-by**: 作者がauthorのcommitのうち、AIツール（Claude各版、Cursor、Codex）を共著者に記すものがある。core・optionalの235ファイル・15,530行（E09-02の修正後。修正前は15,511行）のうち、これらのcommitに帰属する行は2,768行（79ファイル。入れ替えた2ファイルはどちらも0行）。`yukiharada1228 (Hermes)` は作者のアカウント名を含む共著表記（作者本人の別ツールと推測）。
- 作者以外の行が残っていないファイル: 210／235。

| ファイル | 総行数 | 作者以外の行（名前: 行数、commit） |
|---|---:|---|
| `.github/workflows/ci.yml` | 1184 | Codex（AIエージェント用とみられるアカウント）: 20行、`1fc84ae4da33`, `2e9229ee7a23`, `5e7d43546b28`, `66418330bd1c`, `aa06af635a62`, `adce198410e1`, `d9ae88995fdb`, `e93eb21721aa`, `fafd24caa361`<br>dependabot[bot]（bot）: 82行、`306c163947ca`, `3f3bd994fb6a`, `b3e940fe9680`, `ec98aab949cd`, `f487900444c8` |
| `.node-version` | 1 | videoq-dependency-bot[bot]（bot）: 1行、`7a4ff61294b5` |
| `.nvmrc` | 1 | videoq-dependency-bot[bot]（bot）: 1行、`7a4ff61294b5` |
| `apps/api/.dev.vars.example` | 88 | Codex（AIエージェント用とみられるアカウント）: 8行、`0160a4d46d3b`, `79c01d7ce1af` |
| `apps/api/package.json` | 109 | dependabot[bot]（bot）: 28行、`143f34a3eadc`, `145af1aaddc7`, `46de03cc3c74`, `73bb3b7fb19e`, `8fb33dbabdbf`, `9f57006677ca`, `9f724515cc8f`, `b2346fba458b`, `c2028a81822d`, `c6d13cde426f`, `ccbf137b750d`, `cdcac2e66a47`, `fc855cb68768` |
| `apps/api/src/app.ts` | 159 | Codex（AIエージェント用とみられるアカウント）: 4行、`5e7d43546b28` |
| `apps/api/src/lib/secret-encryption.ts` | 84 | Codex（AIエージェント用とみられるアカウント）: 37行、`79c01d7ce1af` |
| `apps/api/src/middleware/security-headers.ts` | 23 | Codex（AIエージェント用とみられるアカウント）: 9行、`5e7d43546b28` |
| `apps/api/src/trpc/context.ts` | 56 | Codex（AIエージェント用とみられるアカウント）: 2行、`6f90e70f90af` |
| `apps/api/src/types/bindings.ts` | 108 | Codex（AIエージェント用とみられるアカウント）: 6行、`0160a4d46d3b`, `5e7d43546b28`, `79c01d7ce1af` |
| `apps/api/test/secret-encryption.test.ts` | 75 | Codex（AIエージェント用とみられるアカウント）: 31行、`79c01d7ce1af` |
| `apps/api/vitest.workers.config.ts` | 58 | Codex（AIエージェント用とみられるアカウント）: 35行、`78c8dc3a8d8a` |
| `apps/api/wrangler.jsonc` | 236 | Codex（AIエージェント用とみられるアカウント）: 1行、`efef9b86014c` |
| `apps/web/.storybook/preview.tsx` | 75 | Codex（AIエージェント用とみられるアカウント）: 1行、`0d29d8604ce7` |
| `apps/web/.storybook/vite.config.ts` | 17 | videoq-dependency-bot[bot]（bot）: 3行、`2a75f3a9ee93` |
| `apps/web/package.json` | 130 | Codex（AIエージェント用とみられるアカウント）: 2行、`fafd24caa361`<br>dependabot[bot]（bot）: 62行、`0a3bb06d75ad`, `0c860ab97407`, `143f34a3eadc`, `145af1aaddc7`, `33a0b3acb705`, `46de03cc3c74`, `567710f945eb`, `73bb3b7fb19e`, `75f2447d834a`, `80ae2484dad2`, `8fb33dbabdbf`, `9f57006677ca`, `9f724515cc8f`, `b159db77c310`, `b2346fba458b`, `c2028a81822d`, `c6d13cde426f`, `cdcac2e66a47`, `d7fb952bcad6`, `dfc55457680b`, `f8f21a2c549a`, `fc855cb68768` |
| `apps/web/scripts/csp-audit.mjs` | 84 | Codex（AIエージェント用とみられるアカウント）: 84行、`e93eb21721aa`, `fafd24caa361` |
| `apps/web/scripts/test-csp-audit.mjs` | 41 | Codex（AIエージェント用とみられるアカウント）: 41行、`fafd24caa361` |
| `apps/web/src/App.tsx` | 145 | Codex（AIエージェント用とみられるアカウント）: 10行、`0d29d8604ce7`, `257545ce7347`, `8b7104a2e7bb`, `e93eb21721aa` |
| `apps/web/vite.config.ts` | 95 | videoq-dependency-bot[bot]（bot）: 3行、`2a75f3a9ee93` |
| `apps/web/vitest.storybook.config.ts` | 36 | Codex（AIエージェント用とみられるアカウント）: 1行、`aa06af635a62` |
| `package.json` | 86 | dependabot[bot]（bot）: 7行、`46de03cc3c74`, `73bb3b7fb19e`, `80ae2484dad2`, `ab98d79f9f18`, `d47f723b059d`<br>videoq-dependency-bot[bot]（bot）: 1行、`e29f9dbc633b` |
| `packages/trpc/package.json` | 101 | dependabot[bot]（bot）: 1行、`c2028a81822d` |
| `packages/trpc/src/index.ts` | 33 | Codex（AIエージェント用とみられるアカウント）: 2行、`6f90e70f90af` |
| `packages/trpc/src/router.ts` | 28 | Codex（AIエージェント用とみられるアカウント）: 2行、`6f90e70f90af` |

| 名前 | 種別 | commit数 | commit（短縮SHA）→ 対象ファイル |
|---|---|---:|---|
| Codex | ai_agent_account | 21 | `0160a4d46d3b` → `apps/api/.dev.vars.example`, `apps/api/package.json`, `apps/api/src/types/bindings.ts`, `apps/api/wrangler.jsonc`<br>`0d29d8604ce7` → `apps/web/.storybook/preview.tsx`, `apps/web/src/App.tsx`<br>`1fc84ae4da33` → `.github/workflows/ci.yml`<br>`257545ce7347` → `apps/web/src/App.tsx`<br>`2c54dbaf6112` → `apps/web/worker/index.ts`<br>`2e9229ee7a23` → `.github/workflows/ci.yml`<br>`5e7d43546b28` → `.github/workflows/ci.yml`, `apps/api/.dev.vars.example`, `apps/api/src/app.ts`, `apps/api/src/lib/rate-limit.ts`, `apps/api/src/middleware/security-headers.ts`, `apps/api/src/types/bindings.ts`<br>`66418330bd1c` → `.github/workflows/ci.yml`<br>`6f90e70f90af` → `apps/api/src/lib/rate-limit.ts`, `apps/api/src/trpc/context.ts`, `packages/trpc/src/index.ts`, `packages/trpc/src/router.ts`<br>`78c8dc3a8d8a` → `apps/api/vitest.workers.config.ts`<br>`79c01d7ce1af` → `apps/api/.dev.vars.example`, `apps/api/src/lib/secret-encryption.ts`, `apps/api/src/types/bindings.ts`, `apps/api/test/secret-encryption.test.ts`<br>`8b7104a2e7bb` → `apps/web/src/App.tsx`<br>`a572d8f5a63e` → `apps/web/package.json`<br>`aa06af635a62` → `.github/workflows/ci.yml`, `apps/web/vitest.storybook.config.ts`<br>`adce198410e1` → `.github/workflows/ci.yml`<br>`ae98d45b23df` → `.github/workflows/ci.yml`<br>`d9ae88995fdb` → `.github/workflows/ci.yml`<br>`e93eb21721aa` → `.github/workflows/ci.yml`, `apps/web/src/App.tsx`<br>`efef9b86014c` → `apps/api/wrangler.jsonc`<br>`fafd24caa361` → `.github/workflows/ci.yml`, `apps/web/package.json`, `apps/web/scripts/csp-audit.mjs`, `apps/web/scripts/test-csp-audit.mjs`<br>`fe3919374e18` → `apps/web/worker/index.ts` |
| dependabot[bot] | bot | 78 | （78件。全SHAはJSON）対象ファイル: `.github/workflows/ci.yml`, `apps/api/package.json`, `apps/web/package.json`, `package.json`, `packages/trpc/package.json` |
| videoq-dependency-bot[bot] | bot | 6 | （6件。全SHAはJSON）対象ファイル: `.node-version`, `.nvmrc`, `apps/web/.storybook/vite.config.ts`, `apps/web/vite.config.ts`, `package.json` |

| Co-authored-by の名前 | commit数 | 対象ファイル数 |
|---|---:|---:|
| Claude Opus 4.5 | 1 | 2 |
| Claude Opus 4.6 | 4 | 5 |
| Claude Opus 4.8 | 1 | 1 |
| Claude Opus 5 | 3 | 24 |
| Claude Opus 5.5 | 7 | 17 |
| Claude Sonnet 4.5 | 1 | 1 |
| Claude Sonnet 4.6 | 28 | 14 |
| Claude Sonnet 5 | 1 | 1 |
| Codex | 2 | 1 |
| Cursor | 42 | 57 |
| dependabot[bot] | 21 | 4 |
| yukiharada1228 (Hermes) | 1 | 1 |

### 8.3 E09-02への引き継ぎ（判断は所有者）

- 上表の `Codex` の行を含む18ファイルは、AIエージェント用アカウントによる寄与の扱い（作者の許諾で足りるか）が決まるまで、**該当行を複製しない**（該当行を新規に書き直すか、ファイルごと新規実装する）。この扱いは法的判断を含むため、LICENSING.md の「botやAIエージェント用アカウントによるコミットの扱いは未決」のまま所有者へ残す。
- botの行も、扱いが決まるまで作者以外の寄与として扱い、複製しない。manifest（`package.json` 3個）と `.node-version`・`.nvmrc` は抽出時に依存と版を選び直して書き直すため影響は小さい。`apps/web/vite.config.ts`・`.storybook/vite.config.ts` の型キャスト（各3行）と `ci.yml` のbot由来の行は、新規に書く。
- Co-authored-byにAIツールが記された作者のcommitの扱いも、上と同じく所有者の判断事項とする（本書では事実の記録のみ）。
- 作者以外の行が残っていないファイルでも、`git blame` は他リポジトリからの貼り付けを検出できない（第10節）。

### 8.4 第三者由来コードの表示

core・optionalの235ファイルを、次の正規表現（大文字小文字を区別しない）で検索し、**該当0件**だった。

```text
copyright|@license|spdx-license|licensed under|license:|\(c\) ?\d{4}|all rights reserved|adapted from|ported from|based on .*https?://|taken from|stackoverflow\.com|gist\.github
```

VideoQ内でライセンス表示のあるファイル（`apps/api/src/features/lti/course-history-client.ts` のGPL表示、`apps/web/public/licenses/mediabunny.txt`、`apps/api/worker-configuration.d.ts`、`apps/web/NOTICE` 等。`docs/legal/third-party-licenses.md` §2.1）は、すべてexcludedに入っている。

## 9. 未確定の項目（抽出対象に含めない）

| パス | ファイル数 | 未確定の理由 | 決める場所 |
|---|---:|---|---|
| `packages/domain/src/deployment.ts` | 1 | cloud/onpremのedition判定。KataStudioの生成アプリにeditionの概念が要るか未決定（E09-02で判断） | E09-02（editionの要否） |
| `packages/trpc/src/inputs/index.ts` | 1 | 入力schemaの集約export。業務schemaと汎用schemaの境界をE09-02で決める | E09-02 |
| `apps/api/scripts/check-migrations.mjs` | 1 | migration検査。PostgreSQL・D1のどちら（または両方）を対象とするかを読み切っていない | E09-03（D1 migrationの検査方法） |
| `apps/api/src/domain/operations/` | 10 | job・retention・throttle・maintenanceの運用規則。動画処理jobと汎用job基盤が混在し、汎用部分の切り出し可否を判断していない | E09-03／E09-02（job基盤を抽出するか） |
| `apps/api/src/integrations/operational-policy/` | 2 | 運用ポリシーの観測・通知。domain/operationsと同じく汎用部分の切り出し可否が未判断 | E09-03／E09-02（同上） |
| `apps/api/src/lib/deployment.ts` | 1 | edition判定（packages/domain/src/deployment.tsと同じく未決定） | E09-02（editionの要否） |
| `apps/api/test/helpers/auth.ts` | 1 | 認証テスト補助。VideoQ業務fixtureへの依存の有無を読み切っていない | E09-02（テスト補助の切り出し） |
| `apps/api/test/helpers/trpc.ts` | 1 | tRPCテスト補助。同上 | E09-02（同上） |
| `apps/api/test/helpers/persistence-error.ts` | 1 | 永続化エラーのテスト補助。同上 | E09-02（同上） |
| `apps/api/test/setup.ts` | 1 | テストsetup。PostgreSQL統合テスト向けの処理を含むか読み切っていない | E09-02（同上） |
| `apps/api/test/workers/durable-objects.test.ts` | 1 | Durable Objectのテスト。rate-limiter以外（chat-execution、task-scheduler）との分離可否を読み切っていない | E09-02（rate limit module採用時） |
| `apps/web/deployment-aliases.ts` | 1 | cloud/onpremのbuild alias。editionの扱い（deployment.ts）と同じく未決定 | E09-02（editionの要否） |
| `apps/web/src/lib/authConfig.ts` | 1 | 認証方式の表示設定。deployment（edition）判定に依存するため未決定 | E38-02（認証UIの抽出時。editionの要否はE09-02） |
| `apps/web/src/lib/__tests__/` | 37 | web libのテスト群。core対象（trpc・queryClient・cacheInvalidation等）と業務テストが混在し、ファイル単位の振り分けをしていない | E38-02（webの統合方式の抽出時にファイル単位で振り分け） |
| `apps/web/src/hooks/__tests__/` | 22 | hooksのテスト群。useAuth等の汎用hookと業務hookのテストが混在し、ファイル単位の振り分けをしていない | E38-02（同上） |

## 10. 設計書・既存計画との差異（E38-01へ引き継ぐ）

設計書は計画の方針どおり変更しない（`docs/planning/design-refinements.md` の冒頭）。本書もADRを変更していない（本Issueが決めるADRは無い）。依存の採否と固定版の契約はE38-01（ADR-031）で決める。次の差異を記録する。

1. 設計書§5・§26.5「Neon PostgreSQL、D1は別途移植」は古い。固定commitはD1実装を持ち本番設定もD1で、作業は「D1経路の抽出」になる（調査 `docs/planning/research/01-videoq.md` C1、`design-refinements.md` #8、ADR-005）。本書の分類はこれに従った。
2. 設計書§26.2は `class-variance-authority`・`clsx`・`tailwind-merge` をoptionalとするが、本書はexcludedとした。importが旧UI（デジタル庁DS由来）に限られ、除去後は参照0になるため（同 C9）。
3. 設計書§26.2は `@better-auth/oauth-provider` を「auth moduleの必要範囲」とするが、VideoQでの用途はMCP用のOAuth認可サーバで、本Issueのscope（MCPは除外）に従いexcludedとした。そのテーブルを操作するoauth-grantのRepository・契約・テストも同じ理由でexcludedとした（第2.1節）。`@better-auth/api-key` はoptional。
4. 調査01の1.10はMCP（`@hono/mcp`、`@modelcontextprotocol/sdk`）をoptionalとしていたが、本Issueのscopeに従いexcludedとした。
5. 設計書に記載の無い依存（`@tanstack/react-query-devtools`、`@vitest/ui`、`jose`、`@hono/node-server`、`@cloudflare/vitest-plugin`、`miniflare`、web optionalDependenciesのnative binary 18件等）も本書で分類した。採否の確定はE38-01。

## 11. 残余リスク

- 「全体」の行の検査（第2節7.）はファイル単位のimportだけを見る。barrel（例: `db/schema/sqlite/index.ts`）経由で除外対象のシンボルを使う場合はimport先がcore・optionalになるため検出できない。改訂時は「全体」のファイルを除外機能の語（mcp、lti、classroom、postgres、lms、video、course、chat等）で検索して補い、`idempotency-retention-repository.ts`（`mcpIdempotencyRecords`）、`log-path.ts`（講座招待）、`VITE_USE_S3_STORAGE` の3箇所等を分割にした。コメントだけの言及（`middleware/error-handler.ts`・`lib/api-key-policy.ts` のMCP、`lib/auth-error-log.ts`・`db/sql-like.ts` のPostgreSQL）、テストの値（`secret-encryption.test.ts` の `"lti-keys"` というラベル）、VideoQの名称は「全体」のまま残しており、E09-02の改名・コメント整理で扱う。
- 2026-12-10の改訂では、git操作の制約から `--tree`（git履歴を使わない照合）だけを実行した。第8節の作者以外の寄与は、抽出対象から外れた4ファイルが一覧に含まれないことと、GitHub GraphQLのblame（`-M -C` 相当のコピー検出なし）でCo-authored-byの行が0であることから導いた値で、`git log --follow`・`git blame -M -C` による全件の再計算ではない。cloneのある環境で `--tree` なしの照合を再実行すること。
- 分類は、ファイル名・import・行数・一部の本文を読んだ判断である。「分割して抽出」の行は、除く部分を理由欄に書いたが、E09-02で実際に切り出すまで独立にbuildできるかは未検証（E09-03のSpikeで確かめる）。
- `git blame -M -C` と `git log --follow` は、同じリポジトリ内の移動・コピーと名前変更しか追えない。他リポジトリやWebからの貼り付けは、表示が無ければ検出できない（第8.4節の検索は表示のあるものだけを見つける）。
- `Codex` アカウントがAIエージェント用であること、`原田優輝` が作者本人であることは推測で、確認していない。
- 本書はcommit `65e242ef` に固定している。VideoQの後続commitは反映しない。別のcommitから抽出する場合は、本書を作り直し照合スクリプトを再実行する。
- npm依存のライセンス原文は確認していない（E38-01）。

## 12. 一次資料

| 資料 | 参照 |
|---|---|
| VideoQ リポジトリ（固定commit） | https://github.com/videoq-jp/videoq/tree/65e242ef48c6c46226ec3aea920aedfa115fe52d （2026-12-09にclone。2026-12-10の改訂は https://codeload.github.com/videoq-jp/videoq/tar.gz/65e242ef48c6c46226ec3aea920aedfa115fe52d を展開して確認） |
| oauth-grant 4ファイルのblame | `gh api graphql`（`repository(owner:"videoq-jp",name:"videoq").object(oid:"65e242ef…").blame(path:…)`、2026-12-10） |
| manifest・lockfile | 固定commitの `package.json`、`apps/*/package.json`、`packages/*/package.json`、`package-lock.json`（lockfileVersion 3） |
| GitHubのcommitとアカウント種別 | `gh api repos/videoq-jp/videoq/commits/{9b4e39081ffd,a2dbc77760ed,0b668bbe0896,36cf06bf681a,546f77718dfd}`（2026-12-09） |
| 設計書 | `docs/architecture/katastudio-design-v0.10.md` §5、§26.1〜26.5 |
| 先行調査 | `docs/planning/research/01-videoq.md`（同commitの調査。本書は1.10の案をファイル単位まで詳細化し、一部を変更した: 第10節） |
| ライセンス台帳 | `docs/legal/third-party-licenses.md` §2.1、`LICENSING.md` |

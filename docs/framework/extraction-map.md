# VideoQ → starter 抽出対応表（E09-02: API基盤）

- Issue: E09-02（GitHub #95）
- 実施日: 2026-12-10
- 抽出元: `videoq-jp/videoq@65e242ef48c6c46226ec3aea920aedfa115fe52d`（https://github.com/videoq-jp/videoq/tree/65e242ef48c6c46226ec3aea920aedfa115fe52d 、2026-12-10にcloneした作業ツリーの外の読み取り専用コピー。変更・pushしていない）
- 抽出先: `packages/starter`（MIT、LICENSING.md・ADR-049）。配置は ADR-041（B: `packages/modules/<context>/…`、`packages/platform`、`packages/shared`、`apps/api/src/{router,composition}.ts`）
- 参照ADR: ADR-005（D1経路のみ、複製条件(1)・新規実装(2)・inventory修正(3)）、ADR-041、ADR-049、ADR-031（依存の許可リスト）、ADR-050（ローカル実行）
- 機械可読の由来記録: `docs/framework/starter-provenance.json`（`scripts/framework/starter_provenance.py` が生成。CIでは `tests/framework/starter-extraction.test.ts` が照合）
- 実行記録: `docs/framework/starter-extraction-transcript.log`（AT01のclean copy、秘密・個人のパスは除去済み）

凡例: 【実測】= 本Issueで実行して確認、【確認】= ソース・一次資料で確認、【推測】= 未検証の推論。

## 1. 結論

- API基盤（Hono＋tRPCのWorkers entry、Zodの入力検証、エラー契約、composition root、D1接続）を、VideoQ本体なしで install・typecheck・lint・test・build できる形で `packages/starter` に置いた（受入試験の結果は第7節）。
- VideoQから複製したのは8ファイル（無変更4・分割4、計191行）。残り（Workers entry、Honoの組立、router、composition root、bindings、HTTPのエラー契約、例示モジュール、設定、試験）は新規に書いた。ADR-005 条件(2)が新規実装を求めるファイルは1つも複製していない。
- 文字列キーのuse-case bus（VideoQの `ctx.call('<name>')`）は継承していない。procedureはuse-caseを直接呼ぶ（ADR-041、AN-08）。VideoQがbusの中で行っていた application error → tRPC error の写像は、tRPCのmiddleware（`publicProcedure`）に移した。
- `packages/starter` はルートのnpm workspaceにしない（第2節）。

## 2. starter とルートのnpm workspaceの関係（判断）

**判断: starter は独立したnpmプロジェクト（自前の `package.json`・`package-lock.json`・`.npmrc`）とし、ルートの workspaces から `!packages/starter` で外す。**

理由:

1. starter は生成アプリのテンプレートで、利用者のPCに展開されてから単独で `npm ci` される（AT01、E32の生成CLI、release-gatesの「モノレポ外のクリーンなディレクトリで配布物のみで `npm ci`」）。workspaceにすると依存はルートの lockfile に入り、starter の lockfile は作られない（npmはworkspace内のlockfileを無視する）。
2. starter の依存（wrangler・miniflare・workerd・@cloudflare/vitest-plugin 等、閉包220件）は ADR-031 の許可リストで版が決まっており、Studio本体（ルート）の依存方針・版（例: ルートは vitest 5.1.2、starter の契約は 5.0.5）と独立に保つ必要がある。
3. ライセンス境界: starter は MIT、ルートは PolyForm。lockfileを分けると、starter の依存閉包にルートのパッケージが混ざらない。

実装:

| 変更 | 内容 |
|---|---|
| ルート `package.json` | `"workspaces": ["apps/*", "packages/*", "!packages/starter"]`。npm（`@npmcli/map-workspaces`）は否定パターンを、先に一致したパターンから除く形で扱う【確認: npm 11.20.0 同梱の map-workspaces のソース】。`npm install --ignore-scripts` 後、ルートの lockfile に `packages/starter` は入らず、`packages/starter` で `npm install` すると独自の lockfile ができた【実測】 |
| `scripts/ci/workspaces.ts` | `!<dir>/<name>`（先行する `<dir>/*` を狭める否定）を受け付ける `parseWorkspacePatterns` を追加。他の形は従来どおり拒否する（`tests/ci/golden.test.ts`） |
| `scripts/ci/check-lockfile.ts` | lockfile だけの変更の検査で、否定したディレクトリの `package.json` はルート lockfile の manifest に数えない（`tests/ci/check-lockfile.test.ts`）。starter の lockfile も従来どおり registry・integrity の検査対象（追跡中の全 lockfile が対象） |
| ルート `eslint.config.js` | `packages/starter/**` を除外（starter は自分の依存と ESLint 設定を持つ） |
| `.github/workflows/ci.yml` | job `starter` を追加: `packages/starter` で `npm ci --ignore-scripts` → `typecheck` → `lint` → `test`（workerd）→ `build`（`wrangler deploy --dry-run`）。Action は既存と同じSHA固定 |
| `tests/framework/starter-extraction.test.ts` | ルートの `npm test` で、starter の依存なしに検査できること（由来、除外依存、秘密、許可リスト、ライセンス）を検査する（第7節） |

workspace から外すと、workspace を列挙する検査（`listWorkspaces()`）とルートの lockfile だけを読む検査から starter が抜ける。レビューで、starter の `package.json` に `@anthropic-ai/sdk`・`ai` を入れ、`license` を PolyForm にし、lockfile に禁止依存と `hasInstallScript` を足しても `check:forbidden-deps`・`check:license`・`check:install-scripts` が通ることが指摘された（ADR-031 規則(3) は推移的依存を ADR-048 の検査に任せ、ADR-050 はテンプレートに LLM SDK を入れない）。このため、ルートの workspaces で否定したディレクトリを「別プロジェクト」として列挙する `listSeparateProjects()`・`listLockfileProjects()`（`scripts/ci/workspaces.ts`）を足し、ADR-048 の検査を次のように starter にも広げた。

| 検査 | starter に対して見るもの |
|---|---|
| `check:forbidden-deps` | starter の `package.json`（全依存種別、`npm:` 別名）と `packages/starter/package-lock.json`（推移的依存）。ソースの走査は従来から `packages/` 全体 |
| `check:license` | starter を workspace と同じく表の区分（MIT）、`license`、`LICENSE` と、MIT から PolyForm への依存で検査する |
| `check:install-scripts` | starter の lockfile の `hasInstallScript` を共通の許可リストで照合し、`packages/starter/.npmrc` の `ignore-scripts=true` と starter の `package.json` の lifecycle／pre・post も検査する。許可リストに `esbuild`・`workerd` を `run: false` で追加した（理由は `scripts/ci/dependency-policy.json`） |
| `check:sbom` | starter の lockfile からも SBOM を生成・検証する。CI は `sbom-starter.cdx.json` を `sbom.cdx.json` と同じ成果物に保存する |
| `audit-deps`（CI の `supply-chain`） | `node scripts/ci/audit-deps.ts --prefix packages/starter` を追加（`npm audit` は lockfile だけで動き、インストール不要） |
| `check:lockfile` | 従来どおり（追跡中の全 lockfile が対象） |

【実測、2026-12-10】レビューと同じ改変（starter の `package.json` に `@anthropic-ai/sdk`・`ai`、`license` を PolyForm、lockfile に `hasInstallScript` 付きの `@anthropic-ai/sdk` の推移的依存）を作業ツリーで一時的に加えると、`check-forbidden-deps.ts`（3件）・`check-license-boundary.ts`（1件）・`check-install-scripts.ts`（1件）が exit 1 で失敗した（改変は元に戻した）。同じ形を一時ディレクトリの試験として `tests/ci/*.test.ts` に固定した。現状の starter では4検査とも通る。`npm audit`（starter）は critical 0・high 0・moderate 0・low 0・info 0。starter の lockfile で install script を持つのは `esbuild` 0.28.2・`fsevents` 2.3.3・`workerd`（1.20261119.1 と 1.20261123.1）で、`esbuild`・`workerd` の `install.js` は、lockfile の任意依存として入るプラットフォーム別パッケージ（`@esbuild/<platform>`、`@cloudflare/workerd-<platform>`）の確認・欠けていれば lockfile 外での registry からの取得・JS shim のバイナリ置換を行う。`.npmrc` の `ignore-scripts=true` で実行せずに typecheck・test（workerd）・build が通った【実測】。

残る差: `npm audit signatures` は starter に広げていない。starter で実行すると `https://registry.npmjs.org/-/npm/v1/attestations/wrangler@4.167.0` が HTTP 200・`text/plain`・本文 `OK` を返し、npm が `FETCH_ERROR`（invalid json）で止まる【実測、2026-12-10、npm 11.20.0】。registry 側の応答が直るまで、starter の registry 署名は CI で検証していない（取得元と integrity は `check:lockfile` が見る）。

## 3. 対応表（複製したファイル）

ADR-005 条件(1)（`spikes/e09-03/tools/provenance.py` と同じ条件）: inventory（`tests/fixtures/videoq-inventory.json`）で core／optional、作者以外のcommit・残存行が無い、AIツールの Co-authored-by も無い。`scripts/framework/starter_provenance.py` が固定commitのcloneに対して検査し、1つでも外れれば終了コード1で止まる。

| VideoQのパス | 抽出先 | 区分 | inventory | VideoQ側のsha256 |
|---|---|---|---|---|
| `apps/api/src/application/errors.ts` | `packages/starter/packages/shared/application-errors.ts` | 無変更 | core／whole | `c9e7c479ef9a72dad7ab9c90155b021b755e1f2ee5a60faed15fac59778e86cd` |
| `packages/domain/src/text-value.ts` | `packages/starter/packages/shared/text-value.ts` | 無変更 | core／whole | `78a42d240e9e96e12aec83a3b530d3b7937aad651c855adc6778174c6bb3a7bd` |
| `apps/api/src/db/d1/connection.ts` | `packages/starter/packages/platform/db/d1-connection.ts` | 無変更 | core／whole | `94ba39cb2703a797d6f39df71cda4397d68e27fc708e5675a73367e6fd13f60e` |
| `packages/trpc/src/transport-limits.ts` | `packages/starter/packages/platform/trpc/transport-limits.ts` | 無変更 | core／whole | `a3ff393e64cde4ef587b39b3b4c6a24263096fa2db99381ad49b68db897e9a0e` |
| `packages/trpc/src/init.ts` | `packages/starter/packages/platform/trpc/init.ts` | 分割 | core／whole | `1c40ab8329d31b5df8834967f0545d6f415513726745878525391908bfd900e3` |
| `packages/trpc/src/context.ts` | `packages/starter/packages/platform/trpc/context.ts` | 分割 | core／split | `b924a20471d6cb5ac0d6857e65c15ba619de075a5e1d06a9007ef8b623263e16` |
| `apps/api/src/trpc/handlers/shared.ts` | `packages/starter/packages/platform/trpc/error-mapping.ts` | 分割 | core／split | `e998bc17cd1aa73dd02487fe44ea5cac6bd7bbc98053091d0c4e4621385db20c` |
| `packages/trpc/src/text-value.ts` | `packages/starter/packages/platform/validation/text-value.ts` | 分割 | core／whole | `1028e7a7e089b0c52f6b554afffa15d164004898428837807f445002cd859829` |

分割で除いた・変えた部分（`starter-provenance.json` の `changes` と同じ）:

| 抽出先 | 除いた部分 | 変えた・加えた部分 |
|---|---|---|
| `platform/trpc/init.ts` | `adminProcedure`（admin module、optional。`ctx.assertAdmin` は starter の context に無い） | `publicProcedure`（と、その上の `protectedProcedure`）に application error を写す middleware を付けた（VideoQ は use-case bus の中で写していた）。`errorFormatter` は無変更 |
| `platform/trpc/context.ts` | `call: RpcCaller`（use-case bus。ADR-041）、`assertAdmin`（admin module）と `./contracts` の import | なし（`userId` だけが残る） |
| `platform/trpc/error-mapping.ts` | `HandlersFor`・`createRpcCaller`（use-case bus）、better-auth の `isAPIError` 分岐（auth module、E33-01） | `asApiError` を新規の `../http/errors` の `toHttpError` に置換（VideoQ の `shared/errors.ts` は複製不可のため）。`toTrpcFailure`（失敗した procedure の cause に `normalizeError` を適用）を追加。`normalizeError` は `expose: false` の `details` を渡さない（VideoQ は常に渡していた。HTTP 側の `error-handler.ts` と揃えた、レビュー指摘） |
| `platform/validation/text-value.ts` | なし | import を `@videoq/domain/text-value` から相対パス `../../shared/text-value` へ（scope の「`@videoq/*` の改名」。starter はモノレポ内パッケージを持たないため、名前ではなく相対パスにした） |

Drizzle 1.0.0-rc.6（ADR-016）との差: 本Issueで使う `drizzle-orm/d1` の `drizzle(database)` は無変更でtypecheck・testが通った【実測】。E09-03 で記録した `query-builders.ts` の変更（`SQLiteSyncDialect`→`SQLiteDialect`、`T["$inferInsert"]`→`InferInsertModel<T>`）・drizzle-kit 設定の `strict` 削除・migration 読込の変更は、それらのファイルを持ち込む E09-05 で適用する（本Issueでは該当ファイルを抽出していない）。

## 4. 新規に書いたファイル

| 抽出先（`packages/starter/`） | 役割 | VideoQ の対応物を複製しなかった理由 |
|---|---|---|
| `apps/api/src/index.ts` | Workers entry（`fetch` のみ） | `apps/api/src/index.ts` は Co-authored-by（Claude Opus 5、Cursor）。Queue・scheduled・DO・Workflow の export も対象外 |
| `apps/api/src/app.ts` | Hono の組立: `/health`、`/api/trpc/*`（4 MiB の body 上限、batch 上限10）、`onError`・`notFound` | `apps/api/src/app.ts` は作者以外の行あり（ADR-005 条件(2)） |
| `apps/api/src/router.ts` | 全モジュールの router の集約と `AppRouter` 型 | `packages/trpc/src/router.ts` は作者以外の行あり（条件(2)） |
| `apps/api/src/composition.ts` | composition root: D1 binding → `createD1Connection`、時計。binding 注入のみで query を実行しない | VideoQ の `trpc/context.ts`（作者以外の行あり）・`integrations/*`（業務） |
| `apps/api/src/bindings.ts` | Workers binding の型（`DB` のみ） | `types/bindings.ts` は作者以外の行あり（条件(2)）。pg・LTI・RAG の binding も対象外 |
| `packages/platform/http/errors.ts` | HTTP のエラー契約（`{ error: { code, message, details? } }`、FailureKind → status、`HttpError`、`toHttpError`） | `shared/errors.ts` は Co-authored-by（Cursor）（E09-03 の安全側の条件） |
| `packages/platform/http/error-handler.ts` | Hono の `onError`・`notFound`、内部エラーのログ（名前だけ。message・stack を出さない） | `middleware/error-handler.ts` は Co-authored-by（Claude Opus 5、Cursor） |
| `packages/platform/db/db.ts` | `Db` 型（Drizzle の D1 database） | 対応物なし |
| `packages/modules/system/{contracts.ts,application/echo.ts,adapters/router.ts,index.ts}` | 最小の型付き procedure `system.echo`（Zod 入出力、時計の Port、application error `BLANK_TEXT`）。ADR-041 のモジュール配置の例 | VideoQ の `features/health/routes.ts` は excluded（`features/`）、業務手続きは対象外 |
| `package.json`、`.npmrc`、`.gitignore`、`tsconfig{,.test,.node}.json`、`eslint.config.js`、`vitest.config.ts`、`wrangler.jsonc`、`README.md`、`LICENSE` | 最小の設定（E09-04・E38-03 が拡張する） | `apps/api/package.json`・`wrangler.jsonc`・`vitest.workers.config.ts` は作者以外の行あり、`tsconfig.json`・`vitest.config.ts` は Co-authored-by。`LICENSE` はルートの `LICENSE-MIT` の写し |
| `test/{api,error-contract,composition}.test.ts`、`test/helpers.ts`、`test/env.d.ts` | workerd 上の試験（第7節） | VideoQ の試験は業務・PostgreSQL に依存 |

複製していないことの確認（未記録の複製の検出）: `starter_provenance.py` は、新規ファイルの各行（前後の空白を除いて25文字以上）が VideoQ の固定commitのテキストファイル（.ts・.tsx・.js・.mjs・.cjs・.json・.jsonc）のどこかに同じ形で現れるかを数え、`lines_also_in_videoq` に記録する。【実測】28の新規ファイルのうち15ファイル・56行が一致した。内容は import 文（`import { trpcServer } from "@hono/trpc-server";` 等）、ライブラリAPIの定型（`maxBatchSize: TRPC_MAX_BATCH_SIZE,`、`wrangler: { configPath: "./wrangler.jsonc" },`、`} satisfies ExportedHandler<Bindings>;`）、試験の定型（`const text = await res.text();` 等）、`package.json` の依存行で、関数本体・コメントの一致は無い。最初の版では VideoQ の複製不可ファイル（`vitest.workers.config.ts` のコメント1行、`shared/errors.ts` の `ApiError`・`asApiError` の宣言行、`app.ts` の `onError` の分岐と型キャストの行）と同じ行があったため、書き直した（名前は `HttpError`・`toHttpError` に変えた）。

## 5. 抽出しなかったもの（後続Issue・除外）

| VideoQ | 扱い |
|---|---|
| `application/use-case-bus.ts`（core）、`packages/trpc/src/contracts.ts` | 継承しない（ADR-041: procedure は use-case を直接呼ぶ）。contracts.ts は inventory を修正（第6節） |
| `db/d1/query-builders.ts`、`db/materialized-cte.ts`、`db/schema/sqlite/{columns,mutation-receipts,index}.ts`、`drizzle.d1.config.ts`、`test/persistence/d1-fixture.ts` | E09-05（D1 永続化と CRUD fixture）。Drizzle 1.0 rc の変更点は E09-03 第6.1節 |
| `lib/auth.ts`、`middleware/auth.ts`、`persistence/d1/auth.ts`、`db/schema/sqlite/better-auth.ts`、better-auth 系の依存 | E33-01（auth module）。`protectedProcedure` と `TrpcContext.userId` は形だけ残し、starter の既定では常に匿名（`userId: null`） |
| `middleware/{request-id,logger,cors,security-headers}.ts` | 本Issueでは持ち込まない（どれも Co-authored-by があり、書くなら新規）。CORS・Host 許可は E09-04（脅威モデル T-28） |
| `packages/trpc/src/{resource-id,schema}.ts` | 使う手続きが無いため持ち込まない（schema.ts は大半が業務 schema） |
| `apps/api/eslint.config.mjs`、`tsconfig.application.json`、`tsconfig.eslint.json`、`vitest.config.ts` | E38-03（品質基盤）。本Issueの設定は最小のもの |
| `apps/api/src/db/errors.ts` | 抽出しない（PostgreSQL のエラーコード専用。inventory を excluded に修正） |
| `apps/web/` 一式 | E38-02・E09-04 |

## 6. inventory の修正（E09-03 の NOTE、ADR-005 条件(3)）

| パス | 修正前 | 修正後 | 根拠 |
|---|---|---|---|
| `packages/trpc/src/contracts.ts` | excluded（`packages/trpc/` の行） | core／split（自身の行） | core の `packages/trpc/src/context.ts`・`apps/api/src/trpc/handlers/shared.ts` がその型（`RpcCaller`・`ProcedureHandlers`）に依存する（E09-03 第5節） |
| `apps/api/src/db/errors.ts` | core／whole | excluded | `isUniqueViolation` は PostgreSQL のエラーコード `23505` だけを見る。利用箇所は `persistence/postgres/` の3ファイルだけ【確認】 |

【実測】修正後、固定commitの clone（履歴あり）で `python3 -I scripts/framework/check_videoq_inventory.py <clone>` → `333 inventory paths … 235 core/optional files, 78 whole-extracted source files import-checked … OK`（git log・blame を含む全項目）。2ファイルはどちらも作者以外のcommit・残存行・Co-authored-by が無い。`docs/framework/videoq-inventory.md` の要約・表・第2節を同じ内容に直した。

この修正で、許可リストの `import_files_extracted`（抽出対象ファイルのうちそのパッケージを import する数）が drizzle-orm 17→16、zod 13→14 に変わるため、`packages/starter/dependency-allowlist.json` の2か所を直した。【実測】`python3 -I scripts/framework/check_starter_allowlist.py <clone>` は、この2件の不一致が消え、残りは `peer @astryxdesign/* …: None != …` の4件だった。この4件は修正前の inventory（origin/develop）でも同じく出る（VideoQ の lockfile に Astryx が無いための既存の不一致。本Issueの範囲外。第9節）。

## 7. 受入試験と試験計画の結果

環境: macOS 26.5（arm64）、Node.js v26.13.1、npm 11.20.0。starter の版: hono 4.13.21、@trpc/server 11.32.2、@hono/trpc-server 0.4.2、zod 4.6.7、drizzle-orm 1.0.0-rc.6、wrangler 4.167.0、@cloudflare/vitest-plugin 1.9.0（miniflare 5.20261119.0-beta・workerd 1.20261119.1）、@cloudflare/workers-types 5.20261129.1、vitest 5.0.5、@typescript/native 7.0.2、typescript（TS6 alias）6.0.2、eslint 10.15.0、typescript-eslint 8.73.0。

| ID | 実行した内容 | 結果 |
|---|---|---|
| AT01 | starter を node_modules・VideoQ なしで作業ツリーの外へ複製し、空の npm cache で `npm ci --ignore-scripts` → `npm run typecheck` → `npm run lint` → `npm test` → `npm run build` | 【実測】全て終了コード0（220 packages、Tests 40 passed、bundle 1186.26 KiB）。記録は `starter-extraction-transcript.log`。CI でも job `starter` が同じ手順を Linux で実行する |
| AT02 | 抽出物（starter の全テキストファイル。許可リスト自体は除外名を列挙するため除く）と starter の lockfile の全パッケージ名で、langchain・openai・mediabunny・pg・whisper とデジタル庁DS由来のパス（`digital-agency`・`digital-go-jp`・`components/ui/`）を検索 | 【実測】0件（`tests/framework/starter-extraction.test.ts`）。負例: system モジュールに `mediabunny` を含む行を一時的に足すと失敗した |
| AT03 | workerd 上で `/health` と `system.echo` を呼ぶ | 【実測】health 200、正しい入力で 200 と検証済みの出力。空文字・201文字・NUL・型違い・項目欠落・入力なしは HTTP 400（`data.code: BAD_REQUEST`、`applicationCode: VALIDATION_ERROR`、項目ごとの `details`）。試験が workerd 内で動いていることは `navigator.userAgent === "Cloudflare-Workers"` で確認 |
| AT04 | 複製した8ファイルを inventory の寄与者確認結果（`contributors`）と照合 | 【実測】8件とも core、作者以外の commit・残存行なし、Co-authored-by なし（`starter_provenance.py` が clone で検査し、`starter-extraction.test.ts` が clone なしで inventory と再照合）。負例: 由来記録の1件の抽出元を `apps/api/src/shared/errors.ts` に書き換えると「Co-authored-by」と「条件(2)」の試験が失敗した |

試験計画:

| 分類 | 内容 | 結果 |
|---|---|---|
| Normal | API基盤の統合試験が workerd 上で成功する | 【実測】`test/api.test.ts`（実際の Worker entry を `cloudflare:workers` の `exports.default.fetch` で呼ぶ）・`test/composition.test.ts`・`test/error-contract.test.ts`、計40件成功 |
| Edge | 未定義の procedure | 【実測】`system.nope`・`nope.echo`・`system` は HTTP 404（`NOT_FOUND`、stack なし）。未定義の HTTP パスは 404 の JSON 封筒。query への POST は 405、mutation への GET は 405（副作用を GET で実行しない）。4 MiB 超の body は 413、batch 11件は 400 |
| Failure | 内部例外が定義済みのエラー契約へ変換される | 【実測】接続文字列と秘密を含む `Error`、出力検証の失敗は HTTP 500・`"An internal server error occurred."`・stack／details／applicationCode なしで、応答とログ（`console.error`）に秘密が出ない。application error は種類ごとに 400／401／403／404／409／413（unavailable は 500 と `applicationCode: SERVICE_UNAVAILABLE`）、`expose: false` は文言を置換し `details` を返さない（秘密を入れた `details` が応答に出ないことを workerd で確認。修正前のコードではこの試験が失敗した）。Hono の route の例外も同じ封筒。負例: application error の middleware を無効にすると10件が失敗した |
| Security | VideoQ の秘密・環境固有値・本番URLが無い | 【実測】`starter-extraction.test.ts`: `videoq` の文字列、メールアドレス、UUID、canary、Anthropic・Claude の資格情報の参照、`workers.dev`・`account_id`・`database_id`・`routes`、localhost 以外のURLが0件。`wrangler.jsonc` はローカル D1 だけで ID を持たない |
| Regression | 既存 CI の全ジョブが成功し、golden が変わらない | 【実測】ルートの `npm run check` が成功（PR 作成前）。golden（`tests/fixtures/golden/`）は変更していない |

composition root: `createPlatform(env).db.$client === env.DB`（D1 binding から Drizzle を作る）、注入した時計が use-case に届く、compose と1リクエストの処理の間に D1 binding のメソッド呼出しが0回（Proxy で記録）、リクエストごとにその環境の binding で組み立てる、を workerd 上で確認した【実測】。

## 8. エラー契約（starter の既定）

| 経路 | 応答 |
|---|---|
| tRPC、入力検証の失敗 | 400、`error.message` は最初の issue、`error.data.applicationCode = "VALIDATION_ERROR"`、`error.data.details = { <項目>: [message…] }` |
| tRPC、application error（`packages/shared/application-errors.ts`） | validation 400、unauthorized 401、forbidden 403、not_found 404、conflict 409、too_large 413、unavailable 500（VideoQ と同じく 503 は tRPC の `INTERNAL_SERVER_ERROR` に写す）。`applicationCode` に error の code、`expose: false` なら文言は `"Request failed"` で `details` は返さない |
| tRPC、その他の例外・出力検証の失敗 | 500、`"An internal server error occurred."`、`applicationCode`・`details`・`stack` なし。ログは procedure 名・code・例外の名前だけ |
| tRPC、未定義の procedure／メソッド違い | 404 `NOT_FOUND`／405 |
| Hono の route | `{ "error": { "code", "message", "details"? } }`。application error は上と同じ status（unavailable は 503）、5xx と `expose: false` は固定文言。未定義のパスは 404 `NOT_FOUND` |

## 9. 残余リスク・未検証事項・後続

- 【未検証】starter の依存閉包には workerd が2版ある（@cloudflare/vitest-plugin 1.9.0 が miniflare 5.20261119.0-beta を完全一致で要求、wrangler 4.167.0 は miniflare 5.20261123.0-beta）。試験は 1.20261119.1、build は wrangler の版で動く。許可リストの miniflare 5.20261123.0-beta は直接依存にしていない（使っていないため）。
- 【実測】`npm run build`（`wrangler deploy --dry-run`）は wrangler の更新確認で npm registry に問い合わせた（出力に `update available 4.172.1`）。upload・ログインは無い。`send_metrics: false` は設定済み。完全にオフラインにする設定は E09-04 で決める。
- 【実測】ws 8.21.0（miniflare 経由）に既知の脆弱性（GHSA-37g9-w4hg-h9qr、high）があったため、許可リストが VideoQ から継承する override `ws@8 = 8.23.0` を入れた（`npm audit` 0件）。他の継承 override（`miniflare > sharp`、`undici@7`、`glob`、`minimatch`、`ws@7` 等）は対象のパッケージが閉包に無いか版が既に満たすため入れていない。`zod`・`typescript`・`vitest` は直接依存と同じ版に揃える `$<name>` 形式にした（npm は直接依存への override に同じ指定か `$` 参照を要求する）。
- 新規ファイルと VideoQ の一致行（第4節）は25文字以上の行の完全一致だけを見ており、言い換えた複製は検出しない。
- `scripts/framework/check_starter_allowlist.py` の Astryx の peer 4件の不一致は本Issue以前からある（E39-01 で Astryx を許可リストに入れた時点で、VideoQ の lockfile に Astryx が無いため照合できない）。別Issueで照合方法を直す必要がある【確認: origin/develop の inventory で同じ4件】。
- starter が生成アプリとして使う ESLint の層規則（ADR-041 の `arch/*`）は E10-03、境界の型検査は E10-02。本Issueのモジュール `system` は例示で、E09-04 で最小構成に合わせて見直してよい。
- Issue の expected_files は旧構成（`packages/starter/packages/{domain,application,adapters,infrastructure}`）を書いているが、ADR-041（accepted）の配置に従った。
- VideoQ の後続commitは反映しない（固定commit `65e242ef`）。
- 由来の再生成: `python3 -I scripts/framework/starter_provenance.py <固定commitのclone>`（`--check` で照合のみ）。複製したファイルを変えた場合は `COPIED` の変更内容を直して再生成する（CI の試験が sha256 の食い違いで止まる）。

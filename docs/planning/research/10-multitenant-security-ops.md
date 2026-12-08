# 10. マルチテナント・Google認証・セキュリティ・運用 — 調査結果

- 調査日: 2026-12-09（JST）。調査専任。実装・デプロイ・課金リソース作成・アカウント操作は行っていない。
- 対象: 設計書 v0.10 の 4 / 7 / 8 / 8.1 / 9 / 12 / 12.1 / 13 / 29.3 / 29.4 / 29.5 / 29.14、要求 AUTH-01〜04, TENANT-01〜03, SB-01〜05, SEC-03/04, OPS-01〜04, PER-01, LEG-01、Issue E04, E05-G01〜G04, E08, E19-01, E22, E31, E41。
- 表記: **[確認]** = 一次資料またはソースで確認した事実。**[推論]** = 確認事実・標準仕様からの推論（未実測）。**[未検証]** = 確認できなかった事項。
- 取得した資料の保存先（再確認用）: `research/cf10/*.md`（Cloudflare docs の `index.md` 版）、`research/g10/*.txt`（Google / MDN のテキスト抽出）、`research/cfdocs/*`（他調査者と共有のキャッシュ）。

---

## 1. 確認した事実

### 1.1 バージョン・ライセンス（`npm view`、2026-12-09）

| package | latest | license | 備考 |
|---|---|---|---|
| better-auth | 1.7.30（dist-tag: beta 1.8.0-beta.13, release-1.6 1.6.35） | MIT | peer: `drizzle-orm ^0.45.2 \|\| >=1.0.0-rc.1 <2`, `drizzle-kit >=0.31.4` |
| @better-auth/drizzle-adapter | 1.7.30 | MIT | peer: `drizzle-orm ^0.45.2 \|\| >=1.0.0-rc.1 <2.0.0` |
| auth（Better Auth の現行CLI） | 1.7.30 | MIT | `packages/cli/package.json` の name が `auth`、`engines.node >=22.12.0` |
| @better-auth/cli（旧CLI） | 1.4.21（最終更新 2026-08-19） | MIT | 本体 1.7 系に追随していない |
| drizzle-orm / drizzle-kit | 0.45.4 / 0.31.11 | Apache-2.0 / MIT | |
| @trpc/server / @trpc/client | 11.36.8 | MIT | peer: typescript >=5.7.2 |
| hono | 5.0.0（npm 更新 2026-12-08、dist-tag v4 は `4.0.0-rc.4` のみ） | MIT | メジャー更新直後 |
| @hono/trpc-server | 0.4.2（最終更新 2026-01-12） | MIT | peer: `hono >=4.0.0`, `@trpc/server ^10.10.0 \|\| >11.0.0-rc` |
| @cloudflare/vitest-plugin | 1.10.4 | MIT | peer: `vitest ^4.1.0 \|\| ^5.0.0` |
| @cloudflare/vitest-pool-workers | 0.23.0（最終更新 2026-10-07） | MIT | peer: `vitest ^4.1.0` のみ |
| vitest | 5.1.2 | MIT | |
| wrangler / miniflare | 4.171.1 / 4.20260730.0 | MIT OR Apache-2.0 / MIT | |
| cf（Cloudflare CLI） | 1.0.0-rc.9 | MIT OR Apache-2.0 | docs は「新規は cf、既存は使用中のCLI」と案内 |
| @playwright/test | 1.65.2 | Apache-2.0 | |
| aws4fetch | 1.0.20 | MIT | R2 presign 用（公式docsが例示） |
| fflate / @zip.js/zip.js / client-zip | 0.8.4 / 2.25.1 / 2.6.0 | MIT / BSD-3-Clause / MIT | |
| artillery | 2.0.34 | MPL-2.0 | |
| k6（GitHub release） | v2.4.0（2026-11-12） | AGPL-3.0 | npm の `k6` は無関係な 0.0.0 |
| syft / grype / trivy / osv-scanner / cosign（GitHub release） | v1.57.2 / v0.122.1 / v0.77.0 / v2.7.1 / v3.1.6 | すべて Apache-2.0 | |

### 1.2 Better Auth（repo `better-auth@b4d177e`）

**Cloudflare Workers / D1 / Drizzle**

- [確認] 公式に Cloudflare ガイドがある。要点は (a) `node:crypto` と `AsyncLocalStorage` を使うため Node.js 互換が必要（compatibility date `2026-08-04` 以降は既定で有効、それ以前は `nodejs_compat`）、(b) 環境変数は `process.env` から読む（compat date `2025-04-01` 以降は secrets が `process.env` に載る。より古い場合は `import { env } from "cloudflare:workers"` で渡す）、(c) クライアントIPは `X-Forwarded-For` ではなく `advanced.ipAddress.ipAddressHeaders: ["cf-connecting-ip"]` を設定しないとレート制限がパス単位の共有バケットになる、(d) 非クリティカル処理は `waitUntil` を `advanced.backgroundTasks.handler` に渡す。— `better-auth@b4d177e:docs/content/docs/guides/cloudflare.mdx:9-56`
- [確認] **Workers KV は `secondaryStorage` の契約を満たせない**と公式が明記（結果整合、60秒未満のTTL不可、アトミック操作なし）。「Redis等を使え」。— `guides/cloudflare.mdx:62-64`
- [確認] 公式の例は **モジュールスコープで `betterAuth({ database: env.DB })`**（`cloudflare:workers` の `env`）。リクエストごとのインスタンス生成は現行docsでは必須とされていない。DB接続プールをモジュールスコープに持つことは不可（D1 binding は該当しない）。— `guides/cloudflare.mdx:27-36,58-60`、`concepts/database.mdx:67-76`、`e2e/smoke/test/fixtures/cloudflare/src/auth.ts`
- [確認] D1 は `database: env.DB` として直接受け付ける型がある（内蔵 Kysely D1 dialect）。— `packages/core/src/types/database.ts:15-19`、`packages/kysely-adapter/src/d1-sqlite-dialect.ts`
- [確認] リポジトリ内の Cloudflare smoke テスト（`e2e/smoke/test/cloudflare.spec.ts` と fixture）は **Kysely D1（`database: env.DB`）構成**。Drizzle adapter + D1 の組合せのE2Eはリポジトリ内に見つからなかった（Drizzle adapter 側には D1 の `meta.changes` を扱うコードとテストはある: `packages/drizzle-adapter/src/drizzle-adapter.ts:66,116-117`）。
- [確認] D1 は対話的トランザクション非対応と Better Auth docs が明記（SCIM plugin は D1 不可）。— `docs/content/docs/plugins/scim/index.mdx:66`。Drizzle adapter の `transaction` オプションは既定 `false`（`drizzle-adapter.ts:161-167`）。adapter 内の `db.transaction` 呼出しは `provider === "mysql"` の分岐のみ（同 `:1083-1113, :1162-1195`）。
- [確認] drizzle-orm の D1 セッションの `transaction()` は生の `begin` / `commit` を発行する実装。— `drizzle-orm@3bcb6a2:drizzle-orm/src/d1/session.ts:111-124`。[推論] D1 では失敗するため、管理DBの複数文原子更新は `db.batch()` を使う必要がある（実測は Spike）。
- [確認] スキーマ生成は `npx auth@latest generate`。DB接続なしで `--adapter drizzle --dialect sqlite` 指定可。`migrate` は内蔵 Kysely adapter 専用で、Drizzle では drizzle-kit で適用する。`npx auth@latest check schema` は Drizzle の場合スキーマオブジェクトのみ検査し、migration 適用済みかは確認しない。D1 は CLI から直接アクセスできない。— `concepts/cli.mdx:8-78`、`concepts/database.mdx:63-68`

**セッション・Cookie・CSRF**

- [確認] Cookie 名は `${prefix}.${name}`、既定 prefix `better-auth`。HTTPS では `__Secure-` が前置される（例 `__Secure-better-auth.session_token`）。既定属性は `Secure`, `SameSite=Lax`, `Path=/`, `HttpOnly`、`Domain` なし（= host-only。`crossSubDomainCookies` 有効時のみ `Domain` 付与）。— `packages/better-auth/src/cookies/index.ts:76-112`、`concepts/cookies.mdx:17-33`
- [確認] cookie 名の生成は `name: \`${secureCookiePrefix}${name}\``（`cookies/index.ts:104`）。カスタム名を指定しても `__Secure-` が前置されるため、**`__Host-` prefix の cookie を設定だけで発行する経路はソース上見当たらない**（読取側に `__Host-` 除去ユーティリティはある: `cookies/cookie-utils.ts:35-38`）。
- [確認] セッションは既定7日、`updateAge` 1日で延長。`session.cookieCache` 有効時は **失効したセッションが `maxAge`（既定5分）まで他端末で有効のまま**になり得ると公式が明記。即時失効が必要なら cookieCache 無効化・短縮・`disableCookieCache: true`。— `reference/security.mdx:25-31`、`concepts/session-management.mdx:214-251`
- [確認] 失効API: `revokeSession` / `revokeOtherSessions` / `revokeSessions`（クライアント）。admin plugin に Ban User（サインイン拒否＋既存セッション全失効）、Revoke All Sessions for a User、Remove User。— `concepts/session-management.mdx:138-170`、`plugins/admin.mdx:298-420`
- [確認] CSRF: 非simple request優先、`Origin` 検証（`trustedOrigins`、既定は baseURL のみ）、`SameSite=Lax`、初回ログインCSRF向けに Fetch Metadata（`Sec-Fetch-*`）検査、OAuth callback の state / nonce 検証。**`auth.handler` を通らない `auth.api` 直接呼出しではこれらの検査は走らない**ため、自前ルートで cookie 認証の状態変更をする場合は `Origin` を自分で検査せよと明記。— `reference/security.mdx:35-85`
- [確認] `trustedOrigins` はワイルドカード（`*.example.com`）を許容する。— `reference/security.mdx:229-256`
- [確認] レート制限は本番既定 10秒/100件、既定ストレージは**メモリ**（サーバレスには不適と明記）。`storage: "database"`、`"secondary-storage"`、`customStorage.consume`（check と increment を1操作で行う必要あり）。`auth.api` のサーバ側呼出しは対象外。— `concepts/rate-limit.mdx:7-13,241-308`

**Google provider・アカウント**

- [確認] 既定scopeは `email`, `profile`, `openid`。`codeVerifier` が無いと例外（PKCE必須）。`include_granted_scopes=true` を既定送信（`includeGrantedScopes: false` で無効化）。アカウント主体は `profile.sub`。IDトークン直接サインイン経路は issuer / audience / RS256 / 最大年齢1h を JWKS で検証。— `packages/core/src/social-providers/google.ts:74-79,99-136,158,174-200,226-241`
- [確認] 認可コードフローの `getUserInfo` は `decodeJwt(token.idToken)`（署名検証なしのデコード）。— `google.ts:242-249`。[推論] トークンエンドポイントからTLS直取得したIDトークンのため OIDC 上は許容される構成。
- [確認] OAuth state / PKCE は既定で verification テーブル＋署名cookie（`storeStateStrategy: "database"`）。— `reference/security.mdx:143-147`、`reference/options.mdx:515-522`
- [確認] **account 行には accessToken / refreshToken / idToken / 期限 / scope が保存される**。`encryptOAuthTokens` は既定 `false`。保存箇所では access / refresh は `setTokenUtil` を通るが **`idToken` はそのまま代入**。「保存しない」設定項目は見当たらない。公式は `databaseHooks.account.create.before` での加工を案内。— `packages/better-auth/src/oauth2/link-account.ts:168-173,185-187,379-384,461-465,593-598`、`concepts/users-accounts.mdx:425-455`、`reference/options.mdx:506-513`
- [確認] アカウント連結は**既定で有効**。`account.accountLinking.enabled: false` で全連結を無効化。`disableImplicitLinking` は暗黙連結のみ止める。— `concepts/users-accounts.mdx:458-512`、`reference/options.mdx:550-559`
- [確認] 追加の provider option: `disableIdTokenSignIn`、`disableSignUp`、`disableImplicitSignUp`、`prompt`、`hd`（Workspace ドメイン強制。`hd: "*"` で任意のWorkspace）。— `concepts/oauth.mdx:541-549,804-823`、`authentication/google.mdx:149-185`
- [確認] ユーザー削除は既定無効（`user.deleteUser.enabled`）。要件は「パスワード」「fresh session（`freshAge` 既定1日）」「メール確認（`sendDeleteAccountVerification`）」のいずれか。OAuthのみのユーザーはパスワードが無い。`beforeDelete` コールバックあり。— `concepts/users-accounts.mdx:181-300,347-374`
- [確認] テスト用に `testUtils()` plugin（`better-auth/plugins`）。HTTPルートは増やさないが `ctx.test` にセッション作成等の特権ヘルパーを足すため、本番設定に入れず test 専用 auth 設定に置くことを推奨。— `plugins/test-utils.mdx`

**セキュリティアドバイザリ（GitHub Security Advisories API、公開49件、2026-12-09取得）**

- [確認] 本構成（コア＋Google OAuth＋DBセッション）に関係するもの:
  - GHSA-965c-763c-88jm（CVE-2026-114607、critical、2026-09-30）OAuth state を Magic Link として使い他人としてサインイン — `>=1.4.0-beta.18 <1.7.7`、修正 1.7.7
  - GHSA-fvxx-76fc-893x（medium、2026-11-03）secondary storage / cookie cache で失効セッションが有効のまま — 修正 1.7.16
  - GHSA-9hm7-xhfp-cx58（medium、2026-11-03）OAuth で未検証メールを検証済み扱い — 修正 1.7.16
  - GHSA-g38m-r43w-p2q7（CVE-2026-53516、high）事前登録アカウントへの OAuth 連結 — 修正 1.6.11
  - GHSA-2vg6-77g8-24mp（low）secondary storage で削除済みユーザーがサインインのまま — 修正 1.6.11
  - GHSA-wxw3-q3m9-c3jr（medium）state を cookie 保存時に偽造 state を受理 — 修正 1.6.2
  - GHSA-p6v2-xcpg-h6xw（CVE-2026-45364、high）IPv6 ローテーションでレート制限回避 — 修正 1.4.17
  - GHSA-x732-6j76-qmhm（high）連続スラッシュで disabledPaths / rate limit 回避 — 修正 1.4.5
  - GHSA-vp58-j275-797x / GHSA-36rg-gfq2-3h56 / CVE-2025-27143（trusted origin 回避・open redirect、2025年）
- [確認] 残りの多くは未使用 plugin（sso, scim, oauth-provider, stripe, passkey, expo, electron, organization, email-otp, phone-number 等）。
- [確認] サポート方針は「最新版のみサポート、旧版は非サポート」。— `SECURITY.md`

### 1.3 tRPC v11 + Hono + Better Auth

- [確認] Hono へは `app.all("/api/auth/*", (c) => auth.handler(c.req.raw))` でマウント。セッション取得は `auth.api.getSession({ headers })` をミドルウェアで呼ぶ。CORS で credentials を使う場合は明示 origin を `trustedOrigins` と揃える。— `docs/content/docs/integrations/hono.mdx`
- [確認] `@hono/trpc-server` 0.4.2 の peer は `hono >=4.0.0`、`@trpc/server >11.0.0-rc` を含む。
- [未検証] hono 5.0.0（2026-12-08公開）と `@hono/trpc-server` 0.4.2・Better Auth 1.7.30 の実動作。

### 1.4 Google OAuth

- [確認] `sub` は「全Googleアカウントで一意、再利用されず、変更されない。アプリ内の一意キーに使え。最大255文字のcase-sensitive ASCII」。メールは時点により変わり得る。— https://developers.google.com/identity/openid-connect/openid-connect
- [確認] User type は External / Internal / Personal。Testing 状態は**テストユーザー最大100**、同意は7日で失効。**ただし name / email / profile（`userinfo.email`, `userinfo.profile`, `openid`）のみを要求する場合は例外**で、テストユーザー登録不要・警告なし・7日失効なし（Sign in with Google も同様）。— https://support.google.com/cloud/answer/15549945
- [確認] 「検証が不要な場合」のページには「開発/テスト/ステージングは検証対象外だが unverified 画面と100ユーザー上限が有効」とあり、上記例外との適用関係は文面だけでは一意に読めない。— https://support.google.com/cloud/answer/13464323
- [確認] External で**ロゴまたは表示名を同意画面に出す場合は brand verification が必要**（通常2〜3営業日）。要件: 所有確認済みドメイン上のホームページ（ログインページだけは不可）、同ドメイン上のプライバシーポリシーをホームと同意画面の両方にリンク、Search Console でのドメイン所有確認、Google ブランディングガイドライン順守、連絡先の維持。sensitive / restricted scope は別途審査。— https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification 、https://support.google.com/cloud/answer/13464321
- [確認] テスト用と本番用で GCP プロジェクトを分ける。redirect URI は HTTPS、ワイルドカード不可、fragment / userinfo / path traversal / open redirect 不可。— https://developers.google.com/identity/protocols/oauth2/policies 、https://developers.google.com/identity/protocols/oauth2/web-server （Redirect URI validation rules）
- [確認] Google API Services User Data Policy は検証の有無に関係なく全アプリに適用。プライバシーポリシーでの開示、利用目的の限定、安全な取扱い、13歳未満向けアプリは COPPA 等を自己責任で順守。— https://developers.google.com/terms/api-services-user-data-policy
- [確認] **Google Workspace for Education で「18歳未満」と指定されたユーザーは、管理者が未設定（unconfigured）の第三者アプリを利用できない**（ブロックされ、アクセス申請の導線が出る）。管理者が「Sign in with Google に必要な基本情報のみ要求するアプリを許可」を選んでいれば基本scopeのアプリは利用可。— https://support.google.com/a/answer/13288950
- [確認] Google は「ソフトウェア自動操作で制御されているブラウザ」からのサインインをブロックし得る。— https://support.google.com/accounts/answer/7675428

### 1.5 Durable Objects

- [確認] SQLite-backed DO: 1オブジェクト10GB、行/BLOB 8MB、SQL文100KB、バインド100個、CPU 30秒（5分まで設定可）、同時外向き接続6。クラス数 500（Paid）。— https://developers.cloudflare.com/durable-objects/platform/limits/
- [確認] **DO（および Container）が外部へ `fetch()` で送るHTTPリクエストボディは既定100MiBまで**。超過は413。ストリーミングやchunkedでも回避不可。大きいアップロードは multipart で各パートを上限未満に。— 同上（Outbound HTTP request body size）
- [確認] 料金（Paid）: リクエスト100万/月込み＋$0.15/100万、Duration 400,000 GB-s込み＋$12.50/100万GB-s（128MB割当で課金、hibernation可能なアイドルは非課金）。SQLite: 行読取 250億/月込み＋$0.001/100万、行書込 5,000万/月込み＋$1.00/100万、保存 5GB-month込み＋$0.20/GB-month。`setAlarm()` は1行書込。WebSocket受信は20:1で課金換算。— https://developers.cloudflare.com/durable-objects/platform/pricing/
- [確認] input gate は同期実行中とストレージ操作中の新規イベントを止める。**`fetch()` や R2 など非ストレージI/Oの `await` 中は他リクエストがインターリーブする**。output gate は保留中の書込みが完了するまで外向きメッセージを保留。`await` を挟まない複数書込みは1つの暗黙トランザクション。`blockConcurrencyWhile()` を外部I/Oをまたいで使うのはアンチパターン。— https://developers.cloudflare.com/durable-objects/best-practices/rules-of-durable-objects/ （Understand how input and output gates work / Avoid race conditions with non-storage I/O / Use blockConcurrencyWhile() sparingly）
- [確認] alarm は1オブジェクト1個、at-least-once、例外時は2秒起点の指数バックオフで最大6回再試行。ハンドラは冪等にせよ。— https://developers.cloudflare.com/durable-objects/api/alarms/
- [確認] シャットダウンフックは無い。コード更新・ランタイム更新で任意にリセットされ得るため、状態は逐次ストレージへ書く。— rules-of-durable-objects（Design for unexpected shutdowns）
- [確認] 単一DOのソフト上限は約1,000 req/s。全トラフィックを1つのグローバルDOへ通すのはアンチパターン。制御プレーンとリソース単位DOの分離、親子DO構成を推奨。— 同（Message throughput limits / Do not use a single Durable Object as a global singleton / Use parent-child relationships）
- [確認] SQLite-backed DO は PITR API を持ち、過去30日以内の時点へ復元できる。`sql.exec()` では `BEGIN` 等は実行不可で `ctx.storage.transaction()` 系を使う。— https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/
- [確認] RPC のシリアライズ上限は32MiB（それ以上は `ReadableStream`）。RPCメソッド呼出しは1セッション=1課金リクエスト。— https://developers.cloudflare.com/workers/runtime-apis/rpc/ 、DO pricing 脚注
- [確認] DO間・DOとD1間の原子的操作を提供するAPIは確認した範囲のdocsに無い（各DOが単独で直列化される設計）。

### 1.6 Workflows / Queues

- [確認] Workflows は Free / Paid で提供。Paid: ステップCPU 30秒（5分まで）、ステップのwall clock無制限、非streamステップ結果1MiB、イベントpayload 1MiB、インスタンス状態1GB、最大10,000ステップ（25,000まで設定可）、同時実行50,000/アカウント（`waiting` は数えない）、作成レート300/秒、完了状態の保持は既定7日（最大30日）、`step.sleep` 最大365日、ステップ再試行上限10,000。Workers for Platforms 非対応。— https://developers.cloudflare.com/workflows/reference/limits/
- [確認] 料金: リクエスト1,000万/月込み＋$0.30/100万、CPU 3,000万ms込み＋$0.02/100万ms、保存1GB-month込み＋$0.20、**ステップ 50万/月込み＋$0.80/10万**。ステップと保存の課金は2026-08-10開始。— https://developers.cloudflare.com/workflows/reference/pricing/
- [確認] ルール: ステップ内のAPI/binding呼出しは冪等に、ステップ外の副作用禁止、ステップ名は決定的に、インスタンスIDは一意、タイムアウトは30分以下推奨。— https://developers.cloudflare.com/workflows/build/rules-of-workflows/
- [確認] Queues: at-least-once、メッセージ128KB、再試行最大100、consumer wall clock 15分、保持は既定4日・最大14日、`delaySeconds` 最大24時間。$0.40/100万operation（100万込み、通常1メッセージ3 operation）。— https://developers.cloudflare.com/queues/platform/limits/ 、/queues/reference/delivery-guarantees/ 、/queues/platform/pricing/
- [確認] vitest 統合は KV / D1 / R2 / DO / Queues / Workflows をローカルでシミュレート可能。— https://developers.cloudflare.com/workers/testing/vitest-integration/

### 1.7 R2 / D1

- [確認] **R2 の Workers binding は presigned URL を生成できない**。S3互換の署名（R2 API token の Access Key ID / Secret）が必要で、Worker 内では `aws4fetch` か AWS SDK v3。有効期限は1秒〜7日。URLを持つ者は誰でも期限まで当該操作が可能（1オブジェクト1操作）。URL は `https://<bucket>.<ACCOUNT_ID>.r2.cloudflarestorage.com/...` 形式。別方式として temporary credentials がある。— https://developers.cloudflare.com/r2/api/s3/presigned-urls/
- [確認] R2 上限: オブジェクト5TiB、単一PUT 5GiB、multipart 最大10,000パート、同一キーへの同時書込み1/秒、キー長1,024バイト。— https://developers.cloudflare.com/r2/platform/limits/
- [確認] lifecycle rule は prefix 単位で指定、最大1,000ルール。削除は期限から通常24時間以内。未完了multipartは既定で7日後に失効。設定には `Workers R2 Storage Write` 権限のAPIトークンが必要。— https://developers.cloudflare.com/r2/buckets/object-lifecycles/
- [確認] データ所在: R2 / D1 / DO の jurisdiction は **`eu` / `fedramp` / `us` のみ**（日本は無い）。location hint（`apac` 等、DOは `apac-ne` もあり）は best effort で保証ではない。D1 の jurisdiction は作成時のみ設定可。DO ID は課金・デバッグ目的で jurisdiction 外にも記録される。— https://developers.cloudflare.com/r2/reference/data-location/ 、/d1/configuration/data-location/ 、/durable-objects/reference/data-location/
- [確認] D1: DBあたり10GB（Paid）、行/BLOB 2MB、1 invocation 1,000クエリ（`db.batch()` は1クエリ扱い）、クエリ最長30秒、**Time Travel は Paid で過去30日の任意の分へ復元可能**。— https://developers.cloudflare.com/d1/platform/limits/ 、/d1/reference/time-travel/
- [確認] Workers: メモリ128MB/isolate（超過は Error 1102）、CPU 既定30秒・最大5分、subrequest 10,000/req、**リクエストボディ上限はゾーンプランで Free/Pro 100MB・Business 200MB**、レスポンスボディは上限なし、ストリーミング推奨。— https://developers.cloudflare.com/workers/platform/limits/
- [確認] Sandbox SDK docs には、コンテナにR2資格情報を渡さずに Worker 側ゲートウェイ（`DirectoryBackupGateway`、`S3Gateway`）経由でバックアップ/マウントする方式が記載。backup / snapshot は「sandbox内に書かれた資格情報を含み得るので呼出し元を先に認証せよ」と注意書きあり。— `research/cfdocs/sandbox-llms-full.txt:5988,6146,6882,7391`（詳細は Sandbox 担当の調査を参照）

### 1.8 テスト基盤

- [確認] 現行の推奨は **`@cloudflare/vitest-plugin`**（Vite plugin `cloudflareTest()`）。`@cloudflare/vitest-pool-workers` 利用者向けに移行ガイドがある。— https://developers.cloudflare.com/workers/testing/vitest-integration/
- [確認] ストレージ分離は**テストファイル単位**。同一ファイル内のテスト間では自動リセットされない（旧 `isolatedStorage` は Vitest 4 統合以降は無視）。`reset()`（`cloudflare:test`）、テストごとの一意ID、ファイル分割で対処。— /workers/testing/vitest-integration/isolation-and-concurrency/
- [確認] 既知の問題: V8 coverage 不可（Istanbul）、fake timers は KV/R2/cache と SQLite の `CURRENT_TIMESTAMP` に効かず alarm も発火しない（`runDurableObjectAlarm()` を使う）。ヘルパー: `runInDurableObject`, `runDurableObjectAlarm`, `evictDurableObject`, D1 migration 適用、Workflows introspection。`remoteBindings: false` でオフライン実行。— /workers/testing/vitest-integration/known-issues/ 、/test-apis/
- [未検証] vitest 統合内での Containers / Sandbox のローカル実行可否（確認したページに記載なし）。

### 1.9 ブラウザ境界

- [確認] `__Host-` cookie は Secure 必須、`Domain` 属性不可、`Path=/` 必須。`__Host-Http-` はさらに HttpOnly 必須。— https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie
- [確認] Firefox（Total Cookie Protection）と Safari（ITP）は第三者cookieを既定で分離/制限。Chrome は既定ではブロックしない（Incognito等を除く）。CHIPS（`Partitioned` 属性）は MDN 上 Baseline 2025。クロスサイト文脈で使う cookie は `SameSite=None` が必要。— https://developer.mozilla.org/en-US/docs/Web/Privacy/Guides/Third-party_cookies 、/Privacy_sandbox/Partitioned_cookies
- [確認] ブラウザの `WebSocket` コンストラクタは URL と protocols のみを受け取る（任意ヘッダ不可）。— https://developer.mozilla.org/en-US/docs/Web/API/WebSocket/WebSocket
- [確認] **Workers Logs の invocation log は `request.url`（クエリ文字列含む）と `request.headers` を記録**する。redaction はヒューリスティック: ヘッダ名が `cookie` / `set-cookie` または `auth` / `jwt` / `key` / `secret` / `token` を含む場合、クエリ名が `auth` / `jwt` / `key` / `pass` / `pwd` / `secret` / `token` を含む場合など。「一致しないクエリ値は残り得る。URLに秘密を置くな」と明記。`invocation_logs = false` で無効化可能。— https://developers.cloudflare.com/workers/observability/logs/workers-logs/
- [確認] Universal SSL（full setup）は apex と**第1階層サブドメインのみ**をカバー。より深い階層（例 `a.b.example.com`）は Advanced Certificate Manager（有料アドオン）＋Total TLS、または custom certificate が必要。ACM の証明書は最大50ホスト名/ワイルドカード。— https://developers.cloudflare.com/ssl/edge-certificates/universal-ssl/limitations/ 、/advanced-certificate-manager/
- [確認] Workers の route は `*.example.com/*` のワイルドカードを zone 内で指定可能。Cloudflare for SaaS は100ホスト名込み、追加 $0.10/ホスト名、wildcard custom hostname は Enterprise のみ。— /workers/configuration/routing/routes/ 、/cloudflare-for-platforms/cloudflare-for-saas/plans/

### 1.10 運用・費用

- [確認] **Cloudflare に spending limit（ハード寄りの上限）が追加されている。ただし対象は Workers と Durable Objects のみ**（「他製品は coming soon」）。アカウント全体・製品単位で、個別Worker・namespace・メトリクス単位には設定不可。到達すると Workers は新規 invocation を拒否（HTTPは error 1103、Cron・Queue consumer・他Worker/DOからの呼出しも拒否）、DO は新規リクエスト・SQL・`setAlarm` を拒否し、保留alarmは最大7日保持後に削除。**「最大請求額を保証しない」**（計測・遮断に遅延、保存課金は継続、開いているWebSocketのメッセージは止まらない）。解除は上限引上げ/オフ/次の請求期間。— https://developers.cloudflare.com/billing/manage/spend-management/ 、/workers/platform/spend-management/ 、/durable-objects/platform/spend-management/
- [確認] Budget alert はアカウント全体の従量課金に対するメール通知のみで、利用を止めない（Pay-as-you-go 限定）。— https://developers.cloudflare.com/billing/manage/budget-alerts/
- [確認] Containers / Sandbox / R2 / D1 の spending limit ページは存在しない（404）。`research/cfdocs/containers-llms-full.txt` にも spend / budget の記載なし。
- [確認] Workers Logs: 保持最大7日、1ログ256KB、5B/日超で1%サンプリング。保存先は Customer Metadata Boundary 未設定ならグローバルのコアDC。料金は Cloudflare Observability pricing（2026-12-01適用）: Paid は取込50GB/請求期間・保存10GB-month込み、超過 $0.25/GB・$0.10/GB-month。対象に Workers Logs / Traces、**Containers logs**、R2 Data Access Logs を含む。— /workers/observability/logs/workers-logs/ 、https://developers.cloudflare.com/observability/pricing/
- [確認] OpenTelemetry export（logs / traces、`persist: false` で Cloudflare 側に保存せず外部送信のみ可）、Logpush、Tail Workers が外部送信手段。— https://developers.cloudflare.com/workers/observability/opentelemetry-export/
- [確認] Analytics Engine: データ保持3か月、1 invocation 250データポイント、blob合計16KB。課金表は公開済みだが「現時点では請求されない」と記載。— /analytics/analytics-engine/limits/ 、/pricing/
- [確認] Cloudflare Audit Logs v2: ユーザー操作とシステム操作を自動記録、保持18か月、UIは直近90日。spending limit の変更も記録。— /fundamentals/account/account-security/audit-logs/
- [確認] Containers の named image は `registry.cloudflare.com/<ACCOUNT_ID>/<REPO>@sha256:<DIGEST>` の digest 固定参照を使える。`durable_object` スケジューリングポリシーでは外部レジストリの直接参照不可（Cloudflare managed registry の digest 固定参照が必要）。— `research/cfdocs/containers-llms-full.txt:2829-2910,3130-3132`
- [確認] Secrets Store は open beta（Workers と AI Gateway 対応）。Worker secret は設定後ダッシュボード/Wranglerで値が見えない。— /secrets-store/ 、/workers/configuration/secrets/
- [確認] k6 の `k6/websockets` は安定モジュール（`k6/experimental/websockets` は非推奨）。— https://grafana.com/docs/k6/latest/javascript-api/k6-websockets/

---

## 2. 根拠となる公式資料（確認日はすべて 2026-12-09）

Better Auth（clone `better-auth@b4d177e` 内の docs / src）
- `docs/content/docs/guides/cloudflare.mdx`、`installation.mdx`、`integrations/hono.mdx`
- `docs/content/docs/concepts/{cli,cookies,database,oauth,rate-limit,session-management,users-accounts}.mdx`
- `docs/content/docs/reference/{security,options}.mdx`、`authentication/google.mdx`、`plugins/{admin,test-utils}.mdx`、`plugins/scim/index.mdx`
- `packages/core/src/social-providers/google.ts`、`packages/better-auth/src/cookies/index.ts`、`packages/better-auth/src/oauth2/link-account.ts`、`packages/drizzle-adapter/src/drizzle-adapter.ts`、`SECURITY.md`、`LICENSE.md`
- https://api.github.com/repos/better-auth/better-auth/security-advisories （公開アドバイザリ一覧）

Google
- https://developers.google.com/identity/openid-connect/openid-connect
- https://developers.google.com/identity/protocols/oauth2/web-server
- https://developers.google.com/identity/protocols/oauth2/policies
- https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification
- https://developers.google.com/terms/api-services-user-data-policy
- https://support.google.com/cloud/answer/15549945 （Manage App Audience）
- https://support.google.com/cloud/answer/13464321 （Verification requirements）
- https://support.google.com/cloud/answer/13464323 （When is verification not needed）
- https://support.google.com/a/answer/13288950 （18歳未満指定ユーザーの第三者アプリ）
- https://support.google.com/accounts/answer/7675428 （安全でないブラウザ/自動操作）

Cloudflare（`https://developers.cloudflare.com/` 配下）
- durable-objects: `platform/limits`, `platform/pricing`, `platform/spend-management`, `best-practices/rules-of-durable-objects`, `best-practices/websockets`, `api/alarms`, `api/sqlite-storage-api`, `reference/data-location`, `reference/in-memory-state`
- workflows: `reference/limits`, `reference/pricing`, `build/rules-of-workflows`
- queues: `platform/limits`, `platform/pricing`, `reference/delivery-guarantees`
- r2: `api/s3/presigned-urls`, `buckets/object-lifecycles`, `platform/limits`, `reference/data-location`
- d1: `platform/limits`, `configuration/data-location`, `reference/time-travel`
- workers: `platform/limits`, `platform/pricing`, `platform/spend-management`, `testing/vitest-integration`（`isolation-and-concurrency`, `known-issues`, `test-apis`）, `observability/logs/workers-logs`, `observability/opentelemetry-export`, `runtime-apis/rpc`, `configuration/routing/routes`, `configuration/secrets`
- billing: `manage/spend-management`, `manage/budget-alerts`
- その他: `observability/pricing`, `analytics/analytics-engine/{limits,pricing}`, `fundamentals/account/account-security/audit-logs`, `ssl/edge-certificates/universal-ssl/limitations`, `ssl/edge-certificates/advanced-certificate-manager`, `ssl/edge-certificates/additional-options/total-tls`, `cloudflare-for-platforms/cloudflare-for-saas/plans`, `secrets-store`

MDN / その他
- https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie
- https://developer.mozilla.org/en-US/docs/Web/Privacy/Guides/Third-party_cookies
- https://developer.mozilla.org/en-US/docs/Web/Privacy/Guides/Privacy_sandbox/Partitioned_cookies
- https://developer.mozilla.org/en-US/docs/Web/API/WebSocket/WebSocket
- https://grafana.com/docs/k6/latest/javascript-api/k6-websockets/
- GitHub Releases API: anchore/syft, anchore/grype, aquasecurity/trivy, google/osv-scanner, grafana/k6, sigstore/cosign
- npm registry（`npm view`）

---

## 3. 参照したリポジトリの commit SHA

| repo | 完全SHA | branch | commit日時 | 用途 |
|---|---|---|---|---|
| better-auth | `b4d177e06246ad8b41e18eb669ed540b7af4a8ef` | main | 2026-12-09T02:56:57+09:00 | docs・src・e2e fixture・LICENSE・SECURITY を精読 |
| drizzle-orm | `3bcb6a27ec1f4f1602aeeb0af2f5aec61010d72d` | main | 2026-11-13T16:07:33+02:00 | `drizzle-orm/src/d1/session.ts` の transaction 実装のみ |
| workers-sdk | `76cde5665573d0089801c0bc734e18d5688ff847` | main | 2026-12-08T18:00:33Z | 既存cloneは `packages/{miniflare,workers-utils,wrangler}` のみ存在し、vitest 統合のソースは含まれていなかった。本調査の根拠には使っていない（vitest 関連は公式docsと npm のみ） |

既存cloneを再利用した。clone内のコード・テスト・install は実行していない。

---

## 4. 技術的な制約

1. **DOの直列化は外部I/Oをまたがない。** Sandbox起動・R2書込み・D1更新・他DO呼出しの `await` 中に別リクエストが入る。「DOに入れたから直列」は成立せず、状態を先にストレージへ書いてから外部I/O、完了時に generation / fencing token を再照合する設計が必須（設計書7節の方針と一致）。
2. **DO間、DO–D1間、DO–R2間に原子的操作は無い。** user枠・global枠・project状態の一括確定は不可能で、予約（期限付き）→確定→解放、および期限切れ回収の補償設計になる。
3. **alarm は1DOに1個・at-least-once・再試行6回まで。** lease期限、idle判定、定期保存、枠回収を1つの alarm に多重化し、ハンドラを冪等にする必要がある。再試行を使い切った後の回復経路（次回リクエスト時の再スケジュール、または外部の定期sweeper）が別途必要。
4. **D1 は対話的トランザクション不可。** 管理DBの複数行原子更新は `batch` に限定。drizzle の `db.transaction()` は使えない前提で repository 層を書く。Better Auth の drizzle adapter も `transaction: false`（既定）のまま使う。
5. **Workers 128MB / リクエストボディ100MB（Free/Pro）/ DO・Container外向きボディ100MiB。** 500MiB のスナップショットは単一リクエストで運べない。zip生成・展開を Worker のメモリ上で行うこともできない。multipart（各パート100MiB未満）とストリーム中継が前提。
6. **R2 presigned URL は binding で発行できず、発行には長寿命の R2 S3 資格情報を Worker secret に置く必要がある。** URL は期限内は誰でも再利用可能な bearer で、一回使用にできない。
7. **Cloudflare 側の上限機能は Workers / DO だけで、Containers・R2・D1・Observability は対象外。** しかも保証ではない。費用の主因になる Sandbox（Containers）は自前の kill switch 以外に止める手段がない。
8. **Workers の spending limit を有効にすると、到達時に管理プレーン全体（認証・kill switch・export・削除job・Queue consumer・Cron）が止まる。** DO側の limit は alarm も止める。上限機能と自前の停止経路は同じアカウント内で相互に巻き込む。
9. **Better Auth は最新版のみサポート。** 2026年だけでコア関連の重大修正が複数回（1.6.2 / 1.6.11 / 1.7.7 / 1.7.16）。版固定と迅速な更新経路の両立が必要。
10. **KV は Better Auth の secondaryStorage に使えない。** セッションとレート制限は D1（またはDO）に置く前提になり、tRPC呼出しごとに D1 読取りが発生する。cookieCache で減らすと失効が最大 `maxAge` 遅れる。
11. **データ所在を日本に固定する手段はない**（jurisdiction は eu / fedramp / us のみ、hint は best effort）。
12. **削除しても Cloudflare 側の復元機能に30日残る**（D1 Time Travel、SQLite DO の PITR）。R2 lifecycle の削除も最大24時間程度の遅延。Cloudflare Audit Logs は18か月で変更不可。
13. **Workers Logs は最大7日。** 設計書の「監査30日」は Workers Logs では満たせず、D1 の `audit_events` か外部エクスポートが必要。
14. **実 Google ログインの自動E2Eは Google 側でブロックされ得る。** AUTH-01 の「実Google OAuthで」は手動または半自動の証跡になる。30人負荷試験を実Googleアカウントで自動化することも同じ制約を受ける。
15. **クロスサイトiframe内の cookie は第三者cookie扱い。** Studio と別 site に置く Preview / IDE が cookie でセッションを持つなら `SameSite=None; Secure; Partitioned` が必要で、Safari / Firefox の挙動は実機確認が必要。
16. **vitest 統合のストレージ分離はファイル単位。** テナント越境テストを同一ファイルに並べると状態が共有される。

---

## 5. 未検証事項

- Better Auth 1.7.30 の **Drizzle adapter + D1 binding** の実動作（Google サインイン、セッション更新、`rateLimit.storage: "database"` の原子性、`auth generate --adapter drizzle --dialect sqlite` の出力と drizzle-kit 0.31.11 での適用）。リポジトリ内に該当E2Eを見つけられなかった。
- hono 5.0.0 と `@hono/trpc-server` 0.4.2・tRPC 11.36.8・Better Auth 1.7.30 の組合せ。
- `databaseHooks.account.{create,update}.before` で accessToken / refreshToken / idToken を null 化したときに、再サインイン・`updateAccountOnSignIn`・スキーマ検査が壊れないか。
- Better Auth で `__Host-` prefix cookie を発行する公式手段の有無（ソース上は見当たらないが、hooks でのヘッダ書換え可否は未確認）。
- Google: Testing 状態・基本scopeのみのアプリで100人上限と unverified 画面が実際に出ないか（2つの公式ページの記述が一意に整合しない）。brand verification の実所要日数。日本の個人 Google アカウントの年齢要件（一次資料未取得）。
- Workspace for Education の対象校での実際の管理者設定（学校ごとに異なる）。
- Advanced Certificate Manager の現行価格（取得したページに金額記載なし）。
- Containers / Sandbox の spending limit の提供予定時期。Containers の同時実行上限（別調査者担当）。
- vitest 統合での Containers / Sandbox のローカル実行可否。
- Safari / Firefox / Chrome での `Partitioned` cookie ＋ code-server ＋ Vite HMR WebSocket の実挙動。
- Preview 用ドメインを Public Suffix List に載せる場合の所要期間と Cloudflare 側の扱い。
- Workers の spending limit 到達時に、進行中の DO alarm・Workflow がどう再開されるかの実挙動。
- D1 Time Travel / DO PITR の保持を短縮・無効化できるか（確認した範囲のdocsに記載なし）。
- 法務事項全般（9章の論点）。本調査は結論を出していない。

---

## 6. 設計書 v0.10 との矛盾

| # | 設計書の記述 | 確認した事実 | 影響 |
|---|---|---|---|
| C1 | §8.1「Google OAuth tokenは必要最小限とし、不要な…token保持…を避ける」、§9 accounts「provider metadata（必要最小限・秘密管理）」 | Better Auth は既定で access / refresh / id token を account 行に保存し、暗号化は既定off、idToken は暗号化経路を通らない。保存しない設定は無い | 既定構成のままでは AUTH-01 / §8.1 を満たさない。hooks での除去が必要（未検証） |
| C2 | §8.1「任意のアカウント連結は非目標」 | accountLinking は既定で有効 | `enabled: false` を明示しないと非目標の機能が有効になる |
| C3 | §8.1「R2はprivate、署名済み短命downloadは認可後のみ発行し、直接bucket credentialを渡さない」 | binding では presign 不可。発行には R2 S3 資格情報を管理プレーンに常駐させる必要があり、URL は期限内 bearer・再利用可 | §8「URL・ログ・Refererに秘密を残さない」、§29.4「一回使用」と両立しにくい。Worker 経由の認可付きストリームが整合的 |
| C4 | §29.4「Cookieはhost-only、Secure/HttpOnly、適切なSameSite」＋「Preview/IDE/Studioは…可能な限り別site」＋iframe埋め込み | 別siteのiframe内cookieは第三者cookie。`SameSite=None` と `Partitioned` が必要。Better Auth の既定 cookie は `__Secure-` prefix で `__Host-` ではない | 「適切なSameSite」が Studio と Preview/IDE で異なる値になることを明記する必要。SEC-04 の受入条件に cookie 属性の具体値が無い |
| C5 | §29.4 例示 `<project>.preview.example.net`、`<project>.ide.example.org` | Universal SSL は第1階層サブドメインまで。例示は第2階層で ACM（有料）が必要 | ドメイン設計を `<id>.<preview専用ドメイン>` にすれば追加費用なしの可能性（[推論]） |
| C6 | §29.4「別originかつ可能な限り別site」 | [推論・標準仕様] 同じ registrable domain 配下のテナント同士は互いに same-site。テナントのアプリが `Domain=` 付き cookie を親ドメインに設定でき（cookie tossing）、`SameSite` はテナント間を守らない | Studio との分離だけでなく**テナント間**の site 分離（PSL登録等）が設計書に無い |
| C7 | §12「Retention候補：イベント試用プロジェクト7日、監査30日」、§29.14「削除job、R2/DB/共有物/孤児清掃」 | D1 Time Travel 30日、DO PITR 30日、Workers Logs 最大7日、Analytics Engine 3か月、Cloudflare Audit Logs 18か月 | 「7日で消去」はバックアップ層まで含めると成立しない。「監査30日」は Workers Logs では不足。告知文言と保存場所の設計が必要 |
| C8 | §13「予算：quota到達とglobal kill switchの実地確認」、§29.14「hard stop」 | Cloudflare の spending limit は Workers / DO のみ・非保証。Containers は対象外 | 自前 kill switch 必須という設計方針は正しい。一方、プラットフォーム側 limit を入れると kill switch 自体が止まる相互作用が設計書に無い |
| C9 | §7「プロジェクト保存上限500MiB」 | Worker リクエストボディ100MB（Free/Pro）、DO / Container 外向きボディ100MiB | 単一PUTでの保存は不可。multipart 前提を §12 / §29.5 の保存手順に明記する必要 |
| C10 | AUTH-01 受入「実Google OAuthで初回登録・再ログイン・ログアウトが成功」、TENANT-03「1→3→10→30の独立アカウント」 | Google は自動操作ブラウザをブロックし得る | 自動E2Eの合否基準にできない。「実Google = 手動証跡」「負荷試験 = テスト用ID境界」を要求側で定義する必要 |
| C11 | §4「Google OAuthの具体設定と現行ライブラリ互換性はSpikeで確認する」 | 計画上、認証は E05-G01（R3）が最初で、R0 に該当 Spike が無い。E04-01（R1）、E08-01 / E19-00 / E41-01（R2）は認証なしで先行 | 所有者検証を後付けする順序になる。Drizzle adapter + D1 が未検証のまま R3 まで進む |
| C12 | §8.1「project単位DOに加えuser単位の原子的な稼働枠予約とglobal quota調停」、§29.14「原子的に予約」 | DO間に原子的操作は無い | 「原子的」は単一DO内に限られる。DOをまたぐ部分は予約＋期限＋補償と書き直す必要 |
| C13 | §9「sessions…」「長時間WSも失効…を再検証し切断」 | cookieCache を使うと失効が最大 maxAge 遅延。`auth.api` 直接呼出しは CSRF / origin 検査を通らない | tRPC ミドルウェアで Origin 検査を自前実装する必要。cookieCache は無効が安全側 |
| C14 | §8 脅威一覧 | 7.9 参照（T1〜T18 の不足） | — |
| C15 | 依存 `E22-01 ← E41-02`、`E22-01` が R3 | R1 / R2 で既に課金される Sandbox を運営者が動かす | kill switch と上限が最も遅い段階に置かれている |

設計書に KV を secondary storage に使う記述は無いが、採用する場合は 1.2 の公式記述と矛盾する。

---

## 7. 推奨する解決方法

推奨はすべて [推論] を含む。Spike（8章）で確認してから ADR 化する。

### 7.1 認証（Better Auth）

- **版**: `better-auth` と `@better-auth/drizzle-adapter` を 1.7.16 以上（現行 1.7.30）に完全一致で固定。1.8 beta は使わない。アドバイザリ監視（GHSA フィード）を CI の定期ジョブに入れ、コア・drizzle-adapter の修正版は48時間以内に検証する運用を runbook に書く。
- **構成**: モジュールスコープで `betterAuth()` を1回生成、`import { env } from "cloudflare:workers"`、`database: drizzleAdapter(drizzle(env.DB), { provider: "sqlite" })`、`transaction` は既定の false。CLIは `npx auth@<固定版> generate --adapter drizzle --dialect sqlite`、適用は drizzle-kit。
- **設定の明示値**:
  - `socialProviders.google`: 既定scopeのみ、`includeGrantedScopes: false`、`disableIdTokenSignIn: true`、`accessType` は指定しない（refresh token を受け取らない）、`prompt: "select_account"`。
  - `emailAndPassword` は有効化しない。`account.accountLinking.enabled: false`。
  - `databaseHooks.account.create.before / update.before` で accessToken / refreshToken / idToken / 期限を null 化（Spike S1 で成立確認）。成立しなければ `encryptOAuthTokens: true` ＋ idToken 除去を次善とし ADR に残余リスクを書く。
  - `session.cookieCache` は無効。`session.expiresIn` は短め（候補: 24時間、`updateAge` 1時間）を ADR で決める。
  - `trustedOrigins` は Studio の完全一致 origin のみ（ワイルドカード不可、localhost は本番設定に入れない）。`baseURL` は固定値。`trustedProxyHeaders` は使わない。
  - `advanced.ipAddress.ipAddressHeaders: ["cf-connecting-ip"]`、`rateLimit.storage: "database"`（または DO を使う `customStorage.consume`）。
  - `advanced.useSecureCookies: true`、`crossSubDomainCookies` は無効のまま。
  - `secondaryStorage` は設定しない（KV不可）。
  - `telemetry.enabled: false`（options に項目あり）を既定とし、要否は人間が決める。
- **tRPC 統合**: Hono で `/api/auth/*` を `auth.handler` に渡し、tRPC の `createContext` で `auth.api.getSession({ headers })` を1回だけ呼ぶ。全 mutation に「`Origin` が Studio origin と完全一致」「`Content-Type: application/json`」を強制するミドルウェアを置く（`auth.api` は CSRF 検査をしないため）。`@hono/trpc-server` を使わず `@trpc/server/adapters/fetch` を直接マウントする案も Spike で比較し、依存を1つ減らせるなら後者を採る。hono は 5.0.0 の検証が済むまで版を完全固定する。
- **認可の単一入口**: `ownedProject(sessionUserId, projectId)` を返す関数を1つだけ用意し、tRPC・HTTP・WS・DO RPC のすべてがそれを通る。DO には `projectId` ではなく「検証済みの (userId, projectId, generation)」を渡し、DO 側でも保存済み owner と再照合する（二重検査）。非所有は一律 404。
- **停止・削除**: `users.status` は Better Auth の `user.additionalFields` で持ち、tRPC ミドルウェアで毎回検査。停止は「status 更新 → 全セッション削除 → workspace DO へ失効通知 → 開いているWSを閉じる」を Workflow の冪等ステップにする。クライアントの `deleteUser` は公開せず、自前の削除 Workflow の最終ステップで Better Auth のユーザー行を消す。削除要求時は fresh session（直近の Google 再認証）を要求する。メール送信基盤を増やさない。
- **再登録時の非再露出**: 内部 user ID は毎回新規発番。削除済み `(provider_id, account_id)` はハッシュ化した tombstone として保持期間中だけ残し、旧 project と紐付かないことをテストする（tombstone 自体の保持可否は人間の承認事項）。

### 7.2 Google OAuth

- GCP プロジェクトを dev / staging / prod で分離。OAuth client は Web application、redirect URI は `https://<studio>/api/auth/callback/google` の完全一致のみ。
- scope は openid / email / profile のみに固定し、追加scopeを要求するコードパス（`linkSocial` の scopes）を無効化する。
- R4 前に brand verification を申請する前提で、ホームページ・プライバシーポリシー・ドメイン所有確認を E01 の成果物に入れる（リードタイムを見込む）。
- 学校アカウント（Workspace for Education）は管理者設定次第でブロックされることをオンボーディングと事務局確認項目に入れる。個人アカウントの利用を促す文言は年齢条件と衝突し得るため、文言は人間が決める。

### 7.3 DO 調停・quota

- **DO の構成**: `WorkspaceDO(projectId)`（状態機械・generation・lease・alarm）、`UserSlotDO(userId)`（稼働枠）、`GlobalQuotaDO`（全体枠・kill switch フラグ）。30同時程度なら GlobalQuotaDO 単一で足りるが、通常リクエストは通さず「起動時の予約・解放・定期照合」だけに使う（グローバルシングルトンのアンチパターンを避ける）。
- **起動手順（予約→確定→補償）**:
  1. `UserSlotDO.reserve(projectId, reservationId, ttl)` — 単一DO内で原子的。既に別 project が保持していれば 409。
  2. `GlobalQuotaDO.reserve(reservationId, ttl)` — 失敗したら 1 を解放して 429 / 503。
  3. `WorkspaceDO.start(reservationId, expectedGeneration)` — generation を進めてストレージへ書いてから Sandbox を起動。完了通知は generation と reservationId を照合。
  4. 成功したら 1・2 を `confirm`（lease 化、heartbeat で延長）。失敗したら 1・2 を `release`。
  - どの段階で落ちても、予約は TTL で自動失効する（各DOの alarm で回収）。確定済み lease は WorkspaceDO の heartbeat が止まれば失効する。
  - 予約・lease には単調増加の fencing token（generation）を持たせ、Sandbox 側操作・R2 書込みメタデータ・D1 投影のすべてに同じ値を付ける。古い token の完了通知は拒否。
- **DO と D1 の二重書込み**: DO を正とし、D1 は検索用の投影。DO の SQLite に outbox テーブルを持ち、状態遷移と同じ暗黙トランザクションで outbox 行を書く。alarm（または Queue）で D1 へ upsert（`generation` 比較付き、冪等）。D1 側だけが進む経路を作らない。定期の照合ジョブ（Cron → 各DOに問い合わせ）でずれを検出して `audit_events` に記録。
- **alarm の多重化**: WorkspaceDO の1つの alarm で「lease 期限」「idle 判定」「定期保存（RPO 5分）」「連続4時間上限」「outbox flush」を処理する。予定表をストレージに持ち、最も近い時刻で再設定。再試行6回を使い切った場合に備え、次回の任意リクエスト時と Cron sweeper の両方で alarm の有無を点検する。

### 7.4 Workflows / Queues の使い分け

- **Workflows を使う**: アカウント削除、project 削除、初期化状態機械、整合スナップショット保存。ステップ単位の永続化・再試行・`step.sleep` が合う。インスタンスIDを `delete:<userId>:<requestId>` のように冪等キーにする。ステップ結果は1MiBまでなので、実体は R2 / D1 に置き参照だけ返す。完了状態の保持（既定7日）に個人情報を入れない。
- **Queues を使う**: outbox の D1 反映、孤児オブジェクト清掃の fan-out、メトリクス集計など単発・冪等な作業。DLQ を必ず設定。
- **DO alarm を使う**: 単一 workspace に閉じた時限処理。
- Workflows の課金（ステップ $0.80/10万）は 30人規模では無視できる量と見込む（[推論]、実測は S4）。Workflows を採る場合の「Workflow と WorkspaceDO のどちらが状態の正か」は ADR で一本化する（推奨: DO が正、Workflow は手順の実行者）。

### 7.5 R2 スナップショット・export

- **保存**: アーカイブ生成は Sandbox 内（tar＋zstd 等）。R2 への書込みは Sandbox SDK のゲートウェイ方式（コンテナに資格情報を渡さない）か、Worker が発行する「対象キー1つ・1パート・短命」のアップロード経路で、各パート100MiB未満の multipart。キーは `tmp/<projectId>/<generation>/<uuid>` に書き、検証（サイズ・SHA-256・件数・manifest）後にサーバが `snap/<ownerId>/<projectId>/<revision>` を D1 に確定。`tmp/` prefix に lifecycle 1日、未完了 multipart は既定7日失効に任せず明示 abort。
- **download（export）**: presigned URL を使わず、`GET /export/:projectId/:revision` を Worker が認可してから `R2Object.body` をそのままストリームで返す（レスポンスボディは上限なし、メモリに載せない）。`Content-Disposition: attachment`、`Cache-Control: no-store`、`X-Content-Type-Options: nosniff`。これで R2 S3 資格情報を管理プレーンに置かずに済む。
- **復元**: 展開は Worker ではなく Sandbox 内の別領域で行い、展開前に manifest の件数・合計サイズ・最大ファイルサイズ・パス正規化・symlink / hardlink / デバイスファイル拒否を検査。スナップショットは未信頼の Sandbox が作ったものなので、**自分のスナップショットでも未信頼入力として扱う**（ZIP bomb・パストラバーサルは復元側の脅威）。
- **保持**: retention は lifecycle rule（prefix 単位、日単位、最大24時間の遅延）だけに頼らず、削除 Workflow が D1 の確定メタデータを正として明示 delete し、lifecycle は取りこぼし用の安全網にする。

### 7.6 ブラウザ境界

- **ドメイン**: Studio / Preview / IDE を別 registrable domain にし、テナントのホスト名は各ドメインの第1階層（`<opaque-id>.<preview-domain>`）にする。Universal SSL のワイルドカードで足りるか S6 で確認。ホスト名に project 名やユーザー名を入れない（opaque ID）。
- **テナント間の site 分離**: Preview / IDE ドメインの PSL 登録を検討（人間の承認事項）。登録しない場合の最低線として、プラットフォームがそれらのホストに置く cookie は `__Host-` prefix（`Domain` なし、`Path=/`）にして cookie tossing の影響を受けにくくし、認可は cookie 単独でなく「cookie ＋ ホスト名に束縛された署名」で検査する。
- **cookie**: Studio = Better Auth 既定（host-only、`SameSite=Lax`、`HttpOnly`、`Secure`）。Preview / IDE（iframe 内）= `__Host-…; Secure; HttpOnly; SameSite=None; Partitioned; Path=/`、寿命は数分〜workspace lease 以内。
- **接続チケット**: Studio の tRPC（`workspace.connection`）が `{kind, host, projectId, generation, sessionId, exp(≤60秒), jti}` を発行し、`jti` を WorkspaceDO に保存。交換は一回限り（DO 内で consume、原子的）。受け渡しは URL クエリではなく、(a) PTY は Studio と同一 origin の WS で「接続後の最初のメッセージ」または cookie ＋ `Origin` 検査、(b) Preview / IDE は iframe をターゲットにした `POST`（ボディにチケット）→ ホスト側が partitioned cookie を発行して 303、のいずれか。Workers Logs にクエリが残るため、URL に載せる方式は採らない。念のため当該 Worker は `invocation_logs = false` も検討。
- **WS**: upgrade 時に `Origin` 完全一致、セッション・owner・generation を検査。接続後は WorkspaceDO が保持し、セッション失効・停止・generation 更新のイベントで DO 側から close。Hibernatable WebSocket の attachment に `{sessionId, generation, exp}` を入れ、メッセージ受信時にも期限を再確認。
- **ヘッダ（Studio）**: `Content-Security-Policy`（`default-src 'self'`、`frame-src` に Preview / IDE の2ドメインのみ、`frame-ancestors 'none'`、`form-action 'self'` ＋チケットPOST先、`base-uri 'none'`、`object-src 'none'`）、`Referrer-Policy: no-referrer`、`X-Content-Type-Options: nosniff`、`Cross-Origin-Opener-Policy: same-origin`、`Permissions-Policy` は全拒否を基準に必要分だけ許可、HSTS。
- **ヘッダ（Preview / IDE 応答にプラットフォームが付与）**: `Content-Security-Policy: frame-ancestors https://<studio-origin>`（利用者アプリの CSP と併記されても frame-ancestors は最も厳しいものが効く）、`Referrer-Policy: no-referrer`。
- **iframe 属性**: Preview は `sandbox="allow-scripts allow-forms allow-same-origin"` を出発点に、`allow-top-navigation*` と `allow-popups-to-escape-sandbox` は付けない。別originなので `allow-same-origin` を付けても Studio の origin にはならない。IDE は clipboard 等が必要になるため `allow` を個別に検討。COEP は code-server / Vite の互換性に影響し得るため既定では付けず、S6 で必要性を判定。

### 7.7 テスト戦略

- **単体・結合**: `@cloudflare/vitest-plugin`（vitest 4.1 以上）。DO は `runInDurableObject` / `runDurableObjectAlarm` / `evictDurableObject` で alarm・退避・再入を再現。越境テストは「テストごとに一意の userId / projectId」を使い、ファイル単位分離に依存しない。Sandbox は Port の fake に差し替える（契約テストは E02 側の実環境で）。
- **認可マトリクス**: tRPC ルータと HTTP / WS ルートの一覧から「未認証 / 他人 / 失効セッション / 旧generation / 停止ユーザー」×全操作のテストを**生成**し、新しい procedure を追加すると未カバーで CI が落ちる仕組みにする。期待値は一律 401 / 404 / 409。
- **E2E（Playwright）**: 認証は staging 専用 auth 設定に `testUtils()` を入れ、サーバ側ヘルパーでセッションを作って `storageState` に流し込む。本番ビルドに `testUtils` が含まれないことを CI で検査（import グラフ検査＋本番 bundle の文字列検査）。実 Google ログインは人が行うチェックリスト（初回・再ログイン・ログアウト・別ブラウザ・同意取消後）で証跡化。
- **負荷（TENANT-03）**: 30 の「テスト用ID」は testUtils で発行したユーザーとし、実 Google アカウント30個は要求しない旨を要求側で定義し直す（人間の承認）。k6（`k6/http` ＋ `k6/websockets`）で 1→3→10→30 の段階シナリオ: セッション注入 → `project.create` → `workspace.start` → PTY WS 接続・定期入力 → `snapshot.create` → `workspace.stop` → `snapshot.restore`。計測は起動 p50 / p95、失敗率、409 / 429 の内訳、枠の二重取得ゼロ。k6 は AGPL-3.0 だが外部プロセスとして実行するだけで製品に組み込まない（ライセンス判断は人間）。Artillery（MPL-2.0）は代替。
- **費用見積の方法**: 各段階の実行前後に Cloudflare の Billable Usage と自前 `usage_intervals` を記録し、(a) Containers の vCPU秒・メモリGiB秒・ディスク、(b) DO の duration / requests / rows written、(c) Workers リクエスト・CPU、(d) R2 Class A / B・保存、(e) Observability 取込GB、(f) Workflows ステップ、を「1人・1時間あたり」に正規化。自前推定と請求の差を誤差率として runbook に残す。料金表は取得日を付けて固定（設計書 §29.14 の方針どおり）。

### 7.8 運用・観測

- **kill switch**: `GlobalQuotaDO` のフラグ（新規起動拒否 / 全停止）＋運営者専用の認可付き操作。全停止は WorkspaceDO を列挙して stop を fan-out（Queue）。Cloudflare 側は (1) Budget alert を複数しきい値で設定、(2) DO / Workers の spending limit は「管理プレーンごと止まる」ことを理解した上で、自前 kill switch のしきい値より十分高い最終防壁として設定するかを人間が決める。Containers には上限機能が無いので、自前の「連続時間上限・idle停止・全体同時数上限」が唯一の歯止め。
- **監査**: `audit_events` を D1 に置き（Workers Logs は7日）、actor / project / action / result / requestId のみ。IP・メール・端末内容・ソースは入れない。保持30日の削除は Cron。
- **ログ**: 構造化JSON、allowlist 方式のロガー（任意オブジェクトを渡せない型）。`head_sampling_rate` と invocation log の要否を Worker ごとに決める。Sandbox / Containers のログは利用者コードの出力を含み得るので、Observability への取込対象から除外できるか S5 で確認。外部送信（OTel export）は送信先が増える＝委託先が増えるので人間の承認事項。
- **メトリクス**: Analytics Engine は保持3か月なので、ユーザーIDやプロジェクトIDを blob に入れない（集計値のみ）。
- **サプライチェーン**: Sandbox image は `registry.cloudflare.com/...@sha256:` で固定。CI で syft（SBOM, SPDX / CycloneDX）→ grype と trivy の二重スキャン → 重大度しきい値で失敗。image 内の npm / pip / uv 依存も lockfile 固定。管理プレーンは `npm ci`（lockfile 強制）、osv-scanner、`npm audit signatures`、GitHub Actions は commit SHA 固定。`@katastudio` scope を先に確保して依存混同を防ぐ（設計書 §30 で未確認とされている。人間の承認事項）。スキャナ自体も版固定。
- **Cloudflare アカウント**: APIトークンは最小権限・用途別、デプロイは CI の専用トークンのみ、2FA必須、メンバー最小、Audit Logs v2 を定期確認。運営者による R2 / D1 の直接閲覧は「可能である」ことを前提に、手順と記録（誰が・いつ・なぜ）を runbook 化する。

---

### 7.9 設計書 §8 脅威一覧に不足している脅威（STRIDE）

設計書 §8 の一覧: 悪意ある生成コード、任意コマンド、依存パッケージ、XSS、CSRF、SSRF、ポートの横取り、テナント間アクセス、credential exfiltration、パストラバーサル、ZIP bomb、予算DoS、ログへの秘密混入。

| # | 不足している脅威 | STRIDE | 根拠・補足 | 対応先（案） |
|---|---|---|---|---|
| T1 | **サプライチェーン（Sandbox image・レジストリ・CI・GitHub Actions・スキャナ自体）** | T / E | §7 に SBOM の記述はあるが脅威一覧に無い。image が改ざんされると全テナントに波及 | E06-01、新規 E06-02 |
| T2 | **依存混同・typosquatting（`@katastudio/*` 未確保、テンプレートの依存）** | S / T | §30 で npm scope 未確認 | 新規 E06-02、E01 |
| T3 | **OAuth ログインCSRF / state 悪用 / コード注入** | S | Better Auth に 2026年の実例（GHSA-965c、GHSA-wxw3） | E05-G01 |
| T4 | **セッション固定・失効遅延（cookie cache、WS が失効後も生存）** | S / E | GHSA-fvxx。§8.1 に失効の記述はあるが脅威として列挙されていない | E05-G03 |
| T5 | **WebSocket ハイジャック（CSWSH）・チケット再利用・チケットのログ混入** | S / I | Workers Logs が URL を記録 | E05-G03、E19-01 |
| T6 | **テナント間 cookie tossing / same-site 攻撃（同一 registrable domain 配下の他テナント）** | S / T | C6 | E40-03、E19-01 |
| T7 | **サブドメイン takeover・dangling DNS・ワイルドカード route の取りこぼし** | S | project 削除後のホスト名、ドメイン失効 | 新規 E19-02 |
| T8 | **キャッシュ汚染・認証済み応答のキャッシュ**（export、Preview、API） | I / T | Cloudflare のキャッシュ層を通る | E19-01、E08-01 |
| T9 | **プラットフォーム悪用: フィッシングページのホスティング、暗号通貨マイニング、スパム送信、踏み台スキャン、違法コンテンツ配布** | —（abuse） | Preview は外部から到達可能なら即フィッシング基盤になる。egress は §29.2 にあるが「悪用」の観点が無い | E07-01、E22、新規 E22-04 |
| T10 | **課金DoS（Sandbox 以外）: 認証エンドポイント連打、DO / Workflows / Queue の増幅、ログ取込量、R2 Class A 操作、スナップショット連打** | D | §8 の「予算DoS」は Sandbox 稼働時間寄り | E22-01、E05-G01（rate limit） |
| T11 | **運営者・内部不正 / Cloudflare アカウント乗っ取り / CI トークン漏洩** | E / I / R | §8.1 に「運用管理者アクセスは最小権限・監査付き」とあるが脅威として未列挙 | E22-02、新規 E22-03 |
| T12 | **バックアップ・復元経由の権限すり抜け**: 復元時の owner 再検証漏れ、D1 Time Travel / DO PITR の巻き戻しで削除済みデータ・失効済みセッション・停止済みユーザーが復活 | E / I | 1.5 / 1.7 | E41-02、E41-03 |
| T13 | **否認・監査ログの欠落や改ざん**（削除・停止・運営者操作の証跡） | R | `audit_events` はあるが保全要件が無い | E22-02 |
| T14 | **未信頼スナップショットの再取込**（自テナントの過去スナップショットに仕込んだ symlink / 巨大ファイル / 設定ファイルで、復元時や Verification 時に管理側を攻撃） | T / E | ZIP bomb は一覧にあるが「自作スナップショットも未信頼」という位置づけが無い | E08-01、E40-04 |
| T15 | **IDの推測・列挙 / タイミング差による存在漏洩** | I | §8 は「推測困難なIDのみを認可にしない」とあるが、404 統一のタイミング差・エラー文言差は未記載 | E05-G03 |
| T16 | **クリックジャッキング・postMessage 偽装・Preview からの top navigation / ポップアップによるフィッシング** | S / T | §29.4 に対策記述はあるが §8 一覧に無い | E19-01 |
| T17 | **アカウント回復・乗っ取り経路**（Google アカウント侵害、Workspace 管理者による強制アクセス、メール変更） | S | `sub` 主キーで緩和されるが、侵害時の手順が無い | E41-03、runbook |
| T18 | **依存先の障害・仕様変更**（Better Auth の破壊的修正、Cloudflare の課金開始や上限変更、Google の同意画面要件変更） | D | 1.2 / 1.6 / 1.10 の実例 | E22-02 |

---

## 8. 必要な Spike

### S1. Better Auth + Drizzle + D1 + Google on Workers（R0）
- **目的**: 設計書 §4 が Spike を要求している「現行ライブラリ互換性」の確認。C1 / C2 / C13 の解消可否。
- **手順概要**: dev 用 GCP プロジェクトと Cloudflare の検証環境（人間が用意）で、better-auth 1.7.30 ＋ drizzle adapter ＋ D1、Hono ＋ tRPC。`auth generate --adapter drizzle --dialect sqlite` → drizzle-kit migration → Google サインイン。7.1 の設定値を入れ、(a) account 行の token 列が null か、(b) 連結が拒否されるか、(c) cookie 名と属性、(d) `revokeSessions` 直後の別タブ getSession、(e) rate limit の D1 保存と同時実行、(f) Origin 不一致の mutation 拒否、(g) hono 4.x / 5.0.0 の両方、を記録。
- **合否基準**: 初回登録・再ログイン・ログアウトが成功し、同一 `sub` が同一内部IDに対応。token 列が空。失効が即時（次リクエストで 401）。D1 でトランザクション起因のエラーなし。
- **ブロックする設計判断**: ADR「認証ライブラリと保存トークン方針」、E05-G01 / G02 の着手、E04-01 の Principal 契約。

### S2. DO 調停の障害注入（R0〜R1）
- **目的**: 7.3 の予約→確定→補償で「二重取得ゼロ・永久占有ゼロ」が成立するか。
- **手順概要**: vitest-plugin 上で UserSlotDO / GlobalQuotaDO / WorkspaceDO と fake Sandbox Port。各 `await` 点で例外・`evictDurableObject`・alarm の手動発火を注入。並行 `start`×N、`start` と `stop` と `delete` の競合、古い完了通知、outbox 反映の重複。
- **合否基準**: 全注入パターンで不変条件（user あたり稼働≤1、global≤上限、TTL 経過後に予約残留なし、D1 投影が DO の generation を追い越さない）が保持される。
- **ブロックする設計判断**: ADR-046（quota / retention）、E04-01 の分割、Workflows 採否。

### S3. Workflows による削除・保存の耐久実行（R1）
- **目的**: 削除 job・整合スナップショット保存を Workflows で書けるか、DO alarm ＋ Queue で足りるかの比較。
- **手順概要**: ローカル（vitest 統合の Workflows シミュレーション）と検証環境で、削除 Workflow（セッション失効→停止→R2 削除→D1 削除→DO `deleteAll`→tombstone）を実装。途中ステップ失敗・再試行・同一IDでの再投入・デプロイ中断を試す。ステップ数と保存量を計測。
- **合否基準**: 冪等に完走し、部分失敗が可視化され、ステップ結果に個人情報が残らない。1削除あたりのステップ数が見積もれる。
- **ブロックする設計判断**: E41-03 の実装方式、ADR「長時間処理の実行基盤」。

### S4. スナップショットの multipart 経路と export ストリーム（R1〜R2）
- **目的**: C3 / C9 の解消。500MiB を資格情報をコンテナに渡さずに保存・配信できるか。
- **手順概要**: Sandbox（担当は別調査者の結果に従う）から 500MiB のアーカイブを R2 へ multipart 保存、Worker 経由でストリーム download、ハッシュ照合。Worker のメモリ・CPU・所要時間、失敗時の未完了 multipart の残留を計測。presign 方式との比較表を作る。
- **合否基準**: 500MiB の保存・download が Worker の上限内で成功、ハッシュ一致、未完了パートが残らない。
- **ブロックする設計判断**: E08-01 の方式、§8.1 の「署名済み短命download」の文言修正。

### S5. ログ・観測の秘密混入試験（R1）
- **目的**: Workers Logs / Containers logs / Traces に模擬秘密・チケット・ソース断片が残らないか。
- **手順概要**: 模擬秘密をヘッダ・クエリ・ボディ・console 出力・例外メッセージ・Sandbox stdout に流し、Workers Logs と Query Builder で検索。`invocation_logs = false`、サンプリング、`persist: false` の効果を確認。
- **合否基準**: 設定後に模擬秘密が検索で0件。残る経路は文書化して回避策がある。
- **ブロックする設計判断**: OPS-02、接続チケットの受け渡し方式、Sandbox ログの扱い。

### S6. ドメイン・証明書・cookie・iframe（R0、E40-03 の拡張）
- **目的**: C4 / C5 / C6。別 registrable domain ＋第1階層ワイルドカード＋ partitioned cookie で Preview / IDE / HMR WS が動くか。
- **手順概要**: 検証用ドメイン3つ（人間が用意）で、Universal SSL のカバー範囲、ワイルドカード route、POST チケット→ partitioned cookie、Safari / Firefox / Chrome での iframe 内 code-server と Vite HMR、テナントA の Preview からテナントB のホストへの cookie 設定試行（cookie tossing）、CSP `frame-ancestors`、`sandbox` 属性の最小集合を確認。
- **合否基準**: 3ブラウザで Preview / IDE が動作し、越境 cookie・越境 WS・top navigation が拒否される。追加証明書費用の要否が確定。
- **ブロックする設計判断**: ADR-036（origin と接続権限）、ドメイン購入、PSL 登録の要否。

### S7. Google 同意画面の公開状態の実挙動（R0、人手）
- **目的**: 1.4 の記述の不整合の解消と brand verification のリードタイム把握。
- **手順概要**: Testing 状態・基本scopeのみで、テストユーザー未登録のアカウントでサインインできるか、警告表示の有無を確認。Workspace for Education のテストテナントが用意できる場合は18歳未満指定ユーザーでの挙動も確認。
- **合否基準**: 挙動を画面証跡付きで記録。
- **ブロックする設計判断**: R3（テストアカウントのみ）と R4 の Google 側設定、イベント参加者向けの案内文。

### S8. kill switch と Cloudflare spending limit の相互作用（R2）
- **目的**: C8。自前 kill switch の実地確認と、プラットフォーム側 limit を併用する場合の挙動把握。
- **手順概要**: 検証アカウントで自前 kill switch の全停止を実行し所要時間を計測。spending limit は**低額の検証アカウントでのみ**（人間の承認後）到達時の挙動（1103、alarm 保留、復帰手順）を確認。
- **合否基準**: 全停止が目標時間内に完了し、新規起動が拒否される。limit 到達からの復帰手順が runbook 化できる。
- **ブロックする設計判断**: OPS-01 / OPS-03 の受入条件、R4 の停止 runbook。

---

## 9. 人間の承認が必要な事項

法務・契約（結論は出していない。論点のみ）

1. **未成年の利用**: イベント参加学生の年齢層、保護者同意の要否と取得方法、13歳未満を対象に含めるか（Google ポリシーは COPPA 等の順守を開発者責任としている）。学校配布の Google アカウント（Workspace for Education）を使わせるか、その場合の学校管理者への依頼。
2. **個人情報保護法**: 取得項目（Google の sub / 氏名 / メール / 画像、IP、利用ログ、ソースコード内の個人情報）と利用目的の特定、外国にある第三者への提供・委託（Cloudflare、Google。データ所在を日本に固定できない点）、安全管理措置、開示・訂正・削除請求への対応窓口と期限、漏えい時の報告体制。専門家レビューの要否。
3. **利用規約・プライバシーポリシー**: 作成の要否と公開場所（Google の brand verification はプライバシーポリシーとホームページを要求）。禁止行為（フィッシング、マイニング、スパム等）と停止権限、免責、準拠法。
4. **Google API Services User Data Policy**: 順守の確認と、プライバシーポリシーへの Google ユーザーデータの取扱い記載。
5. **保持期間と削除の告知文言**: 「7日 / 30日」と、バックアップ層に最大30日残ること（D1 Time Travel、DO PITR）、Cloudflare Audit Logs 18か月をどう告知するか。削除済みアカウントの tombstone を保持するか。
6. **運営者によるデータアクセス**: 障害対応でソース・DBを閲覧する条件と記録方法。

費用・アカウント

7. Cloudflare の有料プラン・Containers 利用、検証用／本番用アカウントの分離、月額予算上限の金額、Budget alert のしきい値と通知先。
8. Workers / DO の spending limit を本番で有効にするか（管理プレーン停止のリスクと引換え）。
9. ドメインの購入（Studio / Preview / IDE の3 registrable domain）、Advanced Certificate Manager の購入要否、PSL 登録申請。
10. GCP プロジェクト（dev / staging / prod）の作成、OAuth 同意画面の公開、brand verification の申請。
11. `@katastudio` npm scope と GitHub organization の確保（§30 で未確認）。

設計・運用判断

12. AUTH-01 / TENANT-03 の受入条件の読み替え（実 Google は手動証跡、30人負荷はテスト用ID）。
13. staging に `testUtils` を入れること、および本番に入っていないことの検査方法。
14. ログ・トレースの外部送信先（OTel export）を使うか。使う場合の委託先追加。
15. Better Auth のテレメトリ送信の可否。
16. セッション有効期間、idle / 連続稼働の上限値、1人1稼働の維持。
17. abuse 通報窓口と対応時間、強制停止の判断者。
18. 独立セキュリティレビューの委託先と範囲（E23-01 / E31-05）。
19. k6（AGPL-3.0）を試験ツールとして使うこと。

---

## 10. Issue 計画への具体的提案

ID は既存の命名に合わせた案。登録前に `validate-plan.py` で再検証が必要。

### 10.1 既存 Issue の修正

**E04-01（R1）管理状態機械・Port・DO調停** — 分割を提案
- **E04-01a 状態機械・Port・Principal 契約**: 全 use-case が `Principal{userId}` を必須引数に取り、owner 不一致は NotFound。認証未実装の間は fake Principal を注入。受入: Principal なしの呼出しが型エラー、他人の projectId が NotFound。
- **E04-01b user枠・global枠の予約／lease／fencing**（E22-01 から移す）: 7.3 の3 DO、予約TTL、補償。受入: S2 の不変条件を障害注入で確認、古い完了通知の拒否。依存: S2。
- **E04-01c DO→D1 投影（outbox）と照合ジョブ**: 受入: 重複反映・順序逆転・DO退避で D1 が DO を追い越さない、ずれ検出が `audit_events` に残る。
- 依存の変更: `E04-01a ← E05-S01`（下記）を追加。E08-01・E19-00・E41-01 は E04-01a に依存させ、最初から Principal 経由にする。

**E05-G01（R3）実Google OAuthとBetter Auth設定** — 受入条件を具体化
- better-auth ≥1.7.16 を完全固定、アドバイザリ確認手順。
- `accountLinking.enabled: false`、email/password 無効、`disableIdTokenSignIn`、`includeGrantedScopes: false`、scope は基本3つのみ。
- account 行に access / refresh / id token が保存されていないことを DB 検査で確認。
- cookie 名・属性（host-only、Secure、HttpOnly、SameSite=Lax）を実ブラウザで記録。cookieCache 無効。
- `trustedOrigins` 完全一致、`ipAddressHeaders: ["cf-connecting-ip"]`、rate limit が D1 / DO 保存で並行時も上限を超えない。
- OAuth 負例: state 改ざん、state 再利用、別ブラウザでの callback、redirect URI 不一致、open redirect（`callbackURL`）。
- GCP の dev / staging / prod 分離、client secret は Worker secret のみ。
- 実 Google の初回・再ログイン・ログアウトは手動チェックリストの証跡。
- 依存: `E05-S01` を追加。

**E05-G02（R3）Drizzle認証schema・owner scope**
- `auth generate --adapter drizzle --dialect sqlite` の出力を正とし、drizzle-kit migration。`(provider_id, account_id)` 一意、`projects.owner_id` FK / index、`users.status`（additionalFields）。
- D1 で `db.transaction()` を使わない（lint ルールまたは repository 層の型で禁止）。
- `npx auth check schema` を CI に追加。

**E05-G03（R3）全アクセス経路認可・session失効** — 分割を提案
- **E05-G03a 認可ミドルウェアと認可マトリクス生成テスト**: tRPC / HTTP / WS 全ルートの一覧から負例を生成、未カバーの procedure で CI 失敗。mutation の Origin 検査。404 統一。
- **E05-G03b 接続チケット**: DO で一回使用、kind / host / project / generation / session / exp 束縛、URL に載せない。負例: 再利用、別 kind、別 host、期限切れ、旧 generation、ログ検索で0件。依存: S5, S6。
- **E05-G03c 失効の伝播**: ログアウト・停止・削除・generation 更新で開いている WS が閉じる（目標時間を数値で定義）。hibernation 復帰後も期限再確認。

**E05-G04（R3）三認証の分離**
- 受入に追加: Sandbox の環境変数・ファイル・プロセス引数・Preview 応答・スナップショットに Studio cookie / OAuth secret / `BETTER_AUTH_SECRET` が無いことを模擬値で検査。生成アプリの `kata add auth` が Studio の auth 設定・テーブルを参照しない。

**E08-01（R2）private snapshot/export と秘密除外**
- 追加: multipart（各パート <100MiB）、`tmp/` → 検証 → 確定の2段階、`tmp/` lifecycle、未完了 multipart の abort。
- 追加: export は Worker 経由の認可付きストリーム（presign を使う場合は ADR で理由と資格情報の保管を記述）。`no-store`、attachment。
- 追加: 復元時の展開は Sandbox 内・別領域・上限付き。自作スナップショットも未信頼入力として symlink / hardlink / 絶対パス / `..` / 件数 / 合計サイズ / 圧縮率の負例。
- 依存: `E04-01a`、S4。

**E19-01（R3）認可proxy・originと接続の本統合**
- 追加: cookie 属性の具体値（Preview / IDE は `__Host-`、`SameSite=None`、`Partitioned`）、CSP / `frame-ancestors` / `sandbox` / `Permissions-Policy` / `Referrer-Policy` の実測値、Safari / Firefox / Chrome の3ブラウザ。
- 追加負例: テナント間 cookie tossing、CSWSH、認証済み応答のキャッシュ、クリックジャッキング、postMessage 偽装、project 削除後のホスト名再利用。

**E22-01（R3）user/global quota・利用量予約・停止** — 分割と前倒し
- 予約／lease は E04-01b へ移す。
- **E22-01a kill switch と時間・idle 上限（R2 へ前倒し）**: R2 で運営者が Sandbox を動かす時点で必要。受入: 全停止の所要時間、新規起動拒否、連続時間・idle の強制。依存: `E04-01b`, `E07-01`。**`E41-02` への依存を外す**（上限が復元実装を待つ理由がない）。
- **E22-01b 利用量計上と予算予約（R3）**: 全実行面（開発・Agent・Verification・共有）の `usage_intervals`、soft warning / hard stop。

**E22-02（R3）メトリクス・費用・runbook**
- 追加: `audit_events` は D1（Workers Logs は7日）。Analytics Engine に識別子を入れない。ログ allowlist。S5 の再実行を回帰に。
- 追加: 料金表の取得日固定、1人1時間あたり単価、推定と請求の誤差率。
- 追加 runbook: 全停止、Better Auth 緊急更新、secret ローテーション（`BETTER_AUTH_SECRETS` の版管理）、abuse 通報対応、Cloudflare アカウント侵害時、復元（Time Travel を使う場合の権限再検証）。

**E31-01 / E31-04**
- E31-01: 越境テストは E05-G03a の生成マトリクスを実環境（2人×2project）で再実行する形に統一。対象に snapshot / export / 復元 / 削除 / 接続チケット / DO RPC を明記。
- E31-04: 「独立アカウント」をテスト用ID（testUtils 発行）と定義。k6 シナリオと合否値（起動 p95、失敗率、枠二重取得0、費用/人時）を数値で。依存に `E05-G05` を追加。

**E41-03（R3）アカウント削除・retention・孤児清掃**
- 追加: 削除は冪等な Workflow（または同等）で、ステップごとの完了を `audit_events` に記録。fresh session 要求。
- 追加: Time Travel / PITR に30日残ることの告知と、巻き戻し運用時の「削除済み・停止済みの再適用」手順。
- 追加: 再ログインで新規 user ID、旧 project 非公開、tombstone の扱い。
- 追加: R2 の明示 delete ＋ lifecycle 安全網、DO `deleteAll()`、Workflows 完了状態の保持短縮。
- 依存: S3。

**E06-01（R1）固定Sandbox image・supervisor・SBOM**
- 追加: `registry.cloudflare.com/...@sha256:` 固定、syft の SBOM を成果物として保存、grype / trivy のしきい値、base image の digest 固定、スキャナの版固定、再ビルドの再現性。

### 10.2 新規 Issue 案

| ID案 | タイトル | 範囲 | 受入条件（要約） | 依存 | 段階 |
|---|---|---|---|---|---|
| **E05-S01** | Better Auth + Drizzle + D1 + Google Spike | S1 | S1 の合否基準。結果を ADR に記録。不成立なら代替（Kysely D1 adapter、または別ライブラリ）を ADR 化 | E03-01, E01-01 | R0 |
| **E05-G05** | 認証テストハーネス | staging 専用 `testUtils`、Playwright `storageState`、本番 bundle 検査、実 Google 手動チェックリスト | 本番 bundle に testUtils が無いことを CI が検査。E2E がテスト用IDで安定実行 | E05-G01 | R3 |
| **E40-05** | STRIDE 脅威モデルと不足脅威の登録 | 7.9 の T1〜T18 を資産・信頼境界・対策・試験・残余リスクに展開し、各脅威に担当 Issue を割当 | 全脅威に担当 Issue と負例試験IDがある。未割当ゼロ | E01-01 | R0 |
| **E19-02** | ドメイン・zone・証明書・DNS の構成と takeover 防止 | S6、3ドメイン、ワイルドカード route、project 削除時のホスト無効化、dangling DNS 検査、PSL 判断 | 3ブラウザ証跡、削除後ホストが即時 404、証明書費用の確定 | E40-03 | R0〜R1 |
| **E06-02** | 管理プレーンのサプライチェーン統制 | lockfile 強制、osv-scanner、`npm audit signatures`、Actions の SHA 固定、npm scope 確保確認、依存混同の負例 | CI が脆弱性しきい値・未固定 Action・未署名パッケージで失敗 | E03-01 | R1 |
| **E22-03** | Cloudflare アカウント統制と費用アラート | API トークン最小権限、2FA、Budget alert、spending limit の採否 ADR、Audit Logs の定期確認、S8 | しきい値通知の到達確認、トークン棚卸し、S8 の記録 | E22-01a | R2 |
| **E22-04** | abuse 対策と通報対応 | Preview のフィッシング・マイニング・スパム・スキャンの検知と停止、通報窓口、強制停止手順、規約の禁止行為との対応 | 模擬 abuse の検知または上限での停止、停止から通知までの手順確認 | E07-01, E22-01a | R3 |
| **E01-03** | プライバシー・未成年・データ所在の論点整理と承認記録 | 9章 1〜6 を文書化し承認者と日付を記録。Google brand verification の前提物（ホームページ、ポリシー） | 各論点に承認または保留の記録。未承認なら外部提供停止 | E01-01 | R0 開始、R4 前に完了 |
| **E08-02** | スナップショット multipart 経路 Spike | S4 | S4 の合否基準 | E02-01 | R1 |
| **E41-04** | 復元・巻き戻し時の権限再検証 | D1 Time Travel / DO PITR / R2 復元後に、削除・停止・失効・owner を再適用する手順と試験 | 巻き戻し後に削除済みユーザーのデータ・セッションが到達不能 | E41-02, E41-03 | R3 |

### 10.3 依存の変更案（まとめ）

- 追加: `E05-S01 → E04-01a`、`E05-S01 → E05-G01`、`E40-05 → E05-G03a`、`E40-05 → E19-01`、`E04-01a → E08-01`、`E04-01a → E19-00`、`E04-01b → E22-01a`、`E19-02 → E19-01`、`E05-G05 → E31-04`、`E08-02 → E08-01`、`E41-04 → E31-05`、`E22-03 → E22-02`、`E22-04 → E31-05`、`E01-03 → E44-02`。
- 削除: `E41-02 → E22-01`（kill switch と時間上限を E22-01a として R2 に前倒しするため）。
- 段階の変更: E22-01a を R3 → R2。E05-S01・E40-05・E19-02 を R0 に追加。
- 要求の割当: SEC-04 に E19-02、OPS-01 に E04-01b / E22-01a / E22-03、OPS-04 に E41-04、LEG-01 に E01-03、TENANT-03 に E05-G05 を追加。
- 注意: 上記の追加で R0 / R2 の Issue 数と最長依存鎖が変わる。P0 が P1 / P2 に依存しないこと、循環がないことを `validate-plan.py` で再確認する必要がある（本調査では実行していない）。

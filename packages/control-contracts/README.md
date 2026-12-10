# @katastudio/control-contracts

Studioのローカル管理API（project・workspace・graph・checks・DB変更の承認トークン・エラーコード）の公開契約。Zodスキーマを単一の出所とし、契約に適合するMSWモックと、契約テストの共通検査器（`checkResponse`）を提供する。Studio本体（PolyForm Noncommercial 1.0.0、`LICENSING.md`）。Issue E04-04、設計書§9、ADR-050。

Studio UI（E18-*）は、サーバ（E04-03、E17-02、E21-04）の完成を待たずに、このモックで実装・試験できる。サーバ側は同じ `checkResponse` を自分の試験で実行し、契約への適合を確かめる。

## 前提（ローカル実行版、ADR-050）

- APIは利用者のPCの127.0.0.1で動くStudioのローカルサーバが提供する。Cookieは使わず、起動トークンから得たセッションを `Authorization: Bearer <session>` で送る。Host・Origin検査はprocedureより前にサーバが行う（`docs/spikes/E40-03.md`、ADR-036／ADR-003）。起動トークンの交換（`X-Kata-Launch`）はE19-01の範囲で、この契約には含めない。
- 利用者は1人のため、owner・owner scopeを契約に含めない（AUTH-02はdeferred。`docs/planning/fallback-analysis.md` §5）。応答はstrictで、ownerやローカルの絶対パスが混入した応答は契約違反になる。
- 1つのプロジェクトはローカルの開発環境（workspace、E04-01）を1つ持ち、workspace IDはproject IDと同じ。
- ホスト提供専用の `workspace.connection`（PTY・Previewへの接続記述子。E19-01／E21で扱う）、`workspace.start` の `profile`、`workspace.status` の `quota`、`project.export`、`snapshot.*` は定義しない。

## 設計メモ

### ワイヤ形式（`src/wire.ts`）

tRPCの非バッチHTTP形式（transformerなし。https://trpc.io/docs/rpc 、2026-12-10取得）に合わせる。

| 種別 | 要求 | 成功 | 失敗 |
|---|---|---|---|
| query | `GET /api/trpc/<procedure>?input=<encodeURIComponent(JSON)>` | 200 `{"result":{"data":…}}` | `data.httpStatus` のHTTP状態、`{"error":{…}}` |
| mutation | `POST /api/trpc/<procedure>`、本文はJSONの入力 | 同上 | 同上 |

E04-03のtRPCサーバが厳密にこの形を出すかは、E04-03で `checkResponse` を使って確かめる（未確認）。

### procedure（`src/procedures.ts`）

| procedure | 種別 | 入力 → 出力 | 固有のエラー |
|---|---|---|---|
| `project.list` | query | `cursor?`, `limit?` → `items[]`, `nextCursor` | — |
| `project.get` | query | `projectId` → Project | not_found |
| `project.create` | mutation | `name?`, `idea?`, `idempotencyKey` → `projectId`, `templateVersion`, `initialization` | idempotency_key_reused |
| `project.rename` | mutation | `projectId`, `name`, `idempotencyKey` → Project | not_found, idempotency_key_reused |
| `project.delete` | mutation | `projectId`, `idempotencyKey` → `projectId`, `deletion`（deleting／deleted） | not_found, idempotency_key_reused |
| `workspace.start` | mutation | `projectId`, `idempotencyKey` → WorkspaceView | not_found, stop_in_progress, delete_in_progress, idempotency_key_reused |
| `workspace.stop` | mutation | `projectId`, `generation`, `idempotencyKey` → WorkspaceView | not_found, stale_generation, delete_in_progress, idempotency_key_reused |
| `workspace.status` | query | `projectId` → `workspace`, `readiness`（ready／not_ready／unknown） | not_found |
| `graph.get` | query | `projectId`, `revision?`, `view`（architecture／data／domain） → not_analyzed／analyzing／available（GraphEnvelope） | not_found |
| `checks.list` | query | `projectId`, `revision?` → `currentRevision`, `results[]` | not_found |
| `checks.run` | mutation | `projectId`, `revision?`, `idempotencyKey` → `jobId`, `state` | not_found, idempotency_key_reused |
| `dbApproval.issue` | mutation | `projectId`, `generation`, `planDigest`, `idempotencyKey` → `approvalId`, `token`, `expiresAt`, `binding` | not_found, stale_generation, idempotency_key_reused |

承認トークンの消費（consume）はHTTPのprocedureとして公開しない（下記）。副作用のある操作と、idempotency key・トークンを持つ操作はすべてmutation（POST）で、URLに載らない。全procedureは共通エラー（BAD_REQUEST、UNAUTHORIZED、FORBIDDEN、METHOD_NOT_SUPPORTED、PAYLOAD_TOO_LARGE、TOO_MANY_REQUESTS、INTERNAL_SERVER_ERROR、SERVICE_UNAVAILABLE）を返しうる。

既存の契約を再利用し、重複して定義しない。

- workspaceの状態値は `@katastudio/control-domain` の `WORKSPACE_STATUSES`、失敗理由は `FailureReason` に合わせ、出力は `@katastudio/control-application` の `WorkspaceView` に代入できる（`test/domain-alignment.test.ts` が型と実値で検査）。IDとidempotency keyの形式もdomainの正規表現を使う。
- グラフは `@katastudio/graph-contract` の `GraphEnvelopeSchema` をそのまま使い、`checkResponse` は `validateEnvelope`（要素間の規則）も適用する。

### エラー（`src/errors.ts`）

コード名はtRPCのものを使い、HTTP状態・JSON-RPC番号・`retryable`・messageをコードごとに固定する。messageは契約が決めた定数で、例外の文言を入れられない（stack trace・パス・秘密を返さない）。詳細は閉じた列挙の `reason` と、入力不正時の `issues`（フィールドのパスとZodのissueコードのみ、値は含めない）で返す。

| code | HTTP | retryable | reason |
|---|---|---|---|
| BAD_REQUEST | 400 | false | invalid_input |
| UNAUTHORIZED | 401 | false | session_missing, session_invalid |
| FORBIDDEN | 403 | false | origin_rejected, host_rejected |
| NOT_FOUND | 404 | false | not_found |
| METHOD_NOT_SUPPORTED | 405 | false | method_not_supported |
| CONFLICT | 409 | false | stale_generation, stop_in_progress, delete_in_progress, idempotency_key_reused |
| PAYLOAD_TOO_LARGE | 413 | false | payload_too_large |
| TOO_MANY_REQUESTS | 429 | true | rate_limited |
| INTERNAL_SERVER_ERROR | 500 | false | internal |
| SERVICE_UNAVAILABLE | 503 | true | unavailable, shutting_down |

CONFLICTは自動再試行しない（状態を読み直してから利用者が操作する）。retryableなコードだけが `retryAfterMs` を持てる。

### DB変更の承認トークン（`src/approval.ts`）

- 利用者がStudioの画面で計画（planDigest）を確認した後に、UIが `dbApproval.issue`（公開procedure）で発行する。
- 消費（consume）は公開procedureにしない。消費するのはDB変更を適用する管理プレーン（Studioのローカルサーバ、E21-04）だけで、適用の直前にプロセス内で `decideApprovalConsume` を呼ぶ。HTTPで公開すると、ブラウザのセッションを持つものが保留中のトークンを使用済みにできてしまい、またサーバが自分のAPIを呼ぶことになるため。利用者のアプリやエージェントはトークンを扱わない。
- (projectId, generation, planDigest) に束縛する。消費時には提示された束縛との一致に加えて、プロジェクトが存在し、その現在のworkspace世代が束縛の世代と等しいことを確かめる（停止・起動・削除の後に発行済みトークンは使えない。`project_not_found`、`stale_generation`）。
- 32バイトの乱数（base64url 43文字）。既定の有効期間は10分。
- 一回使用: 最初の消費の試みで、成否に関わらず使用済みにする（別の束縛で試すことができない）。
- 規則は純粋関数 `decideApprovalConsume(record, request, current, now)` にあり、サーバとモックが同じ関数を使う。拒否理由は `unknown`、`approval_used`、`approval_expired`、`approval_mismatch`、`project_not_found`、`stale_generation`（内部の結果で、HTTPのエラーreasonではない）。モックは同じ規則を `MockBackend#consumeApproval` として提供する（HTTPからは呼べない）。

## モック（`mocks/`、`@katastudio/control-contracts/mocks`）

```ts
import { setupServer } from 'msw/node';
import { createHandlers } from '@katastudio/control-contracts/mocks';

const server = setupServer(...createHandlers({ scenario: 'starting', origin: 'http://127.0.0.1:4310' }));
```

シナリオ: `empty`（空一覧）、`ready`、`initializing`（初期化中）、`initFailed`、`starting`（起動中）、`retrying`（再試行待ち）、`failure`（起動失敗・解析失敗・検査失敗）、`unanalyzed`（未解析）、`analyzing`（解析中）、`stale`（古い結果を表示中）、`unavailable`（503）、`unauthorized`（401）。

モックは入力を契約のスキーマで検証し、mutationで状態を変え（作成・改名・削除、起動・停止と世代、idempotency keyの再生と衝突、承認トークンの発行。消費は `consumeApproval` で）、すべての応答を `checkResponse` に通してから返す（契約から外れた応答は返さずに例外にする）。Host・Origin検査はしない。任意の空でないBearerセッションを受け付ける。

`msw` は任意のpeer依存で、`./mocks` を使うコード（UIの試験・開発時）だけが必要とする。

## 試験

- `test/schemas.test.ts`: 正例の合格と負例（未知の状態値、欠落、余剰フィールド、矛盾した検査結果: 古いrevisionの結果を最新と称する `stale` の不一致、開始より前の終了を含む）の拒否（E04-04-AT01）
- `test/msw.test.ts`: 全シナリオで全procedureの応答が契約に適合し、状態が再現される（E04-04-AT02）
- `test/errors.test.ts`: コードごとのretryable・HTTP状態、固定message、reasonの所属
- `test/breaking-change.test.ts`: 契約のJSON Schemaを `test/golden/contract.golden.json` と比較し、破壊的変更を検出する。意図した変更は `UPDATE_CONTRACT_GOLDEN=1 npx vitest run test/breaking-change.test.ts` で更新し、差分をレビューする
- `test/approval.test.ts`: 承認トークンの束縛・現在の世代とプロジェクトの存在・一回使用・期限
- `test/domain-alignment.test.ts`: E04-01の状態・View型との一致
- `test/security.test.ts`: canaryとメールアドレスがパッケージ内に無いこと、入力値がエラー応答に反映されないこと、秘密がURLに載らないこと

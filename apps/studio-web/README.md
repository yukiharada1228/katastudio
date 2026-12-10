# @katastudio/studio-web

Studioの画面（SPA）。利用者のPCで動くStudioのローカルサーバ（E19-01）が127.0.0.1（または起動ごとの `k<乱数>.localhost`）で配る。Studio本体（PolyForm Noncommercial 1.0.0、`LICENSING.md`）。Issue E18-01、ADR-043、ADR-050、`docs/spikes/E40-03.md`。

サーバ（E04-03、E19-01）はまだ無いため、管理APIは `@katastudio/control-contracts` の契約とMSWモックで実装・試験する。実サーバへの接続はE30-04。

## 設計メモ

### 構成

| パス | 役割 |
|---|---|
| `src/main.tsx` | 入口。アドレスの起動トークンを取り除いてセッションに交換し、描画する |
| `src/app/app.tsx` | Provider（`StudioTheme`、TanStack Query、APIクライアント・セッション、デザインシステムのリンクをreact-routerへ） |
| `src/app/routes.tsx` | route表。`src/features/*/routes.tsx` の `routes` をビルド時に集める（`import.meta.glob`）。後続の画面（E18-02等）は自分の `features/<name>/` を足すだけで、この表と入口を編集しない |
| `src/app/shell.tsx` | 全画面の枠。セッションが無いときは、どの画面も描かずに「Studioをもう一度開く」案内を出す（APIを呼ばない） |
| `src/app/route-error.tsx` | routeのエラー境界と404。例外の文言は表示しない（パスや値を含みうる） |
| `src/api/client.ts` | 契約で型付けしたAPIクライアント（tRPCの非バッチHTTP形式）。応答はすべて `checkResponse` で契約と照合し、外れた応答はデータとして扱わずエラーにする |
| `src/api/session.ts` | 起動トークンとセッション |
| `src/api/projects.ts` | `project.*` のTanStack Queryフック（画面のサーバ状態はここだけ） |
| `src/features/home/` | ホーム（読込中・エラーと再試行・空状態と作成CTA・一覧・名前変更・続きの読込） |
| `src/features/new-project/` | 新規作成（名前と任意のアイデアだけ。技術選定を聞かない） |

### APIクライアントとtRPC

Architecture Constraintsはサーバ状態を「TanStack Query＋tRPC」に集約するとしている。`@trpc/client` はサーバの `AppRouter` 型で型付けするが、それを定義するE04-03はまだ無い。そのため、この段階では契約（`PROCEDURES`）で型付けし、tRPCと同じワイヤ形式（`control-contracts/src/wire.ts`）で話す小さなクライアントを置いた。画面はTanStack Queryのフック経由で `ApiClient` だけを使うので、E04-03・E30-04で `@trpc/client` に差し替えても画面は変わらない。

- 再試行: 契約が `retryable` とする429・503と、接続できない場合だけ、2回まで（`retryAfterMs` を待つ）。mutationは自動で再試行しない。
- UNAUTHORIZEDを受けたら、セッションを消して「Studioをもう一度開く」案内に切り替える。

### セッション（ログインは無い）

`docs/spikes/E40-03.md` の設計に従う。

- Studioは起動ごとに `#launch=<token>` 付きのURLを開く。画面は最初にfragmentからトークンを取り出し、`history.replaceState` でアドレスと履歴から消す。
- トークンは `X-Kata-Launch` ヘッダで1回だけセッションに交換する。交換のパス（`/api/session`）と応答（`{ session }`）は管理APIの契約外で、E19-01が確定するまでの暫定。
- セッションはメモリとsessionStorage（タブごと）に置き、`Authorization: Bearer` で送る。localStorage・Cookie・URLには置かない。起動トークンはどこにも保存しない。

### 冪等性

作成・名前変更は、フォームの送信内容ごとに1つのidempotency keyを使う。同じ内容の再送（二重クリック、失敗後の再送）は同じkeyになり、サーバは1回だけ作成する。内容を変えたら新しいkey。成功したら捨てる。

### 表示するプロジェクト

一覧は管理APIの `project.list`（Studioの管理DBの記録）だけから作る。PC上のフォルダを走査しない。Studioが開けるのはStudioで作成したプロジェクトだけ（`docs/security/threat-model.md` §5）。架空のサンプルを利用者の所有物として表示しない。

### Acceptance Testsのローカル版への読み替え

| ID | 読み替え |
|---|---|
| E18-01-AT01 | ローカル版にログインは無い（`local_adaptation`）。「未認証」を「このタブにStudioのセッションが無い（起動URL以外から開いた、またはセッションが無効になった）」と読む。Googleログインの入口の代わりに、Studioを起動し直す案内と、Claude Codeは利用者が自分の契約で導入・ログインするものであることの告知を表示し、プロジェクト情報は表示しない（APIも呼ばない）。18歳以上・Studioの料金の告知は、Studioが運営者のサービスでなくなったため対象外（E01-06・E01-09はdeferred。年齢条件は利用者とAnthropicの契約で扱われる。`docs/planning/fallback-analysis.md`）。導入時の告知はE42-02 |

## 試験

`npm test`（Vitest、jsdom、Testing Library、axe-core、契約のMSWモック。モック以外への要求は失敗にする）。

- `test/home.test.tsx`: AT01（読み替え）・AT02・AT04、一覧・読込中・名前変更、100文字の名前、120件のページ送り、未知のアドレス
- `test/new-project.test.tsx`: AT03、名前未入力（仮名）、二重送信と失敗後の再送のidempotency key
- `test/session.test.ts`: 起動トークンの除去・交換、sessionStorageだけに置くこと
- `test/security.test.tsx`: canaryとメールアドレスがパッケージ内に無いこと、入力した秘密がURL・ストレージ・コンソール・画面に出ないこと、Studio以外のホストへ要求しないこと
- `test/routes.test.tsx`: route集約、エラー境界

`npm run build` はアプリを `dist/` へビルドし、studio-uiの検査でCSSレイヤ順を確かめ、Storybook（`stories/`、ホームの各状態と作成フォーム）をビルドする。

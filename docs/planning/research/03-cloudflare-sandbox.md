# 03. Cloudflare Sandbox・隔離・ネットワーク・料金・永続化 調査結果

調査日: 2026-12-09 / 調査者: 調査専任エージェント（実装・デプロイ・課金リソース作成は一切していない。clone内のコードは読んだのみで実行していない）

凡例: 【確認済】= 公式docsまたはリポジトリのソースを今回読んで確認。【推測】= 確認済事実からの推論。【未検証】= 一次資料で確認できなかった、または実機でしか確かめられない。

略記:
- `CF-SBX` = https://developers.cloudflare.com/sandbox/
- `CF-CTR` = https://developers.cloudflare.com/containers/
- `repo` = cloudflare/sandbox-sdk@61cac81b53334b314e4a4daf04486b9cee9b65c2

---

## 0. 最重要サマリ（設計を変える事実）

1. **Sandbox SDKは1.0で全面書き換え済み**。`@cloudflare/sandbox` 現行は **1.0.3**。設計書が暗黙に前提とする0.x系API（`getSandbox()`、`Sandbox`クラス、`exposePort()`、session、code interpreter、`sleepAfter`/`keepAlive`、`cloudflare/sandbox`完成イメージ）は**1.xには存在しない**。1.xは「自前のDurable Object + `ctx.container`（Containersネイティブ API）+ 小さなヘルパ3種（`Files` / `S3Mount` / `DirectoryBackup`）」という構成。
2. **非rootは隔離境界にならないと公式が明記**。デプロイ環境（`durable_object` scheduling policy）では「全プロセスがrootと同じLinux capabilityを持ち、ファイル権限は効かず、rootに戻れる」。設計書7節・E06-01の「非root」受入条件は、セキュリティ要件としては成立しない（ファイル所有者を変える意味しかない）。
3. **egressの原則denyとTLS非復号は両立しない**。`enableInternet: false` の場合、外に出られるのはWorkerのoutbound handlerが**interceptしたHTTP/HTTPSだけ**で、HTTPSのinterceptは**Cloudflareのエフェメラル CAによるTLS終端（=復号）**。SNIだけ見て素通しするpassthrough型allowlistは公式docsに存在しない。設計書29.2「TLSの復号や認証ヘッダ記録を行わない」かつ「egressは原則deny」を同時に満たす構成が、公式機能の範囲では見当たらない。
4. **公式のClaude Codeチュートリアルは設計書の認証モデルと正反対**。運営者のAI GatewayトークンをWorkerで注入、`claude --print`（非対話）、`--dangerously-skip-permissions`、root、`IS_SANDBOX=1`。利用者本人のサブスクリプションログイン（対話PTYでのOAuth）を扱う公式例は無い。
5. **「1 sandbox = 1 microVM」で、sandbox内部に隔離単位は無い**（session隔離は1.0で削除、「Separate sandboxes」に置換）。29.1のAgent/Execution分離は「別DO・別コンテナ」でしか実現できず、sandbox間の直接通信・共有FSの公式機能は無い（Worker経由の自作中継か、同一R2 prefixのs3fs mount）。
6. 一方で **PTY（`exec({pty})` + resize）、WebSocket転送、ワイルドカードホスト名によるpreview origin分離、R2への検証付きディレクトリbackup/restore、2 vCPU/8 GiB（`standard-3`）、30人同時** はいずれも公式機能・上限の範囲内。
7. 基盤の成熟度: sandboxが必須とする **`durable_object` scheduling policyは public beta**、**container snapshotも public beta**（APIと挙動が変わりうる）。「Cloudflareはinstanceが一定時間動き続けることを保証しない」と明記。

---

## 1. 確認した事実

### 1.1 バージョン・安定度

| 項目 | 事実 | 根拠 |
|---|---|---|
| npm現行版 | `@cloudflare/sandbox` `latest` = **1.0.3**（registry `time.modified` 2026-10-23）。dist-tags: `rc`=1.0.0-rc.2, `next`=0.13.0-next.830.1, `release-0-12-14`=0.12.14。license Apache-2.0。peerDependencies無し、dependenciesは `aws4fetch` 1.0.20 と `zod` 4.6.7 | `npm view @cloudflare/sandbox`（2026-12-09実行）、`repo:packages/sandbox/package.json` |
| 1.0の位置づけ | 「1.0.0 is a ground-up rewrite」「Moving from 0.12 is a migration, not a version bump」 | `repo:packages/sandbox/CHANGELOG.md:25-29` |
| 0.xの扱い | docsは `/sandbox/sdk/` 以下に「existing applications」向けとして残置。「Version 1.0 is a different library」「To start new work, refer to Sandboxes」。0.xソースは `v0` ブランチ。0.12.14が移行元の前提版 | CF-SBX `sdk/`、`repo:README.md`（Coming from 0.x） |
| scheduling policy | sandboxは `durable_object` policyを使用。**public beta**。`default` policyは **deprecated**。policyは作成後変更不可（別applicationの作り直し） | CF-CTR `configuration/scheduling-policy/`、CF-SBX トップ |
| snapshot | **public beta**。「The API and behavior may change」。betaの間は無料、GA時に料金発表 | CF-SBX `concepts/lifetime/`、CF-CTR `platform/pricing/` |
| プラン | Sandboxes / Containers / Dynamic Workers とも **Workers Paid plan必須** | CF-SBX トップ、CF-CTR トップ、`dynamic-workers/pricing/` |
| リポジトリのNode要件 | `engines.node >=24.11.0`、wrangler 4.152.0（リポジトリdevDependency）、examplesは `wrangler ^4.148.0`、`compatibility_date` 2026-09-15 | `repo:package.json`、`repo:examples/terminal-workspace/package.json:16`、`wrangler.jsonc:4` |

Containers製品そのもののGA/Beta表記は、今回取得したdocs本文からは「Beta」ラベルを確認できなかった（betaと明記されているのは `durable_object` policy、snapshot、inbound TCPの3点）。Containers本体がGAかどうかの明示的記述は【未検証】。

### 1.2 API（1.x）

`@cloudflare/sandbox` 自体の公開APIは3クラス + 2ゲートウェイのみ（`repo:packages/sandbox/src/index.ts:9-24`）:

- `Files` — コンテナ内ファイルのストリーム読み書き、`stat`/`lstat`/`mkdir`/`remove`/`rename`/`readDirectory`。Linux errnoを `SandboxFileError` として返す。パスの正規化・symlink拒否・ロックは**しない**（「Linux decides」）。`repo:docs/architecture.md`
- `S3Mount` / `S3Gateway` — S3互換bucket（R2含む）のprefixを `s3fs`(FUSE) でマウント。認証情報はWorker側が署名し、コンテナには渡らない。
- `DirectoryBackup` / `DirectoryBackupGateway` — ディレクトリ1つをR2の1オブジェクト（`tar+zstd/1`）へ保存・復元。

それ以外はすべて **Containersネイティブの `this.ctx.container`**（CF-CTR `api/durable-object-container/`）:

| 機能 | 1.xでの手段 | 備考 |
|---|---|---|
| 起動 | `container.start({ image, instance, env, entrypoint, enableInternet, containerSnapshot, labels })` | `durable_object` policyでは `image` か `containerSnapshot` が必須。`enableInternet` の**既定は false**。`instance` 既定は `lite` |
| コマンド実行 | `container.exec(argv[], { stdin, stdout, stderr, cwd, env, user, signal, pty })` | シェルを介さない。`start()`の`env`は`exec()`に継承されない（`PATH`のみ） |
| **PTY** | `exec(argv, { pty: true \| {cols, rows} })`、`ExecProcess.resize(cols, rows)`、`stdin`/`stdout`ストリーム | **公式サポートあり**。stderrはstdoutに結合固定。行末は`\r\n`に変換 |
| ブラウザ端末 | 公式ガイド「Open a terminal in the browser」+ `examples/terminal-workspace`。**xterm.js 6.0.0 + FitAddon ⇔ WebSocket ⇔ DO ⇔ `exec(["tmux","new-session","-A","-s",name], {pty})`** | 再接続はtmuxセッションで実現。SDK側の再接続・リプレイ機能は**無い**（0.xの `SandboxAddon` は削除、「Pattern」扱い） |
| ポート接続 | `container.getTcpPort(port).fetch(request)` | HTTP・WebSocket・生TCPを運ぶ。サーバは `0.0.0.0` でlistenが必要（`127.0.0.1`のみは到達不可）。`https:` URLは不可 |
| preview URL | **SDK機能としては無い**。Workerのルーティング（自作）で実現。`exposePort()`等は「Pattern」= 自分で書く | `sdk/migrate/api-map/` |
| プロセス管理 | **無い**。PID/出力/終了コードをファイルに書く自作パターン（`examples/process-workspace`） | architecture.md「platform does not provide yet」 |
| session | **削除**。`isolation` は「Separate sandboxes」に置換 | api-map |
| code interpreter | **削除**。IPython kernelを自前で動かすか、JSはDynamic Worker | api-map |
| git | **削除**。`exec(["git","clone",...])` | api-map |
| file watch | **削除**。`inotifywait -m` を `exec()` | api-map |
| 全FS snapshot | `container.snapshotContainer({name})` → `start({containerSnapshot})` | public beta。一覧・削除APIなし |
| ディレクトリbackup | `DirectoryBackup.backup({dir, exclude, gitignore, name})` / `restore()` / `delete()` | 後述1.6 |
| 停止 | `destroy(reason)`（即時、猶予なし）、`signal(n)`、`monitor()`（終了監視） | |
| idle | `setInactivityTimeout(ms)`（最大6時間） | 0.xの `sleepAfter` / `keepAlive` は無い |
| egress | `interceptOutboundHttp(addr, fetcher)` / `interceptAllOutboundHttp(fetcher)` / `interceptOutboundHttps(host, fetcher)` | 後述1.4 |
| inspect | `inspect()` → image参照とlabels | |
| WarmPool | **削除** | api-map |

### 1.3 隔離モデル

- 【確認済】各コンテナinstanceは**専用カーネル・専用ネットワークを持つmicroVM**で、他ワークロードと共有しない。イメージはそのVM内のLinuxコンテナとして動く。インターネットからのHTTPはWorker経由でしか到達しない。（CF-SBX トップ、`concepts/`）
- 【確認済】sandbox名 → Durable Object 1個 → コンテナ1個。`env.SANDBOX.getByName(name)`。**名前は認可ではない**（「It does not show who sent the request. Authenticate the caller in your Worker, and derive the sandbox name from that identity」）。名前やsnapshotの再利用は前利用者のファイルを渡す。（`concepts/security/`）
- 【確認済】**sandbox内は全共有**: 「Every process in a Container runs on the same Linux system. The processes can read the same files, see each other, and connect to the same localhost ports」「The sandbox is therefore the smallest unit of trust」。
- 【確認済】**非rootは境界にならない**: 「A separate Linux user does not keep a command away from files. In a deployed sandbox, every process has the same Linux capabilities as root, so file permissions do not restrict it, and it can switch back to root」。`exec()` の `user` オプションは「作成ファイルの所有者を決めるだけ」。`default` policyでは非rootにcapabilityが無いが、`default` はdeprecatedでsnapshot等も使えない。（`concepts/security/`、`api/durable-object-container/#exec` のCaution）
- 【確認済】ローカル（`wrangler dev` = Docker）では非rootにcapabilityが無く、**ローカルと本番で権限挙動が異なる**。「Code that works locally can fail after you deploy」。（CF-CTR `guides/local-dev/`、`repo:docs/testing.md`「Test in production」）
- 【確認済】ユーザー名前空間に関する記述はdocsに無い。【未検証】
- 【確認済】sandbox間の直接通信・共有ボリュームの機能はdocsに無い。sandbox Aからsandbox Bへは「Aのoutbound intercept → Worker → BのDO → `getTcpPort()`/`exec()`」という自作中継、またはR2の同一prefixを双方が `S3Mount` する方法のみ。【推測: 構成要素から組めるが公式パターンではない】
- 【確認済】SSH: `cf containers ssh` / `wrangler containers ssh` でCloudflareアカウントの書込権限者がコンテナに入れる。`ssh.enabled` の既定は **true**、`authorized_keys` に鍵が無ければ接続不可。`false` で完全無効化。

### 1.4 ネットワーク / egress

【確認済】（CF-CTR `configuration/outbound-traffic/`、`api/durable-object-container/`）

- `enableInternet` は**起動時に確定**し既定 `false`。`false` のとき「only traffic that an intercept handles can leave the container. Only HTTP and HTTPS traffic can be intercepted」。それ以外（他ポート、非HTTPプロトコル）は拒否（タイムアウト）。
- **DNSも外に出ない**: `false` のとき公開リゾルバは応答せず、interceptしたホスト名にだけプレースホルダアドレスを返す。「DNS cannot carry data out of the container」。`*` や `interceptAllOutboundHttp()` を登録すると全ホスト名が（存在しなくても）解決される。
- interceptの宛先は `WorkerEntrypoint`（outbound handler）。Workers runtime側で動き、bindingとsecretを持てる。allow/deny、ヘッダ注入、経路変更を任意コードで書ける。`props` でDO IDを渡しinstance単位のルールにできる。
- **HTTPS interceptはTLS終端**: 「an ephemeral CA file is created at `/etc/cloudflare/certs/cloudflare-containers-ca.crt`. The intercept terminates TLS with a certificate that this CA signs」。コンテナ側でCAを信頼ストアへ追加する必要があり（`NODE_EXTRA_CA_CERTS` / `REQUESTS_CA_BUNDLE` 等）、`start()` 前にintercept登録が必要。
- HTTPS interceptは既定443、`host:port` 指定可。「HTTPS requests to a bare IP address fail while a `*` intercept is registered」（`enableInternet:false`時）。HTTP interceptはIP・IP:port・CIDRも対象にできる。
- intercept entryは**1コンテナ128個**（ホスト名は2 entry消費、HTTP+HTTPS両方なら4）。実行中の削除不可（denyハンドラへ差し替え）。動的allowlistは `*` を1回登録しWorker内で判定するのが公式推奨。`S3Mount` / `DirectoryBackup` もentryを消費し、**catch-allより先に登録**しないと失敗する。
- 登録順: 具体ホスト名 → catch-all の順でないと具体側が無効。
- ハンドラは「intercept はTLS server nameで一致するが、request URLはコンテナが制御する `Host` ヘッダ由来」なので、資格情報注入前に毎回hostnameとprotocolの検査が必要。`redirect: "manual"` でリダイレクトをコンテナへ返す。
- `enableInternet: true` の場合、interceptでの拒否は「該当ホスト名へのHTTP/HTTPSと該当IP範囲へのHTTP」だけに効き、「all other connections reach the Internet directly, including connections on other ports」。**denylistは他ポート・他プロトコルを塞げない**。
- outbound handler経由のHTTP request bodyは**既定100 MiB上限**（サポート経由で引上げ申請）。
- deploy後も登録済みinterceptは残り、新バージョンのコードで動く。DO再起動後・コンテナ再起動後の再登録は必要（コンテナ停止でinterceptは消える）。
- `wrangler dev` でもoutbound interceptは動く（サイドカー + TPROXY）。

【未検証】
- `enableInternet: true` 時のプライベートIP・リンクローカル・メタデータ（169.254.0.0/16等）・Cloudflare内部への到達性。docsに記述なし。`false` 時は「interceptしたもの以外は拒否」の一般則でカバーされると読めるが、実測していない。
- outbound HTTPS intercept越しのWebSocket upgrade、HTTP/2、長時間ストリーム（SSE）の挙動。
- IPv6、DNS rebinding、redirectの負例（設計書29.2が要求する負例一式）。

### 1.5 Preview / ポート公開

【確認済】（CF-SBX `previews/`、`previews/serve-previews-on-their-own-hostnames/`、`repo:examples/preview-workspace`、`share-workspace`）

- コンテナに公開ポートは無い。WorkerがDO経由で `getTcpPort(port).fetch(request)` へ転送する。
- **自動発行のpreview URLは無い**。公式推奨は「**アプリが使っていない別ドメイン**」のワイルドカード: proxied `AAAA * → 100::` レコード + route `*.example-previews.com/*` + Workerがhostnameからsandbox名を取り出す。
- 証明書: Universal SSLは1階層目のサブドメイン（`ada.example-previews.com`）までを覆う。`ada.previews.example.com` のような2階層目は **Total TLS か advanced certificate が必要**。
- `workers.dev` ではサブドメインのワイルドカードが使えないため、origin分離には**自前ゾーンが必須**【推測: docsはカスタムドメイン前提の手順のみ示す】。
- セキュリティ注意（公式）: 同一親ドメイン配下だとアプリのcookie（`Domain=example.com`）がpreviewへ届く。preview同士も `Domain=<preview domain>` のcookieを共有しうるので、host-only cookieにし「preview hostnameに届いたcookieを信用しない」。管理ルートはpreview hostnameに置かない。「Authenticate preview visitors on the preview hostname, and do not send your application session cookie there」。
- トークン付きURL: `share-workspace` 例は0.12互換形式 `https://<port>-<name>-<token>.<PREVIEW_DOMAIN>/`。tokenは `crypto.getRandomValues` 生成・定数時間比較で、**認可は自作コード**。カスタムtokenは1〜16文字。DNSラベル63文字上限に注意。（`repo:examples/share-workspace/src/index.ts:7,405-415`）
- HMR: `preview-workspace` 例はVite dev serverを `standard-1` / `enableInternet:false` で動かし「Edits hot-reload」と記載。WebSocketは `getTcpPort().fetch()` が運ぶ（`repo:docs/architecture.md`「already streams bodies, carries WebSockets」）。Viteの `allowedHosts`/HMR host設定の要否は例のアプリ設定側で、今回は詳細未読【未検証: 実ブラウザでのHMR・Origin検査】。
- コンテナ内サーバは平文HTTPのみ（TLSはCloudflare側）。
- quick tunnel（`cloudflared`、`trycloudflare.com`）は `enableInternet: true` が必要で、Workerを**迂回**して誰でも到達できる。

### 1.6 永続化・ライフサイクル

【確認済】（CF-SBX `concepts/lifetime/`、`reference/directory-backups/`、`reference/s3-mounts/`、CF-CTR `guides/snapshots/`、`platform/limits/`）

- **ディスクは揮発**。instance停止でプロセスもファイルも消え、次の `start()` はイメージかsnapshotから始まる。DO storage（SQLite）は残る。
- instanceが動き続ける条件: DOがactive（request処理中、alarm実行中、response streaming中、**`accept()` したWebSocketを保持中**）。DOがinactiveになってから `setInactivityTimeout()` の時間（**最大6時間**）だけ継続。未設定なら直後に停止。
- **コンテナ内で動くコードはactivityに数えない**。ビルドやエージェント処理中でもrequestが無ければ止まる → DO alarm（例: 毎分）で延命するのが公式パターン。
- **ブラウザ端末のWebSocketは「nobody typesでも」sandboxを動かし続ける**（公式明記）。hibernation APIは使えない（tmuxクライアントのprocess handleを失うため）。
- inactivity timeoutは**DO再起動で失われる**（deploy後やalarm間のeviction後）。constructorで `running` を見て再設定するのが必須パターン。
- 停止要因: inactivity timeout / `destroy()` / メインプロセス終了 / **プラットフォーム事象（サーバ再起動等）。「Cloudflare does not guarantee that an instance runs for a set time」**。
- 停止時: timeoutでは全プロセスにSIGTERM後まもなく停止（猶予の長さ不明示）。`destroy()` は即時。「Do not rely on a SIGTERM handler to finish work」。**停止時にDOは起こされない**（`monitor()` はDOがメモリにある間、最大15分だけ有効）。
- deploy: 実行中instanceは継続し、旧image・旧env・旧entrypointのまま。新imageは次回起動から。rolloutはsandboxを置換しない。
- **snapshot（全ルートFS）**: メモリ・プロセス・別マウントは含まない。最大20 GB。**30日TTL**（作成または最後のrestoreから。restoreで更新、カスタムTTL不可）。**一覧・削除APIなし**、ダッシュボードにも出ない。**作成時のimageに紐づき別imageへ移植不可**。jurisdiction選択不可。
- **DirectoryBackup（R2）**: ディレクトリ → R2の1オブジェクト。**別image・新imageへ復元可**。コンテナはWorker内ゲートウェイ経由で「その操作のオブジェクト1個」にしか触れず、R2資格情報もインターネットも不要。record（`id, dir, size, sha256, format, name`）はプレーンデータで**保存・一覧・期限管理はアプリ責務**。
  - `exclude` は `.gitignore` 構文、`gitignore: true` で内部の `.gitignore` も適用。否定パターン（`!keep.log`）がテストに存在（`repo:crates/sandbox-tools/src/directory_backup/tests.rs:175`、`ignore` crate 0.4使用）。
  - symlinkは**追跡せずリンクとして保存**。別ファイルシステム（マウント点）へは入らない。`.git` は除外しない限り含む。setuid/setgid、xattr、ソケット等は保存しない。
  - **整合性は保証しない**: 「reads the directory while processes can still change it, and it does not detect changes ... consistent only when no process writes to dir while it runs」。
  - restoreは隣に展開→サイズとSHA-256を照合→**atomic rename**で置換。失敗時は対象を変更しない。作業ディレクトリやopen中ファイルを持つプロセスは古い側を見続ける。新旧2つ分の空き容量が必要。
  - 1コンテナ内でbackup/restoreは直列。タイムアウト・リトライなし。DO再起動で結果は失われる（multipart uploadの残骸はR2 lifecycle ruleで掃除）。
  - 上限: 圧縮後 約156 GiB。**サイズ上限・件数上限を指定するオプションは無い**。
  - ローカル（`wrangler dev`）ではimageに含まれるディレクトリのrestoreが `EXDEV` で失敗する。
- **S3Mount（FUSE / s3fs）**: R2 bindingでは**マウント不可**（R2 S3エンドポイント + R2 APIトークンが必要。トークンはWorker secretに置く）。ローカルディスクとは挙動が異なる: ファイルロック・ハードリンク・所有権・パーミッション・atomic replaceが期待通り動かない、メタデータを既定900秒キャッシュ（他クライアントの変更が見えない/切り詰められる）。snapshotに含まれない。「mount pathに到達できる全プロセスがprefixへ全許可操作を実行可能」。

### 1.7 制限

【確認済】（CF-CTR `platform/limits/`。「defaults and can be increased」）

| Instance type | vCPU | Memory | Disk |
|---|---|---|---|
| lite | 1/16 | 256 MiB | 2 GB |
| basic | 1/4 | 1 GiB | 4 GB |
| standard-1 | 1/2 | 4 GiB | 8 GB |
| standard-2 | 1 | 6 GiB | 12 GB |
| **standard-3** | **2** | **8 GiB** | 16 GB |
| standard-4 | 4 | 12 GiB | 20 GB |

- カスタムinstance type可（`{vcpu, memoryMib, diskMb}`、最小 1/16 vCPU / 256 MiB / 2 GB）。
- アカウント上限: instance当たり 4 vCPU / 12 GiB / 20 GB、**同時メモリ 60 TiB、同時vCPU 15,000、同時ディスク 300 TB**、image総量 50 GB、imageサイズ = instanceディスク容量まで。
- `durable_object` policyは `max_instances` **非対応**（同時数の上限はアプリ側で制御するしかない）。
- 環境変数: 1個16,000バイト、合計640,000バイト。
- cold start: 「often in the 1-3 second range, but dependent on image size and code execution time」。code-server・Claude Code・Python/uv・Node入りの大型imageでの実測値は【未検証】。
- imageは `linux/amd64`。`durable_object` policyは**Docker Hub等の外部registryを直接参照できない**（Dockerfileビルドか、Cloudflare managed registryのdigest固定参照 `registry.cloudflare.com/<ACCOUNT_ID>/<REPO>@sha256:<DIGEST>`）。`ctx.container.images` はdeploy時に**digest固定参照**へ解決される。
- 配置: DOとコンテナは同一ロケーションとは限らない。リージョン指定は `durable_object` policyではアプリ単位で不可、DO namespaceのjurisdictionで制御。jurisdictionはimage・snapshotの保存場所を決めない。
- Workers: isolateメモリ128 MB（`exec().output()` は全出力をDOメモリに載せるので大出力はストリームで読む）。

設計候補との照合:
- 「2 vCPU / 8 GiB」= `standard-3` そのもの。**上限内**。
- 「30人同時」= 60 vCPU / 240 GiB / 480 GB。**既定上限の1%未満**。Agent/Execution/Verificationに分割して3倍になっても余裕。
- 「プロジェクト保存上限500 MiB」はプラットフォームが強制しない（アプリ実装）。
- 「連続4時間」はinactivity timeout最大6時間の範囲内だが、**稼働継続の保証は無い**。

### 1.8 料金（取得日 2026-12-09、USD、公式料金表。確定値として扱わないこと）

**Containers**（CF-CTR `platform/pricing/`）: 実行中10 ms単位で課金。Workers Paid（$5/月）に含まれる枠を超えた分:

| 資源 | 含まれる枠/月 | 超過単価 | 課金基準 |
|---|---|---|---|
| Memory | 25 GiB-hours | $0.0000025 / GiB-秒 | **確保量**（instance type） |
| CPU | 375 vCPU-minutes | $0.000020 / vCPU-秒 | **実使用量** |
| Disk | 200 GB-hours | $0.00000007 / GB-秒 | **確保量** |
| Egress | NA/EU 1 TB、その他 500 GB | $0.025/GB（NA/EU）、$0.05/GB（Oceania/韓国/台湾）、$0.04/GB（その他=日本はここと推測） | R2へのegressも課金対象 |

- idleでも動いていればメモリとディスクは課金（「An idle instance is still billed」）。停止後は非課金。
- snapshotはbeta中無料（GA時に料金発表）。

**概算式（standard-3、1ユーザー、T秒、平均CPU使用率 u）**:

```
cost = 8 GiB × T × 0.0000025  +  16 GB × T × 0.00000007  +  2 vCPU × u × T × 0.000020
```

T = 4時間 = 14,400秒 の場合:
- メモリ: 8 × 14,400 × 0.0000025 = **$0.288**
- ディスク: 16 × 14,400 × 0.00000007 = **$0.016**
- CPU: 2 × u × 14,400 × 0.00002 = **$0.576 × u**（u=0.25で$0.144、u=1.0で$0.576）
- 1人4時間: **$0.30（u=0）〜 $0.88（u=1）**
- **30人 × 4時間: 約 $9.1 〜 $26.4**（含まれる枠 メモリ25 GiB-h≒$0.23 / CPU 375 vCPU-min≒$0.45 / ディスク200 GB-h≒$0.05 を差し引く前）

Agent環境を別コンテナ（例 `basic`: 1/4 vCPU, 1 GiB, 4 GB）で追加する場合の上乗せ: 1人4時間あたり最大 $0.036 + $0.004 + $0.072 = **約$0.11**。Verification runnerは実行時間分だけ同式で加算。

**Durable Objects**（`durable-objects/platform/pricing/`）: Requests 100万/月込み + $0.15/100万、Duration 400,000 GB-s/月込み + $12.50/100万 GB-s。**`accept()` したWebSocketは接続中ずっとduration課金**（端末はhibernation不可）。128 MB × 14,400 s ≒ 1,843 GB-s/人・4h、30人で約55,300 GB-s（月枠内）。受信WebSocketメッセージは20:1でrequest換算（キーストロークがメッセージになる）。SQLite storage: rows read 250億/月込み、rows written 5,000万/月込み + $1.00/100万、5 GB-month込み + $0.20/GB-month。

**R2**（`r2/pricing/`）: Standard $0.0185/GB-month、Class A $4.50/100万、Class B $0.36/100万、インターネットへのegress無料。無料枠 10 GB-month / Class A 100万 / Class B 1,000万。ただし**コンテナ→R2の転送はContainers egressとして課金**。

**D1**（`d1/platform/pricing/`）: rows read 250億/月込み + $0.001/100万、rows written 5,000万/月込み + $1.00/100万、storage 5 GB込み + $0.75/GB-month。

**Queues**（`queues/platform/pricing/`）: 100万operations/月込み + $0.40/100万。

**Workers Standard**: 1,000万requests/月込み + $0.30/100万、CPU 3,000万ms込み + $0.02/100万ms。outbound handlerの実行もWorkerのrequest/CPUとして発生する【推測】。

**Dynamic Workers**: 1,000 unique/月込み + $0.002/個・日、request/CPUはWorkers Standard。**Workers for Platforms**: $25/月、2,000万requests込み、scripts 1,000込み + $0.02/個。

**Workers Logs**: Containersのログは Workers Logs と同率で課金。

### 1.9 Dockerイメージ

【確認済】

- 1.xに「完成済みsandboxイメージ」は**無い**。`docker.io/cloudflare/sandbox:<VERSION>` は **`/usr/local/bin/sandbox-shim` だけを含むdonor image**（1.0.0未満のtagは0.x用の完成イメージ）。（`repo:images/sandbox-tools/DOCKER_HUB.md`）
- 自前の `linux/amd64` イメージに `COPY --from=docker.io/cloudflare/sandbox:<VERSION> /usr/local/bin/sandbox-shim /usr/local/bin/sandbox-shim`。**tagはインストールした `@cloudflare/sandbox` のバージョンと一致させる**（CIの `check-versions` が全exampleで強制）。shimは静的リンクでglibc/musl不問。
- `nodejs_compat` フラグ必須。`ctx.exports` は compatibility date 2025-11-17以降。
- Cloudflare管理イメージ `cloudflare/debian-trixie`（`node:24.20.0-trixie-slim` をdigest固定）が `durable_object` policyで使える。Python、Git、curl、jq、unzip、ps等は**含まない**。
- メインプロセスが終了するとinstanceが止まるため、例は `CMD ["sleep", "infinity"]`。
- 公式Claude Code例のDockerfile: `node:26-bookworm-slim` + `bash ca-certificates git ripgrep` + `npm install --global @anthropic-ai/claude-code@2.1.280`（docs側は `@2.1.308`、`node:24-trixie-slim`）+ shim。postinstallがネイティブバイナリを配置するのでscriptsを無効にしない。（`repo:examples/coding-agents/claude-code/Dockerfile`）
- **code-server を入れる公式手順は1.x docs・examplesに無い**。Python/uvも同様（Python実行ガイドはあるがuv手順は未確認）。【推測: Dockerfileに通常の手順で追加し、`getTcpPort(8080)` で転送する構成になる】
- S3Mountを使うなら `fuse3` と `s3fs` をimageに追加。
- deployにはローカルDockerが必要（`wrangler deploy` がビルド・push）。

### 1.10 Claude Codeの公式チュートリアル / example

【確認済】（CF-SBX `coding-agents/claude-code/`、`get-started/build-a-coding-agent-runner/`、`repo:examples/coding-agents/claude-code`、`runner/outbound.ts`、`runner/sandbox.ts:199-206`）

- **認証は運営者のAPIキー系のみ**: AI Gateway（Unified Billingクレジット、またはprovider keyとして保存したAnthropic API key）。Workerが `AI_GATEWAY_TOKEN` を `cf-aig-authorization` ヘッダとして注入。コンテナには `ANTHROPIC_API_KEY: "provided-by-worker"` という**プレースホルダ**と `ANTHROPIC_BASE_URL`（gateway）だけを渡し、Worker側で `x-api-key` を削除する。
- **サブスクリプション（claude.aiログイン / OAuth）を使う公式例は無い**。対話ログインの記述も無い。
- 実行形態: `claude --print --output-format stream-json --verbose --dangerously-skip-permissions --no-session-persistence --model <MODEL> -- <prompt>`。**非対話**。`IS_SANDBOX=1`（rootで権限スキップを許すため）、`CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1`。
- ネットワーク: `enableInternet: false` + `interceptOutboundHttps("*", outbound)`。許可は `gateway.ai.cloudflare.com`（自アカウント/gatewayのパスのみ）と `github.com` の2ホスト。他は403。「The agent runs without its own permission prompts or sandbox. The Container is the sandbox」。
- instanceは `standard-1`、inactivity timeout 30分、タスク実行中は毎分alarmで延命。
- 「Authenticate in production. Anyone who can reach this Worker can spend your AI Gateway budget」。
- 別系統: Claude Managed Agents（Anthropic側がagent loopを実行し、Cloudflareアカウント内のsandboxへコマンドを送る）のテンプレートは `cloudflare/claude-managed-agents` 別リポジトリ。今回は未clone・未読。

### 1.11 ローカル開発・CI

【確認済】（CF-CTR `guides/local-dev/`、`repo:docs/testing.md`、`repo:.github/workflows/`）

- `wrangler dev` / `cf dev` にはDocker互換エンジン（Docker Desktop、Colima等）が必須。Dockerfileからビルドまたはpull。
- ローカルと本番の差（公式明記）: 非rootのcapability、hostname長（本番は64文字）、Workerリロードでコンテナが破棄される、`max_instances` 不適用、`DirectoryBackup.restore()` の `EXDEV`、FUSEはrootfulなLinux Dockerでは既定で不可（macOS/WSLのVM内Docker、rootless Dockerは可）。
- outbound interceptはローカルでも動く。
- SDKリポジトリ自身のCI: ユニットテストはNode上でテストダブルを使う（workerd上ではない）。shimはDockerビルド内でテスト。**実プラットフォームの検証は「PRごとにexampleを一意名で実デプロイ→HTTPでsmoke→Workerとcontainer applicationを削除」**（`pr-privileged.yml`）。「Local tests cannot show everything a deployed sandbox does」。
- 既知の落とし穴: `wrangler delete` はWorkerを消してもcontainer applicationを残す（workers-sdk#16008）。`wrangler containers delete <ID>` と `containers images delete` が別途必要。

### 1.12 Verification Sandbox（29.3）・共有実行面（29.13）に使える構成要素

【確認済の構成要素】
- 1つの設定ファイルに複数のcontainer application / DOクラスを定義でき、クラスごとに別image map・別instance type・別egress方針を持てる。
- `images` はdeploy時にdigest固定参照へ解決される → 「検査器イメージは管理側固定digest」に適合。`inspect()` で起動imageを取得可（snapshot起動時は空文字）。
- `enableInternet: false` + intercept無し = 完全オフライン実行（DNSも不可）。
- `DirectoryBackup` recordの `sha256` と `size` はrestore時に必ず照合される → 「不変snapshot + SHA-256」の入力搬送に使える。ただしこれは**アーカイブ全体のハッシュ**で、設計書が求める「canonical manifest（ファイル単位）」ではない。
- `Files` API でWorker側から入力を書き込み、`exec()` の `exitCode` / stdoutストリームを**管理側が直接観測**できる（runner内のJSONを信頼の根にしない設計と整合）。
- 静的検査器を「対象コードをimport/実行しない」形で動かす場所として、別コンテナまたは Dynamic Worker（`globalOutbound: null`）が候補。
- 共有実行面: 別DOクラス・別image・別ホスト名（別ゾーン）で、固定revisionのbackupをrestoreしてbuild済みアプリだけを起動、`getTcpPort()` の転送先ポートを1つに固定。期限・失効・アクセス上限はDO storage + alarmで自作。Workers for Platforms / Dynamic Workersは「利用者アプリがWorkersで動く形（Hono等）にbuildできる場合」の代替候補【推測: 生成アプリがHono/Workers互換なら、コンテナを使わない共有面のほうが安価で攻撃面も狭い】。

【制約】
- runnerが任意コードを動かす以上、runnerコンテナ内のファイルはすべて書換え可能（rootと同権限）。検査器と証跡確定経路を任意コードから守るには、**検査器をrunnerと別コンテナ（または Worker 側）に置く**しかない。

---

## 2. 根拠となる公式資料（確認日はすべて 2026-12-09）

取得方法: `https://developers.cloudflare.com/sandbox/llms-full.txt`（1.49 MB）と `https://developers.cloudflare.com/containers/llms-full.txt`（0.55 MB）、および各ページを `Accept: text/markdown` で取得して読解。

| 資料 | URL |
|---|---|
| Sandboxes トップ | https://developers.cloudflare.com/sandbox/ |
| Choose a sandbox environment | https://developers.cloudflare.com/sandbox/concepts/ |
| Sandbox lifetime | https://developers.cloudflare.com/sandbox/concepts/lifetime/ |
| Sandbox security | https://developers.cloudflare.com/sandbox/concepts/security/ |
| Open a terminal in the browser | https://developers.cloudflare.com/sandbox/commands/open-a-terminal-in-the-browser/ |
| Preview a web application | https://developers.cloudflare.com/sandbox/previews/ |
| Serve previews on their own hostnames | https://developers.cloudflare.com/sandbox/previews/serve-previews-on-their-own-hostnames/ |
| Credentials and network access | https://developers.cloudflare.com/sandbox/network/ |
| Run coding agents / Run Claude Code in a sandbox | https://developers.cloudflare.com/sandbox/coding-agents/ ・ https://developers.cloudflare.com/sandbox/coding-agents/claude-code/ |
| `@cloudflare/sandbox` reference（Requirements） | https://developers.cloudflare.com/sandbox/reference/ |
| DirectoryBackup API | https://developers.cloudflare.com/sandbox/reference/directory-backups/ |
| S3Mount API | https://developers.cloudflare.com/sandbox/reference/s3-mounts/ |
| Sandbox SDK 0.x / Migrate / API map | https://developers.cloudflare.com/sandbox/sdk/ ・ https://developers.cloudflare.com/sandbox/sdk/migrate/ ・ https://developers.cloudflare.com/sandbox/sdk/migrate/api-map/ |
| Durable Object Container API | https://developers.cloudflare.com/containers/api/durable-object-container/ |
| Handle outbound traffic | https://developers.cloudflare.com/containers/configuration/outbound-traffic/ |
| Scheduling Policies | https://developers.cloudflare.com/containers/configuration/scheduling-policy/ |
| Limits and Instance Types | https://developers.cloudflare.com/containers/platform/limits/ |
| Containers Pricing | https://developers.cloudflare.com/containers/platform/pricing/ |
| Lifecycle of a Container / Placement | https://developers.cloudflare.com/containers/concepts/architecture/ ・ https://developers.cloudflare.com/containers/concepts/placement/ |
| Local Development | https://developers.cloudflare.com/containers/guides/local-dev/ |
| Use snapshots | https://developers.cloudflare.com/containers/guides/snapshots/ |
| Image Management | https://developers.cloudflare.com/containers/guides/image-management/ |
| Durable Objects pricing / limits | https://developers.cloudflare.com/durable-objects/platform/pricing/ ・ https://developers.cloudflare.com/durable-objects/platform/limits/ |
| R2 / D1 / Queues pricing | https://developers.cloudflare.com/r2/pricing/ ・ https://developers.cloudflare.com/d1/platform/pricing/ ・ https://developers.cloudflare.com/queues/platform/pricing/ |
| Workers pricing / limits | https://developers.cloudflare.com/workers/platform/pricing/ ・ https://developers.cloudflare.com/workers/platform/limits/ |
| Dynamic Workers pricing | https://developers.cloudflare.com/dynamic-workers/pricing/ |
| Workers for Platforms pricing | https://developers.cloudflare.com/cloudflare-for-platforms/workers-for-platforms/reference/pricing/ |
| npm registry | `npm view @cloudflare/sandbox version dist-tags license time.modified` |

SSHページは `containers/llms-full.txt` 内の「SSH」節で確認（個別URLは未確認）。changelogページは個別に取得していない（バージョン履歴はリポジトリの `CHANGELOG.md` とnpm dist-tagsで確認）。

---

## 3. 参照したリポジトリのcommit SHA

| リポジトリ | ブランチ | 完全SHA | commit日時 | 備考 |
|---|---|---|---|---|
| https://github.com/cloudflare/sandbox-sdk | `main` | `61cac81b53334b314e4a4daf04486b9cee9b65c2` | 2026-11-02T14:29:23Z | shallow clone（depth 1）。HEADのcommit subjectは「Bump the openai-agents-api group (#1041)」。LICENSE = Apache-2.0 |

clone先: `<scratch>/repos/sandbox-sdk`

読んだ主なファイル: `README.md`、`package.json`、`packages/sandbox/{package.json,CHANGELOG.md,src/index.ts}`、`docs/{architecture.md,testing.md}`、`images/sandbox-tools/DOCKER_HUB.md`、`crates/sandbox-tools/Cargo.toml`、`examples/{terminal-workspace,preview-workspace,share-workspace,outbound-workspace}/README.md` と各 `src/index.ts` のgrep、`examples/coding-agents/{README.md,claude-code/README.md,claude-code/Dockerfile,runner/outbound.ts,runner/sandbox.ts}`、`.github/workflows/`（ファイル名のみ）。

未読: `v0` ブランチ（0.xソース）、`cloudflare/claude-managed-agents`、`templates/devin`、`templates/openai-agents-api`、`docs/shim-protocol.md`、`docs/s3-mount-design.md`、`package-lock.json` の中身、workflowのYAML本文。

---

## 4. 技術的な制約

1. **sandbox内に信頼境界は作れない**。UID・ファイル権限・別プロセスは無効（全プロセスがroot相当capability）。境界は「コンテナ（microVM）単位」だけ。
2. **egress制御はHTTP/HTTPSのinterceptのみ**。HTTPSの選択的許可にはTLS終端が必須。非HTTPプロトコル（SSHでのgit、生TCP、UDP）は `enableInternet:false` では一切出られない。
3. **`enableInternet` は起動時固定**。ログイン時だけ開けて後で閉じる、という切替はコンテナ再起動（=ディスク消失、要backup/restore）を伴う。
4. **intercept entry 128個・削除不可・登録順依存**。`S3Mount` / `DirectoryBackup` はcatch-allより先に登録が必要で、順序を誤るとコンテナ再起動が必要。
5. **ディスク揮発 + 稼働時間の保証なし + 停止時にDOが起こされない**。「停止時保存」はプラットフォームのフックでは実現できず、定期保存（alarm）と明示停止フローでしか担保できない。SIGTERMハンドラに頼れない。
6. **idle判定は自作が必要**。端末WebSocketが開いている限りinstanceは止まらない。逆にWebSocketが無ければコンテナ内の処理中でも止まる。プラットフォームのinactivity timeoutは「DOへの入力が無い時間」であり、設計書の「長時間テストやAI処理の活動を考慮したアイドル判定」とは別物。
7. **プロセス管理・再接続可能な端末・readiness判定・preview URL発行・snapshot一覧/削除はSDKに無い**。すべてアプリ実装（公式exampleが雛形）。
8. **snapshotは全ルートFS・image固定・30日TTL・削除API無し・beta**。秘密を含みうるディスク全体が30日間消せない形で残る。
9. **DirectoryBackupは書込中の整合性を保証しない**。サイズ・件数上限のオプションも無い。allowlistは `.gitignore` 否定パターンで表現する必要がある。
10. **S3Mountはローカルディスク意味論でない**（ロック、atomic rename、900秒メタデータキャッシュ）。Git作業ツリーやnode_modules、SQLiteファイルの置き場には不適。R2 APIトークン（binding不可）が必要。
11. **preview origin分離には自前ゾーンとワイルドカードDNS/route/証明書が必須**。2階層目サブドメインはTotal TLSかadvanced certificate（追加費用の可能性）。
12. **`max_instances` が無い**。同時稼働数・予算の上限は管理プレーン（D1/DO）で原子的に予約するしかない。
13. **外部registry直接参照不可**、`linux/amd64` のみ、deployにローカルDocker必須。
14. **ローカルと本番で権限・FUSE・restore・hostnameの挙動が異なる**。セキュリティ負例試験は実デプロイでしか意味を持たない。
15. **beta依存**: `durable_object` policy と snapshot はpublic beta。scheduling policyは不変で、変更はapplication作り直し＝全instance置換。
16. **`exec()` の結果不確定性**: launch確認前のrejectでは「起動していない/実行中/完了済み」が区別できない。非冪等コマンドの自動リトライ禁止。`kill()`/`signal` は直接の子にしか届かず、孫プロセスは残る。
17. **outbound handler経由のrequest bodyは100 MiB上限**（大きなupload、git push、パッケージpublish等に影響）。
18. Workerのメモリ128 MB。`output()` の全量バッファはDOを落としうる。

---

## 5. 未検証事項

実機・追加資料でしか確かめられないもの。**今回は一切デプロイしていないため、動作に関する記述はすべてdocs/ソースの記載に基づく。**

- U1. 対話モードのClaude Code（TUI）を `exec({pty})` + tmux + xterm.js で動かしたときの描画、日本語IME、UTF-8、Ctrl-C、resize、再接続。
- U2. Claude Codeのサブスクリプションログイン（ブラウザでのOAuth → コード貼付）が、`enableInternet:false` + HTTPS intercept（TLS終端 + 独自CA）下で成立するか。Claude Codeが独自CAを受け入れるか（`NODE_EXTRA_CA_CERTS`）、必要なホスト名一覧、WebSocket/SSE/HTTP2の要否。
- U3. `enableInternet:true` 時のプライベートIP / リンクローカル / メタデータ / 他コンテナ / Cloudflare内部への到達性。
- U4. outbound HTTPS intercept越しのWebSocket、長時間ストリーム、大きなdownload（npm/uvのパッケージ取得）の速度と安定性、100 MiB上限の実影響。
- U5. code-serverをコンテナで動かし、`getTcpPort()` + ワイルドカードホスト名経由で使えるか（WebSocket、拡張機能、認証、パス書換え、Service Worker）。公式例なし。
- U6. Vite HMRの実ブラウザ動作と、Workerでの `Origin` 検査の実装可否。
- U7. 大型image（Claude Code + code-server + Node + Python + uv + build tools）でのcold start（設計目標 p95 90秒）、imageサイズ、30並列起動時の所要時間と失敗率。
- U8. inactivity timeout時のSIGTERMから停止までの猶予秒数。プラットフォーム起因の停止頻度（4時間連続稼働の実績）。
- U9. DirectoryBackupの否定パターンによるallowlist表現が実際に意図通り動くか（テストに `!keep.log` があることのみ確認）。500 MiB級の所要時間。
- U10. ユーザー名前空間、seccomp、`/proc` の可視範囲、コンテナ内からのVMメタデータ取得可否。
- U11. Containers本体のGA/Beta表記、SLA、`durable_object` policyのGA時期、snapshotのGA後料金。
- U12. 日本のegress単価区分（「Everywhere Else $0.04」と推測）、outbound handler経由トラフィックのegress課金有無、DOとコンテナが別ロケーションの場合のレイテンシ。
- U13. コンテナが実際に配置されるロケーション（日本の利用者に対する端末遅延）。
- U14. 0.x（0.12.14）のサポート終了時期。
- U15. `cloudflare/claude-managed-agents` の内容と、Anthropic側の利用条件（他の調査担当の領域）。
- U16. Agents SDKの「Sandbox tool」（`/agents/tools/sandbox/`）の内容。未読。

---

## 6. 設計書v0.10との矛盾・不成立リスク

| # | 設計書の記述（節・要求ID） | 現行の事実 | 重大度 |
|---|---|---|---|
| C1 | 7節「イメージ：非root」、8節「非root、ネットワーク制御…検証後に限り」、E06-01受入「固定digest、**非root**、health…」 | デプロイ環境では全プロセスがroot相当capability。`user` 指定は所有者を変えるだけで制限にならない（公式Caution）。29.1は既に「非root…を隔離境界とみなさない」としており、**7節・E06-01の受入条件が29.1と事実の両方に対して古い** | 高 |
| C2 | 29.2（SEC-02）「TLSの復号や認証ヘッダ記録を行わない」かつ「実行環境のegressは原則deny、許可先と用途を版管理」 | 原則denyでHTTPSを通す唯一の公式手段はTLS終端（Cloudflare CA）。Anthropic向け通信を許可するとStudioのWorkerが平文（認証コード・トークン・プロンプト）を扱える位置に入る。復号を避けるには `enableInternet:true` しかなく、その場合は原則denyが成立しない（他ポート・他プロトコルが素通し）。**両立する構成が公式機能に無い** | **ブロッカー** |
| C3 | 8節「資格情報の収集・保存・仲介なし」「既存認証方式をすべて維持」、29.2「通信仲介が規約上の資格情報仲介に該当しないか確認」 | C2の通り、egress制御を掛けると技術的に仲介位置に立つ。記録しない実装は可能だが「復号しない」は不可。公式exampleは逆に「Workerが資格情報を注入する」方式で、利用者本人の資格情報をコンテナに置く前提ではない | **ブロッカー**（規約判断と結合） |
| C4 | 4節図・7節「公式Claude CodeのPTY」「既存CLIの認証画面をそのまま利用」、E02-01 | PTY自体は公式サポート。しかし**対話Claude Code + 本人サブスクリプションログインの公式例は無く**、公式例は非対話・運営者APIキー・権限スキップON。設計の中核ユースケースは未実証領域 | 高 |
| C5 | 8節・29.1「権限スキップは既定OFF」 | 公式例は `--dangerously-skip-permissions` + `IS_SANDBOX=1` + rootを前提に「コンテナがsandbox」と位置づける。権限プロンプトONの対話運用は公式パターン外（矛盾ではないが、公式例を流用できない） | 中 |
| C6 | 29.1「Agent環境とExecution環境を別の信頼領域」「revision付きの限定ファイル同期、コマンド実行契約」 | 別sandbox（別DO・別コンテナ）にすれば**VM境界で分離可能**。ただしsandbox間通信・共有FSの公式機能は無く、Worker中継を全て自作。さらにClaude Codeは自分のコンテナ内でBash/ファイル編集を行う設計で、**ツール実行を別コンテナへ委譲する公式の仕組みはCloudflare側には無い**（Claude Code側の機構の有無は他担当領域）。Agent側でBashが動く限り、Agentコンテナ内の資格情報は同コンテナの任意コードから読める（設計書自身が指摘済み、公式security文書も同趣旨） | 高（成立性未確定） |
| C7 | 4節図「共有プロジェクトFSのみがCLI・IDE・開発サーバの共通対象」 | Agent/Executionを分けると共有FSは無い。s3fs mountは意味論が弱く（900秒キャッシュ、atomic rename不可）作業ツリーに不適。4節図は単一sandbox前提で、29.1の分離案と両立しない | 高 |
| C8 | 7節「アイドル10分」、29.14「idle10分」「長時間テストやAI処理の活動を考慮してアイドル判定」 | プラットフォームのinactivity timeoutはDOへの入力基準。端末WebSocketが開いていれば無期限に稼働（課金）、閉じていれば処理中でも停止。設計の意図するidleは**全て自作**（入出力活動の計測 + alarm + 明示 `destroy()`） | 中 |
| C9 | 7節「連続4時間」「終了処理は保存検証完了後に停止」、12.1「停止時保存」、29.5「定期保存RPO 5分」 | 稼働継続は保証されず、プラットフォーム起因の停止ではDOが起こされず保存機会が無い。SIGTERM頼みも不可。**「停止時保存」は明示停止経路でのみ成立**し、突然停止時の損失は最大でRPO分 | 中 |
| C10 | 29.5（PER-01）「ディスク全体snapshotは禁止を既定」「明示allowlist方式」 | プラットフォームのsnapshotは全ルートFS・削除API無し・30日保持で、禁止方針と衝突（使わなければ矛盾しない）。DirectoryBackupは除外リスト方式（gitignore構文）で、allowlistは否定パターンで組む必要があり未検証 | 中 |
| C11 | 29.5「書込を停止または排他を取得→…整合snapshot」「サイズ・件数・展開先制限」、8節「symlinkの追跡禁止、サイズ・件数…制限」「ZIP bomb」 | DirectoryBackupは書込中の整合を保証せず、サイズ・件数制限オプションも無い（symlinkは追跡しない点は適合）。排他・事前のサイズ/件数検査・内容検査はアプリ実装が必要。sha256はアーカイブ単位で、設計のcanonical manifest（ファイル単位digest）は別途生成が必要 | 中 |
| C12 | 29.4（SEC-04）「Preview/IDE/Studioは別originかつ可能な限り別site」例示 `studio.example.com` / `<project>.preview.example.net` / `<project>.ide.example.org` | 技術的に適合可能（公式も別ドメイン推奨）。ただし**3つの登録ドメイン（ゾーン）とワイルドカードDNS・route・証明書が前提**で、「実ドメイン未決定」のままではSpikeも実施不可。preview同士のcookie共有（`Domain=`指定）への対策も必要。Public Suffix List登録の要否は未検討 | 中（承認事項） |
| C13 | 29.4「接続チケットは短命・一回使用・kind/host/project/generation/sessionに束縛」「ポート横取りを考慮し…対象プロセス/世代の照合」 | プラットフォームにチケット機構は無い（share例のtokenは長寿命・URL埋込・自作）。`getTcpPort(port)` はポート番号しか指定できず、**そのポートをどのプロセスがlistenしているかを照合するAPIは無い**。同一コンテナ内の任意コードが先にbindすれば横取りできる | 高 |
| C14 | 8節「PreviewからIDEや管理APIへ到達できないことを試験」 | PreviewアプリとIDE（code-server）が同一コンテナにいると、アプリのサーバ側コードは `localhost` 経由でIDEポートへ到達できる（「connect to the same localhost ports」）。ブラウザのorigin分離だけでは防げない | 高 |
| C15 | 7節「2 vCPU/8GiB候補」「1ユーザー1稼働workspace」、29.14「開発・Agent・Verification・共有の全稼働を計上」 | 上限・料金とも問題なし。ただし `max_instances` 非対応のため**プラットフォーム側の安全網が無く**、管理側予約の不具合がそのまま課金暴走になる | 中 |
| C16 | 7節「固定バージョン・digest」 | 適合（`ctx.container.images` はdigest固定）。ただしDocker Hubの直接参照は不可で、managed registryへのpushかDockerfileビルドになる | 低 |
| C17 | 4節「Sandbox SDKの現行版と機能はSpikeで確認する」、E02 epic名「SDK実地Spike（PTY、認証、WS、ports…）」 | 0.x前提の用語（ports expose等）。1.xでは「SDK」の大半がContainersネイティブAPIで、Sandbox固有部分はFiles/S3Mount/DirectoryBackupのみ。Spikeの対象と作業量の見積りが変わる（preview・プロセス管理・端末再接続は「確認」ではなく「実装」） | 中 |
| C18 | 13節「起動 p95 90秒以内」 | 公式値は「しばしば1〜3秒、imageサイズ等に依存」。大型imageでの値は未検証。backup restore時間が加算される | 低（要実測） |
| C19 | 29.3（SEC-03）「検査器と証跡確定経路は任意コードから書き換えできない構成」 | runnerコンテナ内では不可能（root相当）。検査器を別コンテナ/Worker側に置けば成立見込み。構成要素は揃っている | 中（設計で解決可） |
| C20 | 29.13（SHARE-01）「固定revisionから独立した共有用実行環境」 | 別DOクラス・別ゾーンで構成可能。公開面の認可・期限・アクセス上限は全て自作。quick tunnelはWorkerを迂回するため使用不可 | 低 |
| C21 | 29.14「egress…を制御」「費用見積は固定料金表の取得日・通貨・計算根拠を表示」 | 料金表は取得可能（本書1.8）。egress量の上限をプラットフォームで強制する機能は無く、outbound handlerでの計測が必要。snapshotはGA後に課金開始予定で単価未公表 | 低 |
| C22 | 基盤全体（G0/G1） | `durable_object` policyとsnapshotがpublic beta。API・挙動が変わりうる基盤の上に外部利用者向けサービスを載せるリスクが設計書に未記載 | 中 |

---

## 7. 推奨する解決方法

優先順。いずれも「Spikeで成立を確認できたら採用」であり、現時点で成立を保証するものではない。

**R1. SDK前提を1.xに改訂する（C17, C1）**
- 設計書4節・7節・E02/E06の記述を「Containers `durable_object` policy + `ctx.container` + `@cloudflare/sandbox` 1.0.x（Files / DirectoryBackup、必要ならS3Mount）」に書き換える。0.xは新規採用しない（公式が新規作業を1.xへ誘導）。
- 「非root」を**セキュリティ受入条件から外す**。残すなら「ファイル所有者の整理」「ローカルDockerとの挙動差の明記」という運用目的に限定。E06-01の受入を「固定digest、health、停止・再起動、ローカル/本番の権限差の記録」に変更。
- バージョン固定: npm `@cloudflare/sandbox` と donor image tagを一致させるCI検査を入れる（公式リポジトリの `check-versions` と同じ考え方）。

**R2. egressと認証の両立を最初に決める（C2, C3 — ブロッカー）**
選択肢を明示してADR化し、人間が選ぶ:
- (a) **TLS終端を受け入れる**: `enableInternet:false` + `interceptOutboundHttps("*")` + Worker内allowlist。Anthropic向けも含め全HTTPSをWorkerが復号して転送する。ログ・保存はしない実装とし、29.2の「TLSの復号を行わない」を「復号はするが内容を記録・保存・解析しない」に緩める。規約上「資格情報の仲介」に当たるかの確認が**必須**（法務/Anthropic条件。他担当の調査結果と突合）。
- (b) **復号しない**: `enableInternet:true` + 危険宛先のdenyのみ。原則denyを放棄することになり、SEC-02の負例（プライベートIP、他ポート、トンネル）が塞げない。U3が未検証のため現時点では推奨できない。
- (c) **本人の資格情報をsandboxに入れない**: 公式exampleと同じ「運営者（または利用者が登録した）APIキーをWorkerで注入」方式。設計書8節「利用者本人の直接課金」「資格情報の収集・保存・仲介なし」と正面から衝突するため、製品方針の変更になる。
- (d) **提供形態の変更**: Claude Codeは利用者のローカルPCで動かし、Cloudflare側はExecution/Preview/Verificationだけにする。4節の構成が大きく変わる。
- 推奨: まず(a)の技術的成立（U2）と規約判断を並行で確認し、どちらかが不成立なら(d)を代替案としてADRに残す。設計書の「両立不能時は提供停止」条項はそのまま維持。

**R3. 信頼境界は「コンテナ単位」だけで設計する（C6, C7, C13, C14）**
- 最小構成案: 1プロジェクトにつき **Dev sandbox（Claude Code PTY + ソース + dev server）** と **IDE** の置き場所を決める。PreviewからIDEへのlocalhost到達（C14）を防ぐには、IDE（code-server）とアプリ実行を別コンテナにするか、IDE埋め込みをP0から外すかのどちらか。
- Agent/Execution完全分離（29.1候補）は、Claude Code側にツール実行の委譲機構が無い限りCloudflareの機能だけでは成立しない。E40-01のSpikeで「不成立」を早期に確定させ、その場合の残余リスク（Agentコンテナ内の任意コードが資格情報を読める）を受容するか、R2(c)/(d)に倒すかを決める。
- ポート横取り（C13）: 単一コンテナ内では防げない前提で、(i) 転送先ポートを管理側が固定、(ii) dev serverを管理側の `exec()` で起動しPID/起動時刻を記録、(iii) 接続時に `exec()` で `ss -ltnp` 相当を照合、を検討。ただし照合自体が同権限の任意コードに欺かれうるため「緩和」であり「保証」ではないと明記する。
- 接続チケットはWorker/DO側で自作（DO storageに一回使用・期限・kind・generationを保持）。URLにtokenを載せるshare例の方式は29.4に不適合なので流用しない。

**R4. ライフサイクルは管理側主導に寄せる（C8, C9, C15）**
- idle・連続時間・予算の強制は、管理DO（workspace coordinator）のalarmで判定し、明示的に `backup → 検証 → destroy()` する。プラットフォームのinactivity timeoutは「管理側が落ちたときの最後の安全網」として短め（例: 15〜30分）に設定し、constructorで必ず再設定する。
- 端末WebSocketが開きっぱなしでも止められるよう、入出力バイトの最終時刻をDOで記録してidle判定に使う。
- 突然停止に備え、定期保存（RPO 5分候補）をalarmで回す。`monitor()` を張り、停止を検知できた場合はgenerationを進めて状態を `stopped`/`error` へ。検知できない場合に備え、次回アクセス時に `running` を見て整合させる。
- 同時稼働枠はD1/DOで原子的に予約（設計通り）。`max_instances` が無いことをリスクとしてrunbookに明記し、Cloudflareの課金アラートも併用する。

**R5. 永続化はDirectoryBackupを主、snapshotは不採用（C10, C11）**
- プラットフォームsnapshot（全FS、削除不可、30日、beta）は**使わない**。使うとしても認証情報を一切置かないVerification/共有用のウォームアップ用途に限定。
- 保存対象ディレクトリを最初から分離する（例: `/workspace/project` のみ保存。`~/.claude`、`~/.config`、IDE状態、node_modules、venvは別パス）。その上で `exclude` + 否定パターンでallowlistを二重化。
- 保存前に管理側が `exec()` で (1) dev serverとエージェントの書込停止（または失敗扱い）、(2) ファイル数・総サイズ・symlink先の検査、(3) ファイル単位のcanonical manifest（SHA-256）生成、を行い、その後 `backup()`。recordとmanifestをD1に一時→確定の2段階で記録。
- R2 lifecycle ruleで未完了multipartを掃除。開発DB（ローカルD1のSQLite）は別ディレクトリ・別オブジェクトとしてbackup。

**R6. ブラウザ境界のためのドメインを先に確保する（C12）**
- Studio / Preview / IDE 用に**別registrable domainを3つ**（最低でもStudioとそれ以外で2つ）Cloudflareゾーンとして用意。1階層目ワイルドカード（`<id>.<preview-domain>`）にすればUniversal SSLで足りる。
- sandbox名（=ホスト名ラベル）は推測困難なIDにしつつ、**認可はWorkerで毎回行う**（名前は認可ではない、が公式見解）。

**R7. Verification / 共有（C19, C20）**
- Verification: 「静的検査器 = 別DOクラスの別コンテナ（`enableInternet:false`、intercept無し、管理側digest固定image、対象はFiles APIで書き込むだけで実行しない）」「runner = さらに別コンテナ」「verdict確定 = Worker/DO側」の3分割。runnerのexit codeとstdoutは管理側が `exec()` から直接取得。
- 共有: 別DOクラス・別ゾーン。生成アプリがWorkers互換でbuildできるなら Dynamic Workers / Workers for Platforms を比較ADRに入れる（コンテナより安価で、PTY/IDE/HMRがそもそも存在しない）。

**R8. 試験環境（C1関連）**
- セキュリティ負例・権限・FUSE・restoreは**実デプロイでのみ有効**。CIに「一意名でデプロイ→試験→Worker・container application・imageの削除確認」を組む（公式リポジトリの `ci/gate` と同型）。`wrangler delete` がcontainer applicationを残す既知問題への対処を手順に含める。

---

## 8. 必要なSpike

各Spikeは運営者専用fixtureと模擬秘密のみで行い、実秘密・第三者のClaude契約は使わない（設計書29.1準拠）。いずれも課金リソースの作成を伴うため、実施前に人間の承認が必要（9節）。

### S1. 1.x基盤の最小起動と対話PTY
- 目的: `durable_object` policy + 自前image + `exec({pty})` + tmux + xterm.js で対話端末が成立するか。
- 手順概要: `examples/terminal-workspace` 相当をデプロイ。日本語入力（IME）、UTF-8、Ctrl-C、resize、ページ再読込・回線断からの再接続、2タブ同時、4時間連続、DO再起動（deploy）中の挙動を確認。認証は付けたうえで実施。
- 合否基準: 上記すべてで入力欠落・文字化け・セッション喪失が無い。deploy後に再接続できる。inactivity timeoutがconstructor再設定で維持される。
- ブロックする設計判断: 4節の構成、E02-01、E19-00。

### S2. 対話Claude Code + 本人ログイン + egress（最優先・ブロッカー）
- 目的: C2/C3/C4の成立可否。
- 手順概要: 運営者自身のアカウントで、(a) `enableInternet:false` + HTTPS intercept（独自CA信頼）+ ホスト名allowlist、(b) `enableInternet:true`、の2構成で対話ログインと通常利用を試す。必要ホスト名・ポート・プロトコル（WebSocket/SSE/HTTP2）を台帳化。(a)でWorkerが何を見られる位置にいるかを記録（内容そのものは記録しない）。権限プロンプトON（skipなし）で実用になるか。
- 合否基準: (a)でログインと対話利用が完走し、allowlist外への通信が全て拒否される。かつ規約確認（他担当）で仲介に当たらない、または受容可能と判断される。どちらか欠ければNo-Go → R2(c)/(d)のADRへ。
- ブロックする設計判断: 8節の認証モデル全体、29.2、E40-02、製品の提供形態。

### S3. egress負例一式
- 目的: SEC-02の負例がプラットフォームで塞がるか。
- 手順概要: `enableInternet:false` と `true` の両方で、プライベートIP（10/8、172.16/12、192.168/16）、リンクローカル（169.254/16、fe80::/10）、メタデータ、他コンテナ、Cloudflare管理ドメイン、非80/443ポート、UDP、DNS（外部リゾルバ直指定、DNSトンネル）、IPv6、bare IPへのHTTPS、redirect追従、`Host` ヘッダ偽装、DNS rebinding、`cloudflared` トンネルを試す。
- 合否基準: `false` 構成でallowlist外が全て失敗。`Host` 偽装でハンドラの判定を迂回できない。
- ブロックする設計判断: E07-01、29.2、R2の選択肢(b)の可否。

### S4. コンテナ内の秘密可視性とAgent/Execution分離
- 目的: C6の成立可否と残余リスクの確定。
- 手順概要: 模擬credentialをAgentコンテナに置き、同コンテナ内の別UIDプロセス・依存install script・子プロセスから `read` / `/proc/<pid>/environ` / `/proc/<pid>/mem` / ptraceで読めるか確認（公式記載通り読めるはず、の実証）。次にAgentとExecutionを別コンテナにし、Worker中継の限定ファイル同期と実行契約を試作して、Claude CodeのBash/編集をExecution側へ委譲できるかを確認。
- 合否基準: 別コンテナ構成で、Execution側の任意コードからAgent側の模擬credentialへ到達する経路が無い。かつClaude Codeが実用的に動く。委譲できない場合は「不成立」と記録。
- ブロックする設計判断: 29.1、E40-01、4節の共有FS前提、第三者のClaude契約を扱えるか。

### S5. Preview / IDE / origin分離 / ポート横取り
- 目的: 29.4の成立可否。
- 手順概要: 別ゾーン2〜3個でワイルドカードルーティングを構成。Vite HMR、code-server（WebSocket、Service Worker、拡張）、cookie分離（host-only、`Domain=`指定の攻撃）、Preview→Studio API、Preview→IDE（ブラウザ経由とコンテナ内localhost経由の両方）、Origin検査、一回使用チケット、認証失効時のWS切断、悪意あるプロセスによるポート先取りを実ブラウザで試す。
- 合否基準: HMRとIDEが動作し、列挙した越境がすべて拒否される。localhost経由のPreview→IDE到達が防げない場合は「IDE別コンテナ化」または「IDE埋め込み無効化」を決定。
- ブロックする設計判断: E40-03、E19-00/01、IDEをP0に含めるか、必要ドメイン数。

### S6. 保存・復元・突然停止
- 目的: 29.5の手順がDirectoryBackupで成立するか。
- 手順概要: 500 MiB級のプロジェクトでallowlist（否定パターン）backup、所要時間、書込中backupの不整合再現、排他取得後の整合確認、restoreのhash照合、別imageへのrestore、容量不足、DO再起動中のbackup、`destroy()` と inactivity timeout（SIGTERM猶予の計測）、プラットフォーム停止の模擬（メインプロセスkill）後の復旧、R2孤児multipartの掃除を確認。秘密ファイル（模擬）が混入しないことを検査。
- 合否基準: 整合backupが取れ、失敗時に旧復元点が残り、模擬秘密がアーカイブに含まれない。RPO目標に対する所要時間が実測される。
- ブロックする設計判断: E08-01、E41-01/02、RPO値、保存上限500 MiB。

### S7. image・cold start・負荷・費用
- 目的: 13節の起動目標と29.14の費用見積の実測。
- 手順概要: 本番想定image（Claude Code固定版、code-server、Node、Python、uv、build tools、tmux、shim）をビルドしサイズ計測。cold start（初回・2回目・restore込み）を1→3→10→30並列で計測。`standard-2`/`standard-3`/カスタムで `npm install`・`vite`・テスト実行の体感とCPU実使用率を記録し、1.8の式に当てはめて請求画面と突合。
- 合否基準: p95起動が目標内（または目標の改訂）。30並列で起動失敗が無い。概算と実請求の誤差が把握される。
- ブロックする設計判断: instance type確定、E31-04、E22-02、E06-01。

### S8. Verification構成
- 目的: 29.3の「任意コードから証跡を書き換えられない」構成の確認。
- 手順概要: 検査器コンテナ（オフライン、digest固定）とrunnerコンテナを分離し、runner内から検査器・証跡へ到達できないこと、偽のstdout/JSON/job IDで判定を汚染できないこと、timeout・kill時の扱いを確認。
- 合否基準: 列挙した負例がすべてfail/unknown判定になり、pass偽装ができない。
- ブロックする設計判断: E40-04、E43-01。

---

## 9. 人間の承認が必要な事項

1. **Workers Paidプラン契約とSpike用の課金**（Containers、DO、R2、ログ）。S1〜S8はすべて実デプロイを伴う。予算上限と課金アラートの設定。
2. **ドメインの取得・ゾーン追加**（Studio / Preview / IDE 用の別registrable domain。最低2、推奨3）。Total TLS / advanced certificateを使う場合はその費用。
3. **egress方針の選択（R2の(a)〜(d)）**。特に「StudioのWorkerがAnthropic向けTLSを終端する」ことを許容するか。規約・法務判断を含む。
4. **残余リスクの受容**: sandbox内で非rootが境界にならないこと、Agentコンテナ内の任意コードがClaude資格情報を読めること（分離不成立の場合）。受容しないなら第三者契約の取扱いはNo-Go。
5. **public beta基盤への依存**（`durable_object` policy、snapshot）を外部提供の前提にしてよいか。
6. **IDE（code-server）をP0に残すか**（公式例なし、Preview→IDEのlocalhost到達問題）。
7. **instance typeと同時稼働上限**（費用に直結）。イベント時の予算（30人×4時間で概算$9〜$26 + Agent/Verification分 + DO/R2/ログ。料金表2026-12-09時点、確定値ではない）。
8. **運営者のClaudeアカウントをSpike（S2）に使うこと**、およびその際の実資格情報の取扱い。
9. **設計書の改訂**（7節・8節・4節図・29.2の文言、E06-01の受入条件）。規範節の変更になるため。
10. **SSHアクセス設定**（`ssh.enabled` を明示的に `false` にする運用とするか、運用者アクセスの監査方針）。
11. **データ所在**: コンテナ配置ロケーション・R2のjurisdiction・snapshot保存場所が選べない/限定的である点の受容（学生の個人情報を扱わない前提の再確認）。

---

## 10. Issue計画への具体的提案

### 既存Sub-issueへの修正

| ID | 提案 |
|---|---|
| **E02-01**（Sandbox SDK固定版・PTY/WS/IDE/Preview Spike） | **分割**。範囲が1.xでは広すぎる（previewルーティング・端末再接続・プロセス管理は「確認」ではなく実装）。E02-01a「1.x基盤固定と対話PTY（S1）」、E02-01b「Preview/IDE転送とHMR（S5の機能面）」、E02-01c「image・cold start実測（S7前半）」に分ける。受入に「`@cloudflare/sandbox` と donor image tagの一致」「`durable_object` policy（beta）である旨の記録」「ローカル/本番の挙動差の記録」を追加。タイトルの「Sandbox SDK固定版」を「Containers DO API + @cloudflare/sandbox 1.0.x固定」に変更 |
| **E40-02**（公式認証とegressの両立 Spike） | **最優先に繰上げ**、依存から E02-01 全体を外し E02-01a のみにする。受入に「TLS終端の有無を構成ごとに明記」「`enableInternet` true/false 両構成の比較」「必要ホスト名台帳」「規約判断との突合結果」を追加。No-Go時の代替ADR（R2(c)/(d)）作成を完了条件に含める |
| **E40-01**（Agent/Execution分離と資格情報境界 Spike） | 受入を具体化: 「同一コンテナ内の別UIDから模擬秘密が読めることの実証（公式記載の確認）」「別コンテナ構成での到達不能の確認」「Claude Codeのツール実行委譲の可否」「不成立時の残余リスク文書」。E40-02と並行可（依存は E02-01a） |
| **E40-03**（Origin・接続権限・ポート横取り Spike） | 依存に「ドメイン確保（新規 E01-03）」を追加。受入に「コンテナ内localhost経由のPreview→IDE到達」「`Domain=`付きcookieによるpreview間汚染」「ポート先取り時の照合手段とその限界」を追加 |
| **E06-01**（固定Sandbox image・supervisor・SBOM） | 受入の「**非root**」を削除または「非rootは隔離境界ではない旨をADRに記録」に置換。「managed registryのdigest固定参照」「shimバージョン一致」「tmux同梱」「CA信頼ストア更新entrypoint（HTTPS intercept採用時）」を追加。supervisorは「プロセス記録・readiness・ログをファイルに書く自作」が範囲に入ることを明記 |
| **E07-01**（選定された実行境界とegress実装） | 受入に「intercept登録順（backup/mount → 具体ホスト → catch-all）」「DO再起動・コンテナ再起動後の再登録」「128 entry上限」「outbound handlerでの `Host`/protocol検査と `redirect: manual`」「100 MiB body上限の扱い」を追加 |
| **E08-01**（private snapshot/exportと秘密除外） | 「プラットフォームsnapshot（`snapshotContainer`）は不採用」を明記。受入に「DirectoryBackupのallowlist表現」「backup前の書込停止と事前サイズ/件数検査」「ファイル単位manifest生成」「R2孤児multipartのlifecycle rule」を追加 |
| **E04-01**（管理状態機械・Port・DO調停） | 受入に「inactivity timeoutのconstructor再設定」「`monitor()` で検知できない停止の整合」「`exec()` 結果不確定時の非冪等操作の扱い」「`max_instances` 不在を前提とした上限強制」を追加。なお「workspace coordinator DO」と「コンテナを持つDO」を同一にするか分けるかを設計判断として明記（コンテナDOは端末WebSocketを `accept()` で保持するためhibernationできない） |
| **E19-00 / E19-01** | 接続チケットは自作である旨、share例のURL埋込token方式を使わない旨を追記。E19-00の依存に新規 E01-03（ドメイン）を追加 |
| **E22-01**（quota・利用量予約・停止） | 受入に「端末WebSocket接続中でも止められるidle判定（入出力の最終時刻）」「コンテナ内処理中の延命alarm」「DO duration課金（accept WebSocket）の計上」を追加 |
| **E22-02**（メトリクス・費用・runbook） | 本書1.8の式と料金表取得日（2026-12-09）を初期値として採用し、実請求との突合を受入に明記。snapshot GA後料金とegress単価区分の再確認をrunbookに追加。`wrangler delete` がcontainer applicationを残す件の清掃手順を追加 |
| **E40-04**（Verification Sandbox） | 「検査器・runner・verdict確定の3分割」「検査器コンテナは `enableInternet:false` かつintercept無し」「runnerのexit/stdoutは管理側が `exec()` から直接取得」を受入に追加 |
| **E43-01**（共有専用実行面） | 「Dynamic Workers / Workers for Platforms とコンテナの比較ADR」を範囲に追加。quick tunnel不使用を明記 |
| **E31-04**（段階負荷試験） | 受入に「並列cold start」「backup/restore並列時のR2・egress量」「アカウント上限（既定で60 vCPU/240 GiBは十分小さい）の確認」を追加 |

### 依存の変更

- `E40-02` → `E06-01` / `E07-01` の依存は維持。加えて **`E40-02` の結果を `E02-01b`・`E19-00`・`E05-G04` の前提**にする（認証モデルが変わると三認証分離の設計が変わるため）。
- `E40-03` と `E19-00` に **新規 E01-03（ドメイン・ゾーン確保）** への依存を追加。
- すべてのSpike（E02-01a/b/c、E40-01〜03）に **新規 E03-0x（実デプロイ試験基盤）** への依存を追加。

### 新規Issue案

**N1. E01-03「Preview/IDE/Studio用ドメイン・ゾーン・証明書の確保」**（R0, P0）
- 範囲: 別registrable domainの決定と取得、Cloudflareゾーン追加、ワイルドカードDNS/route方針、証明書方式（Universal SSLで足りる1階層構成を既定）、Public Suffix List要否の検討。
- 受入条件: 3つ（最低2つ）のoriginが別siteであることをブラウザで確認。費用と更新責任者が記録されている。
- 依存: 人間の承認（9節-2）。E01-01と並行。

**N2. E44-0x「SDK 1.x前提への設計書・計画改訂（ADR）」**（R0, P0）
- 範囲: 4節図、7節、8節、29.2、E02/E06の文言を1.xの事実に合わせて改訂。「非rootは境界でない」「snapshot不採用」「0.x不採用」「beta依存の受容」をADR化。
- 受入条件: 本書6節のC1〜C22それぞれに「改訂」「受容」「Spike待ち」のいずれかが付いている。
- 依存: なし（最初に着手）。

**N3. E03-0x「実デプロイ試験基盤（ephemeral deploy・清掃・課金ガード）」**（R0, P0）
- 範囲: 一意名でのデプロイ→試験→Worker・container application・image削除確認のスクリプト、課金アラート、試験アカウント分離、SSH無効化設定。
- 受入条件: 試験後に残存リソースがゼロであることを自動確認。ローカル（Docker）と本番の挙動差一覧が文書化されている。
- 依存: E03-01、人間の承認（9節-1）。

**N4. E40-05「egress負例一式の実測（S3）」**（R0, P0）
- 範囲: 本書S3。`enableInternet` true/false 両構成。
- 受入条件: 負例台帳（宛先・プロトコル・結果）が版管理され、`false` 構成でallowlist外が全て失敗。未塞ぎ項目は残余リスクとして記録。
- 依存: N3、E02-01a。E07-01の前提。

**N5. E04-0x「ライフサイクル制御: idle判定・延命alarm・突然停止の整合」**（R1, P0）
- 範囲: 本書R4。端末入出力に基づくidle、処理中の延命、連続時間上限、`monitor()` 非検知時の整合、generation更新。
- 受入条件: WebSocket開きっぱなしでもidle停止する。コンテナ内処理中に誤停止しない。メインプロセスkill後に状態が `error`/`stopped` へ収束し、次回起動で最新の検証済み復元点から再開する。
- 依存: E04-01、E08-01。E22-01の前提。

**N6. E19-0x「端末セッション層（tmux・再接続・resize・多重接続・切断）」**（R2, P0）
- 範囲: 公式 `terminal-workspace` を雛形に、認可付きWS、Origin検査、失効時切断、セッション一覧/終了、スクロールバック、deploy時の再接続を実装。
- 受入条件: S1の項目が認可付きで再現。session失効・generation不一致でWSが切断される。
- 依存: E02-01a、E05-G03。E19-00の一部を切り出し。

**N7. E40-06「IDE配置の決定（同居 / 別コンテナ / P0除外）」ADR**（R0, P0）
- 範囲: S5の結果に基づき、code-serverをDevコンテナに同居させるか、別コンテナにするか、P0から外すかを決定。
- 受入条件: Preview（サーバ側コード含む）からIDEへ到達できない構成が実証されている、または除外が承認されている。
- 依存: E40-03。E19-00、E06-01の前提。

**N8. E43-0x「共有実行面の基盤比較ADR（Container / Dynamic Workers / Workers for Platforms）」**（R5, P1）
- 範囲: 生成アプリのbuild成果物がWorkers互換かの確認、費用・攻撃面・期限強制のしやすさの比較。
- 受入条件: 選定理由と不採用理由が料金表取得日付きで記録されている。
- 依存: E40-04。E43-01の前提。

---

## 付録: 設計値と現行上限の対照

| 設計書の値 | 現行の事実 | 判定 |
|---|---|---|
| 2 vCPU / 8 GiB | `standard-3` = 2 vCPU / 8 GiB / 16 GB | 上限内 |
| 30人同時 | 60 vCPU / 240 GiB（上限 15,000 vCPU / 60 TiB） | 上限内 |
| アイドル10分 | `setInactivityTimeout` 任意（最大6h）。ただし意味が異なる（C8） | 自作要 |
| 連続4時間 | timeout上限6h。稼働保証なし | 条件付き |
| 保存500 MiB | プラットフォーム強制なし。backup上限約156 GiB | 自作要 |
| 起動 p95 90秒 | 公式「しばしば1〜3秒」（image依存） | 要実測 |
| 非root | 境界にならない | 不成立（セキュリティ要件として） |
| egress原則deny | `enableInternet:false` で可（HTTP/HTTPS interceptのみ通過） | 可。ただしTLS終端が前提 |
| TLS非復号 | 原則denyと同時には不可 | **不成立** |
| preview別origin | ワイルドカードホスト名で可（自前ゾーン必須） | 可 |
| 固定digest | `ctx.container.images` がdigest固定 | 可 |

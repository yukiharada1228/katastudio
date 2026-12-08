# 04. code-server・PTY・WebSocket・オリジン分離 調査報告

調査日: 2026-12-09 / 調査専任（実装なし、clone内コードは未実行、読み取りのみ）

略記:
- `CS` = `coder/code-server@96d8936`（完全SHAは3節）
- `XT` = `xtermjs/xterm.js@196f7bc`
- `SB` = `cloudflare/sandbox-sdk@61cac81`
- `VSC` = `microsoft/vscode@fd90a6d`（code-serverのsubmodule固定先。submodule本体はcloneせず、該当ファイルをraw取得して読んだ）

凡例: 【確認】= 一次資料を読んで確認した事実。【推測】= 資料からの推論で、実機では未確認。

---

## 1. 確認した事実

### 1.1 code-serverの版・同梱VS Code・ライセンス

| 項目 | 内容 | 根拠 |
|---|---|---|
| 現行版 | 4.149.0（GitHub release `v4.149.0` 公開 2026-12-06、npm公開 2026-12-08） | GitHub API `repos/coder/code-server/releases/latest`、`npm view code-server version time` |
| 同梱VS Code | Code 1.149.0 | `CS:CHANGELOG.md:30-41`、submodule `lib/vscode` = `fd90a6deb021…`（`git submodule status`）、同SHAの `package.json` が `"version": "1.149.0"` |
| 取り込み方式 | VS Codeをsubmoduleで取り込み、quiltパッチ29本を適用 | `CS:.gitmodules`、`CS:patches/series` |
| ライセンス | MIT（Copyright 2019 Coder Technologies Inc.） | `CS:LICENSE:1-3`、`CS:package.json:3` |
| ランタイム | Node.js 24（`.node-version` = 24.22.3、`engines.node` = "24"） | `CS:.node-version`、`CS:package.json:104-106` |
| ビルド | pnpm（4.146.0でnpmから移行。npm版はshrinkwrapなしになり、依存ツリーがリリース試験時と一致しない可能性があると明記） | `CS:CHANGELOG.md:63-76` |
| リリース同梱の告知文 | リリース生成時に `LICENSE` と `lib/vscode/ThirdPartyNotices.txt` をコピー | `CS:ci/build/build-release.sh:37-38` |
| リポジトリ直下の `ThirdPartyNotices.txt` | 21行でVS Code 1.47.0を指す古い内容。再配布の根拠には使えない | `CS:ThirdPartyNotices.txt:5` |
| CI | `pnpm audit`、Trivy（repo / 公式Docker image を毎晩）、CodeQL | `CS:.github/workflows/security.yaml`、`trivy-docker.yaml` |

拡張機能マーケットプレース:
- 【確認】Microsoft Marketplaceは利用規約上、Visual Studio製品以外からの利用不可。code-serverは既定でOpen VSXを使う。`CS:docs/FAQ.md:110-130`
- 【確認】既定galleryはパッチでハードコード（`https://open-vsx.org/vscode/gallery` ほか）。環境変数 `EXTENSIONS_GALLERY`（JSON）で差し替え可能。`CS:patches/marketplace.diff`（product.tsへの追加部分）、`CS:docs/FAQ.md:183-201`
- 【確認】Live Share、Remote拡張（SSH / Containers / WSL）はクローズドソースのため利用不可。`CS:docs/FAQ.md:132-140`
- 【確認】拡張の署名検証はパッチで無効化されている。`CS:patches/signature-verification.diff`（冒頭説明）

### 1.2 認証（code-server内蔵）

- 【確認】方式は `--auth password` と `--auth none` の2種類のみ。`CS:src/node/http.ts:117-139`
- 【確認】`password` は `$PASSWORD` または設定ファイル、`hashed-password`（argon2）は `$HASHED_PASSWORD` または設定ファイルからのみ。CLI引数では渡せない。`CS:src/node/cli.ts:158-167, 452-456`
- 【確認】Cookie名は `code-server-session`。`--cookie-suffix` 指定時は `code-server-session-<suffix>`。`CS:src/common/http.ts:27-29`
- 【確認】Cookie属性は `sameSite: "lax"`, `httpOnly: true`, `path` と（条件付き）`domain` のみ。**`Secure` は付かない**。`CS:src/node/http.ts:329-334`
- 【確認】Cookieの値はパスワードのハッシュそのもの。`hashed-password` 使用時は「Cookie値 == 設定ファイルのハッシュ文字列」の単純比較。つまりハッシュを読める者は認証済みになれる。`CS:src/node/util.ts:272-291`、`CS:src/node/routes/login.ts:94-102`
- 【確認】レート制限はログイン失敗に対し「毎分2回 + 毎時12回」。プロセス全体で1つのlimiter（IP別ではない）。`CS:src/node/routes/login.ts:10-26, 55`、`CS:docs/guide.md:53-54`
- 【確認】外部認証（Googleログイン等）はリバースプロキシ側で行う構成が公式の案内。`CS:docs/guide.md:298-305`
- 【確認】マルチテナントは「1ユーザー1VM」を推奨。`CS:docs/FAQ.md:413-420`

### 1.3 リバースプロキシ配下の動作

- 【確認】WebSocket必須。`CS:docs/requirements.md:15-16`
- 【確認】全パスが相対参照で作られ、任意のbase path配下で動く設計。`CS:src/node/http.ts:141-166`
- 【確認】Originチェックの実装は `authenticateOrigin` / `ensureOrigin`。`CS:src/node/http.ts:352-420`
  - 適用箇所は **WebSocketのみ**: VS Code本体WS（`CS:src/node/routes/vscode.ts:259`）、path proxyのWS（`CS:src/node/routes/pathProxy.ts:77`）、domain proxyのWS（`CS:src/node/routes/domainProxy.ts:112`）。通常のHTTPリクエストにはOriginチェックがない。
  - `Origin` ヘッダがないリクエストは通す。`CS:src/node/http.ts:387-392`
  - 比較対象のhostは `Forwarded` → `X-Forwarded-Host` → `Host` の順で採用し、**送信元を検証せず信用する**。`CS:src/node/http.ts:474-501`
  - `--trusted-origins` は完全一致、`*`、`*.example.com` 形式を受ける。`CS:src/node/http.ts:369-381`、`CS:src/node/cli.ts:264-268`
- 【確認】`--auth none` でもWSのOriginチェックは残る（`ensureOrigin` は認証方式に依存しない）。`CS:src/node/routes/vscode.ts:259`
- 【確認】`--proxy-domain` 指定時、Cookieの `Domain` 属性が親ドメインに広げられる（サブドメイン間で1回のログインを共有するため）。`CS:src/node/http.ts:201-255`
- 【確認】`--abs-proxy-base-path` は `/absproxy/<port>` の前置パス。`CS:src/node/routes/index.ts:123-134`、`CS:docs/guide.md:472-482`

### 1.4 iframe埋め込みに関わるヘッダ・origin

- 【確認】code-server自身は `X-Frame-Options` も `frame-ancestors` も `Cross-Origin-*` ヘッダも送らない（`src` `patches` `ci` `docs` を全文検索して該当なし。helmet等の依存もなし）。`CS:package.json:67-88`
- 【確認】VS Code側のworkbench HTMLに付くCSPは `default-src 'self'`、`script-src 'self' 'unsafe-eval' … blob: 'nonce-…'`、`frame-src 'self' https://*.vscode-cdn.net data:`、`worker-src 'self' data: blob:`、`connect-src 'self' ws: wss: https:` 等で、**`frame-ancestors` を含まない**。`VSC:src/vs/server/node/webClientServer.ts:147-155, 506`
- 【確認】したがって素のcode-serverは任意のサイトからiframe埋め込み可能。埋め込み元の制限はgateway側で `frame-ancestors` を付与する必要がある。
- 【確認】webviewは上流では別origin（`https://{{uuid}}.vscode-cdn.net/…`）だが、code-serverはパッチで**IDEと同一originから自己ホスト**する（`webviewEndpoint: staticRoute + '/out/vs/workbench/contrib/webview/browser/pre'`、同一hostなら親originハッシュ検査を迂回）。`CS:patches/webview.diff`（冒頭説明と各hunk）
- 【確認】webviewとPWA用にservice workerを使う。service workerはsecure context必須（HTTPSまたはlocalhost）。`CS:src/node/routes/index.ts:156-162`、`CS:patches/service-worker.diff`、`CS:docs/FAQ.md:550-567`
- 【確認】Cloudflare Rocket LoaderはCSPと衝突するためIDEホストでは無効化が必要。`CS:docs/guide.md:278-296`
- 【確認】過去のiframe関連issue: #1401「Cookie blocked in Chrome when embed in an iframe」（2020、closed）、#7273「CORS error … in a localhost iframe」（2025、デプロイ側の問題としてclosed）。GitHub API issue検索

### 1.5 内蔵port proxy

- 【確認】`/proxy/:port/*` と `/absproxy/:port/*` が**既定で有効**。HTTPとWSの両方。任意のポート番号を受ける。`CS:src/node/routes/index.ts:114-134`、`CS:src/node/routes/pathProxy.ts:7-33`
- 【確認】`--proxy-domain` 指定時は `<port>.<domain>` 形式のHostでも任意ポートへ中継する。`CS:src/node/routes/domainProxy.ts:37-101`
- 【確認】転送先は `http://0.0.0.0:<port>`。code-serverのセッションCookieは転送時に除去される。`CS:src/node/proxy.ts:28-52`
- 【確認】無効化は `--disable-proxy` または `CS_DISABLE_PROXY=1`。path proxyとdomain proxyの両方が403になる。`CS:src/node/http.ts:81-95`、`CS:docs/FAQ.md:533-544`
- 【確認】`--disable-proxy` はVS Code画面の「ポート」パネルと自動転送通知までは消さない。公式は `remote.autoForwardPorts: false` の併用を推奨。`CS:docs/FAQ.md:539-544`
- 【確認】`--skip-auth-preflight` を付けるとOPTIONSが未認証でproxyを通る。`CS:src/node/routes/pathProxy.ts:45-46`
- 【確認】`VSCODE_PROXY_URI` を設定すると、ポートパネルや拡張が生成する転送URLを自前のURLテンプレートへ差し替えられる。ターミナルの環境変数にも入る。`CS:docs/guide.md:365-375`、`CS:patches/proxy-uri.diff`（冒頭説明）

### 1.6 保存場所・テレメトリ・更新・ヘルスチェック

- 【確認】データディレクトリ既定は `~/.local/share/code-server`（`XDG_DATA_HOME` に従う）。拡張は同 `/extensions`。`CS:docs/FAQ.md:203-218`、`CS:src/node/cli.ts:602-608`
- 【確認】設定ファイル既定は `~/.config/code-server/config.yaml`。初回起動時にランダムパスワード入りで自動生成される。`CS:src/node/cli.ts:786-822`
- 【確認】`--user-data-dir` / `--extensions-dir` で移動可能。`CS:src/node/cli.ts:272-273`
- 【確認】データディレクトリに置かれるもの: `coder.json`（最後に開いたフォルダ等のquery。`CS:src/node/routes/index.ts:62`、`vscode.ts:169`）、`heartbeat`（`routes/index.ts:36`）、`serve-web-key-half`（`vscode.ts:230`）、自己署名証明書（`docs/guide.md:315-316`）。
- 【確認】ユーザー設定はパッチによりブラウザではなくサーバ側FSへ保存される。一方でUI状態はIndexedDB（ブラウザ側）に残る。`CS:patches/local-storage.diff`（冒頭説明）
- 【確認】`--enable-remote-storage` でworkbench storageもサーバ側に保存できる。`CS:src/node/cli.ts:296-299`
- 【確認】テレメトリ無効化は `--disable-telemetry`。`CS:src/node/cli.ts:178`、`CS:docs/FAQ.md:436-440`
- 【確認】更新チェック無効化は `--disable-update-check`。無効化しない場合、6時間ごとに `api.github.com/repos/coder/code-server/releases/latest` を参照する。`CS:src/node/cli.ts:179-184`、`CS:src/node/routes/index.ts:63`
- 【確認】その他の関連フラグ: `--disable-file-downloads`、`--disable-file-uploads`、`--disable-file-cache`、`--disable-workspace-trust`、`--disable-getting-started-override`、`--idle-timeout-seconds`（60超のみ）、`--reconnection-grace-time`（既定10800秒=3時間）、`--app-name`、`--locale`。`CS:src/node/cli.ts:200-224, 353-362, 486-487`
- 【確認】`/healthz` は認証不要で `{"status":"alive"|"expired","lastHeartbeat":…}` を返す。heartbeatを更新しない（=死活確認でアイドル判定が狂わない）。WS版もある。`CS:src/node/routes/health.ts:6-27`、`CS:src/node/routes/index.ts:67-74`、`CS:docs/FAQ.md:344-358`
- 【確認】`alive` はプロセス生存ではなく「直近60秒以内にリクエストがあった」という意味。`CS:src/node/heart.ts:10, 31-33`
- 【確認】最小推奨リソースは RAM 1GB・2コア。`CS:docs/requirements.md:6-9`
- 【確認】公式Docker imageは `USER 1000`（coder）で動くが、`coder ALL=(ALL) NOPASSWD:ALL` のsudoが付く。`CS:ci/release-image/Dockerfile:35-39, 59`

### 1.7 xterm.js

- 【確認】現行パッケージは `@xterm/xterm` 6.0.0（MIT）。旧 `xterm` 5.3.0 はdeprecated。`npm view`（2026-12-09）、`XT:package.json:4,10`
- 【確認】アドオン版: `@xterm/addon-attach` 0.12.0、`@xterm/addon-fit` 0.11.0、`@xterm/addon-webgl` 0.19.0、`@xterm/addon-clipboard` 0.2.0、`@xterm/addon-web-links` 0.12.0、`@xterm/addon-serialize` 0.14.0、`@xterm/headless` 6.0.0。`node-pty` 1.1.0。すべてMIT。`npm view`
- 【確認】addon-attachはWSの受信データをそのまま `terminal.write` し、入力をそのまま `socket.send` するだけ。resize、認証、再接続、フロー制御はない。`XT:addons/addon-attach/src/AttachAddon.ts:27-66`
- 【確認】公式セキュリティガイドは「デモアプリとattach addonをそのままWSソリューションに使うな」「wss必須」「WSはブラウザの通常のセキュリティ機構を共有しないので認可・認証の層を自分で載せよ」「端末データはDOMレベルで常に非信頼として扱え」「端末を置いたページの任意のJSはシェルに直接アクセスできる」と明記。https://xtermjs.org/docs/guides/security/
- 【確認】OSC 52（クリップボード）はコアに実装がなく、`@xterm/addon-clipboard` を読み込んだ場合のみ処理される。`XT:addons/addon-clipboard/src/ClipboardAddon.ts:20`、`XT:src/common/InputHandler.ts:315`（コメントのみ）
- 【確認】OSC 8ハイパーリンクはコアが処理する。`linkHandler` 未設定時はブラウザの `confirm()` を出してから `window.open`。`allowNonHttpProtocols` を付けない限りhttp/https以外は無視。`XT:src/common/InputHandler.ts:298`、`XT:src/browser/OscLinkProvider.ts:64-70, 182-190`、`XT:typings/xterm.d.ts:152-163`
- 【確認】`windowOptions` の既定は空（ウィンドウ操作・報告系シーケンスは既定で無効）。`XT:src/common/services/OptionsService.ts:53`
- 【確認】書き込みバッファは約50MBを超えると例外を投げてデータを破棄する。`XT:src/common/input/WriteBuffer.ts:20, 174-175`
- 【確認】公式フロー制御ガイドは、WS越しでは `term.write` のcallbackを使ったACK方式（例: HIGH 100,000 / LOW 10,000文字、HIGHは500K以下）を推奨。「閾値を誤るとストリームが永久に止まる」と警告。https://xtermjs.org/docs/guides/flowcontrol/
- 【確認】IME用の `CompositionHelper` がコアにある。`XT:src/browser/input/CompositionHelper.ts`（存在確認のみ。日本語IMEの実動作は未検証）

### 1.8 Cloudflare側（Sandbox SDK 1.x / Workers / DO）

- 【確認】`@cloudflare/sandbox` は1.0.3（Apache-2.0）。1.xでは「sandbox = Durable Object + それが起動するContainer」で、コマンド実行は `this.ctx.container.exec()` を直接使う。SDKが足すのは `Files` / `S3Mount` / `DirectoryBackup` の3つ。`SB:packages/sandbox/package.json`、`SB:README.md`（冒頭）
- 【確認】PTYは `container.exec([...], { pty: {cols, rows}, env, cwd, signal })` で得られ、`process.resize(cols, rows)` でサイズ変更する。`SB:examples/terminal-workspace/src/index.ts:95-100, 213`
- 【確認】公式ターミナル例の構成: tmuxセッションにWSごとのtmux clientをattach。バイナリframe=キー入力、テキストframe=resize JSON。再接続は同じtmuxセッションへの再attach。`SB:examples/terminal-workspace/src/index.ts:66-114, 184-231`、`SB:examples/terminal-workspace/src/page.ts:37-71`
- 【確認】**PTY中継ではWebSocket Hibernationを使えない**（hibernateするとプロセスハンドルが失われる）。DOはターミナル接続中メモリに残る。`SB:examples/terminal-workspace/src/index.ts:109-111`、https://developers.cloudflare.com/sandbox/commands/open-a-terminal-in-the-browser/
- 【確認】公式例にはバックプレッシャがない（`for await (const chunk of stdout) server.send(chunk)`）。`SB:examples/terminal-workspace/src/index.ts:218-223`
- 【確認】公式例のシェルは既定でroot。`exec()` の `user` オプションでLinuxユーザーを変えられるが、公式docsは「それはシェルが読める・変更できる範囲を制限しない」と明記。https://developers.cloudflare.com/sandbox/commands/open-a-terminal-in-the-browser/
- 【確認】Previewは `container.getTcpPort(port).fetch(request)` でWorkerが中継する。コンテナ内サーバは `0.0.0.0` でlistenする必要がある（`127.0.0.1` のみでは到達不可）。https://developers.cloudflare.com/sandbox/previews/
- 【確認】WSのupgradeは通る。ただし「DOを素通りするだけの接続はsandboxを生かし続けない」ため、両端をacceptして中継する `bridge()` が必要（`Sec-WebSocket-Protocol` も転送）。同上
- 【確認】ViteのHMRには `server.allowedHosts` へのpreview hostname登録が必要で、previewごとの独立hostnameが最も簡単。同上
- 【確認】公式の推奨: previewは「アプリが使っていないドメイン」で配信し、previewホストのCookieは `Domain` 属性なし、アプリのセッションCookieをpreviewホストへ送らない、preview管理routeは別hostnameに置く。https://developers.cloudflare.com/sandbox/previews/serve-previews-on-their-own-hostnames/
- 【確認】証明書: Universal SSLはapexと1階層目のサブドメインのみ。`ada.previews.example.com` のような深い階層はTotal TLSまたはAdvanced certificateが必要（Advanced Certificate Managerの購入が前提）。同上、https://developers.cloudflare.com/ssl/edge-certificates/additional-options/total-tls/
- 【確認】公式例のpreview hostname形式は `<port>-<sandbox名>-<token>.<PREVIEW_DOMAIN>`（1ラベルに収める）。`SB:examples/share-workspace/src/index.ts:7-8`
- 【確認】DOのWebSocket受信メッセージ上限は32 MiB。https://developers.cloudflare.com/durable-objects/platform/limits/
- 【確認】WS接続の寿命に固定上限の記載はない。ただしランタイム更新時、既存接続（WS含む）は最大20分で終了。標準API（非Hibernation）のWSはコード更新適用時に切断される。https://developers.cloudflare.com/workers/platform/limits/ 、https://developers.cloudflare.com/durable-objects/best-practices/websockets/
- 【確認】Worker isolateのメモリは128MB。URLは16KB、ヘッダは合計128KBまで。https://developers.cloudflare.com/workers/platform/limits/

### 1.9 ブラウザのCookie / site分離

- 【確認】third-party（cross-site）の判定は「ドメイン + スキーム」。https://developer.mozilla.org/en-US/docs/Web/Privacy/Guides/Third-party_cookies
- 【確認】`SameSite=Lax` のCookieは、ユーザーが別サイトからトップレベル遷移した場合を除きcross-siteでは送られない。cross-siteのiframeで使うには `SameSite=None; Secure` が必須。同上
- 【確認】ブラウザ別の既定: Firefoxは Total Cookie Protection でサイト別のcookie jarに分離。Safariは ITP で同等の制限が既定有効。Chromeは既定ではthird-party cookieをブロックしない（シークレットモードとユーザー設定時のみ）。同上
- 【確認】CHIPS（`Partitioned` 属性）: トップレベルsiteをキーにした別jarへ保存。`Secure` 必須。例は `Set-Cookie: __Host-example=…; SameSite=None; Secure; Path=/; Partitioned;`。MDN上は「Baseline 2025、2025年12月から最新ブラウザで利用可」。https://developer.mozilla.org/en-US/docs/Web/Privacy/Guides/Privacy_sandbox/Partitioned_cookies
- 【確認】Storage Access API: ユーザー操作（クリック等）が必須。埋め込み側originを過去にfirst-partyとして操作していないと自動拒否（Firefoxは30日以内）。Safari / Chromeは未許可の埋め込みに毎回プロンプト。sandbox付きiframeでは `allow-storage-access-by-user-activation` が要る。https://developer.mozilla.org/en-US/docs/Web/API/Storage_Access_API
- 【確認】Public Suffix List（PRIVATE節）: 申請ドメインの有効期限が申請日から2年超必要、`_psl` TXTレコードでの検証、「PSLは回避策（workaround）ではない」、反映は下流製品次第で早める手段がなく、取り消しにも同じ遅延がかかる。https://github.com/publicsuffix/list/wiki/Guidelines

### 1.10 代替候補

- 【確認】openvscode-server（gitpod-io、MIT）: 最新release `openvscode-server-v1.109.5`（2026-02-20）、最終push 2026-09-24。code-server（1.149.0、2026-12）より約10か月分古い。GitHub API
- 【確認】code-serverとの違い: openvscode-serverはVS Codeの直接fork、code-serverはsubmodule + パッチで自己ホスト向け機能（認証、proxy等）を追加。`CS:docs/FAQ.md:465-474`
- 【確認】Microsoft公式 VS Code Server: 「サービスとしてホストすることは許可されない」「1インスタンスは単一ユーザー向け」。https://code.visualstudio.com/docs/remote/vscode-server
- 【確認】VS Code Serverライセンス: 「社内ネットワーク内の機器で」「host, share, publish, rent or lease してはならない」「単体の提供物として、または自分のアプリと組み合わせて他者に使わせてはならない」。https://code.visualstudio.com/license/server （Section 1.1、Section 5）

---

## 2. 根拠となる公式資料（確認日はすべて 2026-12-09）

| 資料 | URL |
|---|---|
| code-server リポジトリ（ソース・docs・CI・Dockerfile・patches） | https://github.com/coder/code-server |
| code-server 最新release / npm | GitHub API `releases/latest`、`npm view code-server` |
| VS Code `webClientServer.ts` / `remoteExtensionHostAgentServer.ts`（submodule固定SHA） | https://raw.githubusercontent.com/microsoft/vscode/fd90a6deb021003d28f232fd2199a70348aa3d28/src/vs/server/node/webClientServer.ts |
| VS Code Server ドキュメント | https://code.visualstudio.com/docs/remote/vscode-server |
| VS Code Server License Terms | https://code.visualstudio.com/license/server |
| xterm.js リポジトリ / npm | https://github.com/xtermjs/xterm.js 、`npm view @xterm/*` |
| xterm.js Security guide | https://xtermjs.org/docs/guides/security/ |
| xterm.js Flow control guide | https://xtermjs.org/docs/guides/flowcontrol/ |
| Cloudflare Sandbox: ブラウザでターミナルを開く | https://developers.cloudflare.com/sandbox/commands/open-a-terminal-in-the-browser/ |
| Cloudflare Sandbox: Previews | https://developers.cloudflare.com/sandbox/previews/ |
| Cloudflare Sandbox: Previewを独自hostnameで配信 | https://developers.cloudflare.com/sandbox/previews/serve-previews-on-their-own-hostnames/ |
| Cloudflare Workers Limits | https://developers.cloudflare.com/workers/platform/limits/ |
| Cloudflare Durable Objects Limits | https://developers.cloudflare.com/durable-objects/platform/limits/ |
| Cloudflare DO WebSockets best practices | https://developers.cloudflare.com/durable-objects/best-practices/websockets/ |
| Cloudflare Total TLS | https://developers.cloudflare.com/ssl/edge-certificates/additional-options/total-tls/ |
| MDN Third-party cookies | https://developer.mozilla.org/en-US/docs/Web/Privacy/Guides/Third-party_cookies |
| MDN Partitioned cookies (CHIPS) | https://developer.mozilla.org/en-US/docs/Web/Privacy/Guides/Privacy_sandbox/Partitioned_cookies |
| MDN Storage Access API | https://developer.mozilla.org/en-US/docs/Web/API/Storage_Access_API |
| Public Suffix List Guidelines | https://github.com/publicsuffix/list/wiki/Guidelines |
| openvscode-server | https://github.com/gitpod-io/openvscode-server （GitHub API） |

公式docsサイト https://coder.com/docs/code-server は直接取得していない。同内容の正本であるリポジトリ内 `docs/*.md` を読んだ。

---

## 3. 参照したリポジトリのcommit SHA

| リポジトリ | 完全SHA | ブランチ | commit日時 |
|---|---|---|---|
| coder/code-server | `96d893652d6071538c0c65be0d90d684b4e250fc` | main | 2026-12-07 19:42:03 -0900 |
| microsoft/vscode（code-serverのsubmodule固定先。未clone、rawで2ファイル取得） | `fd90a6deb021003d28f232fd2199a70348aa3d28` | （code-server `lib/vscode` が指すcommit） | 2026-12-01T22:46:00Z |
| xtermjs/xterm.js | `196f7bca6f8c60137c8ee7dbfdbb7859c5b2fe7b` | master | 2026-11-27 07:45:46 -0800 |
| cloudflare/sandbox-sdk（既存cloneを再利用） | `61cac81b53334b314e4a4daf04486b9cee9b65c2` | main | 2026-11-02 14:29:23 +0000 |

---

## 4. 技術的な制約

### C-1. code-server内蔵のCookie認証は、別siteのiframeでは成立しない
Cookieが `SameSite=Lax` 固定で `Secure` なし（`CS:src/node/http.ts:329-334`）。属性を変えるフラグはない。Studio（top）とIDE（iframe）を別siteに置くと、このCookieはiframe内のリクエストに送られない。
→ **別site構成を採るなら `--auth none` にして、認証はgateway（Worker）側で全面的に持つ**以外にない。code-server側の認証を残せるのは同一site構成のときだけ。

### C-2. gateway側のIDE/PreviewセッションCookieも、iframe内では `SameSite=None; Secure; Partitioned` が要る
別siteのiframeでは通常のCookieがFirefox / Safariで分離・遮断される。CHIPSの `Partitioned` Cookie（`__Host-` 接頭辞、host-only）が設計書29.4の「host-only、Secure/HttpOnly」と両立する唯一の標準的手段。Storage Access APIはユーザー操作とプロンプトを要し、かつ「過去にIDE originをfirst-partyで操作済み」という条件があるため、初回体験に使えない。

### C-3. WSの認証にCookie以外を使える範囲は限られる
ブラウザの `WebSocket` APIは任意ヘッダを付けられない。
- **PTY用WS**: クライアントが自作（xterm.js）なので、`Sec-WebSocket-Protocol` または接続後の最初のメッセージでチケットを渡せる。
- **code-serverのWS**: VS Codeのクライアントが自分で張るため、チケットを差し込めない。Cookie（C-2）に頼るか、URLパスに秘密を埋めるしかない。後者は29.4の「URL/Referer/ログへ漏らさない」に反する。

### C-4. code-serverのOriginチェックはgatewayのヘッダ次第で無意味になる
`Forwarded` / `X-Forwarded-Host` を無検証で信用する（`CS:src/node/http.ts:474-501`）。HTTPにはOriginチェックがなく、Originなしも通す。
→ gatewayは外部から来たこれらのヘッダを必ず削除・上書きし、Origin検査（HTTPの状態変更系とWSの両方）を自前で行う必要がある。`getTcpPort().fetch()` 経由でcode-serverに届く `Host` の実値は未確認（Sandbox docsは、パス前置構成では `Host: container` になると記載）。`Host` がブラウザのOriginと一致しなければWSは403になるので、`X-Forwarded-Host` をgatewayが設定するか `--trusted-origins` に正確なIDE hostを1件だけ入れる必要がある。

### C-5. `--auth none` のcode-serverは、同じコンテナ内の全プロセスから無認証で使える
`getTcpPort()` は `0.0.0.0` listenを要求する。同一コンテナ内のユーザーアプリ・依存パッケージのinstall script・Claude Codeが起動した任意プロセスは、`localhost:<IDEポート>` へ直接つないでターミナルを得られる。サーバ側プロセスはOriginヘッダも自由に偽装できる。
→ 「PreviewからIDEへ到達不可」は**ブラウザ境界とgatewayの経路**では実現できるが、**コンテナ内のネットワーク**では実現できない。ユーザーアプリのサーバ側コードが自分でIDEポートへ中継すれば、Preview origin経由でIDEが露出する。もっとも、そのコードは既に同じFSとシェル権限を持っているので権限は増えない。問題になるのはPreviewを他人へ公開する場合のみ（29.13は開発Sandboxを直接公開しない方針なので整合する）。

### C-6. 内蔵port proxyは既定で有効で、設計の「固定されたサービス種別のみ」に反する
無効化しないと、IDE origin上で `/proxy/<任意port>/` が動く。Preview（ユーザーアプリ）がIDE originで配信されることになり、IDEのservice worker・IndexedDB・（存在すれば）Cookieと同一originになる。`--disable-proxy` が必須。

### C-7. webviewがIDEと同一origin
code-serverは拡張のwebview（Markdownプレビュー、拡張詳細ページ等）をIDE originから配信する。上流VS Codeが持つ「webviewは別origin」の隔離がない。IDE originには、そのプロジェクトのIDEセッション以上の権限を一切持たせてはならない（Studioの管理Cookie・APIトークンを置かない）。

### C-8. code-serverのファイルアクセス・ターミナル・拡張ホストは、code-serverプロセスがいる環境で動く
リモートFSを開く公式手段（Remote-SSH等）はcode-serverでは使えない（`CS:docs/FAQ.md:132-140`）。code-serverは「自分が動いているマシンのFS」を編集し、そこでターミナルを開く。別コンテナのworkspaceを開くには、(a) ネットワークFSのmount、(b) 自作FileSystemProvider拡張、(c) ファイル同期、のいずれかが要る。いずれもcode-serverの標準機能ではない。

### C-9. PTY中継はDOを常駐させる
Hibernation不可のため、ターミナル接続中はDOがメモリに残り続ける（duration課金が発生する）。設計の「連続4時間」上限まで常駐しうる。code-serverのWS・HMRのWSも、sandboxのinactivity timeoutを延長するために両端acceptの中継が必要で、同様に常駐要因になる。

### C-10. WSは切れる前提で設計する必要がある
ランタイム更新で最大20分後に切断、Workerのデプロイでも標準API WSは切断される。PTYはtmux等でセッションを保持して再attach、code-serverは自前の再接続（猶予既定3時間）に任せる。

### C-11. フロー制御は自作が必要
公式ターミナル例もaddon-attachもバックプレッシャを持たない。大量出力（`yes`、ビルドログ）でブラウザ側の50MBバッファ超過＝データ破棄、またはDOのメモリ128MB圧迫が起こりうる。ACK方式を自作し、Ctrl-Cの応答性で閾値を調整する。

### C-12. 証明書とhostnameの階層
設計書29.4の例 `<project>.preview.example.net` は2階層なのでUniversal SSLの対象外で、Advanced Certificate Manager（有料）が要る。専用ドメインの1階層目（`<project>.example-preview.net`）に置けばUniversal SSLのワイルドカードで足りる。

### C-13. 同一registrable domain配下のプロジェクト同士は「同一site・別origin」
`a.example-preview.net` と `b.example-preview.net` はoriginは別だがsiteは同じ。SameSiteはこの2つを区別しない。`Domain=example-preview.net` のCookieを片方が書くと他方に届く（cookie tossing）。`__Host-` 接頭辞のCookieだけを信用することで防げる。プロジェクト単位でsiteまで分けるにはPSL登録が必要だが、2年超の登録期間、反映遅延、「回避策目的は不可」という条件がある。

### C-14. 拡張機能とegress
拡張のインストールは、サーバ側（code-serverプロセス）とブラウザ側の両方からopen-vsx.orgへ通信する。egress原則deny（29.2）の下では、許可リストに追加するか、マーケットプレースを無効化して拡張を事前同梱するかの選択になる。拡張は拡張ホスト内で任意コードを実行できるため、導入を許すなら実質「任意コード実行面」が1つ増える。

### C-15. 非root
code-server自体は非rootで動く。公式Docker imageはNOPASSWD sudo付きなので使えない。リリースのtarball / debを自前imageに入れる。Sandboxの `exec()` は既定rootで、`user` 指定は隔離境界にならない（公式明記）。これは29.1の「UIDだけを隔離境界とみなさない」と一致する。

---

## 5. 未検証事項

実機・実ブラウザでの確認は一切行っていない。以下はすべてSpike対象。

1. 別siteのiframeに置いたcode-server 4.149.0が、Chrome / Firefox / Safari（macOS・iPadOS）で実際に起動し、編集・ターミナル・webview・拡張が動くか。
2. `Partitioned` Cookieの各ブラウザ実挙動（特にSafari。MDNの「Baseline 2025」表記以上の版番号は未確認）。WSハンドシェイクにPartitioned Cookieが付くか。
3. third-party（分離ストレージ）コンテキストでのservice worker登録可否（code-serverのwebviewはservice worker依存）。FirefoxとSafariで特に不明。
4. iframeの `sandbox` 属性を付けた場合にcode-serverが動く最小トークン集合、および `allow`（clipboard-read / clipboard-write 等）の必要性。
5. `getTcpPort().fetch()` でcode-serverへ届く `Host` ヘッダの実値と、`X-Forwarded-Host` をWorkerから設定できるか。
6. gatewayで `Content-Security-Policy: frame-ancestors` を**追加**したとき、VS Codeが付ける既存CSPヘッダとの併存で壊れないか（CSPは複数ヘッダの積集合になるため、追加ヘッダは `frame-ancestors` のみにすれば理論上は安全。未確認）。
7. code-serverの実メモリ消費（アイドル時、TypeScript言語サーバ起動時）と起動時間。公式の「最小1GB」以外の実測値なし。
8. `EXTENSIONS_GALLERY` にどの値を入れるとマーケットプレースUIが完全に無効になるか（パッチ上は `env.EXTENSIONS_GALLERY ? JSON.parse(...) : 既定` なので `{}` で空にできると読めるが、未確認）。
9. Open VSXの利用規約（商用サービスからの自動アクセス、再配布の可否）。未読。
10. Claude CodeのTUIをtmux配下で動かしたときの表示・マウス・truecolor・bracketed paste・日本語IME確定の挙動。
11. xterm.js 6.0.0での日本語IME（macOS標準IME、Google日本語入力、Windows MS-IME、iPadOS）の実挙動。
12. `container.exec({pty})` の出力ストリームにバックプレッシャが効くか（readを止めればPTY側が止まるか）。
13. ランタイム更新時「最大20分」の実際の切断頻度。
14. Cloudflare for SaaS / ワイルドカードrouteでプロジェクト数が増えた場合の上限・費用。
15. code-serverが同梱する組み込み拡張・Nodeバイナリを含めた、リリースtarball内の `ThirdPartyNotices.txt` の実内容（ビルドスクリプトでコピーされることは確認したが、tarballは未取得）。
16. Microsoftの商標（"Visual Studio Code" / "VS Code"）をKataStudioのUI・説明文でどこまで使えるか。法務判断が必要。
17. `--disable-file-cache`、`--enable-remote-storage` を分離ストレージ環境で使ったときの効果。

---

## 6. 設計書v0.10との矛盾

| # | 設計書の記述 | 確認した事実 | 影響 |
|---|---|---|---|
| X-1 | **29.4（SEC-04）**「Preview/IDE/Studioは別originかつ可能な限り別site。Cookieはhost-only、Secure/HttpOnly、適切なSameSite」 | code-server内蔵CookieはSameSite=Lax固定・Secureなし（C-1）。別siteのiframeでは使えない | 「適切なSameSite」を **IDE/Previewホストでは `SameSite=None; Secure; HttpOnly; Partitioned; __Host-`、Studio管理Cookieは `Lax` 以上でhost-only** と具体化する必要がある。code-serverは `--auth none` 固定 |
| X-2 | **29.4**「接続チケットは…URL/Referer/ログへ漏らさない」 | iframeの `src` はGETなので、チケットを渡す素直な方法はURLクエリになる。code-serverのWSにはチケットを差し込めない（C-3） | チケットの受け渡しを「iframeを対象にしたフォームPOST」等に限定する設計が必要。7節に案 |
| X-3 | **8節**「任意のホスト・ポートをプロキシしない」、**29.4**「プロキシは固定されたサービス種別のみ」 | code-serverは `/proxy/:port`、`/absproxy/:port` が既定で有効（C-6） | `--disable-proxy` と `remote.autoForwardPorts: false` を必須設定に。gateway側でも `/proxy/`、`/absproxy/` を404にする二重化 |
| X-4 | **4節の図**（PTY・IDE・FSが同一Project Sandbox内で共有FS）と **ED-01**「code-serverを同一workspaceに接続／AIと人の変更が双方に反映される」 vs **29.1（SEC-01）**「Claude CodeのPTYをAgent環境、IDE編集をExecution環境。共有FSの直接mountを当然視しない」 | code-serverは自分のいる環境のFSしか開けず、ターミナルもそこで動く（C-8） | 29.1の分離を採ると、code-serverはExecution側に置くしかない（Agent側に置くとIDEターミナルからClaude資格情報が読める）。するとClaude Code（Agent側）の編集とIDE（Execution側）の編集は**同期機構越し**になり、ED-01の「双方に反映」は遅延と競合を伴う。ED-01の受入条件に同期遅延の上限と競合時の挙動が必要 |
| X-5 | **3節**「コード｜code-server｜ファイル・検索・編集・ターミナル」 | IDEのターミナルは任意コード実行面。`--auth none` では同一コンテナ内から無認証で到達可能（C-5） | 29.1の負例（「localhost横取り」「任意子プロセス」）にIDEポートを明示的に含める必要がある。IDEターミナルを残すか無効化するかはADR事項 |
| X-6 | **29.4**「PreviewからIDEや管理APIへ到達できないことを試験」（8節にも同旨） | ブラウザ・gateway経路では実現可能。コンテナ内ネットワークでは不可能（C-5） | 受入条件の文言を「Preview originのブラウザコンテキストから、IDE originのHTTP/WSと管理APIへ認証付きで到達できない」に限定しないと、合格不能な試験になる |
| X-7 | **29.4** 例示ドメイン `<project>.preview.example.net` / `<project>.ide.example.org` | 2階層ワイルドカードはUniversal SSL対象外（C-12） | 有料のACMを前提にするか、1階層（`<project>.<専用ドメイン>`）に変更するか決める必要がある |
| X-8 | **7節**「イメージ：非root…code-server」 | 公式Docker imageはNOPASSWD sudo付き（C-15） | 「公式imageを流用しない。リリース成果物を固定版・digest付きで自前imageへ導入」と明記が必要 |
| X-9 | **7節**「アイドル10分」、**8節**「長時間WSも失効・所有権・generation…」 | PTY中継はHibernation不可でDO常駐（C-9）。素通しWSはsandboxを延命しない | OPS-03/04（費用）にDO duration課金を算入する必要がある。アイドル判定の入力源（PTY入出力、IDEのheartbeat、HMR）を定義する必要がある |
| X-10 | **8節**「CLI出力の録画・永続化・分析を初期は行わない」 | 再接続で画面を復元するには、tmuxのスクロールバック（sandbox内メモリ）か中継側のリングバッファが要る | 「sandbox内・メモリ上・セッション終了で消える保持」は録画に当たらないと明文化するか、ADRで判断 |
| X-11 | **29.2（SEC-02）** egress原則deny | 拡張マーケットプレース（open-vsx.org）と更新チェック（api.github.com）が既定で外部通信する（C-14、1.6） | `--disable-update-check`、`--disable-telemetry` を必須に。マーケットプレースの扱いはADR-011で決定 |
| X-12 | **ADR-011**「code-server配布・拡張機能の条件」 | MITで再配布可。リポジトリ直下のThirdPartyNoticesは古く、正はリリース同梱版（1.1） | ADR-011に「告知文はリリースtarball同梱の `LICENSE` と `ThirdPartyNotices.txt` をimage内に保持」「Microsoft Marketplace不使用」「署名検証が無効化されている事実」を記録 |
| X-13 | **18節** 参照 `https://coder.com/docs/code-server/guide/`「埋め込みは未検証」 | 埋め込みを妨げるヘッダは無いことをソースで確認（1.4）。実ブラウザは未検証のまま | 記述を「ヘッダ上の障害なし、Cookieは内蔵認証では不可、実ブラウザ未検証」に更新可能 |

矛盾ではないが整合を確認できた点:
- **29.5**「IDE設定は既定で保存しない」: `--user-data-dir` と設定ディレクトリをworkspace外に置けば、allowlist方式のsnapshotから自然に外れる。除外対象は `~/.local/share/code-server/`（`extensions/`、`coder.json`、`heartbeat`、`serve-web-key-half`、`User/`、ログ）と `~/.config/code-server/config.yaml`（パスワード入り）。workspace内の `.vscode/` はソース扱いにするか別途決める。
- **INIT-04 / E30-03**「IDEの個別health」: `/healthz` が使える。ただし `status` は「60秒以内にアクセスがあったか」なので、readiness判定はHTTP 200が返ることだけを見るべきで、`alive` / `expired` を見てはいけない。

---

## 7. 推奨する解決方法

以下はすべて推測を含む提案であり、8節のSpikeで成立を確認するまで確定ではない。

### R-1. code-serverの起動構成（固定）

```
code-server \
  --auth none \
  --bind-addr 0.0.0.0:<固定IDEポート> \
  --disable-proxy \
  --disable-telemetry \
  --disable-update-check \
  --disable-getting-started-override \
  --disable-workspace-trust（要判断） \
  --user-data-dir /var/lib/kata/ide-data（workspace外） \
  --extensions-dir /opt/kata/ide-extensions（読み取り専用の事前同梱） \
  --config /dev/null相当（パスワード入りconfigを生成させない。挙動はSpikeで確認） \
  --trusted-origins <このプロジェクトのIDE host 1件のみ>（またはgatewayがX-Forwarded-Hostを設定） \
  --app-name <承認された名称> --locale ja \
  /workspace
```
加えてユーザー設定に `remote.autoForwardPorts: false`。`--proxy-domain` と `--skip-auth-preflight` は使わない。導入は公式リリースのtarball / debを版とsha256で固定。公式Docker imageは使わない。

### R-2. 認証はgatewayが全面的に持つ（code-serverの認証に依存しない）

1. Studio SPA（`studio.<domainA>`）が管理APIに「IDE接続チケット」を要求（session + CSRF + owner + generation検査）。チケットは短命・一回使用・`kind=ide`/host/project/generation/sessionに束縛。
2. SPAは**非表示フォームをiframeに向けてPOST**する（`<form method="post" target="ide-frame" action="https://<project>.<domainC>/__kata/session">`、本文にチケット）。URLにもRefererにも載らない。
3. IDEホストのWorkerがチケットを検証・消費し、`Set-Cookie: __Host-kata_ide=<不透明ID>; Secure; HttpOnly; SameSite=None; Partitioned; Path=/` を返して `303 /` へ。
4. 以降のIDEホスト宛HTTP/WSは、このCookie → サーバ側セッション（project / generation / 失効時刻）を毎回照合。失効・generation不一致で401、既存WSは切断。
5. gatewayは全レスポンスに `Content-Security-Policy: frame-ancestors https://studio.<domainA>` を追加。外部由来の `Forwarded` / `X-Forwarded-*` を削除して自分で設定。WSとHTTP状態変更系で `Origin` が当該IDE hostと完全一致することを検査。`/proxy/`、`/absproxy/`、`/login`、`/logout`、`/update` は404。

Previewホストも同じ方式（`kind=preview`、別Cookie名、別ドメイン）。

### R-3. PTY用WSはStudio originに置き、Cookie + Origin + チケットの三重で守る

PTYはStudio SPA自身のUIなので、`wss://studio.<domainA>/api/pty/<project>` とし、(a) Studioのsession Cookie（first-partyなので通常のLaxで届く）、(b) Origin完全一致、(c) 接続直後の最初のメッセージで一回使用チケットを送る。`Sec-WebSocket-Protocol` にチケットを載せる方式はヘッダがログに残りやすいので第二候補。URLクエリには載せない。

### R-4. ドメイン構成

- Studio: `studio.<domainA>`（管理API同居）。
- Preview: `<project-label>.<domainB>`。IDE: `<project-label>.<domainC>`。それぞれ**専用のregistrable domain**、1階層目に置く（Universal SSLのワイルドカードで足りる）。
- ラベルは `<kind>-<推測困難なID>` 等の1ラベル。ポート番号はhostnameに入れず、gatewayが `kind` から固定ポートへ対応づける（任意ポート指定を受けない）。
- Cookieは必ず `__Host-` 接頭辞・`Domain` なし。`__Host-` でないCookieは信用しない。
- PSL登録は初期（R0〜R3）では行わない。プロジェクト間のsite分離は `__Host-` Cookie + origin分離で代替し、残余リスクとして記録。外部公開を広げる段階で再評価。

### R-5. IDEの配置と29.1の両立（ADR-033 / ADR-036と連動）

選択肢と評価（推測）:

| 案 | 内容 | ED-01 | SEC-01 | 評価 |
|---|---|---|---|---|
| A | code-serverをExecution環境に置き、workspaceの正本もExecution側。Agent（Claude Code）は同期・実行契約越しに編集 | 同期遅延あり | Claude資格情報はIDEターミナルから見えない | 29.1の候補構成に最も素直。同期の実装負担が大きい |
| B | 単一コンテナにPTY・IDE・FSを同居（4節の図のまま） | 即時反映 | IDEターミナル・ユーザーアプリからClaude資格情報が読める | R0の運営者fixture検証には使える。第三者のClaude契約を扱う段階では29.1に反する |
| C | code-serverをAgent側に置き、ターミナルを無効化 | 即時反映 | 拡張・タスク・デバッグ実行など他の実行面が残り、塞ぎきれない | 非推奨 |
| D | IDEをcode-serverではなく、Studio内蔵の軽量エディタ（Monaco等）+ 管理API経由のファイル読み書きにする | 管理API経由で反映 | 実行面なし | ED-01の文言（code-server）と3節の「ターミナル」を変える必要がある。代替ADR候補 |

推奨: **R0のSpikeは案Bで埋め込み・Cookie・WSの成立だけを先に確認し、E40-01（Agent/Execution分離Spike）の結果で案AかDを選ぶ**。案Aが成立しない場合の退避先として案Dを比較ADRに入れておく。

### R-6. xterm.jsクライアント

- `@xterm/xterm` 6.0.0 + `addon-fit` + `addon-webgl`（失敗時はDOMレンダラへ）+ `addon-unicode-graphemes`（日本語・絵文字幅、要検証）。
- `addon-attach` は使わず自作プロトコル: バイナリframe = PTY入出力、テキストframe(JSON) = `resize` / `ack` / `auth` / `ping`。公式ターミナル例の形式を拡張する。
- `addon-clipboard` は読み込まない（OSC 52を無効のままにする）。
- `linkHandler` を明示設定: http/httpsのみ、`noopener,noreferrer` で新規タブ、`allowNonHttpProtocols` は付けない。
- `windowOptions` は既定（全無効）のまま。`onTitleChange` 等で得た文字列はテキストとしてのみ扱う（`innerHTML` 禁止）。
- フロー制御: `term.write(data, cb)` のACK方式。中継側はACK未達がHIGHを超えたらPTY読み出しを止める。
- 再接続: sandbox内でtmux（または専用のPTY保持デーモン）にセッションを持たせ、WS再接続時に再attach。指数バックオフ。close code 1000は再接続しない。
- 端末を置くページ（Studio SPA）のJSはシェルに触れるので、SPAに第三者スクリプトを入れない。CSPで `script-src 'self'`。

### R-7. 拡張機能（ADR-011）

初期は**マーケットプレース無効・拡張の事前同梱なし（組み込みのみ）**を推奨。理由: egress deny、拡張=任意コード、署名検証が無効、Open VSX規約未確認。必要になった拡張は版とハッシュを固定してimageに同梱し、ADRで個別承認する。

### R-8. 代替IDEの位置づけ

- openvscode-server: MITで利用可能だが、最新releaseが2026-02（VS Code 1.109系）で更新が遅い。内蔵認証・`--disable-proxy` 相当の自己ホスト機能も薄い。code-serverに重大な問題が出た場合の予備。
- Microsoft VS Code Server / `code serve-web` / vscode.dev tunnels: ライセンスが「サービスとしてのホスト」「他者に使わせる提供」を禁じる。tunnelsはMicrosoftの中継とアカウントに依存し、自前のorigin・認証・egress統制の外に出る。いずれも不可。

---

## 8. 必要なSpike

### S-1. 別site iframe内code-serverの成立確認
- **目的**: R-1 + R-2の構成で、IDEが主要ブラウザで動くかを確定する。
- **手順概要**: テスト用に3つのregistrable domain（または2つ + workers.dev）を用意。Workerで R-2 のフォームPOST → Partitioned Cookie → code-server（`--auth none --disable-proxy`）中継を最小実装。Chrome / Firefox / Safari(macOS) / Safari(iPadOS) / Edge で、ファイル編集、保存、検索、ターミナル、Markdownプレビュー（webview + service worker）、再読込、WS再接続を確認。third-party cookieを「すべてブロック」にした設定でも確認。
- **合否基準**: 既定設定の全対象ブラウザで上記操作が成功。Cookieが `Partitioned` で保存され、別のtop-level siteから同じIDE hostを埋め込んでもセッションが共有されない。`frame-ancestors` によりStudio以外からの埋め込みが拒否される。
- **ブロックする設計判断**: ADR-003 / ADR-036（origin構成）、IDEタブをiframeにするか別タブにするか、案D（内蔵エディタ）への切替要否。

### S-2. gatewayヘッダ正規化とOrigin検査の負例
- **目的**: C-4の穴を塞げるか確認。
- **手順概要**: 外部から `X-Forwarded-Host` / `Forwarded` / 偽 `Origin` / Originなし / 別プロジェクトhostのOriginでWS upgradeとHTTP POSTを送る。`getTcpPort().fetch()` でcode-serverへ届く `Host` を記録。`/proxy/3000/`、`/absproxy/3000/`、`/login`、`/update` を叩く。
- **合否基準**: すべての負例がgatewayで拒否（code-serverまで到達しない）。正規経路のWSは接続成功。
- **ブロックする設計判断**: E19-01の認可proxy仕様、`--trusted-origins` を使うか `X-Forwarded-Host` を使うか。

### S-3. PTY中継（tmux + ACKフロー制御 + 再接続）
- **目的**: 公式CLIのTUIが、tmux越し・WS越しで実用になるか。
- **手順概要**: `container.exec({pty})` + tmux + xterm.js 6.0.0。運営者fixture（認証情報なしのTUI、または運営者自身のアカウント）で、resize、Ctrl-C、日本語IME入力（macOS / Windows / iPadOS）、`yes` 大量出力中のCtrl-C応答、ページ再読込後の画面復元、Workerデプロイによる切断からの復帰、2タブ同時接続を確認。ACK閾値を変えてメモリと応答時間を測る。
- **合否基準**: 日本語の未確定文字列・確定が崩れない。`yes` 実行中のCtrl-Cが1秒以内に効く。DOメモリが上限内。再接続後に画面が復元される。データ破棄例外が出ない。
- **ブロックする設計判断**: tmux採用か専用PTYデーモンか、X-10（スクロールバック保持の扱い）、AG-01の受入条件。

### S-4. Preview + HMRの別site iframe
- **目的**: PR-01（HMRとAPIアクセス、Studio認証と分離）の成立確認。
- **手順概要**: Vite + Honoをsandboxで起動し、`<label>.<domainB>` で配信。`allowedHosts` 設定、HMRのWS（両端accept中継）、Partitioned Cookieでのpreview認証、iframe `sandbox` 属性の最小集合を確認。Preview内JSからIDE host・Studio APIへ `fetch` / WS / フォームPOST / `window.top` 遷移を試す。
- **合否基準**: HMRが動く。Preview originからIDE・管理APIへの認証付きアクセスがすべて失敗。top navigationが阻止される。
- **ブロックする設計判断**: SEC-04の受入文言（X-6）、iframe sandbox方針。

### S-5. コンテナ内からのIDEポート到達（残余リスクの確定）
- **目的**: C-5の範囲を実測し、29.1の負例として記録する。
- **手順概要**: ユーザーアプリ相当のプロセスから `localhost:<IDEポート>` へHTTP/WS接続し、ターミナルを開けるか確認。Agent/Execution分離構成（E40-01）でも同じ試験を行う。
- **合否基準**: 合否ではなく事実の記録。分離構成でAgent環境からExecution側IDEへ、またその逆へ到達できないことを確認できれば合格。
- **ブロックする設計判断**: ADR-033、IDEターミナルの有無、R-5の案選択。

### S-6. code-serverのリソースと起動時間
- **目的**: 2 vCPU / 8GiB候補（7節）とINIT-04のreadiness時間の根拠を得る。
- **手順概要**: 候補instance typeでcode-server起動から `/healthz` 200、workbench表示完了までの時間、アイドル時とTypeScript言語サーバ起動時のRSSを測る。Claude Code・Vite・Honoと同時稼働させる。
- **合否基準**: 初期化の目標時間内（設計側で値を決める必要あり）。メモリ合計が上限の一定割合以下。
- **ブロックする設計判断**: OPS-03（資源上限）、IDEを遅延起動（コードタブを開いたとき）にするか常時起動にするか。

### S-7. マーケットプレース無効化とライセンス成果物の確認
- **目的**: ADR-011の確定。
- **手順概要**: リリースtarball 4.149.0を取得（実行せず展開のみ）し、`LICENSE` と `ThirdPartyNotices.txt` の内容、組み込み拡張一覧を記録。隔離環境で `EXTENSIONS_GALLERY` の値を変えてUIと通信先を確認。egress denyの下でcode-serverが外部へ出ようとする宛先を全件記録。
- **合否基準**: 外部通信ゼロで起動・編集できる設定が特定できる。再配布に必要な告知文の一覧が確定する。
- **ブロックする設計判断**: ADR-011、SEC-02の許可リスト、E01-02の完了条件。

---

## 9. 人間の承認が必要な事項

1. **ドメインの取得と構成**: Studio / Preview / IDE 用に3つの別registrable domainを取得するか（費用、更新管理）。1階層構成（R-4）にするか、ACMを購入して2階層にするか。
2. **Spike用のCloudflareリソース作成**（zone追加、ワイルドカードDNS、route、Containers利用）。課金が発生するため、本調査では作成していない。
3. **IDEの提供形態**: iframe内code-server（別site + Partitioned Cookie）で進めるか。成立しないブラウザがあった場合に、対応ブラウザから外すか、IDEを別タブで開くか、内蔵エディタ（案D）に切り替えるか。
4. **IDEターミナルを残すか**: 3節は「ターミナル」を明記しているが、任意コード実行面が増える。29.1の分離方針との優先関係。
5. **4節の図（同居）と29.1（分離）のどちらを初期実装の前提にするか**、およびED-01の受入条件に同期遅延を許容するか。
6. **拡張機能の方針**（ADR-011）: マーケットプレース無効で始めるか、Open VSXを許可するか。許可する場合はOpen VSX規約の確認と、egress許可リストへの追加。
7. **再接続用スクロールバックの保持**が8節の「録画・永続化を行わない」に抵触しないという解釈の承認（X-10）。
8. **Public Suffix List登録をしない**という初期方針と、その残余リスク（プロジェクト間が同一site）の受容。
9. **商標表記**: UI・説明文での "VS Code" / "code-server" の呼称。法務確認。
10. **対応ブラウザの範囲**（特にSafari / iPadOS）。CHIPSとservice workerの挙動次第で対象を絞る必要がありうる。
11. **DO常駐による費用増**（PTY・IDE・HMRのWS中継）をOPS-03/04の予算に含めることの承認。

---

## 10. Issue計画への具体的提案

### 10.1 既存Sub-issueの修正

**E01-02（VideoQ・全Skills・IDE等のライセンス調査）**
- 受入条件に追加: 「code-server 4.149.0（VS Code 1.149.0、submodule `fd90a6d`）とxterm.js 6.0.0のMIT確認、リリースtarball同梱の `LICENSE` / `ThirdPartyNotices.txt` をimageに保持する手順、Microsoft Marketplace不使用、VS Code Server / tunnels不採用の理由をADR-011に記録」。
- 本報告で机上調査分は完了。残りはS-7（tarball実物の確認）。

**E02-01（Sandbox SDK固定版・PTY/WS/IDE/Preview Spike）** → 3分割を提案
- **E02-01a「PTY中継Spike」**（= S-3）: 要求 AG-01, SB-05。依存 E01-01, E03-01。
- **E02-01b「code-server起動・中継Spike」**（= S-6 + S-2の正常系）: 要求 ED-01。依存 E03-01。E01-01（Claude条件）には依存しないので並行可能。
- **E02-01c「Preview/HMR中継Spike」**（= S-4の正常系）: 要求 PR-01。依存 E03-01。
- 理由: 現状は1件に4要求が載り、Claude規約（E01-01）待ちでIDE・Previewの検証まで止まる。b / c は規約と無関係に着手できる。
- 受入条件の「IDE認証付き接続の証跡」は、code-server内蔵認証ではなくgateway認証である旨に修正。

**E40-03（Origin・接続権限・ポート横取り Spike）**
- 受入条件「別site cookie/WS/HMR/redirect/port負例を確認」を具体化:
  - S-1のブラウザ行列（Chrome / Firefox / Safari macOS / Safari iPadOS / Edge、third-party cookie全ブロック設定を含む）。
  - Partitioned Cookieの分離確認、`frame-ancestors`、フォームPOSTによるチケット受け渡しでURL・Referer・アクセスログに秘密が残らないこと。
  - S-2の負例（偽 `X-Forwarded-Host`、偽Origin、`/proxy/<port>`、`/absproxy/<port>`）。
  - S-5（コンテナ内からのIDEポート到達）の事実記録。
- 依存に **新規 E40-03P（ドメイン・zone準備）** を追加。依存元を E02-01 → E02-01b, E02-01c に変更。

**E06-01（固定Sandbox image・supervisor・SBOM）**
- 受入条件に追加: 「code-serverは公式リリース成果物を版 + sha256固定で導入（公式Docker image不使用、sudoなし）」「R-1の起動フラグが固定されている」「`--user-data-dir` と設定ディレクトリがworkspace外」「`LICENSE` / `ThirdPartyNotices.txt` を保持」「起動時に外部通信が発生しない（更新チェック・テレメトリ・マーケットプレース）」。

**E19-00（内部PTY・IDE・Preview実統合）**
- 受入条件に追加: 「ACKフロー制御（大量出力中のCtrl-C応答）」「WS切断（デプロイ・ランタイム更新）からの自動復帰」「日本語IME」「IDE/HMRのWS中継がinactivity timeoutを延長する」「アイドル判定の入力源の定義」。
- 依存に E02-01a/b/c を追加（E40-03経由の間接依存だけでは不足）。

**E19-01（認可proxy・originと接続の本統合）**
- 受入条件「実ブラウザでport横取り・CSRF/WS/Preview→IDEを拒否」を、X-6に沿って「Preview originのブラウザコンテキストから、IDE originのHTTP/WSおよび管理APIへ認証付きで到達できない」に修正。
- 追加: 「`__Host-` + `Partitioned` Cookie」「チケットはフォームPOSTで受け渡し」「session失効・generation変更で既存WSが切断される」「外部由来 `Forwarded` 系ヘッダの除去」。

**E05-G03（全アクセス経路認可・session失効）**
- 追加: 「Studio管理Cookieは `SameSite=Lax` 以上・host-only・`__Host-` で、Preview / IDEホストへ送られないことを実ブラウザで確認」「PTY WSはCookie + Origin + 初回メッセージのチケット」。

**E41-01（module保存manifestと整合backup）**
- 受入条件に追加: 「code-serverのdata / config / extensionsディレクトリがsnapshotに含まれないことの負例」「workspace内 `.vscode/` の扱いをmanifestで宣言」。

**E30-03（初期Git・起動・readiness）**
- 注記追加: 「IDEのreadinessは `/healthz` のHTTP 200で判定し、`status` フィールド（alive / expired）は使わない」。

**E40-01（Agent/Execution分離と資格情報境界 Spike）**
- 受入条件に追加: 「code-serverの配置案A / B / C / D（R-5）を比較し、IDEターミナル・拡張ホスト・タスク実行から模擬credentialに到達できるかを検証」。

### 10.2 新規Issue案

**E40-03P「Spike用ドメイン・zone・証明書の準備」**（R0、P0）
- 範囲: Studio / Preview / IDE用ドメインの選定案、1階層ワイルドカードDNSとroute、証明書方式（Universal SSLかACMか）、PSL非登録の判断記録。
- 受入条件: 人間の承認記録がある。3ホストがHTTPSで到達可能。ADR-036にドメイン構成と残余リスクが記載されている。
- 依存: なし（人間承認が前提）。E40-03、E02-01b、E02-01c がこれに依存。

**E40-06「IDE配置とworkspace同期方式の比較ADR」**（R0〜R1、P0）
- 範囲: R-5の案A〜Dの比較、ED-01の受入条件（同期遅延・競合時の挙動）の改訂案、4節の図の改訂案。
- 受入条件: E40-01とS-5の実測に基づく採否が記録されている。ED-01 / SEC-01の受入条件が矛盾なく両立する文言になっている。成立しない場合の代替（内蔵エディタ等）が記載されている。
- 依存: E40-01、E02-01b。E06-01、E07-01、E19-00 がこれに依存。

**E19-02「xterm.js端末クライアントの安全設定と中継プロトコル」**（R2、P0）
- 範囲: R-6（自作プロトコル、ACKフロー制御、再接続、linkHandler、OSC 52無効、windowOptions無効、タイトル等の非信頼扱い）。
- 受入条件: 悪意あるエスケープシーケンスのfixture（OSC 52書き込み・読み出し、`javascript:` のOSC 8リンク、タイトル経由のHTML注入、ウィンドウ操作・報告シーケンス、巨大出力）で、クリップボード変更・スクリプト実行・意図しない遷移・データ破棄例外が起きない。15節の「terminal escape処理」の負例に対応づけられている。
- 依存: E02-01a、E18-01。E19-00 がこれに依存。

**E01-03「IDE拡張機能・マーケットプレース方針（ADR-011）」**（R0、P0）
- 範囲: マーケットプレース無効化の方法（S-7）、Open VSX規約の確認、事前同梱拡張の承認手続き、egress許可リストとの整合。
- 受入条件: 外部通信ゼロで起動できる設定が特定されている。許可する拡張があれば版・ハッシュ・ライセンスが記録されている。
- 依存: E01-02。E06-01、E40-02 がこれに依存。

**E19-03「IDE/Previewセッションの発行・失効（Partitioned Cookie方式）」**（R2〜R3、P0）
- 範囲: R-2のチケット → フォームPOST → `__Host-` Partitioned Cookie → サーバ側セッション照合 → 失効時WS切断。
- 受入条件: チケットの再利用・期限切れ・別project・別kind・旧generationがすべて拒否される。URL・Referer・Workerログにチケットとセッション値が出ない。ログアウトでIDE / PreviewのWSが切断される。
- 依存: E40-03、E05-G02。E19-01 がこれに依存（E19-01から切り出す形）。

### 10.3 依存関係の変更まとめ

```
E40-03P ──┬─> E02-01b ──┬─> E40-03 ──> E19-03 ──> E19-01
          └─> E02-01c ──┘
E01-01 ──> E02-01a ──> E19-02 ──> E19-00
E40-01 + E02-01b ──> E40-06 ──> E06-01 / E07-01 / E19-00
E01-02 ──> E01-03 ──> E06-01 / E40-02
```
現行の `E02-01 → E40-03 → E19-00 → E19-01` の一本道に対し、Claude規約（E01-01）に依存しないIDE・Preview・originの検証を先行できるようにするのが主眼。

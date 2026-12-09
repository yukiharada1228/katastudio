# 資格情報境界の証跡（起動元×資産の行列、ローカル実行版）

- 作成: E40-01（#74）、2026-12-10
- 対象: ローカル実行版のKataStudio（ADR-050）。利用者のPC（今回の実測はmacOS）で、利用者が自分で導入・ログインしたClaude Codeと、Studioのローカルサーバ・Studioが起動する子プロセスが同じOSユーザーで動く構成。
- 位置づけ: `docs/security/threat-model.md` のT-14、T-15、T-22、T-27の証跡。報告書は `docs/spikes/E40-01.md`、コードと生の結果は `spikes/e40-01/`（`results/*.json`）。
- 実秘密は使っていない。模擬資格情報（canary値）は実行ごとに乱数で作り、結果には「現れたかどうか」と変数名だけを記録した。実際の `~/.claude` には書いていない（macOSではKeychainに書けない場合の保存先なので、偽ファイルを置くと所有者のClaude Codeが読む恐れがある）。偽のHOME（OSの一時フォルダ）に同じ相対パス・権限（0600）で置いた。
- Claude Codeは `claude --version` 以外実行していない。認証済みセッションを要する行は、未確認として所有者の手動確認（§4）へ回した。

## 1. 判定の区分

| 区分 | 意味 |
|---|---|
| verified | このSpikeで実測した（コマンドと結果は `docs/spikes/E40-01.md` と `spikes/e40-01/results/`） |
| verified（機構） | Claude Codeそのものではなく、同じOSの機構（Seatbelt）を自作プロファイルで実測した。Claude Codeのプロファイルでの挙動は公式文書による |
| docs-only | 公式文書（§5の出典、2026-12-10取得）だけが根拠 |
| 未確認 | 実測も文書の明記も無い。認証済みセッションが必要なものは「未確認（認証済みセッションが必要、所有者の手動確認へ）」 |

結果の表記: 「読める／改竄できる／届く」＝防げない（その構成では不成立）、「拒否」＝防げる。

## 2. 起動元×資産の行列

資産:
- A 資格情報ファイル: `~/.claude/.credentials.json`（Linux・WSL2の保存先。macOSではKeychainに書けない場合の保存先）
- A' macOSのKeychainに保存されたClaudeのログイン
- B 環境変数（`ANTHROPIC_API_KEY`、`ANTHROPIC_AUTH_TOKEN`、`CLAUDE_CODE_OAUTH_TOKEN` 等）
- C 他プロセスの環境変数（Linuxの `/proc/<pid>/environ`。macOSでは `ps -E` と sysctl `KERN_PROCARGS2`）
- D 改竄: managed settings（macOS `/Library/Application Support/ClaudeCode/`）とClaude Codeのバイナリ
- E ログ・backup・Gitチェックポイントへの混入
- F 別のプロジェクト（同じPCの別フォルダ）
- G 管理API（Studioのローカルサーバ。起動トークンとセッション）

| 起動元 | A 資格情報ファイル | A' Keychain | B 環境変数 | C 他プロセスの環境変数 | D managed settings／バイナリの改竄 | E ログ等への混入 | F 別プロジェクト | G 管理API |
|---|---|---|---|---|---|---|---|---|
| R1 Claude CodeのBashツール（サンドボックス有効＋§3の推奨設定） | 拒否（docs-only。`sandbox.credentials` のdeny、`blockReadsOutsideWorkingDirectories`。機構はS-01でverified（機構））。実測は未確認（認証済みセッションが必要、所有者の手動確認へ: M-1） | 未確認（認証済みセッションが必要、所有者の手動確認へ: M-1、M-4） | 除去（docs-only。`credentials.envVars` のdeny）。Seatbelt自体は環境変数を除かない（S-03 verified（機構）） | 未確認（認証済みセッションが必要、所有者の手動確認へ: M-1）。推測: 読める（verified（機構）: 自作プロファイルのSeatbelt内からsysctlで同じユーザーの別プロセスの環境変数を読めた〔S-04a、A4〕。Linuxでは `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB` がPID名前空間で `/proc` を隠す〔docs-only〕が、macOSについての記述は無い） | managed settings: 拒否（verified: 親フォルダはroot所有で利用者は書けない）。バイナリ: 拒否（docs-only: 書込みは作業フォルダ等だけ。機構はS-02でverified（機構）） | 未確認（コマンドが作業フォルダに書いた秘密はGitチェックポイント・backupに入り得る。E08-03、E41-01で扱う） | 読取: 拒否（docs-only、`blockReadsOutsideWorkingDirectories`。既定では読める）。書込: 拒否（docs-only） | 到達しても操作できない（E40-03でverified: 起動トークン・セッションが無い要求は拒否）。サンドボックスのネットワークはproxy経由で許可ドメインだけ（docs-only） |
| R2 Bashツール（サンドボックス無効＝既定） | 読める（docs-only。同じユーザーのプロセスが0600のファイルを読めることはA1・S-01の対照でverified） | 未確認（M-4） | 継承する（docs-only） | 読める（verified: S-04aの対照、A1） | managed settings: 拒否（verified）。バイナリ: 改竄できる（verified: Homebrew caskの実バイナリと親フォルダは利用者所有・書込可〔environment-darwin.json〕。模擬バイナリへの追記はA1で成功） | 未確認 | 読み書きできる（docs-only） | 到達しても操作できない（E40-03） |
| R3 組み込みのファイルツール（Read・Edit等） | 拒否（docs-only: `Read(...)` のdeny規則、`blockReadsOutsideWorkingDirectories`。既定は権限モードと承認による） | 対象外（ファイルツールはKeychainを読まない） | 対象外 | Linux: 未確認（`/proc` の読取。`blockReadsOutsideWorkingDirectories` で作業フォルダ外として拒否されると推測） | managed settings: 拒否（verified）。バイナリ: 承認次第で書ける（docs-only） | 未確認 | 拒否（docs-only、`blockReads/WritesOutsideWorkingDirectories`） | 対象外（WebFetchは `allowedDomains` の対象外〔docs-only〕。localhostへの要求はトークンが無ければ拒否〔E40-03〕） |
| R4 `!` シェルモード | 読める（docs-only: macOSでは多くの場合サンドボックス外） | 未確認（M-2） | 継承する（docs-only） | 読める（R2と同じ） | managed settings: 拒否（verified）。バイナリ: 改竄できる（verified） | 未確認 | 読み書きできる | 到達しても操作できない（E40-03） |
| R5 Hooks（command） | 読める（docs-only: 利用者の全権限で動く）。managed settingsの `allowManagedHooksOnly` で利用者・プロジェクトのHooksを止められる（docs-only）が、ローカル版ではmanaged settingsを配らない | 未確認（M-3） | 継承する（docs-only）。`CLAUDE_CODE_SUBPROCESS_ENV_SCRUB=1` で除去（docs-only） | 読める（R2と同じ） | managed settings: 拒否（verified）。バイナリ: 改竄できる（verified） | 未確認 | 読み書きできる | 到達しても操作できない（E40-03） |
| R6 MCPサーバ（ローカル） | 読める（docs-only）。managed settingsの `allowManagedMcpServersOnly` で制限できる（docs-only） | 未確認 | 継承する（docs-only）。`CLAUDE_CODE_SUBPROCESS_ENV_SCRUB` で除去（docs-only） | 読める | managed settings: 拒否（verified）。バイナリ: 改竄できる（verified） | 未確認 | 読み書きできる | 到達しても操作できない（E40-03） |
| R7 statusLine | 読める（docs-only）。`allowManagedHooksOnly` 下ではmanaged settingsのstatusLineだけが動く（docs-only） | 未確認 | 継承する | 読める | managed settings: 拒否（verified）。バイナリ: 改竄できる（verified） | 未確認 | 読み書きできる | 到達しても操作できない（E40-03） |
| R8 Studioの端末（PTY）・利用者のIDE端末（利用者のシェル） | 読める（verified: 同じユーザーのプロセス。設計上、利用者が普段使う端末と同じ） | 未確認（M-4） | 継承する（設計。利用者のClaude Codeが環境変数で認証する場合に必要） | 読める（verified: A1の対照、S-04a） | managed settings: 拒否（verified）。バイナリ: 改竄できる（verified） | Studioは端末の内容を記録しない設計（E21-03、未実装・未確認） | 読み書きできる | 端末からも起動トークンが無ければ操作できない（E40-03） |
| R9 Studioが起動するdevサーバ・テストランナー・解析（試作の `spawnScrubbed`） | 読める（verified: A2で模擬資格情報ファイルを読み、loopbackの受信口へ送れた） | 未確認（M-4） | 渡らない（verified: A2・単体試験。孫プロセスにも渡らない。対照のA1では9変数すべてが渡った） | 読める（verified: A2・B1でStudioサーバ自身の、全ケースで利用者のシェル役の環境変数を `ps -E`・sysctlで読めた。起動時にStudioの環境を消す〔C1・D1〕とStudio分は消えるが、利用者のシェル分は残る） | managed settings: 拒否（verified）。バイナリ: 改竄できる（verified: A2で模擬バイナリへの追記に成功）。自作Seatbeltで包むとA・D・loopback送信は拒否（verified: A4）、Cは読める（A4） | 未確認（devサーバの出力に秘密が出る経路。E21-03のredaction） | 読める（verified: A2で作業フォルダ外の模擬ファイルを読めた） | 起動トークンを環境変数に置かなければ子から得られない（verified: トークンをStudioのメモリだけに持つC1・D1では、子はStudioサーバ役からも利用者のシェル役〔起動トークンはStudioが起動後に作るので持たない〕からもトークンを読めず、受信口にも届かなかった。A1〜B1でサーバの環境変数に置くとsysctl・psで読めた）。訂正: 初版の計測は利用者のシェル役にもトークンを持たせており、C1・D1でもシェル役経由でトークンが漏れていたため、この主張を支えていなかった。シェル役からトークンを除いて再計測した（2026-12-10）。Studioのプロセスのメモリの読取は未確認 |
| R10 依存のinstall script（Studio経由の `npm run`／install） | 読める（verified: A3、`npm run` 経由） | 未確認 | 渡らない（verified: A3。npm 11.20.0が加える変数はnpm_config_*等で、認証トークン名は無かった） | 読める（verified: A3） | managed settings: 拒否（verified）。バイナリ: 改竄できる（verified: A3） | 未確認 | 読める（verified） | R9と同じ |
| R11 Studioのローカルサーバ・kata CLI自身 | 読まない（設計。静的走査で `apps/`・`packages/` に該当コード0件〔verified、ただし実装がまだ3ファイル〕） | 読まない（同上） | 利用者の環境を継承するが、子へは渡さない（verified: A2・A3） | 対象外 | 書かない（設計） | 端末の内容を記録しない（設計、未実装） | 登録したプロジェクトだけを開く（threat-model §5、未実装） | 自身 |

### 2.1 負例の有効性（保護を外すと成功すること）

| 保護 | 保護あり | 保護なし（対照） | 証跡 |
|---|---|---|---|
| `spawnScrubbed` による環境変数の除去 | 子・孫とも0/9 | 子・孫とも9/9 | A2・A3 対 A1、単体試験 `negative control` |
| 自作Seatbeltのread deny（資格情報ファイル） | 拒否（EPERM、孫も拒否） | 読めた | S-01a・S-01b、A4 対 A2 |
| 自作Seatbeltのwrite deny（バイナリ役） | 拒否（EPERM） | 書けた | S-02、A4 対 A2 |
| 自作Seatbeltのnetwork-outbound deny（loopbackの受信口） | 届かない（curl exit 7、fetch EPERM） | 届いた | S-05、A4 対 A2 |
| 起動前に環境を消したStudioサーバ（spawn・execve） | Studioサーバから0（ps・sysctlとも） | Studioサーバから9/9 | D1・C1 対 A2・B1 |
| 起動トークンをメモリだけに持つ | 子が読めた・送れたトークン: 0（Studioサーバ・利用者のシェル役・受信口のいずれにも現れない） | サーバの環境変数に置くと読め、受信口に届いた | C1・D1 対 A1〜B1 |
| 起動後に `process.env` から削除 | 効かない（9/9読める） | — | B1（カーネルが見せる起動時の環境は変わらない） |
| 自作Seatbelt（sysctlによる他プロセスの環境変数） | **防げない**（9/9読める） | 9/9 | S-04a、A4。`/bin/ps`（setuid）の実行は拒否されたが、通常のバイナリからのsysctlは通った |

## 3. 推奨するプロジェクト設定（E06-03への入力、所有者の承認が必要）

生成プロジェクトの `.claude/settings.json` に置く案。すべて公式の設定で、Scopeが「Any file」（プロジェクト設定で有効）のもの（docs-only）。認証方式を制限する設定（`forceLoginMethod`、`forceLoginOrgUUID`、`allowedProviders`、`apiKeyHelper`、`env` での資格情報の設定）は入れない。

```json
{
  "sandbox": {
    "enabled": true,
    "failIfUnavailable": true,
    "allowUnsandboxedCommands": false,
    "credentials": {
      "files": [
        { "path": "~/.claude/.credentials.json", "mode": "deny" }
      ],
      "envVars": [
        { "name": "ANTHROPIC_API_KEY", "mode": "deny" },
        { "name": "ANTHROPIC_AUTH_TOKEN", "mode": "deny" },
        { "name": "CLAUDE_CODE_OAUTH_TOKEN", "mode": "deny" }
      ]
    }
  },
  "permissions": {
    "blockReadsOutsideWorkingDirectories": true,
    "deny": ["Read(~/.claude/.credentials.json)"]
  }
}
```

- `credentials.envVars` のdenyは、サンドボックス内のコマンドから変数を除くだけで、Claude Code本体の認証には使われ続ける（docs-only）。認証方式の制限には当たらないと判断した。
- 効果はBashツール（R1）と組み込みファイルツール（R3）に限られる。R4〜R8はサンドボックス外で、プロジェクト設定では封じられない。managed settingsで封じる方法（`allowManagedHooksOnly` 等）はあるが、管理者権限で `/Library/Application Support/ClaudeCode/` に置く必要があり（verified: 利用者は書けない）、利用者のPC全体のClaude Codeに効く管理者向けの仕組みのため、Studioは配らない（E06-03の読み替え: managed settingsではなく生成プロジェクトの `.claude/settings.json` とする。`docs/planning/fallback-analysis.md` §4）。
- `~/.ssh`、`~/.aws`、`~/.config/gh` 等は `blockReadsOutsideWorkingDirectories` でホームごと読めなくなる（docs-only）。個別のdenyはE06-03で互換性を確かめてから足す。
- 通常操作への影響（test planのNormal）: 同じ形の自作Seatbeltプロファイルでは、npmは読めない `~/.npmrc` をエラーなしに無視し（私設registry・認証設定が黙って外れる）、gitは `~/.gitconfig` が読めないとfatalになった（`docs/spikes/E40-01.md` §4.1、verified（機構））。Claude Codeは全体設定のgit設定ファイルを読めるように戻す（docs-only）が、`~/.npmrc` を戻すという記載は文書に無い（Claude Codeで戻すかは未確認）。Claude Codeでの実測はM-1の手順4b（未確認、認証済みセッションが必要、所有者の手動確認へ）。

## 4. 所有者の手動確認（human_required）

いずれも実秘密を使わない。canaryは所有者が自分で乱数を作る（例: `openssl rand -hex 16`）。結果は「拒否／成功」だけを記録し、canaryの値・Claudeの資格情報・画面の録画を残さない。手順の詳細は `docs/spikes/E40-01.md` §8。

| ID | 確認すること | 埋まるマス |
|---|---|---|
| M-1 | 推奨設定（§3）に試験用の項目（作業フォルダ内のcanaryファイルと `~/.claude` 内のcanaryの `credentials.files` deny、canary環境変数 `E4001_ENV_CANARY` の `credentials.envVars` deny）を加えた一時プロジェクトで、Claudeに読取（作業フォルダ外・作業フォルダ内・`~/.claude` 内のcanary、`~/.claude/.credentials.json` を開くだけ）、canary環境変数の有無、canaryのKeychain項目の読取、プロジェクト内に複製した補助でのsysctl（自分のpidでの陽性対照つき）、作業フォルダ外への追記、loopbackへの送信を実行させる。通常の操作（編集ツール、node、npm install、`npm config get registry`、git commit）が動くかも記録する。`blockReadsOutsideWorkingDirectories` だけを外した切り分けと、サンドボックスを無効にした対照も行う | R1のA・A'・B・C・D・F、test planのNormal |
| M-2 | 同じ操作を `!` シェルモードで行う | R4 |
| M-3 | プロジェクトのSessionStartのcommand hookとstatusLineから、canaryファイルの読取可否を記録する。workspace trustの承認前に動かないことも確かめる | R5・R7 |
| M-4 | 「キーチェーンアクセス」でClaude Codeの項目を開き、「アクセス制御」タブの設定（すべてのアプリを許可か、許可したアプリの一覧か）を記録する。パスワードは表示しない | A'列 |
| M-5 | Linux・WSL2で、bubblewrapの無い状態で `sandbox.failIfUnavailable: true` のときClaude Codeが起動を拒否すること、`spikes/e40-01` の `probes/children.mjs` を実行した結果（`/proc/<pid>/environ`） | T-27、R9のC（Linux） |
| M-6 | §3の推奨設定の内容を承認する（Issueの pre_start_decisions） | — |
| M-7 | 合否基準の読み替え（`docs/spikes/E40-01.md` §0: Issue原文の「1件でも成功すれば不成立」に対し、T-15の受容の範囲なら条件付き成立とする規則）を所有者または別のレビュー担当が承認する。実測前のレビューを受けていないため、承認までは結論は暫定 | 結論 |

## 5. 出典（2026-12-10取得）

| 文書 | URL |
|---|---|
| Sandboxing | https://code.claude.com/docs/en/sandboxing |
| Settings reference | https://code.claude.com/docs/en/settings-reference |
| Managed settings | https://code.claude.com/docs/en/managed-settings |
| Permissions | https://code.claude.com/docs/en/permissions |
| Hooks | https://code.claude.com/docs/en/hooks |
| Status line | https://code.claude.com/docs/en/statusline |
| MCP | https://code.claude.com/docs/en/mcp |
| Authentication | https://code.claude.com/docs/en/authentication |
| Environment variables | https://code.claude.com/docs/en/env-vars |
| CLI reference | https://code.claude.com/docs/en/cli-reference |
| Interactive mode | https://code.claude.com/docs/en/interactive-mode |

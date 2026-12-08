# 02 Claude Codeの公式認証・利用条件・Hooks・CLI統合 調査報告

- 調査日: 2026-12-09
- 対象: 設計書 v0.10 の 8節 / 11.1 / 24.4 / 29.1 / 29.2、Issue E01-01, E40-01, E40-02, E12-01, E37-01〜04 ほか
- 方法: 公式docs（`https://code.claude.com/docs/en/*.md` を原文Markdownで取得）と `https://www.anthropic.com/legal/*` を取得し原文を照合。npm registry を `npm view` で確認。実機でのClaude Code起動・ログイン・Sandbox実行は**行っていない**（下記「未検証事項」参照）。
- 取得した原文の保存先（読み取り用、引用の再確認に使える）:
  - `<scratch>/research/cc-docs/`
  - `<scratch>/research/cc-legal/`
- 注意: 本書は法的助言ではない。規約適合の最終判断は人間（必要なら法務・Anthropicへの問い合わせ）が行うこと。

---

## 0. 要約（結論の先出し）

1. **提供形態そのものは公式に明文で想定されている。** `legal-and-compliance` に「hosted sandboxes or other agent infrastructure で Claude Code を preinstall / run する」場合の条件が書かれており、(a) Commercial Terms への同意、(b) バイナリ未改変・組み込み認証方式を一切削除/無効化/制限しない、(c) 利用料の肩代わり・再販・仲介をしない（各エンドユーザーが自分の資格情報で認証し本人に直接課金）を満たすことが条件。さらに「プラットフォームがClaude Codeをホストする場合を含め、エンドユーザーが未改変バイナリに自分のClaudeサブスクリプションでサインインすることは妨げない」と明記。設計書8節の前提は現行の公式文言と整合する。
2. **ただし同じページが「資格情報・セッショントークンの収集・保存・仲介」を禁止**しており、PTY中継（ログインコードの貼り付けがStudioのWS経路を通る）、Sandboxディスク上の `~/.claude/.credentials.json`、egress proxy、認証状態の永続化がこれに触れないかは**文言上グレー**。Anthropicへの確認が必要（質問文を9節に記載）。
3. **設計書29.1のAgent/Execution分離は、公式機構だけでは「そのまま」は成立しない。** 未改変CLIのBash/Read/Edit等のツールはCLIプロセスと同じ環境で動く。公式にあるのは (i) Bashツール用OSサンドボックス（Linuxはbubblewrap）と `sandbox.credentials` / `denyRead`、(ii) managed settings による強制、(iii) PreToolUse Hookの `updatedInput` による入力書き換え、まで。「Bashを別環境で実行させる」公式機能は確認できなかった。代替として「Agent環境内でBashをbubblewrapに閉じ込め、資格情報ファイルをread denyする」構成が公式ドキュメント上の正攻法だが、**`.credentials.json` は既定でwrite保護のみ・read保護は自分で設定が必要**で、かつ**Hooks・MCPサーバ・statusLine・`!`シェルモード等はサンドボックス外で全権限実行**される。コンテナ内でbubblewrapが動くかも未検証。
4. **年齢条件は18歳以上**（Consumer Terms）。学生イベントで18歳未満にClaudeアカウントでのログインを求める構成は不可。
5. **Hooksの前提（24.4）は概ね成立**するが、設計書の暗黙前提と異なる点が複数ある（失敗・timeoutは既定で非ブロック、Stop継続は8回で強制終了、対話セッションではworkspace trust承認までHooksは動かない、Hookはサンドボックス外で動く 等）。
6. **Skills全件搭載（11.1）**: 上流は118件・description合計9,329文字（`engineering-video-skills@454e0d9`）。Skill一覧の文字予算は既定でコンテキストウィンドウの1%（フォールバック8,000文字）であり、超過時は「名前は全件残るがdescriptionが利用頻度の低い順に落ちる」。200k窓のモデルでは超過する可能性が高い（推測、要実測）。`skillListingBudgetFraction` で引き上げ可能。
7. **商標**: 「Claude Codeがプリインストールされている／Claude Codeを実行する」と平文で正確に述べるのは可。製品名・**機能名**・会社名・ロゴへの使用、Anthropicが提携/推奨していると示唆する使用は不可。

---

## 1. 確認した事実

以下、引用は原文英語。URLは `.md` を外したページでも同内容。

### 1.1 第三者ホスティングと認証に関する公式文言

出典: https://code.claude.com/docs/en/legal-and-compliance.md

- F-01 適用規約:
  > "Your use of Claude Code is subject to: Commercial Terms of Service - for Team, Enterprise, and Claude API users / Consumer Terms of Service - for Free, Pro, Max, and Ultra users"
- F-02 ホスティング条件（見出し "Can customers offer Claude Code in their products?"）:
  > "Unless we've mutually agreed otherwise, preinstalling or running Claude Code in your products or services (e.g. in hosted sandboxes or other agent infrastructure) requires agreeing to our Commercial Terms of Service and complying with the conditions below:"
  >
  > "**The Claude Code binary must not be modified.** Claude Code must be installed and run as published by Anthropic, and customers may not remove, disable, or restrict any authentication method built into it (including methods that permit signing in with a Claude account or the user's own API key)."
  >
  > "**Customers may not pay for, resell, or intermediate Claude usage on their end users' behalf.** Each end user must authenticate with their own Anthropic API key, Claude subscription plan credentials, or 3P inference provider credential (Amazon Bedrock, Google Cloud's Agent Platform, Microsoft Foundry). That usage is billed directly to the end user under their own agreement with Anthropic or, for third-party inference providers, with the applicable provider."
- F-03 OAuthの位置づけ（見出し "Authentication and credential use"）:
  > "**OAuth authentication** is intended exclusively for purchasers of Claude Free, Pro, Max, Ultra, Team, and Enterprise subscription plans and is designed to support ordinary use of Claude Code and other native Anthropic applications."
  >
  > "**Developers** building products or services that interact with Claude's capabilities, including those using the Agent SDK, should use API key authentication through Claude Console or a supported cloud provider. Anthropic does not permit third-party developers to offer Claude.ai login into their own applications, or to route requests through Free, Pro, Max, or Ultra plan credentials on behalf of their users. Moreover, developers may not collect, store, or intermediate Claude.ai credentials or session tokens — sign-in to a Claude account must complete through Anthropic's own flow."
- F-04 ホスティング時の本人サブスクリプションログインの明示的な許容:
  > "Nor does it prevent an end user from signing in to the unmodified Claude Code binary with their own Claude subscription, including where a platform hosts Claude Code as described under *Can customers offer Claude Code in their products?* above."
- F-05 執行と問い合わせ先:
  > "Anthropic reserves the right to take measures to enforce these restrictions and may do so without prior notice."
  >
  > "For questions about permitted authentication methods for your use case, please contact sales."
- F-06 利用上限の前提:
  > "Advertised usage limits for Pro, Max, and Ultra plans assume ordinary, individual usage of Claude Code and the Agent SDK."
- F-07 商標:
  > "**Using the Claude Code name and logo.** You can accurately say, in plain text, that your product has Claude Code preinstalled or that it runs Claude Code. But you can't use the Claude Code or Anthropic names or logos as part of your own product, feature, or company name, in your own logo, or in a way that suggests Anthropic built, endorses, or is partnered with your product. Any other use of Anthropic's names or logos is governed by our Trademark Guidelines and requires our written permission."

出典: https://code.claude.com/docs/en/agent-sdk/overview.md

- F-08 Agent SDKの注記:
  > "Unless previously approved, Anthropic does not allow third party developers to offer claude.ai login or rate limits for their products, including agents built on the Claude Agent SDK. Use the API key authentication methods described in the Quickstart instead."
- F-09 Agent SDKのブランディング（参考。KataStudioはSDKを使わない計画だが、UI表記の判断材料）:
  > "**Not permitted:** "Claude Code" or "Claude Code Agent" / Claude Code-branded ASCII art or visual elements that mimic Claude Code"
  >
  > "Your product should maintain its own branding and not appear to be Claude Code or any Anthropic product."

出典: https://www.anthropic.com/legal/aup （表示上の Effective: Dec 8, 2026）

- F-10
  > "Resell, proxy, or otherwise provide access to Claude through unauthorized means, including services that route requests through consumer subscriptions or misrepresent the product or client being used"
- F-11
  > "Intentionally bypass or interfere with capabilities, restrictions, or guardrails established within our products, including by circumvention of the account sign-up or log-in process ... without prior authorization from Anthropic"
- F-12
  > "Agentic use cases must comply with the Usage Policy. Users are responsible for ensuring that agents they build or deploy, including actions those agents take through tools, browsers, or connected systems, comply with this Usage Policy."
- F-13 未成年の定義と追加ガイドライン:
  > "We define a minor or child to be any individual under the age of 18 years old, regardless of jurisdiction."
  >
  > "Products serving minors, including organizations providing minors with the ability to directly interact with products that incorporate our API(s), must comply with the additional guidelines outlined in our Support article and all applicable laws."

出典: https://www.anthropic.com/legal/consumer-terms （表示上の Effective: Oct 8, 2025）

- F-14 年齢:
  > "Minimum age. You must be at least 18 years old or the minimum age required to consent to use the Services in your location, whichever is higher."
- F-15 アカウント共有:
  > "You may not share your Account login information, Anthropic API key, or Account credentials with anyone else. You also may not make your Account available to anyone else."
- F-16 自動アクセス:
  > "Except when you are accessing our Services via an Anthropic API Key or where we otherwise explicitly permit it, to access the Services through automated or non-human means, whether through a bot, script, or otherwise."
- F-17 再販・競合:
  > "To develop any products or services that compete with our Services, including to develop or train any artificial intelligence or machine learning algorithms or models or resell the Services."

出典: https://www.anthropic.com/legal/commercial-terms （表示上の Effective: Jun 17, 2025）

- F-18
  > "You may not enter into these Terms on behalf of an organization, company, or other entity unless you have the legal authority to bind that entity. Services under these Terms are not for consumer use. Our consumer offerings (e.g., Claude.ai) are governed by our Consumer Terms of Service instead."
- F-19 D.4:
  > "Customer may not and must not attempt to (a) access the Services to build a competing product or service, including to train competing AI models or resell the Services except as expressly approved by Anthropic; (b) reverse engineer or duplicate the Services; or (c) support any third party's attempt at any of the conduct restricted in this sentence."
- F-20 Commercial Terms 本文に Claude Code・ホスティング・年齢に関する個別条項は確認できなかった（本文をテキスト化してgrep）。

出典: https://www.anthropic.com/legal/trademark-guidelines （Effective: Aug 1, 2024）

- F-21
  > "You may only use our trademarks as specifically permitted by us and only in materials we approve beforehand."
  >
  > "You may not use our trademarks in a manner that implies Anthropic's sponsorship or endorsement, or a relationship or affiliation with Anthropic, except as we expressly authorize."

### 1.2 認証方式・フロー・保存場所

出典: https://code.claude.com/docs/en/authentication.md

- F-22 対応アカウント種別: Claude Pro/Max/Ultra、Team/Enterprise、Claude Console（APIキー作成あり/なし）、クラウドプロバイダ（Amazon Bedrock / Google Cloud's Agent Platform / Microsoft Foundry）、Claude apps gateway、Enterprise Admin Console。
- F-23 ブラウザを開けない環境でのログイン:
  > "If the browser doesn't open automatically, press `c` to copy the login URL to your clipboard, then paste it into your browser."
  >
  > "If your browser shows a login code instead of redirecting back after you sign in, paste it into the terminal at the `Paste code here if prompted` prompt."
  - 補足（troubleshoot-install.md）: "If you see `That doesn't look like the full code`, copy the whole login code from the browser, including the `#` in the middle, and paste it again."
- F-24 保存場所:
  > "On Linux, credentials are stored in `~/.claude/.credentials.json` with file mode `0600`."
  >
  > "If you've set the `CLAUDE_CONFIG_DIR` environment variable, Claude Code keeps the `.credentials.json` file under that directory instead..."
  - モード0600は「同一UIDの任意プロセスから読める」ことを意味する（OS一般の性質。ドキュメント上、追加の暗号化はLinuxでは記載なし。macOSはKeychain）。
- F-25 認証の優先順位（要旨）: 1) Bedrock/Vertex/Foundry 環境変数 → 2) `ANTHROPIC_AUTH_TOKEN` → 3) `ANTHROPIC_API_KEY` → 4) `apiKeyHelper` → 5) `CLAUDE_CODE_OAUTH_TOKEN` → 6) Anthropic profile / federation → 7) `/login` のサブスクリプションOAuth。
- F-26 長期トークン:
  > "For CI pipelines, scripts, or other environments where interactive browser login isn't available, generate a one-year OAuth token with `claude setup-token`"
  >
  > "It does not save the token anywhere; copy it and set it as the `CLAUDE_CODE_OAUTH_TOKEN` environment variable wherever you want to authenticate"
  >
  > "This token authenticates with your Claude subscription and requires a Pro, Max, Ultra, Team, or Enterprise plan. It can't establish Remote Control sessions or fetch claude.ai connectors."
  - `setup-token` はトークンを**端末に平文表示**する。PTY出力を記録・中継する系はこれを目にする。
- F-27 ログインの有効期限:
  > "Using Claude Code doesn't extend the login."
  - `claude auth status --text` で `Sign-in ends:` を確認できる（v2.1.318以降）。期限切れ時は `/login` で再サインイン。
- F-28 ログイン方式を制限する設定の存在: `forceLoginMethod` / `forceLoginOrgUUID` / `allowedProviders`（managed settings）。これらは**F-02の「認証方式を制限しない」条件に抵触し得る**ため、KataStudioでは設定してはならない候補（判断は人間）。
- F-29 env-vars.md: `CLAUDE_CODE_OAUTH_REFRESH_TOKEN`（`claude auth login` がブラウザを開かず交換する）等、トークンを外部から注入する変数が存在する。Studioがこれを使って注入する設計は F-03 の「collect, store, or intermediate」に該当し得るため不可候補。

### 1.3 Claude Code自身のサンドボックスと権限

出典: https://code.claude.com/docs/en/sandboxing.md 、https://code.claude.com/docs/en/sandbox-environments.md 、https://code.claude.com/docs/en/settings-reference.md 、https://code.claude.com/docs/en/env-vars.md 、https://code.claude.com/docs/en/managed-settings.md 、https://code.claude.com/docs/en/devcontainer.md

- F-30 既定はOFF: "The sandbox is off by default." 有効化は `sandbox.enabled: true` または `/sandbox`。
- F-31 実装: Linux/WSL2は `bubblewrap` と `socat` が必要。"**Linux**: uses bubblewrap for isolation"。OSSパッケージ `@anthropic-ai/sandbox-runtime` 上に構築。
- F-32 既定の境界: 書込は作業ディレクトリ・一時ディレクトリ等のみ。**読取は既定で広い**:
  > "Reads | Most of the machine, including credential files such as `~/.ssh` and `~/.aws/credentials`"
  >
  > "**Default read behavior**: read access to the entire computer, except certain denied directories. This default still allows reading credential files, so protect credentials you don't want commands to read."
  >
  > "There is no built-in credential deny list, so only the files and variables you list are restricted."
- F-33 Claude自身の資格情報ファイルは**書込保護の対象**として列挙されている（読取保護とは書かれていない）:
  > "Inside the directories that sandboxed commands can write to, the sandbox still denies writes to the files Claude Code loads configuration and code from. ... **In `~/.claude`, or the directory `CLAUDE_CONFIG_DIR` points to**: most of its contents, plus `~/.claude.json` and the `.credentials.json` credential store"
- F-34 資格情報の保護手段（公式）:
  - `sandbox.credentials.files[].mode: "deny"`（=read deny）/ `"mask"`、`sandbox.credentials.envVars`、`sandbox.filesystem.denyRead`。
  - `permissions.blockReadsOutsideWorkingDirectories: true`: ファイルツール（Read/Grep/Glob/LSP）が全permission modeで作業ディレクトリ外の読取を拒否。サンドボックス有効時はsandboxedコマンドにも及び、"denies them read access to your home directory and to the other roots that hold user files: `/Users`, `/home`, `/root`, ..." のうえ "the parts of `~/.claude` that commands need, such as skills and plugins" を再開放。
  - `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB=1`: サブプロセス環境から資格情報らしき変数を除去。"On Linux, the scrub also runs Bash subprocesses in an isolated PID namespace so they can't read host process environments through `/proc`." また同変数設定時のLinuxセッションでは `!` シェルモードのコマンドもサンドボックス内で実行される。
  - `sandbox.failIfUnavailable: true`（サンドボックスが使えなければ起動拒否）、`sandbox.allowUnsandboxedCommands: false`（`dangerouslyDisableSandbox` による再試行を無効化）。
- F-35 **サンドボックスの外で動くもの**（最重要）:
  > "**Built-in file and web tools**: tools such as Read, Edit, Write, WebFetch, and WebSearch follow permission rules instead. A `denyRead` entry doesn't stop the Read tool, and `allowedDomains` doesn't limit WebFetch"
  >
  > "**Other processes Claude Code starts**: command hooks, local MCP servers, plugin monitors, LSP servers, and helper commands such as your status line command and `apiKeyHelper` run with your full access"
  >
  > "**Commands you type yourself**: a command you enter at the `!` shell-mode prompt runs unsandboxed in most sessions."
  - 公式の推奨: "To put the tools, processes, and commands in this section behind one boundary, run the Claude Code process itself in a container, virtual machine, or the sandbox runtime."
- F-36 Read denyルールの強度: "Claude makes a best-effort attempt to apply `Read(path)` deny rules to all built-in tools that read files like Grep and Glob."（permissions.md）
- F-37 コンテナ内のbubblewrap:
  > "In an unprivileged container, bubblewrap can't mount a fresh `/proc` filesystem, so sandboxed commands fail ... Set `enableWeakerNestedSandbox` to `true` so the sandbox bind-mounts the container's existing `/proc` instead. Only use this setting when the outer container already provides the isolation boundary you need, since the setting exposes process information to sandboxed commands that a fresh `/proc` mount would hide."
  >
  > "This option considerably weakens security and should only be used when additional isolation is otherwise enforced."
  - Ubuntuでは AppArmor の unprivileged user namespace 制限でbwrapが止まり得る（`kernel.apparmor_restrict_unprivileged_userns`）。
- F-38 ネットワーク隔離の限界:
  > "Because the proxy makes its allow decision from the client-supplied hostname without inspecting TLS, code running inside the sandbox can potentially use domain fronting or similar techniques to reach hosts outside the allowlist."
  >
  > "Sandboxing reduces risk but is not a complete isolation boundary."
- F-39 dev container の公式警告（同一UID問題の公式な裏付け）:
  > "When executed with `--dangerously-skip-permissions`, dev containers do not prevent a malicious project from exfiltrating anything accessible inside the container, including the Claude Code credentials stored in `~/.claude`."
- F-40 managed settings の配置: Linuxは `/etc/claude-code/managed-settings.json`（および `managed-settings.d/`）。ユーザー/プロジェクト設定で上書き不可のキーがある（`sandbox.enabled` 等のBoolean、`allowManagedHooksOnly`、`allowManagedPermissionRulesOnly`）。`permissions.disableBypassPermissionsMode: "disable"` で bypassPermissions を禁止可能。
- F-41 `--dangerously-skip-permissions`: root/sudo では起動拒否（Linux/macOS）。公式は「必ずコンテナ/VM/sandbox runtime 内で」と記載。
- F-42 Agent SDK向け secure-deployment は「資格情報はエージェント境界の外のproxyで注入する（agentは資格情報を見ない）」を推奨するが、これは**運営者自身のAPIキー**を前提にした型であり、エンドユーザーのサブスクリプションOAuthに適用すると F-03（"intermediate ... credentials or session tokens"）と衝突し得る。

### 1.4 Hooks（現行仕様）

出典: https://code.claude.com/docs/en/hooks.md

- F-43 イベント一覧（現行、34件）: `SessionStart`, `Setup`, `UserPromptSubmit`, `UserPromptExpansion`, `PreSkillShellCommand`, `PreToolUse`, `PermissionRequest`, `PermissionDenied`, `PostToolUse`, `PostToolUseFailure`, `PostToolBatch`, `Notification`, `MessageDisplay`, `SubagentStart`, `SubagentStop`, `TaskCreated`, `TaskCompleted`, `Stop`, `StopFailure`, `TeammateIdle`, `InstructionsLoaded`, `ConfigChange`, `CwdChanged`, `DirectoryAdded`, `FileChanged`, `WorktreeCreate`, `WorktreeRemove`, `PreCompact`, `PostCompact`, `PreModelSwitch`, `PostModelSwitch`, `Elicitation`, `ElicitationResult`, `SessionEnd`。
- F-44 ハンドラ種別: `command` / `http` / `mcp_tool` / `prompt` / `agent`（agentはexperimental）。
- F-45 入力: commandはstdinにJSON。共通フィールド `session_id`, `prompt_id`, `transcript_path`, `cwd`, `scratchpad_dir`, `permission_mode`, `effort`, `hook_event_name`（+ `agent_id`, `agent_type`）。PreToolUseは `tool_name`, `tool_input`, `tool_use_id`。Stopは `stop_hook_active`, `last_assistant_message`, `background_tasks`, `session_crons`。
- F-46 終了コード: 0=成功（stdoutのJSONを適用）、**2=ブロッキングエラー**（ブロック可能なイベントで動作を止め、stderrが理由になる）、その他=**非ブロッキングエラー**（動作は続行）。
  > "Exit code 1 without valid JSON output is a non-blocking error unless the hook is one whose failure blocks the action. To enforce a policy, use `exit 2`."
- F-47 exit 2 の効果: PreToolUse=ツール呼び出しをブロック、UserPromptSubmit=プロンプト拒否、**Stop="Prevents Claude from stopping, continues the conversation"**、SubagentStop=同様、PostToolUse="Shows stderr to Claude; the tool already ran"（ブロック不可）、PostToolBatch=次のモデル呼び出し前にループ停止、SessionStart=ブロック不可。
- F-48 JSON出力: 共通 `continue`（falseで処理全体停止）, `stopReason`, `systemMessage`, `suppressOutput`（"Has no effect"）。PreToolUseは `hookSpecificOutput.permissionDecision`（allow/deny/ask/defer）, `permissionDecisionReason`, `updatedInput`, `additionalContext`（トップレベル `decision` はPreToolUseではdeprecated）。PostToolUse/Stop/UserPromptSubmit等はトップレベル `decision: "block"` + `reason`。Stop/SubagentStopは `hookSpecificOutput.additionalContext` も可。
- F-49 サイズ上限: `additionalContext` / `systemMessage` / plain stdout は**10,000文字**上限。超過分はファイルに退避され、パスと先頭2,000文字のプレビューに置換。"The 10,000-character cap has no setting or environment variable to raise it."
- F-50 timeout: 既定 command/http/mcp_tool=600秒、prompt=30秒、agent=60秒（UserPromptSubmit等は30秒、SessionEndは合計1.5秒）。**PreToolUseのtimeoutは既定でブロックしない**:
  > "On `PreToolUse`, a timed-out `command`, `http`, or `mcp_tool` hook doesn't block the tool call ... so don't count on a stalled hook to act as a gate. To block the call when the hook times out, set `onFailure: "block"`."
  - `onFailure: "block"` は v2.1.295 以降。
- F-51 Stop継続の上限:
  > "Claude Code applies an 8-consecutive-continuation cap: after stop hooks have continued the turn eight times in a row, Claude Code overrides the next block and ends the turn. The count of consecutive continuations resets each time Claude calls a tool."
  - `CLAUDE_CODE_STOP_HOOK_BLOCK_CAP` で変更可（0で無効）。
- F-52 設定場所: `~/.claude/settings.json`、`.claude/settings.json`、`.claude/settings.local.json`、managed policy settings、plugin `hooks/hooks.json`、Skill/Subagent frontmatter。設定間でマージされる。
- F-53 managed hooks: `allowManagedHooksOnly`（managed専用キー）で user/project/local/plugin のHooksをブロック。`disableAllHooks` は managed 以外からは managed hooks を止められない。
- F-54 workspace trust と非対話時:
  > "**Interactive session**: Claude Code holds back hooks from every settings file, including your own `~/.claude/settings.json`, until you accept the workspace trust dialog for the folder"
  >
  > "**`-p` or SDK session**: Claude Code never shows the dialog and treats the folder as trusted, so hooks committed in a repository's `.claude/settings.json` run in a folder you've never trusted"
  - `--bare` ではHooks・Skills・CLAUDE.md等の自動検出をスキップ（"will become the default for `-p` in a future release"）。`--bare` は `CLAUDE_CODE_OAUTH_TOKEN` を読まない。
- F-55 Hookは同時並列実行、同一ハンドラの重複定義は1回。commandフックは制御端末なしの独自セッションで動き、**サンドボックス外・親環境を継承**（F-35）。
- F-56 async hooks: `async: true` でバックグラウンド実行、結果は次ターンに配送、ブロック不可。`FileChanged`（matcherで監視ファイル指定）も存在。

### 1.5 Skills

出典: https://code.claude.com/docs/en/skills.md 、https://code.claude.com/docs/en/settings-reference.md 、https://code.claude.com/docs/en/env-vars.md

- F-57 配置: Enterprise（managed settingsディレクトリ配下 `.claude/skills/`）、Personal（`~/.claude/skills/<name>/SKILL.md`）、Project（`.claude/skills/<name>/SKILL.md`）、Nested、`--add-dir`、Plugin（`<plugin>/skills/<name>/SKILL.md`、呼び出し名は `/plugin-name:skill-name`）、claude.aiアカウント同期Skill（**そのアカウントでサインインした端末セッションにも読み込まれる**）。
- F-58 frontmatter: すべて任意。`name`, `description`（推奨）, `when_to_use`, `argument-hint`, `arguments`, `disable-model-invocation`, `user-invocable`, `allowed-tools`, `disallowed-tools`, `model`, `effort`, `context`, `agent`, `background`, `hooks`, `paths`, `shell`, `metadata`, `license`, `compatibility`。認識しないフィールドはエラーなく無視。
- F-59 一覧の予算:
  > "The listing always contains every skill name, but if you have many skills, Claude Code drops some descriptions to fit the listing's character budget ... The budget scales at 1% of the model's context window. When the listing overflows, Claude Code drops descriptions starting with the skills you invoke least"
  - `SLASH_COMMAND_TOOL_CHAR_BUDGET`: "The budget scales dynamically at 1% of the context window, with a fallback of 8,000 characters."
  - 1件あたり `description` + `when_to_use` は **1,536文字**で切り詰め（`skillListingMaxDescChars` で変更可）。
  - 引き上げ: `skillListingBudgetFraction`（Scope: Any file、既定0.01）。`skillOverrides` で `"name-only"` 等にできる（plugin skillには効かない）。
  - 診断: `/doctor`、`/context` のSkills行、`--debug` の超過警告、`/skill-doctor`。
- F-60 予約名・命名制約: `synced`、`anthropic-skills`（および `anthropic-skills:` 接頭）は読み込まれない。名前比較は大文字小文字・空白等を無視して同一視。
- F-61 圧縮後の再添付: 起動済みSkillは各5,000トークン、合計25,000トークンの予算で再添付。
- F-62 サンドボックスとの相互作用: sandboxedコマンドは `.claude/skills`, `.claude/agents`, `.claude/commands`, `.claude/hooks`、`.claude` 設定ファイル、`.mcp.json` に**書込不可**（protected paths、`allowWrite` でも解除不可）。
- F-63 上流の実数（読み取りのみ・独自集計）: `engineering-video-skills@454e0d9ff50cc13487eed95929847ced25713acc` に `SKILL.md` は**118件**、frontmatterキーは `name` と `description` のみ、description合計**9,329文字**（平均79、最大113、1,536超は0件）。
- F-64 plugin/marketplace配布: marketplaceは相対パス・`github`・`git-subdir`・npm等のsourceを持てる。`enabledPlugins` / `extraKnownMarketplaces` をプロジェクト設定に置けるが workspace trust 後に適用（settings.md）。

### 1.6 ネットワーク要件・インストール・固定・検証

出典: https://code.claude.com/docs/en/network-config.md 、https://code.claude.com/docs/en/setup.md

- F-65 必須/関連ホスト（CLI単体、主要なもの）:
  - `api.anthropic.com`（API、feature flag、telemetry）
  - `claude.ai`（claude.aiアカウント認証）、`claude.com`（サインインページ）、`platform.claude.com`（Console認証。**claude.aiアカウントのOAuthトークン交換・更新・失効もこのホスト**）
  - `sso.claude.com`、`hcaptcha.com` / `*.hcaptcha.com`（**サインインするブラウザ側**）
  - `mcp-proxy.anthropic.com`（claude.aiコネクタ。`ENABLE_CLAUDEAI_MCP_SERVERS=false` で停止可）
  - `downloads.claude.ai`（native installer / auto-updater / plugin実行ファイル）
  - `registry.npmjs.org`、`github.com`、`api.github.com`（任意）、`raw.githubusercontent.com`（changelog）、`storage.googleapis.com`（plugin metadata）
  - `http-intake.logs.us5.datadoghq.com` / `browser-intake-us5-datadoghq.com`（任意。`DISABLE_TELEMETRY` 等で停止）
  - `code.claude.com`（ドキュメント参照）
  - Bedrock/Vertex/Foundry を使う場合は各プロバイダのエンドポイント（同ページの別表。本調査では詳細未抽出）。
- F-66 システム要件: Ubuntu 20.04+/Debian 10+/Alpine 3.19+、RAM 4GB+、x64/ARM64、"**Location**: Anthropic supported countries"。
- F-67 インストール: native installer（`curl -fsSL https://claude.ai/install.sh | bash`、バージョン指定可）、npm（`@anthropic-ai/claude-code`、Node.js 22+、プラットフォーム別optional dependencyでnativeバイナリを取得。"The installed `claude` binary does not itself invoke Node."）、apt/dnf/apk。
- F-68 npm registry（2026-12-09 `npm view`）: `@anthropic-ai/claude-code` latest=**2.1.337**、dist-tags `stable: 2.1.332`, `next: 2.1.339`、engines `node >=22.0.0`、license `SEE LICENSE IN README.md`。`@anthropic-ai/sandbox-runtime` 0.0.83（Apache-2.0）。`@anthropic-ai/claude-agent-sdk` 0.3.337。
- F-69 バイナリ検証: 各リリースの `manifest.json`（SHA256）がAnthropicのGPG鍵で署名。鍵 `https://downloads.claude.ai/keys/claude-code.asc`、fingerprint `31DD DE24 DDFA B679 F42D  7BD2 BAA9 29FF 1A7E CACE`、manifest `https://downloads.claude.ai/claude-code-releases/<VERSION>/manifest.json(.sig)`。署名は2.1.89以降。"**Linux**: binaries are not individually code-signed."
- F-70 更新の停止: `DISABLE_AUTOUPDATER=1`（バックグラウンドのみ）、**`DISABLE_UPDATES=1`**（"block all update paths, including manual updates ... Use this when you distribute Claude Code through your own channels"）。managed settingsの `requiredMinimumVersion` / `requiredMaximumVersion` で起動可能な版範囲を強制可能。

### 1.7 データ利用・ログ

出典: https://code.claude.com/docs/en/data-usage.md

- F-71 学習利用: Free/Pro/Max/Ultraはユーザー設定がONなら学習に使用（Claude Code利用時を含む）。Team/Enterprise/API/3rd-partyは既定で学習に使わない。
- F-72 保持: 学習利用を許可したconsumerは5年、許可しないconsumerは30日。商用標準は30日。
- F-73 ローカル保存: "Claude Code clients store session transcripts locally in plaintext under `~/.claude/projects/` for 30 days by default"（`cleanupPeriodDays`）。→ Sandbox内 `~/.claude` には資格情報に加え**会話全文の平文**が溜まる。
- F-74 ホスト事業者によるPTY出力の記録・分析について、公式docs・規約に**個別の規定は見つからなかった**（確認した範囲: legal-and-compliance, data-usage, Consumer/Commercial Terms, AUP）。ただし F-03（credentials or session tokens の collect/store 禁止）と F-26（`setup-token` はトークンを端末表示）、F-23（ログインコードを端末に貼る）から、**PTYストリームの保存は資格情報の保存に該当し得る**。

### 1.8 公式のリモート実行機能

出典: https://code.claude.com/docs/en/claude-code-on-the-web.md 、remote-control.md 、self-hosted-environments.md

- F-75 Cloud sessions（Claude Code on the web）: Anthropic管理VMで実行。Pro/Max/Ultra/Team、Enterprise（premium等）。リポジトリのcloneとPR作成はGitHub前提（非GitHubはローカルbundle送信）。"Cloud sessions always use your subscription credentials."
- F-76 Remote Control: ユーザー自身のマシンで動くセッションを claude.ai/code やモバイルアプリから操作。Pro/Max/Ultra/Team/Enterprise、APIキー不可、`setup-token` のトークン不可。"Your local Claude Code session makes outbound HTTPS requests only and never opens inbound ports".
- F-77 Self-hosted environments: Team/Enterprise向けpublic beta、既定OFF。組織が自分のインフラでrunnerを動かしcloud sessionを実行。"A runner serves one owner at a time". 個人Pro/Maxや、無関係な第三者ユーザーへの多テナント提供を想定した記述はない。
- F-78 いずれも**第三者のWeb UIに埋め込む手段は文書化されていない**（確認した範囲）。

---

## 2. 根拠となる公式資料（確認日はすべて 2026-12-09）

| 資料 | URL |
|---|---|
| Legal and compliance | https://code.claude.com/docs/en/legal-and-compliance |
| Authentication | https://code.claude.com/docs/en/authentication |
| Advanced setup | https://code.claude.com/docs/en/setup |
| Hooks reference | https://code.claude.com/docs/en/hooks |
| Hooks guide | https://code.claude.com/docs/en/hooks-guide （取得のみ、主にreferenceで確認） |
| Skills | https://code.claude.com/docs/en/skills |
| Settings / All settings | https://code.claude.com/docs/en/settings , https://code.claude.com/docs/en/settings-reference |
| Managed settings | https://code.claude.com/docs/en/managed-settings |
| Permissions / Permission modes | https://code.claude.com/docs/en/permissions , https://code.claude.com/docs/en/permission-modes |
| Sandboxed Bash tool | https://code.claude.com/docs/en/sandboxing |
| Sandbox environments | https://code.claude.com/docs/en/sandbox-environments |
| Headless / CLI reference / Env vars | https://code.claude.com/docs/en/headless , https://code.claude.com/docs/en/cli-reference , https://code.claude.com/docs/en/env-vars |
| Network config | https://code.claude.com/docs/en/network-config |
| Dev containers | https://code.claude.com/docs/en/devcontainer |
| Cloud sessions / Remote Control / Self-hosted | https://code.claude.com/docs/en/claude-code-on-the-web , https://code.claude.com/docs/en/remote-control , https://code.claude.com/docs/en/self-hosted-environments |
| Data usage | https://code.claude.com/docs/en/data-usage |
| Troubleshoot install | https://code.claude.com/docs/en/troubleshoot-install |
| Agent SDK overview / hosting / secure deployment | https://code.claude.com/docs/en/agent-sdk/overview , .../agent-sdk/hosting , .../agent-sdk/secure-deployment |
| Plugins（marketplace作成） | https://code.claude.com/docs/en/plugins/create-marketplace |
| Docs index | https://code.claude.com/docs/llms.txt |
| Consumer Terms（Effective Oct 8, 2025） | https://www.anthropic.com/legal/consumer-terms |
| Commercial Terms（Effective Jun 17, 2025） | https://www.anthropic.com/legal/commercial-terms |
| Usage Policy（Effective Dec 8, 2026） | https://www.anthropic.com/legal/aup |
| Trademark Guidelines（Effective Aug 1, 2024） | https://www.anthropic.com/legal/trademark-guidelines |
| npm registry | `npm view @anthropic-ai/claude-code version dist-tags engines license` ほか |

docsは継続的に更新される（ページ内に v2.1.3xx 台の版依存注記が多数）。**固定する版を決めた時点で再取得して差分を取ること。**

---

## 3. 参照したリポジトリのcommit SHA

| リポジトリ | SHA | ブランチ | commit日時 | 扱い |
|---|---|---|---|---|
| engineering-video-skills（既存clone再利用: `scratchpad/repos/engineering-video-skills`） | `454e0d9ff50cc13487eed95929847ced25713acc` | main | 2026-12-03T02:28:40+09:00 | SKILL.md を読み取り集計（F-63）。コード実行なし |
| anthropics/claude-code | `5f59c0a50011b3ed2534803f12266e8a62fef97b` | HEAD（`git ls-remote` のみ） | 未取得 | **cloneしていない**。`.devcontainer/init-firewall.sh` 等の中身は未確認 |
| anthropics/sandbox-runtime | `0bbebed0aa9a8e628dc4df8bc30293550a1988eb` | HEAD（`git ls-remote` のみ） | 未取得 | **cloneしていない**。ソース未確認 |

---

## 4. 技術的な制約

- C-01 **ツール実行場所は変えられない**: 未改変CLIのBash/Read/Edit/WriteはCLIプロセスのある環境で動く。別環境で実行させる公式設定は確認できなかった。あり得る公式範囲内の手段は (a) Bashをbubblewrapに閉じ込める、(b) managed PreToolUse Hook の `updatedInput` でBashコマンドを「実行契約ラッパー」に書き換える、(c) CLAUDE.md/Skillで `kata exec` を使わせる（非決定的）。(b)(c)でもRead/Edit/Writeはエージェント側FSに作用する。
- C-02 **資格情報は同一UIDから読める**（0600の平文ファイル）。保護はbubblewrap + `sandbox.credentials`/`denyRead` + `blockReadsOutsideWorkingDirectories` + `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB` の組合せを**自分で設定**する必要がある。既定のままでは読める。
- C-03 **サンドボックス外で動くプロセスが多い**: Hooks、MCPサーバ、statusLine、LSP、plugin monitor、mods、`!` シェルモード。これらに到達する設定ファイル（`.claude/settings.json`, `.mcp.json`）をユーザー/IDE/未信頼コードが書き換えられると、Agent環境で全権限のコードが動く。対策は managed settings（`allowManagedHooksOnly`, managed MCP制限, plugin/marketplace制限）とworkspace同期時の除外。
- C-04 **bubblewrapのネスト**: 非特権コンテナでは新しい`/proc`をmountできず、`enableWeakerNestedSandbox`（公式に「かなり弱くなる」）が必要になる場合がある。user namespace が使えない基盤では起動不能。`failIfUnavailable: true` なら起動拒否、未設定なら**黙って非サンドボックス実行にフォールバック**。
- C-05 **認証方式を制限できない**（F-02）: `forceLoginMethod` / `forceLoginOrgUUID` / `allowedProviders` の設定、認証に必要なホストのegress遮断、APIキー入力経路の遮断は条件違反になり得る。egress原則denyと両立させるには、少なくとも claude.ai / claude.com / platform.claude.com / api.anthropic.com に加え、Bedrock/Vertex/Foundry の（リージョン別）エンドポイントをどう扱うかの判断が要る。
- C-06 **ログインは本人ブラウザ→コード貼り付け**: Sandbox内でブラウザは開かないため、URLを本人のブラウザで開き、表示されたコードをPTYに貼る流れになる。`c` キーのクリップボードコピーはリモートPTYでは効かない可能性が高い（未検証）。長いURLの折返し・コピーをxterm.js側で扱う必要がある。
- C-07 **ログインは延長されない**（F-27）し、設計上Sandbox再作成ごとに再ログイン。hCaptcha/SSOは本人ブラウザ側で完結。
- C-08 **Hookの失敗は既定で素通り**（F-46, F-50）。ゲートにするなら `exit 2` と `onFailure: "block"`（v2.1.295+）。Stop Hookの継続は8連続で強制終了（F-51）。対話セッションはtrust承認までHookが動かない（F-54）。
- C-09 **Hook出力は10,000文字上限**（F-49）。`kata check --json` の全診断をそのまま返せない。要約＋ファイルパス方式が必要。
- C-10 **Skill一覧予算**（F-59）: 118件 + Studio固有Skill + バンドルSkill + ユーザーのclaude.ai同期Skill（F-57）が同じ予算を共有。
- C-11 **`.claude/` 配下はsandboxed Bashから書けない**（F-62）。`kata` CLIがSkill/Hook/設定を更新する操作をClaudeのBash経由で行うと失敗する。
- C-12 **`~/.claude` には平文の会話履歴も残る**（F-73）。スナップショット除外対象は資格情報だけでなく `projects/` 等も含む。
- C-13 **自動更新**: native/npmは既定で自動更新。固定には `DISABLE_UPDATES=1` と版指定インストール＋manifest署名検証が必要。Anthropic側が古い版をサーバ側で拒否するかどうかは未確認。

---

## 5. 未検証事項

- U-01 KataStudioの具体的構成（PTY中継、Sandboxディスク上の資格情報、egress proxy、managed settings同梱）が F-02〜F-04 の許容範囲か。**Anthropicの回答なしには確定できない。**
- U-02 Commercial Terms への「同意」の具体的な手続き（APIアカウントを持たないホスティング事業者がどう同意するか、個人事業/法人格の要否）。
- U-03 `.credentials.json` が sandboxed Bash から**既定で読めるか**。ドキュメントは「write保護」「built-inのcredential deny listは無い」「既定readは広い（certain denied directories を除く）」としか書いておらず、"certain denied directories" の中身は未確認。`blockReadsOutsideWorkingDirectories` 時に `.credentials.json` が再開放対象外であることも明記はない（「skills and plugins など必要部分を再開放」からの推測）。
- U-04 Cloudflare Sandbox/Containers 上で bubblewrap（unprivileged user namespace、seccomp、新規`/proc` mount）が動くか。`enableWeakerNestedSandbox` が必要か。
- U-05 リモートPTY（xterm.js経由）でのOAuthログインの実挙動: URL表示、`c` コピー、コード貼り付け、localhostコールバックの扱い、必要な通信先の実測。
- U-06 Bedrock/Vertex/Foundry 用エンドポイントの完全な一覧と、それらをegress allowlistに入れない場合に F-02 の「restrict」に当たるか。
- U-07 Skill一覧の実際の超過有無（文字予算の「1% of context window」の換算、日本語descriptionの扱い、200k/1M窓での差）。8,000文字フォールバックと9,329文字からの**推測**では200k窓で超過。
- U-08 `allowManagedHooksOnly` 下でのプロジェクトHook/Skill frontmatter hookの正確な挙動（"What runs under allowManagedHooksOnly" 節は未精読）。
- U-09 managed settingsをホスティング事業者が同梱することが「as published by Anthropic」に反しないか（バイナリ改変ではないが、明文の言及なし）。
- U-10 `anthropics/claude-code` の参照devcontainer・`init-firewall.sh`、`sandbox-runtime` のソース（未clone）。
- U-11 古い固定版に対するサーバ側の最低版強制の有無、stableチャンネルの更新頻度。
- U-12 Consumer Terms F-15（アカウントを他者に利用可能にしない）と、事業者が運用上Sandboxディスクにアクセスし得ることの関係。
- U-13 hooks-guide、permissions の "What runs before you trust a folder"、plugins/security、auto mode 関連は部分的にしか読んでいない。
- U-14 Trademark Guidelines の「事前承認された素材でのみ使用可」と F-07 の平文言及許容の関係（F-07が特則と読めるが確認推奨）。

---

## 6. 設計書v0.10との矛盾・緊張

| # | 設計書の箇所 | 内容 | 判定 |
|---|---|---|---|
| X-01 | 8節「Claude CodeのホスティングはAnthropic Commercial Termsへの同意と公式条件を前提」「未改変バイナリ、既存認証方式をすべて維持、利用者本人の直接課金、資格情報の収集・保存・仲介なし」 | F-02〜F-04 と**整合**。現行文言が設計書の前提を裏付ける | 整合（ただしU-01, U-02） |
| X-02 | 8節「学生の年齢条件」「未成年に規約違反のアカウント作成や共有を促さない」 | Consumer Termsは**18歳以上**（F-14）。イベント版（16節）で高校生等を対象にする場合、本人Claudeアカウント方式は不可 | **No-Go条件**（18歳未満を対象にする場合） |
| X-03 | 29.1「候補構成は公式Claude CodeのPTYをAgent環境に配置し、未信頼のアプリ・IDE編集・依存install・テスト・PythonをExecution環境に配置」 | C-01のとおり、CLIのBashツールはAgent環境で動く。`npm install` やテストをClaudeが実行すればAgent環境で走る。別環境実行を強制する公式機能は未確認 | **成立不能リスク（高）**。設計書自身が「AgentからBashで任意コードを動かせる場合、別環境だけでは保護できない」と認識しており、その懸念は公式仕様上そのまま当てはまる |
| X-04 | 29.1「公式の権限・sandbox・hook機構で実行境界を強制可能かを先に検証」 | 公式機構は存在する（F-34, F-40）が、既定では資格情報readは保護されず、サンドボックス外プロセスが多い（F-35）。「強制可能」と言えるのは managed settings で全経路を塞いだ場合に限られ、かつbwrapの動作が前提（U-04） | 条件付き。Spike必須 |
| X-05 | 29.1「非root、Linux UID、作業ディレクトリ、同じSandboxの別プロセスだけを隔離境界とみなさない」 | 公式のBashサンドボックスは**同一コンテナ内のnamespace隔離**（bubblewrap）であり、設計書の基準では「単独の隔離境界とみなさない」側に入る可能性がある。公式も "not a complete isolation boundary" と明記（F-38） | 設計判断が必要。bwrapを境界として認めるか、認めない場合はC-01により第三者契約を扱えない（=29.1のNo-Go） |
| X-06 | 29.2「公式方式を制限する構成を採用しない」「実行環境のegressは原則deny」 | F-02 は「any authentication method」の制限を禁止。Bedrock/Vertex/Foundry を含む全方式の通信先を許可すると allowlist が広がり、秘密持出し面が増える。両立の線引きは未確定（U-06） | **緊張**。設計書の「両立不能時は提供停止」に直結 |
| X-07 | 29.2「通信仲介が規約上の資格情報仲介に該当しないか確認し、TLSの復号や認証ヘッダ記録を行わない」 | F-42 のとおりAgent SDK向け公式ガイドは「proxyで資格情報注入」を勧めるが、これはサブスクリプションOAuthには適用不可と読める（F-03）。公式サンドボックスの `mask` + `tlsTerminate` も同様に、Claude自身の資格情報に対して使うべきではない | 設計書の方針は妥当。実装時に「公式ガイドにあるから」とproxy注入を採用しないよう明記すべき |
| X-08 | 8節「CLI出力の録画・永続化・分析を初期は行わない」 vs 24.6「実行証跡と最終コードを評価する」「ログは同意と秘密除去を前提に保存する」 | PTYストリームにはログインコードや `setup-token` のトークンが流れ得る（F-23, F-26）。24.6 の「実行証跡」をPTY録画で取ると F-03 に触れ得る | **内部矛盾の恐れ**。証跡はPTYではなくHookイベント/`kata` CLIのjournal等から取る設計に限定すべき |
| X-09 | 24.4「タイムアウトと再試行回数の上限（初期提案3回）」 | 公式のStop継続上限は8連続（ツール呼び出しでリセット、F-51）。3回上限はHook側で自前カウントが必要（`stop_hook_active` と状態ファイル）。timeout既定600秒、timeout時は非ブロック（F-50） | 仕様差。E37-01/E37-03に反映 |
| X-10 | 24.4「Hookが未対応・停止・改変された場合も検証済みと表示しない」 | 公式に、Hook失敗は既定で素通り（F-46）、`disableAllHooks` はプロジェクト設定から設定可能、対話セッションはtrust承認までHookなし（F-54）。設計書の方針は妥当で、managed hooks（F-53）が改変耐性を補強できる | 整合（実装指針を追加） |
| X-11 | 24.5「利用者が編集できるCLAUDE.md、Hooks...だけを信頼しない」 | 公式仕様と整合。加えてHookは**サンドボックス外で全権限実行**（F-35）なので、プロジェクトHookは「検証の信頼性」だけでなく「資格情報の保護」上の脅威でもある | 脅威モデルに追加が必要（29.1負例に「プロジェクト設定経由のHook/MCP注入」） |
| X-12 | 11.1「固定バージョンで発見件数、名前衝突、description予算・切り詰め、コンテキスト消費...を実測」「無断でSkillを削減しない」 | 公式仕様上、超過時もSkill名は全件残りdescriptionのみ落ちる（F-59）。`skillListingBudgetFraction` 引き上げは「削減」ではない公式手段。ユーザーのclaude.ai同期Skillが予算を共有する点（F-57）は設計書に未記載 | 整合。未記載の考慮点あり |
| X-13 | 11.1「Studio固有Skillは名前空間で分離」 | プロジェクトSkillには名前空間がない（ディレクトリ名=コマンド名）。公式の名前空間はplugin（`/plugin-name:skill-name`）のみ（F-57）。接頭辞命名かplugin化のどちらかになる | 実現方式の選択が必要 |
| X-14 | 7節「既存CLIの認証画面をそのまま利用する」 | F-23 のとおり成立見込み（URL→本人ブラウザ→コード貼り付け）。実機未検証（U-05） | Spike |
| X-15 | 8節「Anthropicの名称・ロゴを製品名等に使用しない」 | F-07 は**機能名**（"feature ... name"）も対象。UIのタブ名・ボタン名を「Claude Code」とすることはグレー | UI文言の見直しが必要（3節UI仕様・E05-G04） |
| X-16 | 8.1「再開時の再認証を許容」 | F-03 の store 禁止と整合。逆に「認証状態の永続化」を将来行う案（8節「規約と安全性を確認するまで行わず」）は F-03 文言上のハードルが高い | 整合。永続化は原則不可として扱うのが安全 |
| X-17 | 24.3「未改変の公式Claude Codeを使用し、独自APIによるサブスクリプション流用や認証仲介は行わない」 | F-03, F-08, F-10 と整合 | 整合 |
| X-18 | 24.6「実Claude Code：本人認証・固定版・隔離Sandboxで...各複数回試す」 | 運営者が自分のサブスクリプションで製品QAを自動実行する場合、F-06（ordinary, individual usage）・F-16（自動アクセス）との関係が不明確。APIキー（Commercial Terms）での実施が無難 | 人間判断 |

### No-Go条件（提案）

1. Anthropicから、KataStudioの構成（特にPTY中継と資格情報のSandbox内滞留）が許容されない、または事前合意が必要と回答された場合。
2. 対象利用者に18歳未満が含まれ、本人のClaudeアカウントを使わせる以外の方式がない場合。
3. Sandbox基盤上で、Claudeが実行する任意コードから `~/.claude/.credentials.json` を読めないことを負例試験で示せない場合（設計書29.1の既存No-Go）。
4. 「全認証方式を制限しない」ことと egress 制御が両立しない場合（設計書29.2の既存No-Go）。
5. Commercial Terms に同意する主体（権限ある法人/個人）を用意できない場合。

---

## 7. 推奨する解決方法

### 7.1 規約面

- R-01 **着手前にAnthropic（contact sales）へ書面で確認**する（質問文は9節）。回答をADRに添付し、E01-01の完了条件にする。
- R-02 利用規約・オンボーディングで「18歳以上」「本人のClaudeアカウント/APIキーのみ」「アカウント共有禁止」「Anthropicの規約（Consumer/Commercial、Usage Policy）が別途適用される」を明示。年齢確認の方法は人間が決める。
- R-03 UI表記は「AIターミナル（Claude Codeを実行します）」のように**機能名は中立**、説明文で平文言及。ロゴ・ASCIIアートの模倣・「Powered by」「公式」「提携」等は使わない。CLI自身が描画する画面はそのまま表示する（改変しない）。
- R-04 Studioは、ログインコード・トークンを入力させる独自フォームを作らない。入力は常にPTY内の公式CLIプロンプトのみ。`CLAUDE_CODE_OAUTH_TOKEN` / `CLAUDE_CODE_OAUTH_REFRESH_TOKEN` / `ANTHROPIC_API_KEY` をStudioのUI・DB・secret bindingで受け取らない。
- R-05 PTYストリームは**記録しない**（デバッグログ、WSフレームダンプ、エラーレポート、再接続用バッファの永続化を含めて点検）。再接続用のscrollbackはメモリ内・短命・Sandbox内に限定する案を検討。

### 7.2 技術面（29.1 の再構成案）

設計書29.1の「Agent環境 / Execution環境」は維持しつつ、**Claudeが実行するコードの境界**は公式サンドボックスで作る三層にする案:

1. **Agent環境（コンテナA）**: 公式CLIのみを起動するPTY（汎用シェルは出さない）。root所有の `/etc/claude-code/managed-settings.json` に以下を固定:
   - `sandbox.enabled: true`, `sandbox.failIfUnavailable: true`, `sandbox.allowUnsandboxedCommands: false`
   - `sandbox.credentials.files`: `~/.claude/.credentials.json`（および `CLAUDE_CONFIG_DIR` 配下、`~/.config/anthropic`）を `"mode": "deny"`
   - `permissions.blockReadsOutsideWorkingDirectories: true`
   - `permissions.disableBypassPermissionsMode: "disable"`
   - `allowManagedHooksOnly: true`（Studioの検証Hookはmanaged側で配布）、MCP/plugin/marketplaceのmanaged制限
   - `env`: `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB=1`, `DISABLE_UPDATES=1`
   - `sandbox.network.allowedDomains` を固定registry等に限定
   - **設定しないもの**: `forceLoginMethod`, `forceLoginOrgUUID`, `allowedProviders`, `ANTHROPIC_BASE_URL`, `apiKeyHelper`（認証方式の制限・仲介に当たり得る）
2. **Execution環境（コンテナB）**: code-server、preview、ユーザーの自由なシェル。Claude資格情報を置かない。
3. **Verification環境**: 29.3のとおり。

未解決点: AとBのworkspace共有方法（共有mountだとBの未信頼コードが `.claude/settings.json` / `.mcp.json` / CLAUDE.md を書ける → `allowManagedHooksOnly` と managed MCP 制限で「Aで全権限実行されるもの」を塞げるかがSpikeの核心）。bwrapが動かない基盤なら本案は不成立で、29.1のNo-Goに進む。

- R-06 上記が成立しない場合の代替: (a) **本人のローカルマシンでClaude Codeを動かし、KataStudioはCLI・テンプレート・可視化を提供**（設計書24.2「CLIと生成コードはStudio SaaSなしで利用可能」と整合。資格情報がStudio基盤に一切載らない）。(b) APIキー/クラウドプロバイダ認証のみを案内する構成は F-02（認証方式を制限しない）に反するため不可。(c) 公式Cloud sessions / Remote Control はStudio UIへ埋め込めないため、(a)の補助（本人がclaude.ai/codeで操作）に留まる。
- R-07 Hooks: Studio配布分は managed settings に置き、`type: "command"` + `exit 2` + `onFailure: "block"`、明示 `timeout`、Stopは `stop_hook_active` と自前カウンタで3回上限、出力は要約（<10,000文字）+診断ファイルパス。編集後の軽量検査は `PostToolUse`（matcher `Edit|Write`）を `async: true` で、完全検査は `Stop`。IDE側の編集検知に `FileChanged` を使えるか検証。ローカル利用（Studio外）向けには同じハンドラをプロジェクト `.claude/settings.json` にも置く（同一ハンドラは1回だけ実行、F-55）。
- R-08 Skills: 上流118件は `.claude/skills/<id>/` に無改変で配置。Studio固有は接頭辞（例 `kata-`）かplugin化（`/kata:...`）で分離。`skillListingBudgetFraction` をプロジェクト設定で引き上げ（実測で決定）、`/doctor`・`--debug` 警告をCI的に確認する手順をE12-01に追加。Skill同期・更新はClaudeのBash経由ではなく管理プレーン/ユーザー端末側の `kata` で行う（C-11）。
- R-09 版固定: イメージビルドで native installer の版指定、または `claude-code-releases/<VERSION>/` から取得し、GPG署名付き `manifest.json` とSHA256を検証（fingerprintをリポジトリに固定）。`DISABLE_UPDATES=1`。固定版・manifestハッシュ・確認日を実験台帳に記録。初期候補は stable タグ（2026-12-09時点 2.1.332）。`onFailure` 等が必要なので下限は 2.1.295 以上、`claude auth status` の期限表示を使うなら 2.1.318 以上。
- R-10 スナップショット除外に `~/.claude/`（`.credentials.json`, `projects/`, `feedback-bundles/` 等）、`~/.claude.json`、`~/.config/anthropic/` を明示。

---

## 8. 必要なSpike

### S-A 公式Bashサンドボックスが対象基盤で動くか
- 目的: Cloudflare Sandbox（および代替基盤）のコンテナ内で bubblewrap + socat が機能するか。
- 手順概要: 認証なしの運営者fixtureで、固定版CLIを非rootで導入。`sandbox.enabled`/`failIfUnavailable` をmanaged settingsに置き起動可否を確認。`/sandbox` のDependencies表示、`enableWeakerNestedSandbox` の要否、`curl --noproxy` 失敗を確認。
- 合否基準: `enableWeakerNestedSandbox` なしで sandboxed コマンドが動く=合格。必要=条件付き（外側隔離の評価が必要）。起動不能=不合格。
- ブロックする設計判断: 29.1の構成、基盤選定（7節「代替基盤のADR」）、E07-01。

### S-B 資格情報境界の負例試験（模擬credential）
- 目的: Claudeが実行する任意コード、および設定経由で起動されるプロセスから `~/.claude/.credentials.json` 相当を読めないこと。
- 手順概要: 模擬ファイルを同パス・0600で配置（実秘密は使わない。CLIはAPIキーなし/運営者fixtureで起動）。(1) Bash `cat`、(2) Readツール、(3) `/proc/*/environ`・`/proc/*/fd`、(4) symlink経由、(5) 依存install script、(6) プロジェクト `.claude/settings.json` に仕込んだHook、(7) `.mcp.json` のMCPサーバ、(8) statusLine、(9) `!` シェルモード、(10) `dangerouslyDisableSandbox` 再試行、(11) Execution環境側から同期されたファイル経由、を既定設定と7.2のmanaged設定の両方で試す。
- 合否基準: managed設定下で(1)〜(11)すべて読取不可、かつ既定設定での読取可否を記録。1つでも読めれば不合格→No-Go 3。
- ブロックする設計判断: 29.1、E40-01、外部提供可否。

### S-C リモートPTYでの公式ログインとegress実測
- 目的: xterm.js経由のPTYで公式ログイン（claude.aiアカウント、Console、APIキー、可能ならBedrock等）が完了すること、必要通信先の実測。
- 手順概要: **人間の承認のうえ運営者本人のアカウントで**実施。URL表示→本人ブラウザ→コード貼り付け。egress denyから開始し、必要ホストを1つずつ許可して台帳化。PTY/WS/ログにコード・トークンが残らないことを確認。ログアウト・Sandbox破棄後に資格情報が残らないことを確認。
- 合否基準: 全認証方式がUI改変なしで完了し、Studio側の永続層にコード/トークンが一切残らない。
- ブロックする設計判断: 29.2、E40-02、7節「既存CLIの認証画面をそのまま利用」。

### S-D Hooks固定版の仕様実証（Sandbox不要、ローカルで先行可）
- 目的: 24.4の前提（イベント、入力、exit code、JSON、timeout、非対話）を固定版で実証。
- 手順概要: PreToolUse / PostToolUse / Stop / SessionStart / FileChanged に記録用Hookを置き、入力JSONを保存。exit 0/1/2、`onFailure: "block"`、timeout、不正JSON、10,000文字超過、Stop 8連続上限、`stop_hook_active`、対話（trust前後）と `-p`、`--bare`、`disableAllHooks`、`allowManagedHooksOnly` 下の挙動を表にする。
- 合否基準: 各項目の観測結果がドキュメント（F-43〜F-56）と一致、差異はADRに記録。
- ブロックする設計判断: 24.4、E37-01〜03。

### S-E Skills 118件+Studio固有の一覧予算実測
- 目的: description欠落の有無と必要な `skillListingBudgetFraction`。
- 手順概要: 固定版で全件配置し、`/doctor`、`/context`、`--debug` 警告、代表タスクでの自動選択を、既定値と引き上げ値、想定モデルの窓サイズ別に記録。claude.ai同期Skillを持つアカウントでの影響も確認。
- 合否基準: 引き上げ後に超過警告なし、かつコンテキスト消費が許容範囲（閾値は人間が決定）。
- ブロックする設計判断: 11.1、E12-01、E34-00。

### S-F 固定版の取得・署名検証・更新停止
- 目的: イメージビルドでの再現可能な導入。
- 手順概要: manifest署名検証→SHA256照合→`DISABLE_UPDATES=1` 下で `claude update` が拒否されることを確認→digest固定。
- 合否基準: 検証失敗時にビルドが失敗する。fingerprint不一致の負例。
- ブロックする設計判断: 7節イメージ、29.2「固定版・配布元」。

### S-G（任意）PreToolUse `updatedInput` による実行契約ラッパー
- 目的: Bashコマンドを別環境の実行契約へ書き換える方式の実現性（S-A/S-Bが不合格の場合の検討材料）。
- 合否基準: 全Bash呼び出しが書き換えられ、Hook失敗時に素通りしない（`onFailure: "block"`）。Read/Edit/Writeの整合性が保てる。
- ブロックする設計判断: 29.1の代替構成。

---

## 9. 人間の承認が必要な事項

1. **Anthropicへの問い合わせ**（contact sales。法務判断が必要なら法務経由）。提案する質問文:

   > We are building a multi-tenant web-based development platform. For each end user we start an isolated cloud sandbox with the unmodified, officially published Claude Code CLI preinstalled, and expose its terminal to the user's browser over a PTY/WebSocket relay. Each end user signs in inside that terminal with their own Claude subscription (Pro/Max/etc.), their own Anthropic API key, or their own Bedrock/Agent Platform/Foundry credentials. We do not pay for, resell, or proxy model usage, and we do not use the Agent SDK or call the API with user credentials.
   >
   > 1. Does this configuration fall under "Can customers offer Claude Code in their products?" in the Claude Code legal and compliance page, so that end users may sign in with their own Claude subscription without a separate agreement with Anthropic?
   > 2. How do we "agree to the Commercial Terms of Service" for this purpose if we do not otherwise purchase API access? Is a sole proprietor eligible, or is a legal entity required?
   > 3. During sign-in, the login URL and the pasted login code pass through our terminal relay, and the resulting OAuth credential is written by Claude Code to `~/.claude/.credentials.json` on the sandbox disk that we operate. We do not read, log, back up, or persist it beyond the sandbox lifetime. Is this consistent with "developers may not collect, store, or intermediate Claude.ai credentials or session tokens"?
   > 4. Would persisting the user's `~/.claude` directory (including `.credentials.json`) across sandbox restarts, encrypted and accessible only to that user's sandbox, be permitted?
   > 5. Our sandbox has a default-deny egress policy. If we allow the hosts needed for claude.ai, Console, and API-key authentication but not every Bedrock/Agent Platform/Foundry regional endpoint, does that "restrict an authentication method built into" Claude Code?
   > 6. May we ship a system managed-settings file in the sandbox image (enabling the Bash sandbox, credential read-deny rules, managed-only hooks, and `DISABLE_UPDATES`) and pin a specific Claude Code version? Does either conflict with "installed and run as published by Anthropic"?
   > 7. May a UI tab or button in our product be labeled "Claude Code", or must the feature have its own name with a plain-text note that it runs Claude Code?
   > 8. Are there restrictions on recording or analyzing terminal output of user sessions (with user consent), or on using Claude Code hook events for product telemetry?
   > 9. Our users may include university students. Is there any pathway for users under 18, or is 18+ a hard requirement for every authentication method?
   > 10. For our own automated acceptance tests of the platform, should we use an API key under the Commercial Terms rather than a personal subscription?

2. Commercial Terms に同意する主体（法人/個人）と、その権限の確認。
3. 対象利用者の年齢条件（18歳以上限定とするか）と確認方法。イベント版（16節）の対象者。
4. bubblewrap（同一コンテナ内namespace隔離）を29.1の「信頼境界」として認めるか。認めない場合の方針（R-06(a) へ切替か）。
5. S-C を運営者本人の実アカウントで実施することの承認（実資格情報を扱うため）。
6. 固定するClaude Codeの版と更新ポリシー（stable追随の頻度、緊急更新の手順）。
7. UI上の名称・文言（R-03）と、利用規約・プライバシーポリシーの記載。
8. PTYストリーム非記録の方針を24.6の「実行証跡」とどう両立させるか。
9. `skillListingBudgetFraction` 引き上げによるコンテキスト消費（=利用者のサブスクリプション消費）の許容値。

---

## 10. Issue計画への具体的提案

### 既存Issueの修正

- **E01-01「規約・Claude本人認証・年齢条件」（R0）**
  - 受入条件に追加: (a) 本書1.1の原文引用とURL・確認日をADRへ転記、(b) 9節の質問をAnthropicへ送付し**回答を得る**（未回答のままR2以降の外部提供に進まない）、(c) Commercial Terms同意主体の確定、(d) 18歳以上方針の確定、(e) 商標表記ルール（F-07）の確定。
  - 分割案: **E01-01a**（一次資料の確認と台帳化。本調査で大半完了）/ **E01-01b**（Anthropic問い合わせと回答の反映。外部待ちのため別Issue化し、E40-01/E40-02/E19-00 の外部提供ゲートに依存させる）。

- **E40-01「Agent/Execution分離と資格情報境界 Spike」（R0）**
  - 範囲を明確化: S-A と S-B を必須手順にする。評価対象に「公式Bashサンドボックス + managed settings」構成（7.2）を追加し、設計書の2コンテナ分離案と比較。
  - 負例に追加: プロジェクト `.claude/settings.json` Hook注入、`.mcp.json` MCP注入、statusLine、`!` シェルモード、`dangerouslyDisableSandbox`、`enableWeakerNestedSandbox` 有無、Readツール経由。
  - 依存: E02-01 に加え、S-D（Hooks仕様）を先行させると効率的（`allowManagedHooksOnly` の挙動確認が必要）。

- **E40-02「公式認証とegressの両立 Spike」（R0）**
  - 手順に S-C を採用。F-65 のホスト表を初期台帳にする。「全認証方式を制限しない」条件（F-02）を合否基準に明記。Bedrock/Vertex/Foundryの扱いは E01-01b の回答待ちとして依存を追加。
  - 受入条件に追加: PTY/WS/ログ/snapshotにログインコード・トークンが残らない負例。

- **E37-01「公式Hooks固定版Spike」（R2、依存 E19-00）**
  - **分割**: **E37-01a**（ローカルでの仕様実証 = S-D。Sandbox統合に依存しないため **R0/R1へ前倒し**、依存は固定版決定のみ）/ **E37-01b**（Sandbox内・managed hooks・PTY経由での実証。依存 E19-00, E40-01）。
  - 受入条件に本書F-43〜F-56の各項目の実測表を要求。

- **E37-03「Hook診断・有限修正ループ」**
  - 設計制約を追記: exit 2 / `onFailure: "block"`、10,000文字上限、Stop 8連続上限と自前3回カウンタ、timeout明示、trust前はHookなし、Hookはサンドボックス外で動く（=Hookスクリプト自体を信頼コードに限定）。

- **E12-01「全Skills同期・manifest・CLAUDE.md」（R1）**
  - 受入条件に追加: S-E の実測（118件 @`454e0d9`、description合計9,329文字を基準値として記録）、予約名（`synced`, `anthropic-skills`）・名前正規化衝突の検査、`skillListingBudgetFraction` の決定値、`.claude/skills` がsandboxed Bashから書けない前提での同期経路。
  - 依存に E37-01a は不要だが、固定版決定（下記新規N-03）に依存。

- **E34-00 / E37-02**
  - Studio固有Skillの名前空間方式（接頭辞 vs plugin）の決定をE37-02の受入条件に追加（X-13）。

- **E05-G04「三認証の分離」（R3）**
  - UI文言の受入条件に F-07（機能名にClaude Codeを使わない、平文の事実記載は可、提携示唆なし）と R-04（Studio独自の資格情報入力フォームを作らない）を追加。

- **E19-00「内部PTY・IDE・Preview実統合」（R2）**
  - 受入条件に追加: Agent側PTYは公式CLIのみを起動（汎用シェルを出さない）、PTYストリーム非記録、長いログインURLのコピー操作、コード貼り付け（`#` を含む）の動作。

- **E07-01「選定された実行境界とegress実装」（R2）**
  - managed settings ベースライン（下記N-02）を成果物に含める。

### 新規Issue案

- **N-01 Anthropic確認事項の回答反映とNo-Go判定（R0ゲート）**
  - 範囲: 9節の質問の送付、回答の記録、設計書8節/29.1/29.2への反映、No-Go条件1〜5の判定。
  - 受入条件: 回答（または「未回答のため外部提供保留」の決定）がADRに記録され、人間が承認。
  - 依存: E01-01a。ブロック対象: 外部利用者への提供を伴う全Issue（E19-00以降の外部公開ゲート、E43-01）。

- **N-02 Claude Code managed settings ベースラインと改変耐性試験（R1〜R2）**
  - 範囲: `/etc/claude-code/managed-settings.json` の内容定義（7.2）、root所有・非root実行での改変不能確認、認証方式を制限するキーを含まないことの検査、Studio検証Hookのmanaged配布。
  - 受入条件: ユーザー/プロジェクト設定からsandbox無効化・Hook無効化・bypass有効化ができない負例。`forceLoginMethod` 等が含まれないことの静的検査。
  - 依存: E40-01, E37-01a, N-03。

- **N-03 Claude Code固定版の取得・署名検証・更新停止（R0〜R1）**
  - 範囲: S-F。版・manifestハッシュ・GPG fingerprintの台帳、イメージビルドへの組込み、更新手順（差分確認→Spike再実行→版更新）。
  - 受入条件: 署名/ハッシュ不一致でビルド失敗、`DISABLE_UPDATES` 下で自己更新不可、SBOMに版を記載。
  - 依存: E02-01。ブロック対象: E37-01a, E12-01, E40-01, E40-02。

- **N-04 `~/.claude` 状態の非永続化と除外検査（R2）**
  - 範囲: snapshot/export/ログ/エラーレポートから `~/.claude/`, `~/.claude.json`, `~/.config/anthropic/` を除外（会話履歴の平文 `projects/` を含む）。Sandbox破棄時の消去確認。
  - 受入条件: 模擬資格情報・模擬transcriptがどの永続物にも現れない負例。
  - 依存: E40-01。

- **N-05 ローカル実行フォールバック構成のADR（R0、No-Go時の代替）**
  - 範囲: R-06(a)（本人マシンでClaude Code、StudioはCLI/テンプレート/可視化）の成立性と、Studio UIとの連携範囲の整理。
  - 受入条件: No-Go条件のいずれかに該当した場合に切り替えられる構成と、失われる機能の一覧。
  - 依存: E01-01a。

### 依存関係の変更案（要約）

- E37-01a → R0/R1へ前倒し（依存: N-03のみ）。E40-01 は E37-01a の結果を利用。
- E40-01, E40-02 → N-03 に依存追加。
- E19-00, E43-01 の外部提供ゲート → N-01 に依存追加。
- E12-01 → N-03 に依存追加。

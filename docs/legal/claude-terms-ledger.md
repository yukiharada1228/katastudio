# Claude Code 利用条件の台帳

- Issue: E01-01（#45）
- 取得日: 全行とも2026-12-09（全URLが同日にHTTP 200で到達できることを確認。独立レビューで引用13件を原文と照合し一字一句一致）。各資料の版: legal-and-compliance（版日付の表示なし。2026-12-09取得）、Commercial Terms（Effective Jun 17, 2025）、Consumer Terms（Effective Oct 8, 2025）、Usage Policy（Effective Dec 8, 2026）、Trademark Guidelines（Effective Aug 1, 2024）、Support記事「Guidelines for Organizations Serving Minors」（March 16, 2026）
- 位置づけ: Claude Codeを第三者がホストする環境で、利用者本人の認証により動かす提供形態について、Anthropicの一次資料の該当原文と、KataStudioへの影響を記録する。**法的結論ではない。** 「グレー」の項目はAnthropicへの照会（E01-04、#53）へ引き渡す。
- 再確認の時期: 規約は改訂され得るため、R4の公開判定（E44-02）の直前に全行を再取得して差分を確認する。固定するClaude Codeの版を決めた時点でも再確認する。
- 原文の全体と周辺の文脈は調査報告 `docs/planning/research/02-claude-code.md` 第1.1節。

状態の凡例: **確認済み**＝原文で条件が明確で、KataStudioの設計方針がそれに沿っている（Anthropicが認めたという意味ではない）／**グレー**＝原文の解釈がKataStudioの構成に当てはまるか不明で照会が必要／**未確認**＝原文を確認できていない。

## 1. 第三者ホスティングの条件

| 条項ID | 原文（抜粋） | URL | KataStudioへの影響 | 状態 |
|---|---|---|---|---|
| H-1 | "Unless we've mutually agreed otherwise, preinstalling or running Claude Code in your products or services (e.g. in hosted sandboxes or other agent infrastructure) requires agreeing to our Commercial Terms of Service and complying with the conditions below" | https://code.claude.com/docs/en/legal-and-compliance （"Can customers offer Claude Code in their products?"） | Sandboxへのpreinstallは、Commercial Termsへの同意が前提。同意する主体（個人か法人か）が未決 | グレー（同意の手続きと主体） |
| H-2 | "**The Claude Code binary must not be modified.** Claude Code must be installed and run as published by Anthropic, and customers may not remove, disable, or restrict any authentication method built into it (including methods that permit signing in with a Claude account or the user's own API key)." | 同上 | 公式配布物を署名・checksum検証して未改変で入れる（E06-01）。managed settingsで認証方式を限定する設定（`forceLoginMethod`、`allowedProviders` 等）を使わない（E06-03）。egressの許可先が一部の認証方式を事実上使えなくする場合、「restrict」に当たるかが問題（E40-02、E40-10） | 確認済み（未改変・設定）／グレー（egressによる事実上の制限） |
| H-3 | "**Customers may not pay for, resell, or intermediate Claude usage on their end users' behalf.** Each end user must authenticate with their own Anthropic API key, Claude subscription plan credentials, or 3P inference provider credential (Amazon Bedrock, Google Cloud's Agent Platform, Microsoft Foundry). That usage is billed directly to the end user under their own agreement with Anthropic or, for third-party inference providers, with the applicable provider." | 同上 | 利用者がそれぞれ本人の契約で認証し、KataStudioはClaudeの利用料を負担・再販しない設計と整合する | 確認済み |
| H-1a | "These Commercial Terms of Service ("Terms") are an agreement between Anthropic and you or the organization, company, or other entity that you represent ("Customer")." / "You may not enter into these Terms on behalf of an organization, company, or other entity unless you have the legal authority to bind that entity. Services under these Terms are not for consumer use." / "A.1. Overview. Subject to these Terms, Anthropic gives Customer permission to use the Services, including to power products and services Customer makes available to its own customers and end users ("Users")." | https://www.anthropic.com/legal/commercial-terms （Effective Jun 17, 2025） | H-1の同意の対象となる契約。個人も締結主体になり得る文言だが、「not for consumer use」とあり、KataStudioの運営者がどの立場で同意するかは照会事項 | グレー（H-1と同じ） |
| H-1b | "Claude Code remains governed by Anthropic's standard terms (see the License and Commercial agreements sections above) regardless of the platform through which it is accessed." | https://code.claude.com/docs/en/legal-and-compliance | ホスト環境で使われても、利用者のClaude Codeの利用は利用者自身の規約（Consumer TermsまたはCommercial Terms）に従う | 確認済み |
| H-4 | "Nor does it prevent an end user from signing in to the unmodified Claude Code binary with their own Claude subscription, including where a platform hosts Claude Code as described under *Can customers offer Claude Code in their products?* above." | 同上（"Authentication and credential use"） | プラットフォームがホストする場合も、利用者本人がサブスクリプションでサインインすることは妨げない、と明記されている。KataStudioの基本の提供形態を支える記述。ただしこの記述は「as described under *Can customers offer…*」とH-1（Commercial Termsへの同意と条件）を前提にしており、同じ節にある「Developers … should use API key authentication」「does not permit … route requests through … plan credentials on behalf of their users」との関係も照会で確かめる | グレー（H-1に従属） |
| H-5 | "Anthropic reserves the right to take measures to enforce these restrictions and may do so without prior notice." / "For questions about permitted authentication methods for your use case, please contact sales." | 同上 | 照会先は sales。照会はE01-04 | 確認済み |

## 2. 資格情報の収集・保存・仲介の禁止

原文（https://code.claude.com/docs/en/legal-and-compliance 、"Authentication and credential use"）:

> "Developers building products or services that interact with Claude's capabilities, including those using the Agent SDK, should use API key authentication through Claude Console or a supported cloud provider. Anthropic does not permit third-party developers to offer Claude.ai login into their own applications, or to route requests through Free, Pro, Max, or Ultra plan credentials on behalf of their users. Moreover, developers may not collect, store, or intermediate Claude.ai credentials or session tokens — sign-in to a Claude account must complete through Anthropic's own flow."

OAuthの位置づけ（同ページ）: "**OAuth authentication** is intended exclusively for purchasers of Claude Free, Pro, Max, Ultra, Team, and Enterprise subscription plans and is designed to support ordinary use of Claude Code and other native Anthropic applications."

| 条項ID | 原文（抜粋） | URL | KataStudioへの影響 | 状態 |
|---|---|---|---|---|
| P-1 | "Resell, proxy, or otherwise provide access to Claude through unauthorized means, including services that route requests through consumer subscriptions or misrepresent the product or client being used" | https://www.anthropic.com/legal/aup （Effective Dec 8, 2026） | 利用者本人が未改変のClaude Codeで自分のサブスクリプションを使う形は「route requests through consumer subscriptions」に当たらないと読めるが、ホスト側の端末中継・通信中継（C-1、C-4）が「proxy」に当たるかは照会が必要 | グレー |

KataStudioの設計で、この禁止に当たり得る箇所:

| 条項ID | 該当し得る箇所 | 内容 | 状態 |
|---|---|---|---|
| C-1 | PTY中継を通るログイン情報 | 利用者がClaude Codeの端末に貼り付ける認証コード・表示されるログインURLが、Studioの中継（gateway・Durable Object）を通る。Studioは内容を解析・記録しない設計だが、通過すること自体が「intermediate」に当たるか | グレー |
| C-2 | 運用ディスク上の資格情報ファイル | ログイン後、資格情報はSandbox内（Studioが運用するコンテナのディスク）に保存される。Studioは読まない設計だが、「store」に当たるか | グレー |
| C-3 | 認証状態の永続化 | 停止・再開をまたいで資格情報を保存すると「store」に当たり得る。設計は保存しない（再開時に再ログイン、E06-03） | 確認済み（保存しない設計） |
| C-4 | egress中継でのTLS終端 | 許可先だけに通信させる構成で、HTTPSをプラットフォームのCAで終端する場合、認証通信がStudioの管理下で復号される | グレー（E40-02、E40-10） |
| C-5 | トークンの外部注入 | `CLAUDE_CODE_OAUTH_TOKEN` 等をStudioが注入する方式は、資格情報の仲介に当たるため採用しない | 確認済み（採用しない） |
| C-6 | Claude.aiログインの提供 | Studio自身がClaude.aiのログインを提供する、独自OAuthを作る設計は採用しない | 確認済み（採用しない） |

## 3. 年齢条件

| 条項ID | 原文（抜粋） | URL | KataStudioへの影響 | 状態 |
|---|---|---|---|---|
| A-1 | "Minimum age. You must be at least 18 years old or the minimum age required to consent to use the Services in your location, whichever is higher." | https://www.anthropic.com/legal/consumer-terms （Effective: Oct 8, 2025） | Free・Pro・Max等の個人向けプランは「18歳」と「利用者の所在地での同意年齢」の高い方以上が条件。**18歳未満の利用者には、本人のClaudeアカウントでKataStudio上のClaude Codeを使わせることができない** | 確認済み |
| A-2 | "We define a minor or child to be any individual under the age of 18 years old, regardless of jurisdiction." / "Products serving minors, including organizations providing minors with the ability to directly interact with products that incorporate our API(s), must comply with the additional guidelines outlined in our Support article and all applicable laws." | https://www.anthropic.com/legal/aup （Effective: Dec 8, 2026） | 未成年を対象にする場合は追加のガイドラインに従う必要がある（A-2a） | 確認済み |
| A-2a | "organizations providing minors with the ability to directly interact with products that incorporate our API(s) should implement the following safeguards"（年齢確認の仕組み、コンテンツのモデレーションとフィルタ、監視と報告、安全な利用のための教育資料、Anthropicが提供するchild-safety system prompt、COPPA等の法令遵守、AIと対話していることの開示、Anthropicによる定期的な監査） | https://support.claude.com/en/articles/9307344 （March 16, 2026） | KataStudioは18歳未満を対象にしない方針（A-1）のため、このガイドラインを満たす設計は持たない。18歳未満の利用を将来検討する場合は、これらの安全措置と、本人アカウント方式以外の提供形態（主催者のAPIキー等）を別途設計する必要がある | 確認済み（対象外とする方針） |
| A-3 | "You may not share your Account login information, Anthropic API key, or Account credentials with anyone else. You also may not make your Account available to anyone else." | https://www.anthropic.com/legal/consumer-terms | 保護者や運営者のアカウントを未成年に使わせる代替は取れない | 確認済み |

**18歳未満（または所在地の同意年齢に満たない）参加者を含む場合の扱い**: 本人のClaudeアカウント方式は提供できない。KataStudio上でClaude Codeを使わせず、参加者は既存のツール（主催者が許可した他のAIサービス等）を利用する（設計書§16）。代替のツールにもそれぞれ年齢条件があるため、案内する前にその条件も確認する。年齢の確認方法はE01-09で決める。

## 4. 名称・商標

| 条項ID | 原文（抜粋） | URL | KataStudioへの影響 | 状態 |
|---|---|---|---|---|
| T-1 | "You can accurately say, in plain text, that your product has Claude Code preinstalled or that it runs Claude Code. But you can't use the Claude Code or Anthropic names or logos as part of your own product, feature, or company name, in your own logo, or in a way that suggests Anthropic built, endorses, or is partnered with your product. Any other use of Anthropic's names or logos is governed by our Trademark Guidelines and requires our written permission." | https://code.claude.com/docs/en/legal-and-compliance （"Using the Claude Code name and logo"） | 下記のUI文言の指針に従う。条項の内容は明確だが、操作案内での名称の使用（下記「グレー」）は照会する | 確認済み（条項）／グレー（操作案内での使用） |
| T-2 | "You may only use our trademarks as specifically permitted by us and only in materials we approve beforehand." / "You may not use our trademarks in a manner that implies Anthropic's sponsorship or endorsement, or a relationship or affiliation with Anthropic, except as we expressly authorize." | https://www.anthropic.com/legal/trademark-guidelines （Effective: Aug 1, 2024） | 同上 | 確認済み |

UI文言の指針（T-1・T-2に基づく）:

- 可: 説明文として平文で「このワークスペースでは Claude Code が動いています」「Claude Code をプリインストールしています」と書く。
- 不可: 製品名・機能名・タブ名・ボタン名に「Claude」「Claude Code」を入れる（例: 「Claude Codeタブ」「Claude連携」）。AnthropicやClaudeのロゴを使う。Anthropicが作った・推奨している・提携していると受け取れる表現。
- 左ペインの名称は「AIアシスタント」「ターミナル」等の一般名とし、説明文で中身が Claude Code であることを平文で示す。
- T-1のグレー部分: 「Claude Codeの認証が必要です」のような操作案内での名称の使用は、平文の説明として可と読めるが、照会事項に含める（E01-04）。

## 5. 利用の上限と自動実行

| 条項ID | 原文（抜粋） | URL | KataStudioへの影響 | 状態 |
|---|---|---|---|---|
| U-1 | "Advertised usage limits for Pro, Max, and Ultra plans assume ordinary, individual usage of Claude Code and the Agent SDK." | https://code.claude.com/docs/en/legal-and-compliance | 利用者本人の通常利用の範囲であれば問題ない。運営者アカウントでの受入試験（E37-04）や検証は回数を抑える | 確認済み |
| U-2 | "Except when you are accessing our Services via an Anthropic API Key or where we otherwise explicitly permit it, to access the Services through automated or non-human means, whether through a bot, script, or otherwise." | https://www.anthropic.com/legal/consumer-terms | 個人向けプランでの自動実行は禁止事項に挙げられている。Claude Code自体の利用は明示的に許可された使い方と読めるが、運営者がスクリプトで繰り返し実行する検証はAPIキーで行う方が無難 | グレー（運営者の検証での自動実行） |

## 5a. エージェントの動作・データ・提供地域

| 条項ID | 原文（抜粋） | URL | KataStudioへの影響 | 状態 |
|---|---|---|---|---|
| G-1 | "Agentic use cases must comply with the Usage Policy. Users are responsible for ensuring that agents they build or deploy, including actions those agents take through tools, browsers, or connected systems, comply with this Usage Policy." | https://www.anthropic.com/legal/aup | Sandbox内でClaude Codeが行う操作も利用者の責任でUsage Policyに従う。KataStudioは利用規約（E01-06）でこの点を利用者に告知し、悪用への対応（abuse対応、E07-03）を持つ。**2026-12-09改訂（ADR-050）**: ローカル実行版ではE01-06を対象外としたため、告知は導入時の説明（E42-02）で行う。abuse対応は運営者がコードを動かさないため対象外 | 確認済み（告知はE42-02、未実施） |
| G-2 | "…or provide others (including end users) with access to our products or services in violation of our Supported Regions Policy" / Consumer Termsは利用条件に "the policy governing the countries and regions Anthropic currently supports ("Supported Regions Policy")" を含める | https://www.anthropic.com/legal/aup 、https://www.anthropic.com/legal/consumer-terms | 提供対象の地域がAnthropicの対応地域に含まれる必要がある。Supported Regions Policy（https://www.anthropic.com/legal/supported-regions 、Effective Nov 12, 2026、2026-12-09取得。旧URL https://www.anthropic.com/supported-countries から転送）の一覧に "Japan" がある。一覧がClaude.aiとAPIのどちらに適用されるかの区別、日本以外の提供予定地域は未確認 | 確認済み（日本）／未確認（その他） |
| G-3 | "We may use Materials to provide, maintain, and improve the Services and to develop other products and services, including training our models, unless you opt out of training through your account settings." | https://www.anthropic.com/legal/consumer-terms （§4） | 利用者がKataStudio上のClaude Codeに入力した内容（コード等）は、利用者の設定によってはモデルの学習に使われ得る。KataStudioはこれを利用者への告知事項とする（E01-06、NG-10）。**2026-12-09改訂（ADR-050）**: 告知は導入時の説明（E42-02）で行う | 確認済み（告知はE42-02、未実施） |

| G-4 | "All consumer-facing chatbots or AI agents that communicate directly with external users must disclose to users that they are interacting with AI rather than a human. This disclosure must be provided at a minimum at the beginning of each chat session or in the product interface." | https://www.anthropic.com/legal/aup | KataStudioのUIで、左ペインがAI（Claude Code）であることを明示する（E42-02の案内UIに含める） | 確認済み（UIで対応、未実施） |

## 5b. ローカル実行版の読み（2026-12-09追加、ADR-050）

所有者の決定（ADR-050）により、KataStudioは利用者が自分のPCに導入し、利用者が公式手順で導入・ログインしたClaude Codeを使う形とした。この形について、上記の条項を当てはめた読みを記録する。**法的結論ではなく、Anthropicの確認も得ていない。** 公開判定（E44-02）の時点で原文を再確認する（NG-15）。

| ID | 論点 | 関係する条項 | 読み | 状態 |
|---|---|---|---|---|
| L-1 | 利用者のPCで、利用者が導入・ログインした未改変のClaude Codeを、KataStudioの端末・Hooks・CLAUDE.md・Skillsと組み合わせて使うことが、「サードパーティがClaude.aiログインを自社アプリに提供する」「利用者に代わりプランの資格情報で要求を中継する」（本台帳の冒頭の引用、H-4の節）や、ホスト提供の条件（H-1〜H-3）に当たるか | H-1〜H-4、P-1、C-1、C-2 | KataStudioはClaude Codeを同梱・インストールせず、ログイン画面を提供せず、資格情報を読まず、Anthropicへの通信を中継しない。ログインはClaude Code自身が公式の手順で行い、通信は利用者のPCからAnthropicへ直接行われる。Hooks・CLAUDE.md・Skillsは、Claude Codeが公式に提供する拡張の仕組みである。このため、これらの条項が想定する「第三者がログインを提供する」「資格情報を収集・保存・仲介する」「ホストで実行する」形には当たらないと読む。ただし、KataStudioは利用者のClaude Codeと組み合わせて使う第三者の製品であり、公式文書に、この組み合わせを直接扱う記述は見つかっていない | 読み（未確認） |
| L-2 | KataStudioやスクリプトが、サブスクリプションで認証したClaude Codeを自動で繰り返し実行すること | U-1、U-2 | Consumer Termsは、APIキー以外での自動的な利用を禁止事項に挙げる。KataStudioは、Claude Codeを非対話で繰り返し実行する機能（例: `claude -p` の反復）を持たない。Hooksによる検査結果の返却は、利用者が対話中のClaude Code自身が行う公式の機能の範囲とする。自動化が必要な試験はAPIキーで行う（E37-04） | 制約として設計に反映（ADR-050） |
| L-3 | 利用者への告知（AIの開示、利用者の責任、入力の扱い） | G-1、G-3、G-4 | 運営者のサービスではないため利用規約は置かないが、導入時の説明とUIで告知する（E42-02） | 未実施 |

## 6. グレー・未確認の項目（E01-04への引継ぎ）

> 2026-12-09改訂（ADR-050）: 以下はホスト提供を前提とした照会事項で、ホスト提供を行わないため現在は対象外。ローカル実行版の論点は5b節を参照。

| ID | 照会したいこと |
|---|---|
| H-1、H-1a | KataStudioの形態で Commercial Terms に同意する手続きと、同意する主体（個人事業主でよいか、法人が必要か） |
| H-4 | 「end user が自分のサブスクリプションでホストされた未改変のClaude Codeにサインインすること」が許される条件と、同じ節の「Developers … should use API key authentication」「route requests through … plan credentials on behalf of their users」との関係 |
| P-1 | ホスト側の端末中継・通信中継が「proxy」に当たるか |
| G-2 | 日本（および提供予定の地域）が対応地域に含まれるか |
| H-2 | egressを許可先に絞ることで、一部の認証方式（Bedrock・Vertex・Foundry等）が使えなくなる場合、「restrict any authentication method」に当たるか |
| C-1 | 利用者が公式のログインフローで入力するコード・URLが、ホスト側の端末中継（内容は解析・記録しない）を通ることが「intermediate」に当たるか |
| C-2 | 利用者のログイン後、資格情報がホスト側のコンテナのディスク（ホスト側は読まない）に保存されることが「store」に当たるか |
| C-4 | 通信の許可先制御のためにプラットフォームがTLSを終端する構成で、認証通信を通すことが許されるか |
| U-2 | 運営者が自分のサブスクリプションで、製品の受入試験としてClaude Codeを数回ずつ実行することが許されるか |
| T-1 | 操作案内（「Claude Codeのログインが必要です」等）での名称の使用 |

これらが解消するまで、外部提供は行わない（`docs/legal/no-go-conditions.md`）。

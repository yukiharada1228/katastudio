# Anthropicへの照会（E01-04）

- Issue: E01-04（#53）
- 照会先: Anthropic sales（Claude Codeの legal and compliance ページが案内する窓口）
  https://www.anthropic.com/contact-sales
- 状態: **送付しない**（2026-12-09、所有者の決定。窓口が個人からの規約照会に合わないため。公式文書に依拠して進める〔ADR-001〕）
- 下の照会文は、将来Anthropicに確認する機会があれば使えるよう残す
- 根拠: 台帳 `docs/legal/claude-terms-ledger.md` の「グレー・未確認」の項目、No-Go条件 `docs/legal/no-go-conditions.md`

## 送付の手順（所有者）

1. 上記の窓口から、下の英文を送る（フォームの氏名・連絡先・会社名の欄は所有者の判断で記入する）。
2. 送付した日付をこの文書の「記録」に追記する。回答を待つ期限は送付時に決めて記録する（推奨: 送付から30日）。
3. 回答を受け取ったら、回答の要点（担当者の個人名は記載しない）を「記録」に追記し、ADR-001の決定（#53）に進む。期限までに回答が無い場合は、外部提供のNo-Goを維持したまま、運営者による内部検証だけを続ける。

## 照会文（英文）

> Subject: Hosting the unmodified Claude Code CLI in a multi-tenant development platform — permitted authentication and credential handling
>
> Hello,
>
> We are building KataStudio, a web-based development platform for beginners. For each end user we start an isolated cloud sandbox (a container on Cloudflare) with the unmodified, officially published Claude Code CLI preinstalled, and expose its terminal to the user's browser over a PTY/WebSocket relay. Each end user signs in inside that terminal through Anthropic's own sign-in flow with their own Claude subscription, their own Anthropic API key, or their own Bedrock / Google Cloud Agent Platform / Microsoft Foundry credentials. We do not pay for, resell, or proxy model usage, we do not use the Agent SDK, and we never call the API with users' credentials.
>
> We would like to confirm the following before offering this to anyone outside our team:
>
> 1. Does this configuration fall under "Can customers offer Claude Code in their products?" on the Claude Code legal and compliance page, so that end users may sign in with their own Claude subscription? How does this relate to the statement in the same section that developers "should use API key authentication" and may not "route requests through Free, Pro, Max, or Ultra plan credentials on behalf of their users"?
> 2. How do we "agree to the Commercial Terms of Service" for this purpose if we do not otherwise purchase API access? Is an individual (sole proprietor) eligible, or is a legal entity required?
> 3. During sign-in, the login URL and the pasted login code pass through our terminal relay (we do not parse, log, or store terminal content), and Claude Code writes the resulting credential to its own configuration directory on the sandbox disk that we operate. We do not read, log, back up, or keep it beyond the sandbox lifetime; users sign in again after a restart. Is this consistent with "developers may not collect, store, or intermediate Claude.ai credentials or session tokens"?
> 4. Our sandboxes restrict outbound network access to an allowlist. To enforce the allowlist for HTTPS, the hosting platform terminates TLS at its own proxy (we do not log headers or bodies). Is it acceptable for Claude Code's authentication and API traffic to pass through such a proxy? Does this count as "proxy" under the Usage Policy?
> 5. If our allowlist covers the hosts needed for claude.ai sign-in, Console, and Anthropic API keys, but not every Bedrock / Agent Platform / Foundry regional endpoint, does that "restrict an authentication method built into" Claude Code?
> 6. May we ship a system managed-settings file in the sandbox image (enabling the sandboxed Bash tool, credential read-deny rules, managed-only hooks, and disabling auto-update) and pin a specific Claude Code version? Does either conflict with "installed and run as published by Anthropic"?
> 7. In our UI, may an onboarding message say, for example, "Sign in to Claude Code to start"? We will not use "Claude" or "Claude Code" in our product, feature, or tab names, and the terminal pane will be labeled as an AI assistant.
> 8. For our own acceptance tests of the platform (a small number of interactive sessions by our team), may we use a personal subscription, or should we use an API key under the Commercial Terms?
> 9. Our potential users include university students. We plan to offer the feature only to users aged 18 or older. Is there anything else we should observe?
>
> Thank you.

## 照会文の要旨（日本語）

1. この構成は「顧客がClaude Codeを自社製品で提供できるか」の条件に当たり、利用者が自分のサブスクリプションでサインインしてよいか。同じ節の「開発者はAPIキー認証を使う」「利用者に代わってプランの資格情報経由で要求を流してはならない」との関係は。
2. Commercial Termsへの同意の手続きと、個人（個人事業主）で同意できるか。
3. ログインURLとコードが端末中継を通ること、資格情報がホストの運用するディスクに保存されることは、資格情報の仲介・保存の禁止に当たるか。
4. 通信の許可先制御のためにTLSを終端するプロキシを通ることは許されるか。Usage Policyの「proxy」に当たるか。
5. 許可先が一部の認証方式の通信先を含まない場合、「認証方式を制限する」に当たるか。
6. managed settingsの配置と版の固定は「公開されたとおりに導入・実行する」に反するか。
7. 操作案内での「Claude Code」の名称の使用。
8. 運営者の受入試験に個人のサブスクリプションを使ってよいか。
9. 18歳以上に限定する方針で、ほかに守るべきことはあるか。

台帳の対応: 1→H-1、H-4／2→H-1a／3→C-1、C-2／4→C-4、P-1／5→H-2／6→H-2／7→T-1／8→U-2／9→A-2a

## 記録

| 日付 | 内容 |
|---|---|
| 2026-12-09 | 下書きを作成（Claude） |
| 2026-12-09 | 窓口（https://www.anthropic.com/contact-sales）が claude.com の営業ページ（Enterpriseの購入・大規模導入の相談）に転送されることを確認。所有者が照会を送らず、公式文書に依拠して進めると決定（ADR-001）。残余リスクは所有者が受容 |

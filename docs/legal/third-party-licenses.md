# 第三者資産のライセンス台帳

- Issue: E01-02（#46）
- 作成日: 2026-12-09（以下の事実は全てこの日に確認した）
- 位置づけ: KataStudioが抽出・同梱・再配布する第三者資産について、固定commit／版、ライセンス、再配布条件、必要な表示、除外物を記録する。**法的結論ではない。** 人間の判断が必要な点は第4節に列挙した。
- KataStudio自身のライセンス構成は `LICENSING.md` と ADR-049（Studio本体＝PolyForm Noncommercial 1.0.0、生成アプリに入るもの・依存するもの＝MIT）。本台帳の「対象区分」はその境界に従う。
- 確認方法: 固定commitのshallow cloneでLICENSE等の原文を読み、SHA-256を記録した（第5節）。npm・PyPIの値はレジストリのメタデータで、パッケージ内のLICENSE原文までは照合していない（それは依存inventoryのIssue E38-01で行う）。

## 1. 台帳

判定の規則: ライセンス原文を確認していない資産は、再配布可否を「保留」とし、確認するまで再配布しない。ライセンスが存在しない・判別できない資産は「再配布不可（権利者の明示的な許諾が必要）」とする。

凡例 — 対象区分: **抽出**＝コードを複製してKataStudioに含める／**同梱**＝バイナリやパッケージをそのまま配布物に入れる／**依存**＝package.json等で参照し利用者の環境で取得される。状態: **確認済み**＝原文を確認した／**要判断**＝人間の判断が必要／**未確認**＝原文を確認していない。

| 資産 | 固定commit・版 | ライセンス（SPDX） | 著作権者 | 対象区分・配置先 | 再配布可否 | 必要な表示 | 除外物 | 状態 |
|---|---|---|---|---|---|---|---|---|
| VideoQ | `videoq-jp/videoq@65e242ef48c6c46226ec3aea920aedfa115fe52d` | PolyForm-Noncommercial-1.0.0 | Yuki Harada（Required Notice行） | 抽出 → MIT対象（starter等） | 作者（KataStudio所有者本人）が2026-12-09にMITでの提供を許諾した範囲に限り可。作者以外の寄与を含む部分は不可（第2.1節） | MIT対象として配布するため、抽出物にはKataStudioのMIT表示を付す。VideoQのPolyForm表示は抽出物に持ち込まない | 動画・RAG・Python worker・推論（whisper等）・LTI連携・デジタル庁デザインシステム由来物・別ライセンス表示のあるファイル・生成物（第2.1節） | 要判断（作者以外の寄与の確認はE09-01） |
| engineering-video-skills | `yukiharada1228/engineering-video-skills@454e0d9ff50cc13487eed95929847ced25713acc` | MIT（追記あり。GitHubの判定はNOASSERTION） | yukiharada1228（KataStudio所有者と同一アカウント） | 同梱 → 生成アプリの `.claude/skills/`（全118件、無改変） | 原著部分はMITで可。references（講演要約・登壇者名）の第三者資料に当たる部分はMITの対象外で、再配布は要判断（E01-08） | LICENSE全文の同梱が必須。`skills/` だけを複製すると表示が欠落する | 元動画・字幕・抽出画像・`local/raw`（Git管理外で、cloneには存在しない） | 要判断（講演要約の再配布とDRAFT全件配置はE01-08） |
| code-server | `coder/code-server@96d893652d6071538c0c65be0d90d684b4e250fc`、npm `code-server@4.149.0` | MIT | Coder Technologies Inc. | 同梱 → Sandboxイメージ（Studio本体側、PolyForm対象） | 可（MIT） | リリース同梱の `LICENSE` と `ThirdPartyNotices.txt`（VS Codeの告知を含む）をイメージ内に保持する。リポジトリ直下の `ThirdPartyNotices.txt` は VS Code 1.47.0 を指す古い内容で、根拠に使えない | Microsoft Marketplace（Visual Studio製品以外からの利用は規約上不可）。拡張は既定で同梱しない | 確認済み（リリースtarball内の告知文の実物は未取得: E06-01で確認） |
| VS Code（code-server同梱） | code-serverのsubmodule `lib/vscode`（固定先はcode-server側で管理） | MIT | Microsoft Corporation | 同梱（code-serverの一部） | 可（MIT） | 上記 `ThirdPartyNotices.txt` | Microsoftの製品版バイナリ・マーケットプレースは使わない | 確認済み（告知文の冒頭のみ） |
| Claude Code（公式CLI） | npm `@anthropic-ai/claude-code@2.1.337`（latest、2026-12-09） | オープンソースではない（npm上は `SEE LICENSE IN README.md`。利用はAnthropicの規約に従う） | Anthropic | 同梱 → Sandboxイメージに未改変でpreinstall（Studio本体側） | 再配布不可（Anthropicの明示的な条件・許諾の範囲でのみ可）。一般的な再配布許諾は無い。Anthropicの公式文書は、hosted sandboxes等でのpreinstallはCommercial Termsへの同意と条件（未改変、認証方式を制限しない、仲介しない等）を要すると記載 | 名称・ロゴの使用制限（商標）に従う | 改変版、独自の認証仲介 | 要判断（E01-01、E01-04） |
| Astryx | `meta/astryx@63b4f0fd359c8f6897a19a6d989a3b2dc4741c8f`、npm `@astryxdesign/core`・`theme-neutral`・`cli` `@0.7.20` | MIT | Meta Platforms, Inc. | 依存 → 生成アプリ（MIT対象）とStudio UI | 可（MIT）。ただしnpm tarball（core・theme-neutral 0.7.20）にはLICENSEファイルが含まれない（package.jsonのlicenseはMIT）。また core には配色の由来を記した `src/theme/syntax/THIRD_PARTY_LICENSES.md`（One Dark Pro、Dracula、Monokai、Nord、Tokyo Night、Catppuccin、GitHub Light、GitHub Dark、Solarized Light、One Light の10件。いずれもMIT）がある | KataStudioは同梱・再配布しない（ADR-032 DEC(11)、2026-12-10）。starter-ui・studio-ui にソースを複製しない。生成アプリに `astryx template` の出力を取り込んだ場合は、生成アプリのルートの `THIRD_PARTY_NOTICES.md` にMIT全文（Copyright (c) 2026 Meta Platforms, Inc.）を含める（第2.5節）。「Astryx」「Meta」は名前・ロゴに使わない（第2.5節） | — | 確認済み（名称・表示・同梱は2026-12-10に委任に基づき決定） |
| Figtree フォント（Astryx theme-neutral同梱） | `@astryxdesign/theme-neutral@0.7.20` の `fonts/` | OFL-1.1 | The Figtree Project Authors | 依存（theme-neutralに含まれる） | 可（OFL-1.1。ソフトウェアに同梱して配布可、フォント単体の販売は不可。改変した場合は改変版をOFLで提供する）。著作権表示行にReserved Font Nameの指定は無い | KataStudioは同梱しない（ADR-032 DEC(11)）。利用者のPCの `node_modules` の theme-neutral から読む。同梱する場合は `fonts/figtree.LICENSE.txt`（OFL-1.1全文と著作権表示）を保持する | — | 確認済み（2026-12-10に原文を再確認） |
| StyleX | npm `@stylexjs/stylex@0.19.2`（gitHead `facebook/stylex@d7e6174c5384c64b87bc5fde1f57eedd7c11c5aa`） | MIT | Meta Platforms, Inc. and affiliates（gitHeadの `LICENSE`） | 依存（Astryxの実行時依存。ADR-032で固定） | 可（MIT）。ただしnpm tarballにLICENSEファイルが含まれない（package.jsonのlicenseはMIT。E39-01、2026-12-10、gitHeadの `LICENSE` を確認） | KataStudioは同梱・再配布しない（ADR-032 DEC(11)、2026-12-10）。同梱が必要になれば新しいADRで決め、gitHead の `LICENSE` を含める | — | 確認済み（同梱しないと2026-12-10に委任に基づき決定） |
| xterm.js | `xtermjs/xterm.js@196f7bca6f8c60137c8ee7dbfdbb7859c5b2fe7b`、npm `@xterm/xterm@6.0.0` | MIT | The xterm.js authors、SourceLair Private Company、Christopher Jeffrey。addonによっては追加の著作権者（addon-ligatures: Jeffrey Principe、addon-program-status: Miguel de Icaza） | 依存 → Studio UI（PolyForm対象） | 可（MIT） | バンドルに含める場合は本体と使用するaddonそれぞれのLICENSEを残す | — | 確認済み |
| Cloudflare Sandbox SDK | `cloudflare/sandbox-sdk@61cac81b53334b314e4a4daf04486b9cee9b65c2`、npm `@cloudflare/sandbox@1.0.3` | Apache-2.0 | （LICENSE本文に著作権行なし。NOTICEファイルなし） | 依存 → 管理プレーン（PolyForm対象） | 可（Apache-2.0） | ライセンス全文。NOTICEファイルはリポジトリにもnpm tarball（1.0.3、LICENSEのみ）にも無い | — | 確認済み |
| React Flow | npm `@xyflow/react@13.0.3` | MIT | （npmメタデータのみ） | 依存 → Studio UI（graph-ui、PolyForm対象） | 保留（原文未確認） | バンドルに含める場合はMIT表示 | — | 未確認（原文はE38-01） |
| ELK.js | npm `elkjs@0.12.2` | EPL-2.0 OR GPL-3.0-or-later | （npmメタデータのみ） | **採用しない**（2026-12-09決定。代替は下記dagre） | — | — | — | 不採用 |
| dagre | npm `@dagrejs/dagre@3.1.4` | MIT | （npmメタデータのみ） | 依存 → Studio UI（graph-ui、PolyForm対象） | 保留（原文未確認） | バンドルに含める場合はMIT表示 | — | 未確認（原文はE38-01） |
| Drizzle ORM / Drizzle Kit | npm `drizzle-orm@0.45.4`（Apache-2.0）、`drizzle-kit@0.31.11`（MIT） | Apache-2.0 / MIT | （npmメタデータのみ） | 依存 → 生成アプリ（MIT対象）と管理プレーン | 保留（原文未確認）。一般に、MIT対象のコードがApache-2.0のパッケージに依存しても、KataStudio側のコードのライセンス（MIT）は変わらない | パッケージ側。`drizzle-orm@0.45.4` のnpm tarballにはLICENSE・NOTICEファイルが見当たらない（`npm pack --dry-run` の一覧で確認）。リポジトリ側のNOTICEの有無は未確認 | — | 未確認（原文はE38-01。版はADR-016で決定） |
| その他の生成アプリ依存（主要） | npm: `better-auth@1.7.30`、`@better-auth/drizzle-adapter@1.7.30`、`hono@5.0.0`、`@trpc/server`・`client`・`tanstack-react-query@11.36.8`、`zod@4.6.7`、`react`・`react-dom@19.3.1`、`react-router@8.5.3`、`@tanstack/react-query@5.108.7`、`vite@8.4.2`、`tailwindcss@4.3.5`、`i18next@27.2.11`、`react-i18next@18.0.3` | MIT | — | 依存 → 生成アプリ（MIT対象） | 保留（原文未確認） | パッケージ側 | — | 未確認（npmメタデータの値のみ。版は latest で、VideoQ固定版との差はE38-01で照合） |
| その他（ISC・二重ライセンス等） | npm `lucide-react@1.89.0`（ISC）、`wrangler@4.172.0`（MIT OR Apache-2.0） | ISC / MIT OR Apache-2.0 | — | 依存 → 生成アプリ（MIT対象） | 保留（原文未確認） | パッケージ側 | — | 未確認（同上） |
| Python計算サービス（任意） | PyPI `fastapi@0.165.2`（MIT）、`pydantic@2.14.4`（MIT）、`uvicorn@0.56.0`（BSD-3-Clause）、`uv@0.13.13`（MIT OR Apache-2.0） | MIT / BSD-3-Clause / MIT OR Apache-2.0 | — | 依存 → 生成アプリのPythonテンプレート（MIT対象） | 保留（原文未確認） | パッケージ側 | — | 未確認（PyPIメタデータの値のみ） |
| Sandboxイメージに入るツール | ベースOSイメージ、Node.js、npm、Git、Python、uv、ビルドツール、Claude Code同梱のバイナリ（ripgrep等）、code-server同梱のNode.js。版は未決定（E06-01で固定） | 各ツールのライセンス（GPL系を含み得る。例: Git、ベースOSの多くのパッケージ） | — | 同梱 → Sandboxイメージ（Studio本体側） | 保留（版・ライセンス原文が未確定） | GPL系のツールを含む場合は、ライセンス全文とソースの入手方法の提示が必要になり得る。イメージのSBOM（E06-01）から告知文を生成する | — | 未確認（E06-01で、SBOMに基づき本台帳へ追記する） |

## 2. 資産別の詳細

### 2.1 VideoQ

- ルートの `LICENSE`、`apps/inference/whisper/LICENSE`、`apps/worker/LICENSE` は同一内容（PolyForm Noncommercial 1.0.0、`Required Notice: Copyright (c) 2026 Yuki Harada`。SHA-256は第5節）。
- ライセンスが異なるファイル（1つのリポジトリに複数ライセンスが混在する箇所）:
  - `apps/worker/security/cpython-hashlib/LICENSE`: Python Software Foundation License系（CPythonのライセンス履歴を含む277行）。`apps/worker` ごと除外対象であり、抽出しない。
  - `apps/web/NOTICE` と `apps/web/THIRD_PARTY_LICENSES.md`: デジタル庁デザインシステムを参照した非公式レジストリ（shadcn-digital-agency-jp）由来の部品に関する告知。参照元 `digital-go-jp/design-system-example-components-react` はMIT（Copyright (c) 2025 デジタル庁）。設計上の決定（デジタル庁デザインシステムを継承しない）により、これらの部品と告知はすべて抽出しない。
- **VideoQ内で、PolyForm以外のライセンス表示や第三者の著作権表示があるファイル**（`git grep` でライセンス表示を検索して確認。第5節）:
  - `apps/api/src/features/lti/course-history-client.ts`: 埋め込みスクリプトに `@copyright 2026 VideoQ contributors` と `@license ... GNU GPL v3 or later` の表示がある（LMS連携用のスクリプト）。所有者によれば一時的なファイルで、コントリビュータの許可も得ている（2026-12-09、所有者の申告。書面の記録は本台帳では確認していない）。LTI連携は業務固有機能として除外対象であるため、いずれにしても**抽出しない**。
  - `apps/web/public/licenses/mediabunny.txt`: 動画処理ライブラリ mediabunny（MPL-2.0、Copyright (c) Vanilagy）の告知。mediabunnyは除外対象であり、抽出しない。
  - `apps/api/worker-configuration.d.ts`: `wrangler types` が生成した型定義で、Cloudflare／Microsoft のApache-2.0のヘッダーを含む。作者の著作物ではないため、**抽出せず、生成アプリ側で `wrangler types` により再生成する**。
  - `apps/worker/security/ffmpeg-lambda/package.py`、`apps/inference/vllm/security/kernel-20261203-review.json`: ライセンス表示を含むが、いずれも除外対象（Python worker、推論）であり抽出しない。
  - サブモジュール `whisper.cpp`（`ggml-org/whisper.cpp`）: 除外対象。
- 除外対象（設計書§26、調査 `docs/planning/research/01-videoq.md`）: 動画・RAG固有コードと依存（mediabunny、LangChain系、OpenAI、MCP、pg等）、`apps/worker`（Python worker）、`apps/inference/`（whisper、whispercpp、llamacpp、vllm）、サブモジュール `whisper.cpp`、`apps/api/src/features/lti`（LTI連携）、デジタル庁デザインシステム由来物（`apps/web/src/components/ui`、`lib/digital-agency`、`styles/digital-*`、`components.json`、`scripts/sync-digital-agency-ui.mjs`、`NOTICE`、`THIRD_PARTY_LICENSES.md`）。正確なファイル一覧はE09-01のinventoryで確定する。
- 抽出の条件: VideoQの作者（KataStudio所有者本人）が、抽出してMIT対象へ含める部分をMITで提供することを2026-12-09に許諾した（ADR-049）。**作者の許諾が及ぶのは作者が著作権を持つ部分だけ**である。GitHubのcontributors一覧（2026-12-09取得）には、作者のアカウントのほかに、bot、AIエージェント用とみられるアカウント（アカウント名からの推測）、別の人のアカウントによる1コミット、匿名の1コミットがある。抽出対象ファイルにこれらの寄与が含まれるかはE09-01で確認し、含まれる部分は除外または新規実装とする。botやAIエージェント用アカウントによるコミットの著作権の扱いは、第4節の判断事項とする。

### 2.2 engineering-video-skills

- `LICENSE` はMIT（`Copyright (c) 2026 yukiharada1228`）の末尾に次の追記がある: "This license applies only to original material in this repository. Referenced videos, captions, slides, books, trademarks and other third-party material remain subject to their respective owners' rights and licenses."
- Skill 118件・`skills/` 配下319ファイル（SKILL.md 118、references 191、`agents/openai.yaml` 10）。実行スクリプト・symlink・バイナリ・画像・字幕ファイルは無い（調査 `07-skills.md`）。
- 全118件が上流の自己申告でDRAFT。
- references（191件）は講演動画ごとの要約・時刻リンク・登壇者名を含む。字幕全文の転載は調査範囲では見当たらなかったが、191件の全文は通読しておらず、翻案に当たるかの評価もしていない。追記のとおり第三者資料はMITの対象外であるため、再配布の可否は第4節の判断事項とする（E01-08）。
- 配布時の必要表示: `LICENSE` 全文（追記を含む）を `.claude/skills/` と同じ配布物に同梱する。

### 2.3 code-server と拡張機能

- code-server本体はMIT。リリース生成時に `LICENSE` と `lib/vscode/ThirdPartyNotices.txt` がコピーされる（調査 `04-code-server-origin.md`、`ci/build/build-release.sh`）。リポジトリ直下の `ThirdPartyNotices.txt` は21行で VS Code 1.47.0 を指す古い内容。
- 拡張機能: Microsoft Marketplaceは規約上Visual Studio製品以外から利用できない。code-serverは既定でOpen VSXを使うが、Open VSXの利用規約は未読。初期はマーケットプレース無効・拡張を同梱しない方針（ADR-011）。

### 2.4 Claude Code

- オープンソースではない。npmのlicense欄は `SEE LICENSE IN README.md`。Anthropicの公式文書（legal-and-compliance）は、hosted sandboxes等でのpreinstall・実行にCommercial Termsへの同意と条件を求めている（調査 `02-claude-code.md`）。
- Sandboxイメージへの同梱は、この条件の下でのみ行える。可否と条件の確定はE01-01（台帳）とE01-04（Anthropicへの照会）で扱う。本台帳では、一般的な再配布許諾は無いため「再配布不可（Anthropicの明示的な条件・許諾の範囲でのみ可）」と判定する。

### 2.5 Astryx・StyleX・Figtree（名称・表示・同梱）

2026-12-10、所有者の個別委任に基づく決定（ADR-032 の DEC (9)〜(11)、詳細と一次資料は `docs/design-system/astryx-contract.md` 第10節）。**法的助言ではない。**

- **名称**: 「Meta」の名称・ロゴ、「Astryx」の名称・ロゴを、KataStudioの製品名・パッケージ名・CLI名・Skill名・ドメイン・UIの外枠・宣伝に使わない。「Astryx」は事実の記述・ライセンス表示・文書でだけ、名前の文字だけで使う（Meta Open Source の Trademark Policy の指名的使用。https://opensource.fb.com/legal/trademark/ 、2026-12-10取得）。
- **提携の否定**: KataStudioはMeta Platforms, Inc.と提携しておらず、推奨・後援も受けていない。AstryxとStyleXはMeta Platforms, Inc.がMIT Licenseで公開するオープンソースソフトウェアで、KataStudioはnpm registryから取得して使うだけである。
- **表示**: starter-ui・studio-ui・starter にAstryx由来のソースを入れない。生成アプリに `astryx template` の出力を取り込んだ場合は、ファイル先頭の著作権表示行を残し、生成アプリのルートに `THIRD_PARTY_NOTICES.md`（MIT全文と、Astryx由来のファイルの一覧）を置く。作るのは starter の `npm run notices`（E39-04）。Astryx由来のファイルは著作権表示行だけでなく、`npm run astryx` のラッパーが書込み時に残す由来の記録（`third-party-provenance.json`）でも特定する（行を消したコピーやコメントを持てないJSONを取りこぼさないため。ラッパーを通らず行も持たない取込みは検出できない）。
- **同梱**: KataStudioの配布物にAstryx・StyleX・Figtreeのファイルと、それらを含むビルド済みバンドルを入れない。MITとOFL-1.1は表示を付ければ同梱を許すが、tarballにLICENSEが無いことと、ローカル専用（ADR-050）で同梱の必要が無いことから、同梱しない。同梱が必要になれば新しいADRで決める。

## 3. MIT対象（LICENSING.md）へ含める・依存させる第三者資産の両立性

| 資産 | MIT対象との関係 | 判定 |
|---|---|---|
| VideoQ由来コード | 複製してMIT対象に含める | 作者の許諾がある範囲で可。作者以外の寄与を含む部分は不可（E09-01で確認） |
| engineering-video-skills | 生成アプリへ同梱（MIT対象のStudio固有Skillとは別に、上流の全件を無改変で同梱） | 上流自体がMITのため、MIT対象と同じ配布物に入れることに矛盾は無い。第三者資料の部分は第4節 |
| Astryx・StyleX・Figtree | 生成アプリの依存（Figtreeはtheme-neutralに同梱） | Astryx（MIT）・StyleX（MIT、E39-01でgitHeadのLICENSEを確認）・Figtree（OFL-1.1）は原文を確認済みで、生成アプリの商用利用を妨げない。版はADR-032で固定。KataStudioはこれらを同梱・再配布せず、生成アプリが利用者のPCでnpm registryから取得する。「Astryx」「Meta」の表記と、Astryx由来のソースを取り込んだ場合の表示は第2.5節（2026-12-10、委任に基づく決定。ADR-032 DEC(9)〜(11)） |
| Drizzle ORM（Apache-2.0）ほか生成アプリの依存 | 依存（package.jsonで参照） | 保留（所有者の判断待ち）。E38-01（2026-12-10）で版を固定し配布物の本文を照合した（`packages/starter/dependency-allowlist.json` の `license_text`、ADR-031）: 直接依存88件は MIT 73・Apache-2.0 4・Apache-2.0 AND MIT 4・MPL-2.0 4（lightningcss-linux-*）・MIT OR Apache-2.0 2・ISC 1。本文の一致66件、Apache-2.0の本文だけ4件（@swc/core-linux-*）、本文が無い18件（drizzle-orm・drizzle-kit 1.0.0-rc.6、wrangler、miniflare、storybook等）。依存閉包1,133件にはコピーレフト等（LGPL-3.0-or-later 14件、MPL-2.0 13件、CC-BY-4.0 1件）がある。許容的ライセンスの直接依存はADR-031で許可したが、MPL-2.0の直接依存と閉包のコピーレフト等の受入、同梱・再配布は第4節8の判断待ち |
| Claude Code | 生成アプリには含めない（Sandboxイメージ側） | 対象外 |
| ELK.js（EPL-2.0 OR GPL-3.0-or-later） | 採用しない（dagre（MIT）に変更） | 対象外 |

注意: 生成アプリのテンプレートが依存として参照するだけのパッケージは、KataStudioがそのソースを再配布するものではない。ただし、`kata` CLIやテンプレートを配布物（tarball等。ADR-053）として同梱する場合は、同梱した依存のライセンス表示を配布物に含める必要がある（E32-13）。

## 4. 人間の判断が必要な事項（E01-03・E01-08・E12-02 等へ引き渡す）

1. **VideoQの作者以外の寄与と第三者由来コード**（E01-03、E09-01）: 抽出対象に別の人のアカウント・匿名のコミットが含まれる場合の扱い。botやAIエージェント用アカウントによるコミットを作者の著作物として扱うかの判断。（`course-history-client.ts` は所有者の申告により解決済み: 一時的なファイルで、コントリビュータの許可を取得済み。除外対象のため抽出しない）
2. **Sandboxイメージに入るツールの告知**（E06-01）: GPL系のツールを含む場合の告知文とソース入手方法の提示方法。
3. **engineering-video-skillsの講演要約・登壇者名の再配布**（E01-08）: LICENSEの追記により第三者資料はMITの対象外。references 191件を生成アプリへ同梱してよいか。
4. **DRAFT全118件の既定配置**（E01-08、E12-02）。
5. ~~ELK.js~~ **解決済み**（2026-12-09）: 所有者が選定を委任し、ライセンスの負担が小さいMITの `@dagrejs/dagre` を採用、ELK.jsは採用しない（E20-01）。
6. **Claude Codeのイメージ同梱**（E01-01、E01-04）: Commercial Termsへの同意主体と条件の確定。
7. **Open VSXの利用規約**: 拡張機能を後で有効にする場合に確認する（ADR-011）。
8. **生成アプリのnpm依存のライセンス受入**（E38-01、ADR-031）: MPL-2.0の直接依存（lightningcss-linux-* 4件）と、依存閉包のLGPL-3.0-or-later（@img/sharp-libvips-* 等）・MPL-2.0・CC-BY-4.0を受け入れるか、npm依存を同梱・再配布する場合の扱い、配布物に本文が無い・一部しか無い22件の扱い。規約・ライセンスの解釈が変わる判断のため所有者に残す（docs/planning/delegation.md）。

## 5. 確認に使った原文とSHA-256（再現手順）

各リポジトリを固定commitでshallow cloneし、次のコマンドで確認した。

```bash
git -C <repo> rev-parse HEAD
git -C <repo> ls-files | grep -iE '(^|/)(LICENSE|LICENCE|COPYING|NOTICE|THIRD|ThirdParty)[^/]*$|/licenses/'
git -C <repo> grep -lI -iE 'GNU (General|Lesser|Affero)|Mozilla Public License|SPDX-License-Identifier|Licensed under the Apache|@copyright|@license'   # ライセンス表示の混在の検出
npm pack <package>@<version> --dry-run --json   # tarballにLICENSE/NOTICEが含まれるか
shasum -a 256 <repo>/<license-file>
npm view <package>@<version> version license --json
curl -s https://pypi.org/pypi/<package>/json   # info.version, info.license_expression
```

| リポジトリ@commit | ファイル | SHA-256（先頭16桁） | 内容 |
|---|---|---|---|
| videoq@65e242ef | `LICENSE` | `ca9817dfef627d40` | PolyForm Noncommercial 1.0.0、73行 |
| videoq@65e242ef | `apps/inference/whisper/LICENSE` | `ca9817dfef627d40` | 同上 |
| videoq@65e242ef | `apps/worker/LICENSE` | `ca9817dfef627d40` | 同上 |
| videoq@65e242ef | `apps/worker/security/cpython-hashlib/LICENSE` | `b0e25a78cffb43f4` | PSF系、277行（除外） |
| engineering-video-skills@454e0d9f | `LICENSE` | `f259b5b188a314dc` | MIT＋追記、25行 |
| code-server@96d89365 | `LICENSE` | `872184c17fe5a337` | MIT、20行 |
| astryx@63b4f0fd | `LICENSE` | `a6855be541fc8f44` | MIT、21行 |
| sandbox-sdk@61cac81b | `LICENSE`、`packages/sandbox/LICENSE` | `62c7a1e35f564068` | Apache-2.0、176行 |
| xterm.js@196f7bca | `LICENSE` | `b569f629d00f2626` | MIT、21行 |
| videoq@65e242ef | `apps/web/NOTICE` | `d56320a3cad40e06` | デジタル庁デザインシステム参照の告知（除外） |
| videoq@65e242ef | `apps/web/THIRD_PARTY_LICENSES.md` | `27a3b0768a48c572` | 同上のMIT全文（除外） |
| videoq@65e242ef | `apps/web/public/licenses/mediabunny.txt` | `82348f0e1b52b9d4` | mediabunny（MPL-2.0）の告知（除外） |
| xterm.js@196f7bca | `addons/addon-ligatures/LICENSE` | `81427c5c7bf3b5ed` | MIT（Jeffrey Principeの著作権表示を含む） |
| xterm.js@196f7bca | `addons/addon-program-status/LICENSE` | `a1ac7b45e1444005` | MIT（Miguel de Icazaの著作権表示を含む） |
| code-server@96d89365 | `ThirdPartyNotices.txt` | `2610af440bb43185` | VS Code 1.47.0を指す古い告知、21行（根拠に使わない） |

- npmパッケージ内のファイル: `@astryxdesign/core@0.7.20` の `src/theme/syntax/THIRD_PARTY_LICENSES.md` のSHA-256先頭16桁は `ddaf51728eabb748`。
- npm・PyPIの値は2026-12-09のレジストリのメタデータで、latest版の値である。KataStudioが実際に固定する版とパッケージ内のLICENSE原文の照合は、依存inventory（E38-01）で行う。
- 本台帳は法的結論ではない。各資産の利用条件が変わった場合は、台帳を更新し、取得日を改める。

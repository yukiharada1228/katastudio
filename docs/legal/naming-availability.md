# 名称・配布識別子の利用可能性（机上調査）

- Issue: E01-05（#47）／関連ADR: ADR-051（proposed）
- 取得日: 全項目とも **2026-12-09**（JST）。各コマンド・URLは同日に実行・取得した。
- 対象: 設計書 `docs/architecture/katastudio-design-v0.10.md` §30 の名称（CLI `kata`、npm scope `@katastudio`、GitHub owner `katastudio`、プロダクト名 KataStudio）
- 方法: 公開されている読み取り専用の照会のみ（npm registry、GitHub REST API（`gh api` のGETのみ）、Homebrew公式API、USPTO・J-PlatPat・TMviewの公開検索画面）。**登録・予約・公開・作成・出願は一切行っていない。** npmへのログインもしていない。
- 位置づけ: 事実の記録であり、**法的結論（商標の侵害・非侵害、登録可能性）ではない**。名称を変えるかどうかは所有者の判断（`docs/planning/delegation.md`「所有者に残す判断」）。この文書によって名称は変更していない。

凡例: 【確認済】= 一次資料（registry・API・公式検索画面の応答）で今回確認／【推測】= 確認済みの事実からの推論／【未確認】= 今回確認できなかった、または到達できなかった。

## 0. 結果の要約

| 項目 | 確認方法 | 結果 | 状態 |
|---|---|---|---|
| bin名 `kata` | npm registry の検索と各パッケージの `bin`、Homebrew formula API と formula ソース | **衝突あり**。npm上で `bin.kata` を登録する現行版パッケージを14件確認（検索で得た403件中）。Homebrew-core に formula `kata`（`kata` バイナリを導入、`kata init` サブコマンドを持つ） | 【確認済】 |
| npm scope `@katastudio` | `npm view`、registry 検索 `scope:katastudio`、`GET /-/org/katastudio/package` | 公開パッケージ0件。scope照会は `{"error":"Scope not found"}`（404）。**未登録である可能性が高いが、取得できることの保証ではない** | 【確認済】（応答）／【推測】（取得可否） |
| GitHub owner `katastudio` | `gh api users/katastudio`、`gh api orgs/katastudio/repos` | **第三者のOrganizationが保有**（2022-11-11作成、公開repo 3件、最新push 2026-10-09）。`kata-studio` も別のOrganizationが保有 | 【確認済】 |
| 商標（KataStudio／KATA） | USPTO Trademark search、J-PlatPat 商標検索、TMview（EUIPO等の横断） | `KATASTUDIO` と一致する出願・登録は3つの検索とも0件。`KATA` 単体はソフトウェア関連区分（9類・42類）を含む存続中の登録・出願が複数ある。EUIPO eSearch は到達できず（TMview で代替） | 【確認済】（検索結果）／【未確認】（専門家による類否判断、EUIPO eSearch） |

## 1. bin名 `kata`

### 1.1 npm

確認コマンド（再実行できる形で記録）:

```bash
# 個別パッケージの bin（読み取りのみ）
npm view kata name version bin license time.modified
npm view kata-cli name version bin license time.modified
npm view @kata-sh/cli name version bin license time.modified
npm view @katahq/cli name version bin license time.modified

# 検索で得た全パッケージの latest の bin を走査（node 22+、読み取りのみ）
# 1) GET https://registry.npmjs.org/-/v1/search?text=kata&size=250&from=0 と from=250（total=403）
# 2) 各パッケージの GET https://registry.npmjs.org/<name>/latest の "bin" に "kata" キーがあるか
```

結果（2026-12-09、各パッケージの latest 版のみを対象）:

| パッケージ | 版 | bin | 説明（registry の description） | 最終更新 |
|---|---|---|---|---|
| `kata-cli` | 2.7.2 | `kata` | （Kata AI） | 2022-06-19 |
| `@kata-sh/cli` | 0.17.1 | `kata`, `kata-cli` | — | 2026-07-18 |
| `@kata-sh/orc` | 2.0.2 | `kata` | "A meta-prompting, context engineering and spec-driven development system for Claude Code, OpenCode, Gemini and Codex." | 2026-03-13 |
| `@katahq/cli` | 0.13.0 | `kata` | （"One tool to configure all your AI harnesses / agents"、`docs/planning/research/09-cli-registry.md`） | 2026-07-18 |
| `@codevibesmatter/kata` | 0.3.0 | `kata` | "Structured workflow kata for Claude Code — modes, phases, tasks, and stop hooks …" | 2026-03-27 |
| `kata-wm` | 0.0.1 | `kata` | 同上の説明 | 2026-02-20 |
| `@katajs-framework/core` | 0.4.2 | `kata`, `katajs` | "An opinionated, type-safe web framework on Hono …" | 2026-08-26 |
| `@franvena/kata` | 3.1.0 | `kata` | "Code quality toolkit for Node.js and TypeScript …" | 2026-03-23 |
| `@kata-framework/cli` | 1.0.0 | `kata` | "CLI tool for the Kata narrative framework …" | 2026-04-15 |
| `@leafphp/kata` | 0.1.0 | `kata` | "Taste as a build step …" | 2026-09-17 |
| `@primeagen/kata` | 0.1.6 | `kata` | "… Algorithm Research & Training System" | 2023-03-16 |
| `@unvt/kata` | 1.0.4 | `kata` | "A vector tile design information processing tool" | 2022-10-04 |
| `katacli` | 0.1.0 | `kata` | "Command line tools for Diaenne" | 2022-06-19 |
| `lambda-kata` | 0.1.0 | `kata` | "… runtime layer for Node.js functions." | 2026-01-25 |

補足:

- unscoped の `kata`（v1.0.3、AGPL-3.0-only、2014年作成）は**第三者が取得済みで、binは無い**【確認済】。
- 上の14件のうち少なくとも5件（`@kata-sh/orc`、`@codevibesmatter/kata`、`kata-wm`、`@katahq/cli`、`@katajs-framework/core`）は、Claude Code等のAIコーディング支援、またはHonoの型安全フレームワークという**KataStudioと近い領域**の説明を持つ【確認済（説明文）】。
- 調査範囲の限界: npm の検索で "kata" に一致した403件の latest 版だけを見た。検索に出ないパッケージ、過去の版だけが `kata` を登録するパッケージは含まない。**「14件以外に無い」ことの証明ではない**。

### 1.2 Homebrew・その他のエコシステム（同名だが別エコシステムとして区別）

| 対象 | 事実 | 根拠 | 状態 |
|---|---|---|---|
| Homebrew formula `kata` | 存在する。説明 "Local-first, federated issue tracker for humans and coding agents"、MIT。formula API の stable は 0.25.0、homebrew-core のソースは v0.26.0 を参照（API の反映遅れと推測）。`go build … ./cmd/kata` で **`kata` バイナリを導入**し、テストで `kata init`／`kata create`／`kata list` を実行する。つまり **`kata init` というサブコマンド名まで KataStudio と重なる** | `https://formulae.brew.sh/api/formula/kata.json`、`Homebrew/homebrew-core@8f318628ffdaa42f3f9bcacba7103c97d5de8b03:Formula/k/kata.rb`（formula の最終変更commit） | 【確認済】 |
| 上記の上流 | `kenn-io/kata`、MIT、554 stars、2026-12-09 push | `gh api repos/kenn-io/kata`（HEAD `be94daed6d6693fbb1b1a04505ed61f6c0adf716`） | 【確認済】 |
| Homebrew cask `kata`、formula `katastudio`／`kata-studio` | いずれも 404（存在しない） | `https://formulae.brew.sh/api/cask/kata.json` 等 | 【確認済】 |
| Kata Containers | 実行ファイルは `kata-runtime`、`containerd-shim-kata-v2`、`kata-monitor`、`kata-ctl` 等で、**`kata` 単体のバイナリは確認されていない**。ただし同プロジェクトの "KATA" は米国で商標登録されている（§4.1） | `docs/planning/research/09-cli-registry.md` §1.1（`kata-containers/kata-containers@5914332c01e397027c24d3705bb030afac38479f`） | 【確認済】（bin名の非衝突）。今回は再走査していない |

### 1.3 衝突が実際に問題になる経路【推測を含む】

- **グローバル導入時のPATH衝突**: 利用者が `brew install kata` や `npm i -g @katahq/cli` 等を既に入れていると、`kata` がどちらを指すかはPATHの順序で決まる【推測】。
- **`npx kata` の取り違え（供給網のリスク）**: npm の公式docsは、`npm exec`／`npx` で要求したパッケージがローカルの依存に無い場合「a prompt is printed, which can be suppressed by providing either `--yes` or `--no`. When standard input is not a TTY or a CI environment is detected, `--yes` is assumed」と記述している（https://docs.npmjs.com/cli/v11/commands/npm-exec 、2026-12-09取得）。Claude Code がコマンドを実行する環境は対話端末でないことが多いため、**プロジェクトにKataStudioのCLIが入っていない状態で `npx kata` を実行すると、第三者の unscoped パッケージ `kata` が確認なしに取得される**可能性がある【推測（docsの記述からの推論、実行して確かめてはいない）】。現行の `kata` にはbinが無いため実行は失敗すると見込まれるが、将来binが追加されれば第三者コードが実行され得る。
- 同じdocsは「Locally installed bins are always present in the executed process PATH」とも記述しており、プロジェクトの devDependency として入っている場合はローカルのbinが使われる【確認済（記述）】。

## 2. npm scope `@katastudio`

確認コマンド:

```bash
npm view katastudio            # → E404
npm view @katastudio/cli       # → E404（/framework /analyzer /registry、kata-studio、katastudio-cli も E404）
curl -s 'https://registry.npmjs.org/-/v1/search?text=scope%3Akatastudio&size=20'   # → total 0
curl -s 'https://registry.npmjs.org/-/v1/search?text=katastudio&size=50'           # → total 0
curl -s https://registry.npmjs.org/-/org/katastudio/package                         # → 404 {"error":"Scope not found"}
```

対照（同じエンドポイントの挙動確認）: 既存の org scope `kata-sh` と user scope `sindresorhus`、`primeagen`、`franvena` は 200 でパッケージ一覧を返した。`katastudio`、`kata-studio`、`katastudiohq` は 404 `Scope not found`。

| 事実 | 状態 |
|---|---|
| `@katastudio/*` と unscoped `katastudio` に公開パッケージは無い | 【確認済】 |
| `/-/org/katastudio/package` は "Scope not found" を返す（既存のuser・org scopeでは200） | 【確認済】 |
| したがって npm の user名・org名 `katastudio` は現時点で未登録である可能性が高い | 【推測】。このエンドポイントは npm CLI（`npm access list packages`）が内部で使うもので、公開仕様として「未登録」を保証する文書は確認していない。パッケージ0件の既存scopeがどう応答するか、npm側の予約名・名称紛争ポリシーで取得できない場合があるかは【未確認】 |
| `https://www.npmjs.com/org/katastudio`、`https://www.npmjs.com/~katastudio` | 403（自動取得を拒否、判定不能）【未確認】 |

確定させる唯一の方法は所有者がnpmで org を作成してみることだが、**作成は本Issueの範囲外**（out_of_scope「npm公開・GitHub org作成」）であり行っていない。

## 3. GitHub owner `katastudio`

確認コマンド:

```bash
gh api users/katastudio --jq '{login,type,name,created_at,public_repos}'
gh api orgs/katastudio/repos --jq '.[]|[.full_name,.pushed_at]|@tsv'
gh api users/kata-studio --jq '{login,type,name,created_at,public_repos}'
gh api 'search/repositories?q=katastudio+in:name&per_page=20' --jq '.total_count, (.items[]|.full_name)'
```

| owner | 結果 | 状態 |
|---|---|---|
| `katastudio` | Organization、表示名 "Kata Studio Click"、2022-11-11作成、公開repo 3件（`elevenboard` 2025-07-17 push、`TinyMont` 2026-10-09 push、`rss-server` 2026-08-09 push）。**第三者が保有し、活動中** | 【確認済】 |
| `kata-studio`（表示 `Kata-Studio`） | Organization、表示名 "Kata Studio"、2026-01-15作成、公開repo 0件。第三者が保有 | 【確認済】 |
| `katastudio-dev`、`katastudiohq`、`katastudio-app`、`getkatastudio`、`katastudio-org` | 404（存在しない）。取得できるかは作成を試みないと分からない | 【確認済】（404）／【未確認】（取得可否） |
| 名前に `katastudio` を含むリポジトリ | 4件: 本リポジトリ（所有者の個人アカウント配下）と上記 org の3件 | 【確認済】 |

設計書§30は「GitHubリポジトリ名 `katastudio`（owner未指定）」としており、**リポジトリ名は既に満たしている**。owner `katastudio` は取得できない。

## 4. 商標

調査の位置づけ: 公開検索画面での文字列検索のみ。**類否判断・指定商品の範囲の評価・出願の要否は専門家の判断事項**であり、本書では結論を出さない。

### 4.1 USPTO（米国）— 到達できた

方法: https://tmsearch.uspto.gov/search/search-information の検索欄（Wordmark）にキーワードを入力（ブラウザで操作、2026-12-09）。URLクエリだけでは検索が実行されないため、画面操作で行った。

| キーワード | 件数 | 主な結果 |
|---|---|---|
| `katastudio` | 0件（Live 0／Dead 0） | — |
| `kata studio` | Live 5,791／Dead 8,824 | 語ごとのOR一致になるため件数は参考にならない。表示された上位50件に `KATA STUDIO` と同一の標章は無かった（上位50件以外は未確認） |
| `kata` | Live 43／Dead 64 | 上位50件のうち、9類・42類（ソフトウェア関連）を含む存続中のものを下表に示す（残り57件は未確認） |

| 標章 | 状態 | 区分 | Serial | 権利者 | 指定商品・役務（冒頭） |
|---|---|---|---|---|---|
| KATA | LIVE REGISTERED | 009 | 87839921 | The Linux Foundation | "Downloadable computer software for securing cloud computing…"（Kata Containers の名称と推測） |
| KATA | LIVE PENDING | 042 | 99865688 | Notice Ninja, Inc. | "Software as a service (SAAS) services featuring software using…" |
| KATA | LIVE PENDING | 009, 042 | 99932036 | Ommo Technologies, Inc. | "Devices featuring embedded sensors…" |
| KATA | LIVE PENDING | 009, 010, 041, 042 | 98414296 | VisionHealth GmbH | "Downloadable medical software…" |
| KATA | LIVE REGISTERED | 009 | 88920281 | Zhejiang kata technology co., Ltd. | "Non-medical respiratory mask filters…" |
| SATLYS KATA | LIVE REGISTERED | 009, 035, 042 | 88248460 | Toshiba Digital Solutions Corporation | "Telecommunication machines and apparatus…" |
| CARD KATA | LIVE REGISTERED | 009, 041 | 90633286 | Hands-On Games, LLC | "Downloadable game software…" |
| KATA FRIENDS | LIVE PENDING | 042 | 50119054 | Woan Technology (Shenzhen) Co., Ltd. | "Software as a service (SAAS) services…" |

### 4.2 J-PlatPat（日本）— 到達できた

方法: https://www.j-platpat.inpit.go.jp/t0100 （商標検索、検索対象「出願･登録情報」、検索項目「商標(検索用)」）にキーワードを入力（ブラウザで操作、2026-12-09）。

| キーワード | 件数 | 結果 |
|---|---|---|
| `KATASTUDIO` | 0件 | — |
| `カタスタジオ` | 0件 | — |
| `KATA` | 9件 | 下表（個人名の出願人は記載しない） |

| 番号 | 商標 | 区分 | 権利者・出願人 | ステータス |
|---|---|---|---|---|
| 登録4339683 | ＫＡＴＡ | 18 | ヴィデンダム メディア ソリューションズ（伊） | 存続-登録-継続 |
| 登録5568407 | 塊／ＫＡＴＡＭＡＲＩ ミートバル | 43 | 株式会社エスエルディー | 存続-登録-継続 |
| 登録5866760 | Ｋａｔａ | **09** | フューチャー マスター インターナショナル リミテッド | 存続-登録-継続 |
| 登録6477399 | ＫＡＴＡ＼ＫＵＴＡＮＩ | 21 | 株式会社にぐらむ | 存続-登録-継続 |
| 登録6763544 | Ｋａｔａ | 28 | 臥安科技（深セン）有限公司 | 存続-登録-継続 |
| 登録6873177 | ＨＩＲＡ＼ＫＡＴＡ＼ＭＡＬＬ | 35, 36 | 京阪ホールディングス株式会社 | 存続-登録-継続 |
| 登録7092713 | ＯＫＵ ＨＩＲＡ ＫＡＴＡ 奥ひら | 35, 41 | 株式会社和幸 | 存続-登録-異議申立のための公告 |
| 商願2026-125545 | ＫＡＴＡ | 20 | （個人） | 係属-出願-審査待ち |
| 国際登録1421286 | Ｋａｔａ | 10, 41 | VisionHealth GmbH | 存続-登録-継続 |

- 登録5866760（09類）の指定商品が「電子計算機用プログラム」等を含むかは**未確認**（経過情報・公報を開いていない）。同じ権利者の米国出願（Serial 85211493）は "Cellular phones" で、現在は取消済み（USPTO検索結果）。
- 称呼（カタ）による類似検索は行っていない【未確認】。

### 4.3 EUIPO（EU）— eSearch は到達できず、TMview で代替

- `https://euipo.europa.eu/eSearch/` は今回の環境から応答が得られなかった（curl で接続不可）【未確認】。
- 代替として TMview（EUIPO が運営する各国・地域の商標データの横断検索、https://www.tmdn.org/tmview/ ）で「商標名・部分一致」を検索した（ブラウザで操作、2026-12-09）:
  - `katastudio`: 「行が見つかりません」（0件）
  - `kata studio`: 36件。表示された30件に `KATA STUDIO`／`KATASTUDIO` と同一の標章は無く、`KATALON STUDIO`（米国、9類、Katalon, Inc.）、`Studio KADAN`（日本、9類ほか、株式会社KADOKAWA）等の部分一致のみ。残り6件は未確認。
- TMview は「正式な登記を構成するものではなく、ツールに含まれる情報はいかなる法的効果も持ちません」と画面に表示している。

### 4.4 商標について人間が判断する事項

1. 専門家（弁理士等）による類否・指定商品の調査を依頼するか（費用が発生するため所有者の判断。`docs/planning/delegation.md`）。
2. 調査する範囲: 名称（`KataStudio` か `KATA` 単体か）、国・地域（日本・米国・EU等、公開形態に依存）、区分（少なくとも9類・42類）。
3. 出願するか（本Issueの範囲外。実施していない）。

## 5. 再実行の手順と期待される一致

- §1〜§3 のコマンドはいずれも読み取り専用で、ログイン不要（`gh api` は GitHub の認証済みトークンを使うが GET のみ）。再実行時は件数・版・更新日が変わり得るため、差分が出た行は取得日を更新して記録する。
- §4 の検索はブラウザ画面の操作が必要（USPTO・J-PlatPat・TMview はいずれもJavaScriptで動く検索画面）。
- 到達できなかった項目（EUIPO eSearch、npm の org・user ページ）は【未確認】として記録した。到達できない場合に「空いている」とは扱わない。

## 6. 秘密・個人情報の点検

- 本書・コミット・PR本文に、秘密の値、所有者の連絡先、照会先担当者の個人名を含めていない。商標の出願人・権利者のうち個人名は記載していない（「（個人）」と表記）。
- 点検コマンド例: `grep -nEi '[a-z0-9._%+-]+@[a-z0-9-]+\.[a-z.]{2,}' docs/legal/naming-availability.md`（メールアドレス形式が0件であること）。秘密の模擬値（canary）を使う処理は本Issueに無い。

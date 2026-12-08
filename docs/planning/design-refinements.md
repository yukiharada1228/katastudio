# 設計書v0.10に対する調査結果・矛盾・精緻化（Phase 1〜2）

- 作成日: 2026-12-09
- 位置づけ: 設計書 `docs/architecture/katastudio-design-v0.10.md` は**変更していない**（要求IDと受入条件は不変）。本書は、一次資料と参照リポジトリの調査で判明した事実と、設計書の記述との差分、それを計画（Spike・ADR・Issue）へどう組み込んだかを記録する。
- 調査は公式資料・ソースコード・npm registryの**読解のみ**。実機でのデプロイ・ログイン・ビルドは一切行っていない。「確認済み」は「資料上で確認した」の意味であり、実測は各SpikeのIssueで行う。
- 詳細な根拠（URL・行番号・未検証事項）は `docs/planning/research/01〜10` を参照。

## 1. 参照リポジトリのcommit SHA

| リポジトリ | commit SHA | 備考 |
|---|---|---|
| videoq-jp/videoq | `65e242ef48c6c46226ec3aea920aedfa115fe52d` | main、2026-12-07。PolyForm Noncommercial 1.0.0 |
| yukiharada1228/engineering-video-skills | `454e0d9ff50cc13487eed95929847ced25713acc` | main、2026-12-03。Skill 118件。MIT＋第三者資料の追記 |
| coder/code-server | `96d893652d6071538c0c65be0d90d684b4e250fc` | main。4.149.0、MIT |
| meta/astryx | `63b4f0fd359c8f6897a19a6d989a3b2dc4741c8f` | main。npm 0.7.20、MIT、Beta |
| cloudflare/sandbox-sdk | `61cac81b53334b314e4a4daf04486b9cee9b65c2` | main。npm `@cloudflare/sandbox` 1.0.3、Apache-2.0 |
| drizzle-team/drizzle-orm | `3bcb6a27ec1f4f1602aeeb0af2f5aec61010d72d` | main（rc7: `12ecd1893eb95cf0d4b8cab0eee34b71784c741d`） |
| better-auth/better-auth | `b4d177e06246ad8b41e18eb669ed540b7af4a8ef` | main。1.7.30 |
| cloudflare/workers-sdk | `76cde5665573d0089801c0bc734e18d5688ff847` | main（一部のみ参照） |
| shadcn-ui/ui | `c666d3cf934de461faf5ebfb24717cf06ab3bbd5` | main |
| xtermjs/xterm.js | `196f7bca6f8c60137c8ee7dbfdbb7859c5b2fe7b` | master。`@xterm/xterm` 6.0.0 |

## 2. 設計の前提を変える事実と計画への反映

重大度は計画への影響度（Critical＝不成立なら外部提供No-Goまたは根幹変更）。

| # | 重大度 | 調査で確認した事実 | 設計書との差分 | 計画への反映 |
|---|---|---|---|---|
| 1 | Critical | Claude Codeの公式資料に hosted sandboxes での提供条件の明文がある。一方で「Claude.aiの資格情報・セッショントークンを collect／store／intermediate してはならない」とも明記 | §8の前提と整合するが、PTY中継を通るログインコード、Studio運用ディスク上の資格情報ファイル、egress中継が該当し得るかは未確定 | E01-01（台帳）、E01-04（Anthropic照会とADR-001）。未解決の間はG-R4がNo-Go |
| 2 | Critical | 未改変CLIのBash等を別環境で実行させる公式機能は確認できない。資格情報ファイルのread拒否は既定に無い。Hooks・MCP・statusLine等はサンドボックス外で実行される | §29.1のAgent／Execution分離は公式機構だけではそのまま成立しない | E40-01（Spike）、E40-06（ADR-033、人間による残余リスク受容）、E06-03、E07-01。不成立時はADR-050 |
| 3 | Critical | Sandboxのegressは、インターネット無効時にinterceptしたHTTP／HTTPSのみ通り、HTTPSのinterceptはプラットフォームCAによるTLS終端 | §29.2の「原則deny」と「TLSの復号を行わない」が同時に満たせない可能性 | E40-02（Spike）、E40-06（ADR-034、人間判断）、E07-02 |
| 4 | Critical | VideoQのライセンスはPolyForm Noncommercial 1.0.0 | §5・§26の「抽出」と§30のOSS公開案が衝突 | **2026-12-09に所有者が決定（ADR-049、LICENSING.md）**: Studio本体はPolyForm Noncommercial 1.0.0、生成アプリに入るもの・依存するものはMIT、VideoQ抽出部分は作者（所有者本人）がMITで許諾。残るのは台帳との照合（E01-02、E01-03）と、抽出対象に作者以外の寄与が無いことの確認（E09-01） |
| 5 | Critical | Claudeの利用は18歳以上（Consumer Terms） | §16のイベント参加者（学生）に本人アカウント方式を提供できない場合がある | E01-01、E24-01、E01-06 |
| 6 | High | Sandbox SDKは1.0で全面書換え。`getSandbox()`・`exposePort()`・session・`sleepAfter` は無く、自前DO＋ctx.containerで中継・プロセス管理・idle判定を自作する | §4・§7・§18はSDK 0.x相当の機能を想定 | E02を6件に分割（E02-01〜06）、ADR-002、E06-02（supervisor）、E06-04（lifecycle） |
| 7 | High | デプロイ環境では全プロセスがroot相当のcapabilityを持ち、非rootは隔離境界にならない（プラットフォーム公式の明記）。境界はコンテナ単位のみ | §7・E06の受入「非root」は隔離の根拠にならない | E06-01の受入から隔離根拠としての非rootを外し、衛生として維持。境界はE40-01で検証 |
| 8 | High | VideoQは既にD1実装（SQLite用schema 73テーブル、D1 Repository 77ファイル）を持つ | §5・§26.5の「Neon PostgreSQL、D1は別途移植」は古い | E09-02を「D1経路の抽出」に再定義。E09-03（Spike）を追加 |
| 9 | High | VideoQのD1 adapterに `sql` タグが1,243箇所。Drizzleでは `set` やdefaultの式で `sql` が正規に必要な場面がある。`eslint-plugin-drizzle` はDB-09に使えない | §9.1.1の「sqlタグを含め原則禁止」と通常利用・抽出元が不適合 | E29-07（ADR-019、人間決定）。要求DB-09の受入条件は変更しない |
| 10 | High | Wranglerの `d1_migrations` はhashを持たない。`drizzle-kit check` はSQL改変を検査しない。`migrations_pattern` は実在（wrangler 4.98.0〜） | §9.1の「配置アダプタ」は不要の見込み。hash保証は自前manifestが必須 | E26-03（Spike・ADR-016）、E26-06（manifest） |
| 11 | High | D1はBEGIN／SAVEPOINTを拒否し原子性は `batch` のみ。D1ではmigration中に `foreign_keys` を変更できず、テーブル再構築でCASCADEの子行が消える恐れ（推測、要実測） | §9.1は危険候補として挙げるが具体的な損失経路は未記載 | E26-04（最優先Spike）、E27-01。禁止APIに `db.transaction` を追加（ADR-019） |
| 12 | High | code-serverのCookieは `SameSite=Lax` 固定で別site iframeでは使えない。内蔵port proxyは既定で有効。OriginチェックはWSのみ | §29.4の「適切なSameSite」の具体化が必要。§8「任意ポートをプロキシしない」に既定設定が反する | E02-02、E40-03、E05-G05（Partitioned Cookie＋一回使用チケット）、E19-02（`--disable-proxy`、ヘッダ除去） |
| 13 | High | 同一コンテナ内ではPreviewのコードからlocalhost経由でIDE・PTYへ到達できる。ポート番号しか指定できずlistenプロセスの照合APIは無い | §29.4「PreviewからIDEへ到達不可」はブラウザ／gateway経路でしか成立しない | E02-03、E40-03の範囲を明確化。コンテナ内の境界はE40-01／E40-06で扱う |
| 14 | High | TypeScript 7系（npm latest）は従来のCompiler APIを公開しない。typescript-eslintのpeerは `<6.1.0`。dependency-cruiserはTS 7.0.xに非対応 | §5・§10.3・§24.5の「TS compiler API」は実装対象が未確定 | E13-03（Spike・ADR-052）。既製ツール単独ではARC-02を満たせないため自作コア＋fixture（E16-01、E36-01） |
| 15 | High | VideoQのprocedure→use-caseは文字列キーのbus、routeは条件付きlazy | そのまま継承するとAN-08の関連が静的に取れない | E10-03（静的抽出可能なテンプレート規約）、E09-02（直接呼出へ）、E16-03（関連抽出器を新設） |
| 16 | High | 上流Skill 118件のname＋descriptionは既定の一覧予算（コンテキストの1%）を超える見込み。全件が上流の自己申告でDRAFT。`.claude/skills/` に名前空間機構は無い | §11.1の「全件搭載」と「自動発見」の差が定量的に大きい。「名前空間で分離」はプレフィックス規約でしか実現できない | E12-02（実測Spike）、E12-04（命名規約）。全件搭載は維持（削減しない） |
| 17 | High | Hooksは exit 2 以外の失敗・timeoutが既定で素通り。Stop継続は8連続で終了。workspace trust承認までHookは動かない | §24.4の前提（診断返却・上限3回）は自前の仕組みが必要 | E37-01（R0へ前倒し、ADR-028）、E37-03、終了コード契約（E32-01） |
| 18 | High | Better AuthはGoogleのトークンをaccount行へ保存し「保存しない」設定は無い。KVはsecondaryStorageに不可。cookieCacheで失効が最大5分遅延 | §8.1の「不要なtoken保持を避ける」「ログアウトで失効」に追加対策が必要 | E05-S01（R0 Spike・ADR-020）を新設 |
| 19 | High | Cloudflareのspending limitはWorkers／DOのみで非保証。Containers・R2・D1は対象外 | §12・§29.14の予算上限は自前kill switchが必須 | E22-04（R2へ前倒し）、E22-01 |
| 20 | High | bin名 `kata` はnpmで3件、Homebrewで1件の先行利用。GitHub org `katastudio` は第三者保有 | §30は「未確認、衝突時はADRとユーザー承認」 | E01-05（ADR-051）。計画では設計書の名称を維持 |
| 21 | Medium | Astryxは `theme` が `core` を完全一致で要求。`stylex.create` を含むソース配布はビルドプラグインが必須。Tailwindとのレイヤ順誤りは無警告で描画が壊れる。`astryx init` はCLAUDE.md等を書き換える | §28.2と§29.11（starter-uiのソース配布）に制約が必要 | E39-01（ADR-032）、E39-06（Spike）、E39-04、E39-07、E39-08 |
| 22 | Medium | VideoQではMSWはStorybook専用、PlaywrightはVitest browser providerのみでE2Eスイートは無い | FE-03の一部は「移植」でなく「新設」 | E38-03（継承）とE38-06（新設）に分割。**要求FE-03の受入条件は変更しない** |
| 23 | Medium | R2 bindingはpresigned URLを発行できない。Worker／DOのボディは100MiB級の上限 | §8.1「署名済み短命download」、500MiB snapshot | E08-01（multipart）、E08-02（Worker経由の認可付き配信） |
| 24 | Medium | D1 Time Travel等に最大30日残る。Workers Logsは最大7日 | §12の「7日で消去」「監査30日」はそのままでは成立しない | E41-04、E22-02、E01-06（告知）。保持期間の値は人間承認 |
| 25 | Medium | PTYにはログインコード等が平文で流れる | §24.6の「実行証跡」をPTY録画で取ると資格情報の保存に当たり得る | E37-06（CLI操作ログ）、E37-04（PTYを録画しない） |
| 26 | Medium | `elkjs` のライセンスは EPL-2.0 OR GPL-3.0-or-later | §5のELK.js採用に承認が必要 | E01-02の台帳、E20-01 |
| 27 | Medium | FastAPIのOpenAPIは実行しないと得られない | §10.3「OpenAPIの明示契約」を静的に読むにはコミット済みファイルが必要 | E11-01（openapi.jsonをコミットし不一致をCIで検出） |

## 3. 設計書内部の不整合と、計画での扱い

| 箇所 | 不整合 | 計画での扱い |
|---|---|---|
| §22・§24.2 `planHash` と §29.8 `planDigest` | 表記ゆれ | §29（規範）の `planDigest` に統一（E32-01） |
| §22.4 手順1（最初に排他lease）と §29.8（staging後に短時間の協調排他） | 排他のタイミング | §29を正とする（E32-12、E32-03） |
| §22.2 終了コード案とClaude Code Hook（exit 2のみblocking） | Hookへ直結すると意味が逆 | E32-01で対応方針を決定 |
| §10 GraphEnvelope と §29.10（evidence／resolutionStatus） | 契約のフィールド不足 | §29を正として契約を拡張（E13-01） |
| §5「rules.jsonをコードとともに管理」と §24.5「rules.jsonを信頼しない」 | 優先関係が未定義 | プロジェクト内規則はローカル検査用、管理された検証は管理側固定policy（E10-03、E40-04） |
| §4（IDEとPTYが同一workspace）と §29.1（Agent／Execution分離の候補） | IDEの配置 | E40-06で人間が決定 |
| §3.1「studio add python」等の旧仮称 | §30の規範と不一致 | 計画・Issueは `kata` に統一。E03-01でCI検査 |
| §11.2の固有Skill候補名と §24.3・§28.3の `studio-`／`astryx-ui` | 命名不揃い | E12-04で命名規約を決定 |
| 旧計画: `kata init`／`doctor`／`search`／`list`／`inspect`／`check` の担当Issueが不明確。`kata check` の担当がR2でR1の受入が依存 | 担当漏れ・段階逆転 | E32-05〜08、E32-11を新設。`planning/cli-coverage.json` でvalidatorが担当漏れを拒否 |
| §5「packages/graph-ui/ # React Flow、ELK.js」 | 2026-12-09にELK.js（EPL-2.0 OR GPL-3.0-or-later）を採用しないと決定し、`@dagrejs/dagre`（MIT）に変更 | 設計書は受領した原文のまま残し、計画（E20-01）と台帳に反映 |
| 旧計画: AN-08の辺を作る抽出器のIssueが無い | 担当漏れ | E16-03を新設 |
| 旧計画: 認証の互換性Spikeが無く、認証はR3が最初 | 遅すぎる検証 | E05-S01（R0）、E04-03（Principal契約をR1から） |
| 旧計画: E23-01が全P0へ直接依存（94辺） | 不要な依存 | 段階ゲートIssue（E44-03〜06）経由に整理し、推移的に冗長な辺を除去 |

## 4. 既存要求の扱い

- 要求102件は**全件を原文のまま保持**（validatorが設計書の要求表・ベースラインJSONと一字一句照合）。追加・削除・意味の変更は行っていない。
- 既存Epic 44件・Sub-issue ID 108件は全て保持。Sub-issueは226件へ分割・追加した（独立レビュー反映後）（`split_from` に由来を記録）。
- 受入条件の解釈に人間の承認が必要な点（要求は変更せず、Issueで明示）:
  - FE-03: Playwright E2Eとunit用MSWはVideoQに無いため新設（E38-06）。
  - DB-09: `sql` タグの許容範囲（E29-07）。
  - AUTH-01／TENANT-03: 実Google OAuth・30独立アカウントは人間の作業を伴う（E05-G01、E31-04）。
  - SEC-04: 「PreviewからIDEへ到達不可」の検証範囲（ブラウザ／gateway経路とコンテナ内の区別）。

## 5. 過剰設計・責務重複の見直し

- 統合検証Issueへの全P0直接依存を廃止し、段階ゲートに集約。
- 「独立レビュー」Issueは要求群ごとに残したが、実装Issueと重複する受入条件は持たせず、証跡照合と追加の負例探索に限定。
- `kata graph` はAnalyzerライブラリに依存させ、watch orchestration（E17-01）への依存を外した。
- quotaはR3の本実装（予約・確定・補償）と、R2の最小強制（kill switch、1人1稼働）に分離。

## 6. 人間の承認が必要な事項

`docs/planning/human-decisions.md`（生成物）に全件を列挙。R0で先行して必要なもの:

1. （決定済み、2026-12-09）ライセンス構成: Studio本体はPolyForm Noncommercial、生成アプリと依存ツールはMIT、VideoQ抽出部分は作者がMITで許諾。E01-03は台帳との照合と記録の確定のみ
2. Anthropicへの照会と提供可否の判断（E01-04）
3. Workers Paid契約・Spike用課金リソース・運営者Claudeアカウントの検証利用（E02-01ほか）
4. 3つの別registrable domainの取得（E02-06）
5. 名称・bin名の扱い（E01-05）
6. Drizzle採用版（E26-03）、`sql` タグ許容範囲（E29-07）、構成ADR（E10-01）
7. 資格情報境界・egressの残余リスク受容（E40-06）
8. Google Cloudプロジェクトと検証用OAuthクライアント（E05-S01）

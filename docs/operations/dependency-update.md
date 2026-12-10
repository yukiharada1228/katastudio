# 固定依存の更新・脆弱性対応の手順（E38-07、ADR-048）

- Issue: E38-07（#131）。決定: ADR-048（accepted、2026-12-10。本Issueの追記は同ADRのDEC・FIND）、ADR-031（starterの許可リスト）
- 位置づけ: `docs/operations/dependency-policy.md`（E03-04）が「CIで何を強制するか」を定め、本書は「人が更新・脆弱性対応をどう進めるか」を定める。検査の内容・閾値・例外の書式は dependency-policy.md を正とし、本書では繰り返さない。
- 互換fixture: `tests/fixtures/compat/`（一覧は `tests/fixtures/compat/cases.json`）。`tests/ci/compat-fixtures.test.ts` が `npm test`（`npm run check` に含まれる）で全ケースを実行する。
- 前提（ADR-050）: KataStudioはローカルツールである。Studio・`kata` CLI・テンプレートは利用者のPCで動き、Studioは自動更新・テレメトリを持たない（`docs/security/threat-model.md`）。このため、ホスト提供の設計（設計書§29.14）にある「危険版の新規起動の停止」は、ローカル版では「その版を含む新しい配布物を出さない」「テンプレートを安全な版へ切り替える」「既存の利用者へ案内する」に置き換える。運営者が利用者のPC上の起動を止める仕組みは作らない（作れない）。ホスト側の新規起動停止はホスト提供とともにdeferred。

## 1. 対象: 何が「固定」され、何が「配布」されるか

| 対象 | 固定している場所 | 配布のされ方 | 検査 |
|---|---|---|---|
| リポジトリ自身（Studio、`kata` CLI、Analyzer等の `apps/*`・`packages/*`） | ルートの `package.json` 群（完全固定、`.npmrc` の `save-exact=true`）と `package-lock.json` | 新しい版の配布はE32-13（ADR-053）・E44-02で扱う。配布の公開は所有者の判断（`docs/planning/delegation.md`）。2026-12-10時点で配布の仕組み（release workflow）はまだ無い | `npm run check`、`supply-chain` ワークフロー |
| 生成アプリのテンプレート（`packages/starter`） | `packages/starter/package.json`・`packages/starter/package-lock.json`・`packages/starter/dependency-allowlist.json`（ADR-031の固定版契約） | 新しいプロジェクトはこのファイル群から作られる（E30-02）。テンプレートの固定版が「新規配布される版」である | `npm run deps:check`（`packages/starter/scripts/check-dependencies.mjs`、E38-04）、CIの `starter` ジョブ、`scripts/ci/audit-deps.ts --prefix packages/starter` |
| 既存のプロジェクト（利用者のPC上） | 各プロジェクトの `package.json`・`package-lock.json`・`dependency-allowlist.json`（作成時のテンプレートの写し） | 利用者のもの。運営者・Studioは変更しない | プロジェクト内の `npm run deps:check` 等 |

公式モジュールのregistry（E34）が版を固定する場合も、モジュールの宣言する依存は許可リストを通して入る（ADR-031の規則(4)）ため、本書の手順に従う。

## 2. 役割

| 判断 | 誰が | 根拠 |
|---|---|---|
| 更新PRの作成・互換fixtureの実行・更新記録 | 実装担当（エージェント可） | ADR-048 |
| 更新PRのレビュー・マージ | 実装担当と別のレビュー担当 | `docs/planning/delegation.md` |
| starterの許可リストの版の変更 | ADR-031への追記（委任に基づく決定）。ライセンスが許容的でない場合は所有者 | ADR-031 規則(4)(9) |
| 新しい版の配布（公開） | 所有者の明示承認 | ADR-048、ADR-053、`docs/planning/delegation.md` |
| 既存プロジェクトの更新 | そのプロジェクトの利用者本人の明示承認 | 設計書§29.14、本書§6 |
| 自動更新bot（Dependabot・Renovate等）を入れるか | 人間（所有者）の判断。本Issueの対象外で、現在は置かない | ADR-048（自動更新はしない） |

## 3. 更新PRの手順（1依存の更新）

1. **対象と理由を決める。** 理由は、脆弱性の修正・不具合の修正・他の更新に必要、のいずれかを書く。版は次で確かめる（いずれもネットワークで npm registry を読むだけで、インストールはしない）。
   - 公開日: `npm view <name> time --json`。公開から14日未満の版は、脆弱性の修正でない限り選ばない（乗っ取り直後の公開を避けるため。ADR-048 追記 2026-12-10）。
   - 依存とpeerの変化: `npm view <name>@<version> dependencies peerDependencies --json` を現行版と比べる。peerの範囲が変わる場合は§4の連動更新になる。
   - 変更履歴: 上流のリリースノート（URLを更新記録に書く）。
   - install script: `npm view <name>@<version> scripts --json`。新たに `preinstall`／`install`／`postinstall` を持つ場合は dependency-policy.md §3 の手順で `scripts/ci/dependency-policy.json` を更新する（無ければ `npm run check:install-scripts` が失敗する）。
2. **ブランチを作る。** `git fetch origin && git checkout -b <branch> origin/develop`。
3. **宣言を変える。** 同じパッケージを宣言している全ての `package.json` を同じ版にする（`git grep -n '"<name>":' -- '*package.json'`。`peerDependencies` も含む）。範囲（`^`・`~`）は書かない。
   - starterの直接依存の場合は、同じPRで `packages/starter/dependency-allowlist.json` の該当項目の `version` を変え、`version_basis` を更新の根拠のADR（例 `ADR-031`）、`note` に理由を書き、ADR-031（`planning/src/adrs.txt`）に「理由・互換性・ライセンス・試験」を追記する（ADR-031 規則(4)。`tests/framework/starter-dependency-allowlist.test.ts` が、VideoQの解決版でない版について ADR-031 に名前と版があることを確かめる）。
4. **lockfileを作り直す。** ルート: `npm install --ignore-scripts`。starter: `packages/starter` で `npm install --ignore-scripts`。lockfileを手で編集しない。
5. **lockfileの差分を確かめる。** `git diff --stat` と `git diff -- package-lock.json` で、変わったパッケージが手順3の変更で説明できることを確かめる（dependency-policy.md §2。説明できない推移的な差し替えがあれば止める）。`npm ls <name> --all` で入った版と場所を確かめる。
6. **検査と互換fixtureを実行する。**
   - `npm ci --ignore-scripts` のあと `npm run check`（型検査・Lint・試験〔互換fixtureを含む〕・build・供給網のオフライン検査・計画の検証）。
   - `node scripts/ci/check-lockfile.ts --base origin/develop`（lockfileだけの変更でないこと。コミット後）。
   - `npm run audit:deps` と `node scripts/ci/audit-deps.ts --prefix packages/starter`、`npm audit signatures`（ネットワークが必要。CIの `supply-chain` でも実行される）。
   - starterを変えた場合: `packages/starter` で `npm run deps:check`、`npm ci --ignore-scripts`、`npm run typecheck`、`npm run lint`、`npm test`、`npm run build`（CIの `starter` ジョブと同じ）。
7. **更新記録を残す。** 本書§9の表に1行追加し、PR本文に「理由・旧版→新版・公開日・リリースノートのURL・lockfileで変わったパッケージ・実行した検査と結果」を書く。
8. **PRを出し、CI（`ci`・`supply-chain`）の成功とレビューを経てマージする。** 新しい版の配布（公開）は別途、所有者の承認を得る（§2）。

互換fixtureのどれかが失敗した更新は、マージせず配布しない。直し方は、コードを新しい版に合わせる、別の版を選ぶ、更新をやめる、のいずれかで、`tests/fixtures/compat/cases.json` の期待値を変えて通すことはしない（期待値の変更が正しい場合は、PR本文に理由を書いてレビューを受ける）。

## 4. 連動する更新（peer dependency、複数パッケージ同時）

- 新しい版のpeerの範囲が、いま入っている相手の版を受け付けない場合は、相手も同じPRで更新する（片方だけの更新はマージしない）。
- 検出: ルートは `npm ls --all`（互換fixture `root-peers` が、既知の1件〔typescript-eslint の任意peer `@typescript/native`〕以外の問題が無いことを確かめる）。starterは許可リストの `peer_constraints` を `npm run deps:check` が lockfile 上で確かめる（片方だけ更新した例が互換fixture `peer-linked-one-updated`、両方更新した例が `peer-linked-both-updated`）。
- 例: `@katastudio/control-contracts` は `msw` を devDependencies と peerDependencies の両方に同じ版で宣言している。更新では両方を同時に変える（§8.1のリハーサル）。

## 5. 脆弱性対応（新規配布の停止）

1. **知る。** `supply-chain` ワークフローの失敗（PR・develop・毎週月曜の定期実行）、GitHub Advisory Database、上流・利用者からの報告。報告者の個人情報はIssue・PRに書かない。
2. **影響を確かめる。** `npm ls <name> --all`（ルート）、`packages/starter` で `npm ls <name> --all`（starterは `npm ci --ignore-scripts` の後）、`npm audit --json`。開発依存か、生成アプリの実行時に入るか、到達する経路か、を記録する。
3. **新しい配布を止める。**
   - 勧告がDBにあり Critical／High の場合: `npm run audit:deps` が失敗し（exit 1）、その間はマージされず、リリースの仕組み（E32-13・E44-02）はこのジョブの成功を新規配布の条件にする（dependency-policy.md §4）。到達しない経路である等で一時的に受け入れる場合だけ、期限付きの例外（`audit.exceptions`、最長90日を目安）を理由付きで登録する。
   - 勧告がDBに無い場合（報告直後・非公開の報告。§8.2の架空の勧告がこれに当たる）: `npm audit` では止まらない。テンプレートについては、`packages/starter/dependency-allowlist.json` の版を修正版へ移す。これで、脆弱な版を宣言するテンプレートは `npm run deps:check` が拒否し（`[version]`・`[lockfile]`）、CIの `starter` ジョブが失敗するため、その版のテンプレートは新しく配布できない。同じPRで `package.json` と lockfile を修正版にし、§3の手順で検査する。リポジトリ自身の依存は、修正版への更新PRがマージされるまで新しい版を配布しない（所有者へ報告する）。
   - 修正版が無い場合: 依存を外せるなら外す（starterでは許可リストから `excluded` へ移す。ADR-031への追記）。外せないなら新しい版の配布を見送り、所有者へ報告する。例外で黙って通さない。
4. **既存の利用者へ案内する。** すでに配布した版・作成済みのプロジェクトは、運営者からは変更できない。修正版・影響・回避策・§6の更新手順を、リリースノート等で案内する。案内の公開・公開済みパッケージの非推奨化（`npm deprecate`）は公開に当たるため所有者の判断で行う（ADR-048、`docs/planning/delegation.md`）。
5. **export経路を保つ。** 利用者のプロジェクトのファイルは利用者のPCにあり、Studio・`kata` CLIは脆弱性対応を理由にプロジェクトのファイルへのアクセスや取り出し（コピー、git）を妨げない。止めるのは「脆弱な版を含む新しい配布」だけである。
6. **記録する。** 本書§9に1行追加し、例外を登録した場合は期限を書く。

## 6. 既存プロジェクトの更新（利用者本人の明示承認・検証・rollback）

Studio・`kata` CLI・Claude Codeのいずれも、利用者の明示的な承認なしに既存プロジェクトの依存を変えない。手順（利用者が自分で行う場合も、Claude Codeに頼む場合も同じ）:

1. **退避点を作る。** プロジェクトの変更をコミットし、作業ブランチを作る（`git switch -c deps-update`）。gitを使っていない場合は `package.json`・`package-lock.json`・`dependency-allowlist.json` を別名で写しておく。
2. **変更内容を示して承認を得る。** 変えるパッケージ・旧版→新版・理由（脆弱性の勧告番号等）・lockfileで変わるパッケージを利用者に示し、明示的な承認を得る。承認の無いまま進めない。
3. **更新する。** 案内された版を `package.json` と `dependency-allowlist.json` に書き、`npm install --ignore-scripts` で lockfile を作り直す。続けて作業ブランチ `deps-update` 上でコミットする（`git add package.json package-lock.json dependency-allowlist.json && git commit`、コミットメッセージに理由と旧版→新版）。未コミットのまま次へ進まない（未コミットの変更は `git switch` で元のブランチへ持ち越されるため、rollbackにならない）。
4. **検証する。** `npm run deps:check`、`npm ci --ignore-scripts`、`npm run typecheck`、`npm run lint`、`npm test`、`npm run build`。どれかが失敗したら手順5へ。
5. **rollbackする。** まず `git status` で `package.json`・`package-lock.json`・`dependency-allowlist.json` に未コミットの変更が残っていないことを確かめる。残っていれば `git restore package.json package-lock.json dependency-allowlist.json` で捨てる（**元のブランチへ戻る前に**行う。捨てずに `git switch -` すると変更が元のブランチへ持ち越され、続く `npm ci` が失敗した更新のlockfileを入れてしまう）。そのうえで `git switch -` で元のブランチへ戻り、`npm ci --ignore-scripts` で元の依存に戻す。`git diff HEAD -- package.json package-lock.json dependency-allowlist.json` が空であることを確かめる。不要になった `deps-update` は `git branch -D deps-update` で消してよい。gitを使わず写しを取った場合は、写しを元の名前に戻してから `npm ci --ignore-scripts`。
6. **取り込む。** 検証がすべて通った場合だけ、元のブランチへ戻って `deps-update` を取り込む（例: `git switch - && git merge --ff-only deps-update`）。

この手順を自動化するStudio・`kata` CLIの機能は2026-12-10時点で無い（手順は手動で実行できる形で定めた）。

## 7. 互換fixture（`tests/fixtures/compat/`）

`tests/fixtures/compat/cases.json` の各ケースを、`tests/ci/compat-fixtures.test.ts` が実際のコマンドで実行する。

| ケース | 実行するもの | 期待 | 守るもの |
|---|---|---|---|
| `starter-current` | `packages/starter/scripts/check-dependencies.mjs`（`packages/starter`） | exit 0 | 現行のテンプレートの固定版が許可リストと一致（新規配布される版） |
| `root-peers` | `npm ls --all --json --offline` | 問題は既知の1件だけ | ルートの依存木のpeer・版の整合 |
| `typescript-accept` | 固定した `tsc`（`@typescript/native`） | exit 0 | このリポジトリが書く構文を受け付ける |
| `typescript-accept-run` | `node`（型除去で実行） | 期待した出力 | `node <file>.ts` での実行 |
| `typescript-reject` | 固定した `tsc` | TS1484・TS1294×2 | 型除去で動かない構文の拒否が続く |
| `patch-update-*` | 同上の依存検査（架空のパッケージ） | 正しい更新は exit 0、許可リストやlockfileを更新し忘れると exit 1 | §3の手順 |
| `peer-linked-*` | 同上 | 両方更新は exit 0、片方だけは `[peer]` で exit 1 | §4 |
| `vulnerable-advisory` | `scripts/ci/audit-deps.ts --report`（架空の勧告） | exit 1 | §5の手順3（スキャンが止める） |
| `vulnerable-not-yet-updated`・`vulnerable-updated` | 依存検査 | 許可リストを修正版へ移した後、脆弱な版のテンプレートは exit 1、修正版は exit 0 | §5の手順3（テンプレートの切替） |

ルートの依存（vitest・ESLint・TypeScript・zod等）の互換は、`npm run check` の型検査・Lint・全試験（golden fixtureを含む）が担う。互換fixtureはそれに加えて、更新で壊れても既存の試験では気づきにくいもの（テンプレートの固定版契約、peerの整合、型除去の前提）を固定する。

## 8. リハーサル（2026-12-10〜11、E38-07）

環境: macOS（Darwin 25.5.0）、Node 26.13.1、npm 11.20.0、作業の起点 develop `36efccea6adef154331c1186eae17ddd99efc14d`。

### 8.1 1依存のpatch更新（E38-07-AT01）: msw 3.0.7 → 3.0.8

- 対象と理由: `@katastudio/control-contracts` の契約準拠MSWモック（devDependencies と、任意のpeerDependencies）。理由は手順のリハーサルと、上流の不具合修正の取り込み。3.0.8 のリリースノートは「reset generators on `.resetHandlers()` (#2841)」の1件（https://github.com/mswjs/msw/releases/tag/v3.0.8 、2026-12-10取得）。
- 公開日（`npm view msw time --json`、2026-12-10取得）: 3.0.7 は 2026-11-18T01:16:47Z、3.0.8 は 2026-11-26T01:15:45Z（14日以上前）。3.0.9（2026-12-05）・3.0.10（2026-12-08）は14日未満のため選ばなかった。
- `npm view msw@3.0.8 dependencies peerDependencies --json`: dependencies（12件）とpeerDependencies（vite >=6、graphql >=16、typescript >=5.9.x）は 3.0.7 と同じ。install scriptなし。integrity `sha512-impdVoyKxfwDM1v9gr9wAsAPYbPgt+xv58pHduptDEA6pPERX8bNRqEyvv+7CWObpqVDUg2PWeitdvj7Xk22Fw==`、provenance（SLSA v1）のattestationあり。
- 実行したコマンド: `packages/control-contracts/package.json` の2箇所（devDependencies・peerDependencies）を 3.0.8 に変更 → `npm install --ignore-scripts`（`found 0 vulnerabilities`）→ `npm dedupe --ignore-scripts`（変化なし）。
- lockfileの差分: `node_modules/msw`（3.0.7）が削除され、`packages/control-contracts/node_modules/msw`（3.0.8）が追加された。他のパッケージは変わっていない（`git diff --stat`: package-lock.json 50行追加・50行削除）。npm 11.20.0 は、更新後の msw をルートへ巻き上げずワークスペースの下に置いた（`npm dedupe` でも同じ）。msw を import するのは `packages/control-contracts` だけのため動作に影響しない。`npm ls msw --all` は `@katastudio/control-contracts@0.0.0 -> ./packages/control-contracts └── msw@3.0.8`。
- 結果: `packages/control-contracts` の試験（`npx vitest run --root packages/control-contracts`）66件成功、`npm run audit:deps`・`node scripts/ci/audit-deps.ts --prefix packages/starter` は critical 0・high 0・moderate 0・low 0・info 0 で passed、`npm audit signatures` は186件の署名を検証（attestation 75件）。互換fixture（`npx vitest run tests/ci/compat-fixtures.test.ts`）は全件成功。`npm ci --ignore-scripts` のあとの `npm run check` は成功（終了コード0。ルートの試験21ファイル237件）。
- 更新記録: §9の1行目。
- 失敗の対照: `packages/starter/package.json` の `hono` だけを 4.13.21 → 4.13.22 に書き換える（許可リスト・lockfileは変えない）と、互換fixture `starter-current` は `[version] hono`・`[lockfile] dependencies`・`[lockfile] hono` で失敗した（確認後に元へ戻した）。手順を外れた更新は `npm test` で止まる。

### 8.2 架空の脆弱版への対応（E38-07-AT02）

- 前提: 架空のパッケージ `@compat-fixture/parser` 1.4.2 に、架空の勧告 `GHSA-0000-e387-0000`（high、範囲 `<1.4.3`、修正版 1.4.3）が出たとする。GitHubの勧告IDに使われない文字（0）を含む、実在しないIDである。インストールはしない。
- 手順と結果（作業ツリー外の一時ディレクトリに `tests/fixtures/compat/vulnerable-stop/not-yet-updated` を写し、許可リストを 1.4.2 に戻した状態から開始）:
  0. 停止前: テンプレート（1.4.2）と許可リスト（1.4.2）で `node packages/starter/scripts/check-dependencies.mjs --dir <copy> --today 2026-12-10` は exit 0（配布できる状態）。
  1. スキャン: `node scripts/ci/audit-deps.ts --report tests/fixtures/compat/vulnerable-stop/advisory.json` は `HIGH GHSA-0000-e387-0000 @compat-fixture/parser <1.4.3` で exit 1（マージ・新規配布の停止）。
  2. 許可リストを修正版 1.4.3 へ移す: 同じ検査が `[version] @compat-fixture/parser … declares 1.4.2, the allowlist pins 1.4.3`・`[lockfile] … installs 1.4.2` で exit 1。脆弱な版を宣言するテンプレートは新規配布の対象から外れた。
  3. `package.json`・lockfileを 1.4.3 に: exit 0（修正版のテンプレートだけが配布できる）。
- この流れを互換fixture `vulnerable-advisory`・`vulnerable-not-yet-updated`・`vulnerable-updated` として固定した。
- 限界: 架空のパッケージのため、lockfileは `npm install` でなく手で書き換えた（実際の対応では §3の手順4で作り直す）。既存の利用者への案内（§5の手順4）は公開に当たるため実施していない。

## 9. 更新記録

| 日付 | パッケージ | 旧版 → 新版 | 場所 | 理由 | 互換fixture・検査 | PR |
|---|---|---|---|---|---|---|
| 2026-12-11 | msw | 3.0.7 → 3.0.8 | `packages/control-contracts`（devDependencies・peerDependencies） | E38-07の手順リハーサル。上流の不具合修正（#2841） | 互換fixture全件成功、audit 0件、署名検証成功（§8.1） | E38-07のPR |

## 10. 残余リスク

- DBに無い脆弱性は `npm audit` では止まらない。テンプレートは許可リストの切替で止められるが、リポジトリ自身の依存は人が更新PRを出すまで止まらない（新規配布の判断を所有者が保留する運用に依存する）。
- リリースの仕組み（E32-13・E44-02）は2026-12-10時点で未実装で、「`supply-chain` の成功を新規配布の条件にする」はその実装で満たす前提である。
- 配布済みの版・作成済みのプロジェクトは運営者から変更できない。利用者が案内を読まず更新しなければ、脆弱な版が残る。
- 14日の待機は乗っ取り直後の公開を避ける目安で、長く潜伏する悪意ある版は防げない。
- 互換fixtureは、テンプレートの固定版契約・peerの整合・型除去の前提を固定するもので、依存の挙動の変化全般は既存の試験（golden fixtureを含む）に依存する。
- 既存プロジェクトの更新は手動の手順で、承認・rollbackを機械的には強制していない。

## 11. 一次資料

- msw 3.0.8 リリースノート: https://github.com/mswjs/msw/releases/tag/v3.0.8 （2026-12-10取得、published 2026-11-26T01:12:43Z）
- msw の公開日・依存・integrity: `npm view msw time --json`、`npm view msw@3.0.8 dependencies peerDependencies dist.integrity --json`（registry.npmjs.org、2026-12-10取得）
- npm の `ignore-scripts`・`save-exact`: https://docs.npmjs.com/cli/v11/using-npm/config/ （2026-12-10取得）
- `npm ls`: https://docs.npmjs.com/cli/v11/commands/npm-ls/ 、`npm audit`: https://docs.npmjs.com/cli/v11/commands/npm-audit/ （2026-12-10取得）
- 検査の実装（develop `36efccea6adef154331c1186eae17ddd99efc14d`）: `scripts/ci/audit-deps.ts`、`scripts/ci/check-lockfile.ts`、`scripts/ci/check-install-scripts.ts`、`scripts/ci/dependency-policy.json`、`packages/starter/scripts/check-dependencies.mjs`、`packages/starter/dependency-allowlist.json`、`.github/workflows/supply-chain.yml`、`.github/workflows/ci.yml`

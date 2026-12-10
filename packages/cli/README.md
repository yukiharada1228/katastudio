# @katastudio/cli

`kata` CLI。MIT（`LICENSING.md`。生成アプリが依存するもの）。契約（`src/contracts/`、E32-01）と、コマンドの共通枠・`kata list`・`kata search`（E32-05）と `kata add --dry-run`（E32-02）、`kata init`（E32-06）、`kata doctor`（E32-07）を持つ。addの適用と他のコマンド（check・graph・generate・inspect）は後続のIssue。ADR-023・ADR-025、設計書§22.2・§22.3・§29.5・§29.8。

依存は `zod@4.6.7` と `@katastudio/module-engine`（同じリポジトリのMITパッケージ。addの解決と計画）だけ。契約はデータの形だけを定め、I/Oをしない。エンジンはCLIに依存せず、CLIが検証済みの契約からエンジンの入力を作る（workspaceの循環を避けるため）。typecheck・vitestはエンジンのソースを参照し（`tsconfig.json` の paths、`vitest.config.ts` の alias）、buildはエンジンのdistを使う。`src/bin.ts` をソースのまま動かすときは `node --conditions=source src/bin.ts`（エンジンの `exports` の `source` 条件でTypeScriptのソースを読む）。

## コマンド（E32-05）

binは `kata`（`dist/bin.js`。設計書§30の公開コマンド名）。配布はADR-053（E32-13）のとおり、`scripts/pack-distribution.mjs` が作るtarballを生成アプリの `vendor/katastudio/` に置き `file:` 依存で入れる（npmへは公開しない。`private: true`）。生成アプリでは `kata` をnpm scripts か `npx --no kata` で呼び、素の `npx kata` やグローバル導入は使わない（ローカルに無いと同名の第三者パッケージを取得し得るため。`docs/operations/distribution.md`）。パッケージ名・bin名の最終決定は ADR-051（提案中）に従う。`kata --version` も ADR-051 の推奨（KataStudioであることの判別）に関わるため、決定まで置かない。

| コマンド | 内容 |
|---|---|
| `kata search [query]` | 同梱registryの公式モジュール。registryが同梱するものだけを利用可能とし、設計書§22.5が計画するがまだ同梱しないもの（P1の ai・billing・queue、未同梱のP0）は `available: false`・`unavailableReason: "not-in-bundled-registry"` で明示する。queryは英数字・空白・`-`・`_` の64文字まで。プロジェクト外でも動く |
| `kata add <module>[@<version>] --dry-run` | 同梱registryとmodule lockからモジュールと依存を解決し、追加計画（導入順、置くファイルごとのpreimage／postimage hash、統合点、依存、migration、秘密の名前、前提にするファイルのhash）とplanDigestを出す。同じプロジェクト状態なら同じ計画・planDigest。循環・coreCompatibility不一致・未知のモジュール・capabilityの競合・危険な対象（symlink等）は理由つきで2、置くファイルが別内容で既にあれば競合3、同じ版の導入済みはno-op（already-applied、0）、lockが読めなければ5（recovery-pending）。何も書き込まない。`--dry-run` なしは `kata/apply-not-available`（2。適用はE32-03）。エンジンの規則は `packages/module-engine/README.md` |
| `kata init [directory] [--name <name>] [--no-git] [--dry-run]` | CLIに同梱し固定したcoreテンプレート（`packages/starter` の写し）を、空または未作成のディレクトリへ置く。テンプレート版とhashを `.studio/core.json`、coreVersionを `.studio/modules.lock.json` に記録し、Gitリポジトリを作る（既にGit管理下か `--no-git` なら作らない。コミットはしない）。何かあるディレクトリは競合3で何も変えない。`..`・symlink・既存kataプロジェクトの中・親が無い場合は2。ネットワーク・依存のinstallをしない（次に利用者が `npm ci`）。詳細は下の「`kata init`」 |
| `kata list` | `.studio/modules.lock.json` の導入履歴・版と、導入時hashと実ファイルの比較（drift）。lockが無ければcoreだけ。何も書き込まない |
| `kata doctor` | runtime（Node.jsとengines.node、TypeScript 7・Wranglerの導入版と固定版、Python）・設定（package.json・wrangler.jsonc・drizzle.config.ts）・lock（modules.lock・core.json・package-lock）・ローカルDB（適用済み・未適用migration。読めなければunknown）・秘密（名前とset／unsetだけ）の読み取り診断。errorがあれば2、無ければ0。詳細は下の「`kata doctor`」 |

- **共通枠**（`src/main.ts`）: 引数解析 → 同梱registryの自己検証 → コマンド → 結果の正規化 → JSON／人間向け表示 → 終了コード。各コマンドは `src/commands/<name>.ts` の1ファイルで `command`（`defineCommand`、`src/cli/command.ts`）をexportし、共通枠が自動で登録する。コマンドの追加で `main.ts` を編集しない。ファイル名は契約の `COMMANDS` の名前に限る。
- **`--json`**: stdoutに `CommandOutputSchema` と各コマンドの厳格な `data` スキーマ（`SearchDataSchema`・`ListDataSchema`・`DoctorDataSchema` 等）の両方に合格したJSONを1つだけ出す。自分の出力が契約に合わなければ、dataを外した internal-error に置き換える。stderrにはJSONモードでは何も出さない（人間向けモードでは診断を出す）。値・ファイル内容・絶対パス（利用者名を含みうる）を出さない。誤ったオプションの値（`--token=...`）や不正なqueryも出力に繰り返さない。
- **契約に無い名前**（`kata frob`）はJSONで表せないため、stdoutを空にし、stderrに案内を出して終了コード2。契約にあるがこの版に無いコマンド（`kata check` 等）は `kata/command-not-available` の invalid-input（2）をJSONで返す。
- **プロジェクトの判定**: 作業ディレクトリから上へ、`.studio/modules.lock.json`（種類を問わない。壊れたlockを見逃さないため）か、`@katastudio/cli` を dependencies／devDependencies に持つ `package.json` があるディレクトリ。`.git` のあるディレクトリで探索を止める。見つからなければ `kata/not-a-project`（2）。
- **revision**: プロジェクトでGitを読む（HEADと未コミット変更の有無）。プロジェクトの `.git/config` が名前を挙げるプログラムを動かさないため、`--no-optional-locks`（indexを書き換えずフックも動かない）・`core.fsmonitor=false`・全てのcontent filter（`git config --get-regexp '^filter\.'` で見つけた名前）の clean／smudge／process を空にし required=false（`GIT_CONFIG_COUNT` で渡す。Git 2.31未満では `dirty` をnull）・`--ignore-submodules=all`（submoduleの設定を読まない。submodule内の変更は数えない）・`GIT_NO_LAZY_FETCH=1` で実行する。filterを外すため、filterが正規化するファイルは変更ありと出ることがある。Git外・コミット前・Gitが無ければnull。
- **ネットワーク・Studio API・Claude Codeを使わない**（§22.2、ADR-050）。

### 同梱registryの自己検証（ADR-023）

同梱registryは `registry/`（`index.json` と `<name>/<version>/manifest.json`・`templates/`・`integration/`）。全コマンドが最初に検証する: `index.json` のsha256が `src/registry/pinned.ts` に固定した値と一致、各manifestのsha256が索引と一致しスキーマに合格、manifestのname・versionが索引と一致、各テンプレート・統合点payloadのsha256がmanifestと一致、そしてそれ以外の項目（索引に無いモジュール・版・ファイル、symlink）が無いこと。registryを差し替えるオプション・環境変数・URLは無い（テストはプロセス内の注入だけを使う）。

失敗は `kata/registry-integrity` の internal-error（終了コード1）とする。改変されたregistryはkataの導入物の破損で、プロジェクトについての判定ではないため（ADR-023 (5) の「1はプロジェクトについての判定と区別する」）。4（検証失敗）はプロジェクトの検査に残す。CLIの再導入で直る。

registryを変更したら `npm run pin:registry -w @katastudio/cli` で固定値を更新する（`-- --check` で検査だけ）。現在の同梱registryはモジュール0件（公式モジュールはE33-01〜03で追加する）。

### `kata init`（E32-06、ADR-021・ADR-023）

- **coreテンプレートの同梱**: `core/core-template.json` は `packages/starter` のGit管理下の全ファイル（1ファイル1行のJSON。パス・sha256・本文）。そのsha256を `src/core/pinned.ts` に固定し、`kata init` の最初に、固定値・スキーマ・各ファイルのsha256・`treeSha256` を照合する（失敗は `kata/core-template-integrity` の1）。別のテンプレートを指す引数・環境変数・URLは無い。ディレクトリのまま同梱しないのは、`npm pack` が `.gitignore`・`.npmrc` を落とすため（npm 11.20.0 で実測）と、リポジトリのESLint・tsc・Vitestが写しを2つ目のstarterとして扱うため。
- **来歴**: `treeSha256` は `cd packages/starter && git ls-files -z | LC_ALL=C sort -z | xargs -0 sha256sum | sha256sum` と同じ値（`sha256sum` の一覧のsha256）。`test/core-template.test.ts` が写しと `packages/starter` の一致・固定値を検査するので、同じコミットのCLIとstarterはずれない。**starterを変えたら `npm run pin:core -w @katastudio/cli`**（`-- --check` で検査だけ）で写しと固定値を更新してコミットする（実行ビット・UTF-8でないファイル・symlinkは拒否する）。coreの版はstarterの `package.json` の version。
- **計画**: テンプレートの全ファイル（プロジェクト名を `package.json`・`package-lock.json`〔2か所〕・`wrangler.jsonc` の `"name"` に入れたもの）と `.studio/core.json`・`.studio/modules.lock.json` を、ファイルごとのpostimage sha256とともに `changes` に出し、planDigest（module-engine の canonicalJson のsha256。種類・テンプレートの版とhash・プロジェクト名・Gitの扱い・ファイル一覧）で束ねる。同じ入力なら同じ計画。`--dry-run` は計画だけを出し何も書かない。
- **配置**（`src/core/place.ts`）: 対象と同じボリュームの新しい `.kata-init-<乱数>` に全ファイルを排他作成（`wx`）で書き、読み直してsha256を照合してから、未作成の対象には1回の rename（原子的。対象が空でないディレクトリになっていれば失敗）、空の対象（作業ディレクトリのinodeを保つ）には最上位の項目ごとに上書きしない移動（ファイルは link＋unlink、ディレクトリは名前が空いていることを確かめて rename）を行う。失敗したら自分が動かした項目だけを戻して `.kata-init-*` を消す。途中で作られた利用者のファイルは残し、競合（3）とする。module-engine の apply（E32-03、`.studio/txn/` のstagingとjournal）を使わないのは、それが既存プロジェクト向けでpreimageの退避とjournalを前提にし、initにはプロジェクトもpreimageも無いため。残余リスク: 空の対象への移動の途中で kill・電源断があると、一部の項目と `.kata-init-*` が残る（再実行は空でないため競合になり、上書きはしない）。
- **プロジェクト名**: `--name`、無ければディレクトリ名を、NFKC→小文字→英数字以外の連続を `-`→前後の `-` を除く→63文字、に正規化する（`My App! (2)` → `my-app-2`）。使える文字が無ければ（日本語だけ等）`kata-app`。変えたときは info の `kata/project-name-normalized`。名前はJSONの文字列値としてだけ書き、シェル・コードに渡さない。制御文字・214文字超の `--name` は2。
- **出力**: 絶対パス・ディレクトリ引数を出さない（出すのは正規化したプロジェクト名だけ）。競合では既存の項目名（最大100件）と通常ファイルのsha256を `conflicts` に出す。
- **操作ログ**: 作ったプロジェクトの `.studio/logs/operations.jsonl` に init 自身の記録を最初の1行として書く（`CommandResult.createdProjectRoot`）。dry-run・競合などプロジェクトができなかった実行は、プロジェクトの外なので記録しない（ADR-030）。
- `init` は計画を作るコマンド（`PLANNING_COMMANDS`）に加えた: ok・planned・conflict では planDigest を必ず返し、`--dry-run` を持つ。

### `kata list` の判定

| 状態 | status | 終了コード |
|---|---|---|
| lockが無い | ok（coreだけ。coreの版はnull。テンプレート版の記録はE32-06） | 0 |
| driftあり（変更・削除・通常ファイルでない〔symlinkは辿らない〕） | ok＋`kata/drift` の警告。ファイルは変更しない | 0 |
| lockにあるモジュールが同梱registryに無い（name・version・manifest sha256） | incompatible＋`kata/unrecognized-module` | 2 |
| lockが読めない（JSONでない、UTF-8でない、スキーマ不合格、通常ファイルでない、8MiB超） | recovery-required＋`lock/*`。`recovery` に lock を `foreign` として載せる。値もlock中のキーも出さない: パスは配列の添字とスキーマの欄名だけ（それ以外のキーは `<key>`）、未知のキー・不正なキーは固定の文言 | 5 |

共有ファイル（ownership shared）は、そのパスを最後に記録したモジュール（installSeqが最大）のhashと比べる。統合点の編集（integrationEdits）はアンカーの形がエンジン（E32-03・E32-10）で決まるため比べず、`integrationEdits: "not-checked"` とする。

### `kata doctor`（E32-07、ADR-023 追補(9)）

固定順の12項目を ok・warning・error・unknown・not-applicable で返す（`data.checks`、`data.summary`）。errorの項目ごとに `doctor/<id>` の error、warning・unknownごとに warning の診断を出す。errorが1つでもあれば incompatible（2）、それ以外は ok（0）。

| 項目 | 内容 |
|---|---|
| runtime-node | この Node.js の版を `package.json` の `engines.node` と比べる。比較演算子（`>=`・`>`・`<=`・`<`・`=`、部分版は0で補う）だけを評価し、`^`・`~`・`x`・`\|\|` は unknown |
| runtime-typescript | scripts が呼ぶ `node_modules/@typescript/native/bin/tsc` と導入版を devDependencies の固定版（`npm:typescript@7.x.y`）と比べる。7系でなければ・版違いは error、未導入は warning（`npm ci` 前） |
| runtime-wrangler | 導入版と固定版。版違いは error、未導入は warning |
| runtime-python | `pyproject.toml` が無ければ not-applicable、あれば unknown（プログラムを起動しないため） |
| config-* | `package.json`・`wrangler.jsonc`（JSONC。binding DB の d1_databases と starter の migrations 設定）・`drizzle.config.ts`（defineConfig と dialect sqlite）。無い・構文エラー・形が違えば error。構文エラーの文言にファイルの中身を含めない |
| lock-modules・lock-core | module lock（読めなければ error と `lock/*` の診断）と同梱registryの照合、`.studio/core.json` のテンプレート版と lock の coreVersion の一致 |
| lock-package | `package-lock.json` のルート項目の依存が `package.json` と一致し、lockのモジュールのnpm依存が `package.json` に完全固定版で入っていること |
| database-local | starter の `db:status`（E26-02）と同じ意味: wrangler.jsonc から Miniflare のファイル名を求め、`d1_migrations` と `migrations/` を比べる。未作成は uninitialized（warning）、読めない・位置が決まらない・別のWranglerのDBがあれば unknown（pending は null。「適用するものは無い」としない）。WALのDBの元ファイルに触れないよう、主ファイルと `-wal` をOSの一時ディレクトリへ写して読む。宣言スキーマとの差分・未生成の変更は `npm run db:status` が見る |
| secrets | lockのモジュールの manifest の requiredSecrets を、Wrangler が読むローカルの秘密ファイル（`.dev.vars` があればそれだけ、無ければ `.env`・`.env.local`）の名前と照合する。出すのは名前・必須か・set／unset だけで、値は保持も出力もしない。未設定の名前は `requiredSecrets`（人間向けモードでは `not set:` の行）に出し、文言には件数だけを書く。必須の未設定は error、ファイルが symlink 等で読めなければ unknown |

プロジェクトから読んだ値（engines.node の範囲、版、秘密の名前）は data の欄にだけ入れ、`message` には繰り返さない。どの項目の文言も `SingleLineTextSchema`（1行・200文字以内）に収まり、範囲の区切りは空白だけ（タブ・改行を含む engines.node は使えない範囲として warning）、65文字以上の版は読めないものとして扱う。

doctor 自身はプロジェクト・DBへ書かず、プログラム（npm・Wrangler・drizzle-kit・Python）を起動せず、ネットワークを使わない。書込みは共通枠が全コマンドで追記する操作ログの1行だけ（ADR-030）。

### 操作ログ（E37-06、ADR-030）

プロジェクトの中で `kata <command>` を実行するたびに、`.studio/logs/operations.jsonl`（JSON Lines、0600、Git管理外）へ1行を追記する（`src/oplog.ts`）。項目は operationId・command・秘密除去後の引数・status・exitCode・dryRun・planDigest・時刻・所要時間・呼出元（`KATA_INVOKER=hook` なら hook、`CLAUDECODE=1` なら claude-code、標準入力が端末なら terminal、それ以外は non-interactive）。引数は許可リスト（宣言済みのオプション名、コマンド名、モジュール名、`valueKind: 'digest'` と宣言したオプションの値の16進digest）だけを残し、他（位置引数の16進文字列、未知のオプションの次の語を含む）は `[redacted]` にする。環境変数は記録しない。1 MiBで `operations.1.jsonl` へローテーションする。書けないときは結果を変えずstderrに警告を出す。外部へは送らない。

### テスト

`test/cli/init.test.ts`（E32-06のAT01〜AT03、名前の正規化、配置途中の失敗の注入、パストラバーサル・symlink・入れ子のプロジェクト）、`test/core-template.test.ts`（写しとstarterの一致、固定値、来歴のdigest）。`test/cli/`: `--help` のgolden（`test/fixtures/golden-cli/`。意図した変更は `KATA_UPDATE_GOLDEN=1 npx vitest run` で更新してdiffを確認）、`--json` のgolden（search・list core only・list drift）、受入試験AT01〜AT04、プロジェクト外、壊れたlock 6通り、registryの改変13通り、実binの子プロセス実行（パッケージの写しのregistryを改変して終了コード1）、canary・絶対パスが出力に出ないこと。

## 契約（`@katastudio/cli/contracts`）

| スキーマ | 対象 | 要点 |
|---|---|---|
| `ModuleManifestSchema` | 公式モジュールの `manifest.json` | name、version（semver、build metadata不可）、coreCompatibility（`A`・`>=A`・`>=A <B` のみ）、requires／provides／conflicts、dependencies（npm・PyPIとも完全固定版）、files（source・target・sha256・module×layer）、integrationPoints（固定の統合点ID。対象ファイルはcoreが決める）、migration、skills、requiredSecrets（名前・用途・必須のみ）、externalCapabilities、checks、persistence（§29.5）。全objectがstrict。filesの配置先は大文字小文字を畳んでセグメントごとに比べ、どの深さでも `.git`・`.studio`・`.claude`・`.vscode`・`.idea`・`.github`・`.husky`・`.lefthook`・`node_modules` の中、`.env*`・`.dev.vars*`・`.mcp.json`・`.npmrc`・シェル／Gitの設定、パッケージのmanifest・lockfile（`package.json`・`pyproject.toml` 等。依存は `dependencies` で宣言する）、Gitフック管理の設定を拒否する |
| `ModuleLockSchema` | `.studio/modules.lock.json` | 版、manifest hash、registry（bundled・CLI版・registryCommit）、生成器の版、installSeq、導入revision、dirty導入の印、planDigest、inputs（秘密を除く短い値）、ファイルごとの所有区分と導入時hash、共有ファイルへの構造化した編集、依存、依存解決結果、適用migration。E32-12 §9.3の3-way更新用の項目 |
| `RegistryIndexSchema` | CLIに同梱するregistryの索引 | manifestのパスは `<name>/<version>/manifest.json` に固定し、sha256を持つ。URLの欄は無い |
| `CommandOutputSchema` | 全コマンド共通の `--json` 出力 | schemaVersion、command、operationId、status、exitCode、dryRun、revision、planDigest、diagnostics（ruleId・severity・sourcePath・sourceRange・message）、changes／conflicts／recovery（hashだけ）、data（コマンド固有。形は各コマンドの実装〔E32-05以降〕で固定する。それまではどの深さでも content・env・rows・values・資格情報らしいキーを拒否するだけで、無害な名前の値は検査できない。ADR-025のRISK） |
| `EXIT_CODES`・`STATUS_EXIT_CODE`・`hookExitCode()` | 終了コード表とClaude Code Hookへの写像 | 下表 |

用語は `planDigest` に統一する（設計書§22.2・§24.2の `planHash` は同義で、別の欄を作らない）。

## 終了コード表

| kata | 意味 | status | Hookが返す値 |
|---|---|---|---|
| 0 | 成功 | ok、planned（dry-run）、already-applied | 0 |
| 1 | 内部エラー（未捕捉の例外、同梱registryの自己検証の失敗〔kataの導入物の破損〕を含む） | internal-error | 2 |
| 2 | 入力・非互換（何も変えていない） | invalid-input、incompatible、plan-mismatch | 2 |
| 3 | 競合（利用者のファイルは上書きしていない） | conflict、busy | 2 |
| 4 | 検証失敗（未変更または戻した） | verification-failed | 2 |
| 5 | 復旧必要 | recovery-pending、recovery-required | 2 |

Claude CodeのcommandフックはHookの終了コード2だけをblockingとして扱い、1やその他の非0は処理を止めない（code.claude.com/docs/en/hooks、2026-12-10取得。`docs/planning/research/02-claude-code.md` F-46・F-47）。kataの終了コードをHookにそのまま返すと、検証失敗（4）は素通りし、入力エラー（2）は検査の失敗のように止める。そこで **Hookのハンドラはkataの終了コードを素通しせず、`hookExitCode()` で写像する**: 0だけを0（続行）とし、それ以外（1〜5、表に無い値、異常終了・timeout）はすべて2（block）にして、`--json` のdiagnosticsの要約をstderrに出す（秘密は出さない）。どのHookイベントで使うか、回数上限は ADR-028（E37-01）が決める。

## JSON Schema

`packages/module-registry/schema/manifest.schema.json` はZodスキーマから生成する（`npm run generate:schema -w @katastudio/cli`）。`test/json-schema.test.ts` が生成結果との一致、トップレベルの欄の一致、全objectが閉じていることを検査する。

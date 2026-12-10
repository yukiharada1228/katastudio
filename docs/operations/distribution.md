# 配布物の作成と検証（ADR-053、E32-13）

生成アプリが依存するKataStudio由来のパッケージ（`kata` CLI、module-engine、graph-contract、Analyzer）を、モノレポのworkspaceリンクに頼らず入れるための手順と、その検証結果。決定と理由は ADR-053（`planning/src/adrs.txt`）。

- **npmへは公開しない。** 配布用のpackage.jsonは `private: true` のまま。公開するか、いつ・どの名前で公開するかは所有者の判断（E44-02、ADR-051）。
- **名前は仮。** パッケージ名 `@katastudio/*` とbin名 `kata` は現在のworkspaceの名前をそのまま使う。最終的な名前はADR-051（提案中）で決まり、本手順は名前を変えない。
- 対象はLICENSING.mdの「生成アプリが依存するもの」の行にあり実在するパッケージ。`packages/eslint-plugin-kata` は未作成（`distribution-manifest.json` の `notYetPresent`）。

## 1. 手順

```sh
npm ci --ignore-scripts
npm run build
node scripts/pack-distribution.mjs pack --out dist-pack          # tarball、distribution-manifest.json、SHA256SUMS
node scripts/pack-distribution.mjs check dist-pack               # sha256、MIT全文と著作権表示、PolyForm・Astryx・秘密の不在
node scripts/pack-distribution.mjs verify-app dist-pack --runs 3 # E32-13-AT04 と欠落・改変・オフライン
node scripts/pack-distribution.mjs verify-starter dist-pack      # E32-13-AT01・AT02
node scripts/pack-distribution.mjs verify-scope dist-pack        # 同名のregistryパッケージ（overridesでは防げないこと、check-lockが検出すること）
node scripts/pack-distribution.mjs check-lock <app> --dist dist-pack  # 生成アプリのlockfileの検査（下の「生成アプリでの書き方」）
```

`dist-pack/` はコミットしない（`.gitignore`）。CIの `distribution` ジョブが同じ手順を毎回実行し、JSONの報告・`distribution-manifest.json`・`SHA256SUMS` を成果物 `distribution-reports` として保存する（tarball自体は保存しない）。

### pack の中身

1. 各パッケージで `npm pack` し（package.jsonの `files` の範囲）、モノレポ外の一時ディレクトリへ展開する。workspaceではないため、同梱する依存がルートへhoistされない（`npm pack --workspace` はhoistされた同梱依存を含めない。E16-01）。
2. Analyzer（analyzer-ts・analyzer-db・analyzer-python）は、エンジン `ts6`（`npm:typescript@6.0.3`、ADR-052）を同梱する。registryの `typescript@6.0.3` のtarballを取得し、sha512がルートの `package-lock.json` と一致することを確かめてから `node_modules/ts6` に展開する。同梱する依存は自身の依存を持たないものに限る。第三者のLICENSE（TypeScriptはApache-2.0の `LICENSE.txt`、`ThirdPartyNoticeText.txt`）はそのまま残し、`THIRD_PARTY_NOTICES.md` に名前・版・ライセンス・本文の場所を書く。
3. 配布用のpackage.jsonから、build用の `scripts`・`devDependencies`・`source` のexport条件（`src/` は配布しない）を除き、`bundleDependencies` を書き、`private: true` を保つ。
4. 一時ディレクトリで `npm pack --ignore-scripts` し、sha256とsha512を `distribution-manifest.json` と `SHA256SUMS` に記録する。tarballの時刻はnpmが固定するため、同じ入力から同じsha256になる。

### 生成アプリでの書き方

```jsonc
{
  "devDependencies": {
    "@katastudio/cli": "file:vendor/katastudio/katastudio-cli-0.0.0.tgz",
    "@katastudio/module-engine": "file:vendor/katastudio/katastudio-module-engine-0.0.0.tgz"
  },
  "overrides": {
    "@katastudio/cli": "$@katastudio/cli",
    "@katastudio/module-engine": "$@katastudio/module-engine"
  },
  "scripts": { "kata": "kata" }
}
```

- 生成アプリが入れる全てのKataStudio由来パッケージを、KataStudio由来のパッケージ同士の依存先（例: cli → module-engine `0.0.0`）も含めて直接依存の `file:` に書く。直接依存に書かないと、npmは `@katastudio/module-engine@0.0.0` をregistryへ問い合わせる（実測。今の公開registryでは404で失敗するが、`@katastudio` scopeは未取得で、第三者が登録すればその版が入る）。
- **`overrides` の `$<name>` は防御にならない。** 入れ子の参照を直接依存の版に揃えるだけで、直接依存が欠けているとnpmはoverridesがあってもregistryから解決し、同名の第三者パッケージを入れる（`verify-scope` の実測、下の §2）。
- 防御はlockfileの検査 `node scripts/pack-distribution.mjs check-lock <app> [--dist <dir>]`。package-lock.jsonの全ての `@katastudio/*`（任意の深さ、npm alias、`--dist` では配布manifestの全ての名前）が `file:vendor/katastudio/*.tgz` とintegrity（`--dist` ではmanifestのsha512）に解決され、アプリの直接依存であること、package.jsonがそれらを他の書き方で依存に書いていないことを確かめ、違えば終了コード1。テンプレートと `kata init` へ組み込むIssue（E32-06、E30-01等）で、この検査を生成アプリのCI・検査に入れる（それまでは強制されない。§3）。
- `kata` はnpm scripts（`node_modules/.bin` がPATHの先頭に入る）か `npx --no kata` で呼ぶ。素の `npx kata` とグローバル導入は使わない（下の実測）。
- テンプレート（`packages/starter`）への書き込みと `kata init` がvendorを置く手順は、それぞれのIssue（E32-06、E30-01等）で行う。starterの依存許可リスト（`dependency-allowlist.json`、ADR-031）への追加もそのときに行う。

## 2. 検証結果（2026-12-10）

環境: macOS 26.5（arm64）、Node 26.13.1、npm 11.20.0。基準のcommitは develop の `36efcce` に本ブランチの変更を加えたもの。作業ディレクトリは `os.tmpdir()` の下（モノレポの外）。npmのキャッシュは検証ごとに空のディレクトリ。

### pack・check

| tarball | bytes | entries | sha256（先頭16桁） |
|---|---|---|---|
| katastudio-cli-0.0.0.tgz | 76,347 | 50（`registry/index.json` を含む） | bd5e83cac6d83cba |
| katastudio-module-engine-0.0.0.tgz | 21,709 | 21 | 2dc24891dc20b88f |
| katastudio-analyzer-core-0.0.0.tgz | 17,482 | 11 | a6cc02ae95e7eaca |
| katastudio-analyzer-ts-0.0.0.tgz | 4,554,302 | 166（うち `ts6` 140） | 12148ab03b51cec7 |
| katastudio-analyzer-db-0.0.0.tgz | 4,545,336 | 156（同） | f73fb079e22f5d14 |
| katastudio-analyzer-python-0.0.0.tgz | 4,545,741 | 157（同） | f228270628a66fbc |
| katastudio-graph-contract-0.0.0.tgz | 41,305 | 21 | ebda1c41b00634f6 |

- 同じdistから2回packして `SHA256SUMS` が一致した（再現可能）。表のsha256は本ブランチの最終状態のdistから作った値で、README・コードが変われば変わる。
- `check`: 7件とも合格。LICENSEはLICENSE-MITと同一（MIT全文、`Copyright (c) 2026` の行）、`license: MIT`、`private: true`、PolyForm Noncommercial対象パッケージへの依存なし、KataStudio由来ファイルに「PolyForm」・`@astryxdesign/`・`@stylexjs/stylex`・Figtreeのファイル・秘密らしい文字列・canary・電子メールアドレスなし。同梱の `ts6` はtypescript@6.0.3でLICENSEを持ち、`THIRD_PARTY_NOTICES.md` に記載。

### E32-13-AT04（TS7を `typescript` の名前で持つアプリ）

アプリ: `devDependencies.typescript = "7.0.2"`、`overrides.typescript = "$typescript"`、Analyzer 3つとanalyzer-core・graph-contractを `file:` で依存。`npm install --package-lock-only` でlockfileを作り、`node_modules` を消して `npm ci --ignore-scripts` を3回。

| 回 | `node_modules/.bin/tsc` の実体 | scriptの素の `tsc --version` | 各Analyzerが読む `ts6` | ルートの `node_modules/ts6` |
|---|---|---|---|---|
| 1 | `node_modules/typescript/bin/tsc`（typescript 7.0.2） | Version 7.0.2 | 6.0.3、`node_modules/@katastudio/<analyzer>/node_modules/ts6/` | なし |
| 2 | 同上 | Version 7.0.2 | 同上 | なし |
| 3 | 同上 | Version 7.0.2 | 同上 | なし |

各回、analyzer-tsの `extractImports` がfixture（2ファイル）の辺1本を抽出し、`ENGINE_VERSION` は6.0.3。

対照（`pack --no-bundle`、`ts6` を通常の依存として配布）: 3回とも `.bin/tsc` が `node_modules/ts6/bin/tsc`（6.0.3）、素の `tsc` は「Version 6.0.3」、`ts6` はルートへhoistされた（E16-01の現象の再現）。エンジンは6.0.3のまま。

### Test Plan: edge・failure

| 条件 | 結果 |
|---|---|
| キャッシュ済みで `npm ci --offline` | 成功（`.bin/tsc` は7.0.2） |
| 空のキャッシュで、vendorのtarballを1つ削除して `npm ci` | 失敗（exit 254、`ENOENT`、欠けたtarballのパスを表示） |
| 空のキャッシュで、tarballに1バイト追記して `npm ci` | 失敗（exit 1、`EINTEGRITY`、lockfileのsha512と実際の値を表示） |
| キャッシュ済みで、上の欠落・改変のまま `npm ci --offline`（観察） | 成功。npmのキャッシュはlockfileのintegrityで引かれ、vendorのファイルを読まない。入るのはlockfileが記録したバイト列 |
| `distribution-manifest.json` が無い・載っているtarballが無い | `check`・`verify-*` が明示的に失敗（`tests/ci/pack-distribution.test.ts`） |

### 同名のregistryパッケージ（`verify-scope`、PR #357のレビュー指摘の再計測）

ローカルのregistryが第三者の `@katastudio/module-engine@0.0.0`（THIRD-PARTYの印つき）を返し、他の名前（zod等）はregistry.npmjs.orgへ中継する。`npm install --ignore-scripts` で比べた。

| アプリ | `npm install` | KataStudioの名前へのregistry要求 | lockfileの `node_modules/@katastudio/module-engine` | 入ったもの | check-lock |
|---|---|---|---|---|---|
| CLIだけ直接依存、overridesに `@katastudio/cli`・`@katastudio/module-engine` の両方 | exit 0 | `GET /@katastudio/module-engine` | `resolved: <registry>/same-name.tgz` | 第三者のパッケージ | 失敗（`locked to …/same-name.tgz, not file:vendor/katastudio/*.tgz`） |
| 両方を直接依存（上の書き方） | exit 0 | 0件 | `file:vendor/katastudio/katastudio-module-engine-0.0.0.tgz` | 配布物 | 合格 |

`verify-app`・`verify-starter` のlockfileもcheck-lockに合格した（両コマンドが毎回検査する）。

### E32-13-AT01・AT02（starter）

`packages/starter` のgit管理のファイルをモノレポ外へコピーし、上の書き方でCLIを入れ、`scripts.kata = "kata"` を足した。

- `npm ci --ignore-scripts`: 成功。`node_modules/@katastudio/cli` と `module-engine` はsymlinkでない（workspaceリンクなし）。lockfileは `file:vendor/katastudio/*.tgz` とsha512を記録。
- `npm run typecheck`: 成功。
- registryを、要求を記録するローカルサーバ（第三者の `kata@9.9.9`〔実行すると THIRD-PARTY と出力〕を返し、他は404）にし、PATHの先頭に偽の `kata`（DECOYと出力しexit 42）を置いた状態で:
  - `npm run -s kata -- list --json`: exit 0、`command: list`、`status: ok`、modules `["core"]`
  - `npx --no kata list --json`: 同上
  - `node_modules/.bin/kata` の実体は `node_modules/@katastudio/cli/dist/bin.js`。registryへの要求は0件。偽の `kata` も第三者のパッケージも実行されなかった
- 対照（ローカルに `kata` の無いディレクトリ）:
  - `npx --no kata list --json`: registryへ `GET /kata` を1回送り、「npx canceled due to missing packages and no YES option」でexit 1。第三者のコードは動かない
  - `npx --yes kata list --json`: `GET /kata`（2回）と `GET /kata/-/kata-9.9.9.tgz` の後、第三者の `kata` を実行した
  - npxは末尾の `--version` を自身のオプションとして読み、npmの版を表示する（`npx --no kata --version` → `11.20.0`）。`kata` の版を確かめるときは他の引数を使う

## 3. 残余リスク・未達事項

- 名前（ADR-051）が未決。scope・bin名が変わればtarballの名前と生成アプリの書き方が変わる。
- `@katastudio` scopeは未取得（ADR-051のFIND）。生成アプリが直接依存を1つでも書き漏らすと、npmはregistryの同名パッケージを入れる（overridesでは防げない）。防御は `check-lock` だが、生成アプリのテンプレート・`kata init` へ組み込むまで（E32-06、E30-01等）は強制されない。scopeを公開前に確保するかは所有者の判断（ADR-051、E44-02）。
- Analyzer 3つがそれぞれTypeScript 6を同梱するため、3つとも入れると約23MB×3の展開サイズになる。共通の1パッケージへまとめるかは名前の決定と合わせて再検討する。
- ESLintの検査プラグイン（`packages/eslint-plugin-kata`）は未作成。作成時に `pack` の対象へ自動で入る（LICENSING.mdの行から読む）。
- 欠落・改変の検出は、npmのキャッシュに同じintegrityのものが無いときだけ働く。キャッシュにあればlockfileが記録したバイト列が入るため、改変されたものは入らない。
- 生成アプリのテンプレートへの組み込み、`kata init` でのvendorの配置、starterの依存許可リストへの追加は未実施（E32-06、E30-01等）。
- 検証はmacOS（ローカル）とLinux（CIの `distribution` ジョブ）。Windowsは未検証。
- 第三者の依存（zod等）はnpmのregistryから入る（lockfileのsha512で固定）。それらを配布物に同梱・再配布するかは所有者の判断待ち（LICENSING.md「第三者資産」）で、本手順は同梱しない。

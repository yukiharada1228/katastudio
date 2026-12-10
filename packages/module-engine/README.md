# @katastudio/module-engine

`kata add` のモジュールエンジン。MIT（`LICENSING.md`。生成アプリが依存するもの）。設計書§22.3・§22.4、ADR-023・ADR-024・ADR-040。E32-02では計画側（依存resolver・決定的な追加計画・dry-run用の読取り専用スナップショット・競合検出）を持つ。適用（stage・commit・journal・復旧）はE32-03で加える。

依存はNodeの標準モジュールだけ。`@katastudio/cli` に依存しない（CLIがこのパッケージに依存し、workspaceの循環を作らないため）。入力の型（`ModuleSpec`・`InstalledState` 等、`src/types.ts`）は、CLIが検証済みの契約（`@katastudio/cli/contracts` の manifest・lock・同梱registry）から作る構造的な型で、同名の欄は同じ意味を持つ。

## 構成

| ファイル | 内容 | I/O |
|---|---|---|
| `src/resolver.ts` | `resolveAdd(registry, installed, request)`: requires／provides／conflicts／coreCompatibility の解決、循環検出、導入順、installSeq | なし（純粋関数） |
| `src/plan.ts` | `buildAddPlan(registry, installed, resolution, snapshot, options)`: 計画とplanDigest、競合・拒否の判定 | なし（純粋関数） |
| `src/snapshot.ts` | `takeSnapshot()`: 計画が読む・書くパスの状態（無い／通常ファイルとsha256／危険）、package.jsonのnpm依存、registryのテンプレートのsha256 | 読取りだけ |
| `src/add.ts` | `planAdd()`: 解決 → スナップショット → 計画 | 読取りだけ |
| `src/canonical.ts` | キー順を固定したJSONとSHA-256 | なし |
| `src/semver.ts` | semverの優先順位と、制限した範囲（`A`・`>=A`・`>=A <B`）の評価 | なし |
| `src/paths.ts` | エンジンが常に適用する最低限のパス規則（構文、`.git`・`.studio`） | なし |

## 解決の規則（resolver）

- capabilityは core（`core`・`database`）、導入済みモジュール、同じ計画で追加するモジュールのいずれかが満たす。足りないcapabilityは、それを提供する registry のモジュールが1つだけなら追加し、2つ以上なら `ambiguous-provider` で拒否する（推測しない）。
- 提供するモジュールを必要とするモジュールより先に並べる（導入順）。自分自身に戻る依存は `dependency-cycle` で、循環の経路を示して拒否する。
- 版の指定が無ければ、coreの版を範囲に含む最も高いリリース（pre-releaseを除く）を選ぶ。指定があればその版だけを使う。coreの版が範囲外なら `core-incompatible`。lockが無くcoreの版が分からなければ `core-version-unknown`（推測しない。`kata init`〔E32-06〕がlockに版を記録する）。
- 1つのcapabilityを提供するのは1つだけ。追加・導入済みのどちらかが `conflicts` に挙げるcapabilityを他方が提供すれば `capability-conflict`（双方向）。
- 同じ版の再追加は no-op の計画（`alreadyInstalled: true`）。別の版が導入済みなら `version-installed`（版の変更は `kata update`、P1）。
- 導入済みモジュールは名前・版・manifest SHA-256 がregistryと一致しなければならない（提供するcapabilityはmanifestからしか分からないため）。
- 走査はすべて整列した順で行い、registryの索引・lock・capabilityの並びの順に結果が依存しない（性質試験 200通り）。

## 計画（plan）

`kata.add-plan`（schemaVersion 1）。`planDigest` は `planDigest` 以外の全体をキー順固定のJSONにしたSHA-256（ADR-024 (1)、`spikes/e32-12/lib/plan.mjs` の方式）。dry-runはこのオブジェクトの表示で、適用（E32-03）は同じオブジェクトを消費し生成器を再実行しない。

| 欄 | 内容 |
|---|---|
| `modules` | 追加するモジュール（導入順、installSeq、理由、各requiresを満たすもの） |
| `changes` | モジュールが置くファイル（パス順）。`preimageSha256: null`（存在しないこと）と `postimageSha256`（テンプレートのsha256）、どのモジュール・テンプレートか |
| `unchanged` | モジュールが置くファイルのうち、テンプレートと同じ内容で既にあるもの（パス順）。書かないが、どのモジュール・テンプレートかを持ち、適用時にそのモジュールのファイルとしてlockに記録する。hashは `reads` にもある |
| `conflicts` | 置くパスに別内容のファイルが既にある（`expectedSha256: null`、`actualSha256`）。競合のある計画は表示するだけで適用しない |
| `integrationEdits` | 統合点の編集（点・対象・payloadのsha256）。対象ファイルのpreimageは `reads` にある。編集後の内容（アンカーの形）はE32-03で計算する |
| `dependencies` | npm（package.jsonに無い `add`／同じ版が既にある `present`）とPyPI |
| `migrations`・`requiredSecrets`・`externalCapabilities` | manifestの宣言（秘密は名前だけ） |
| `reads` | 書かないが前提にするパスとsha256（null: 存在しないこと）。package.json、module lock、統合点の対象、既に同じ内容があるファイル |
| `baseRevision` | 計画時のHEAD |

拒否（計画を作らない）:

| code | 状況 | CLIのstatus |
|---|---|---|
| `unsafe-target` | 対象パスがsymlink（どの祖先でも）、通常ファイルでない、祖先がディレクトリでない、ディスク上の名前と大文字小文字・Unicode正規化だけ異なる、構文・禁止場所の規則に反する | incompatible（2） |
| `target-collision` | 2つのモジュールが同じパス（大文字小文字を畳んで）を置く、導入済みモジュールがlockに記録したパスを置く、置くパスの一方が他方（またはlockが記録したパス。ディスクから消えていても）の祖先になる（ファイルとディレクトリの衝突） | incompatible（2） |
| `integration-point-missing` | 統合点の対象ファイルが無い | incompatible（2） |
| `dependency-version-conflict` | 追加するモジュール同士、またはpackage.jsonの宣言と版が異なる（範囲も一致しない扱い。プロジェクト側の版は出力しない） | incompatible（2） |
| `package-json-unreadable` | npm依存があるのにpackage.jsonが無い・読めない | incompatible（2） |
| `source-hash-mismatch` | registryのテンプレート・payloadのsha256がmanifestと一致しない | internal-error（1） |

## 読取り専用であること

`snapshot.ts` はディレクトリの一覧、`lstat`、`O_NOFOLLOW` で開いた通常ファイルの読取りだけを行い、書込み・作成・rename・ロック・プロセス起動・ネットワークを行わない。Gitのrevisionは呼び出し側（CLI。optional lockを取らず、Gitの設定が名前を挙げるプログラムを動かさない）が渡す。パスは根から1セグメントずつ辿り、各セグメントがディスク上の名前と完全に一致することを求める（docs/spikes/E32-12.md §3.1）。

## テスト

`npm test`: resolverの拒否（循環・core不一致・未知・曖昧・未充足・競合・導入済み・未知の導入済み・coreの版不明）、決定性の性質試験（registry・依存の並びを入れ替えた200通り）、golden計画（`tests/fixtures/module-plans/`。意図した変更は `KATA_UPDATE_GOLDEN=1 npx vitest run` で更新しdiffを確認）、競合の性質試験（100通り）、registryのhash不一致、symlink・祖先のsymlink・大文字小文字の衝突・traversal等の負例、計画前後でプロジェクトとregistryの木（内容・mode・mtime・ctime）が一致すること、書込み不可のプロジェクトでも計画できること。

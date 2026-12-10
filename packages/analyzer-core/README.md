# @katastudio/analyzer-core

Analyzer共通の決定性ハーネス。安定したファイル列挙とrevision hash、golden比較（正規化・差分表示・更新手順）、訪問順を変えた反復比較を提供する。MIT（`LICENSING.md`。生成アプリが依存するもの）。Issue E13-02、設計書§10・§10.4、ADR-014。

依存は `@katastudio/graph-contract`（MIT）だけ。パス規則（`pathProblem`・`toContractPath`）、文字列順（`compareStrings`）、`RevisionSchema`、envelopeの検証と正規形（`validateEnvelope`・`serializeEnvelope`）は契約側のものを使い、ここで定義し直さない。対象コードはファイルとして読むだけで、import・実行しない。

## revision hash（ADR-014）

```ts
import { computeRevision, revisionOfFiles } from '@katastudio/analyzer-core';

const r = computeRevision(projectRoot);            // 作業ツリーを列挙してhash（未コミットの変更を含む）
const p = revisionOfFiles(projectRoot, program.getSourceFiles().map((f) => f.fileName)); // tsconfigのProgramのファイル集合
r.revision; // 'sha256:<64桁>'。envelopeの revision に入れる
r.partial;  // true なら status: partial（上限超過・読めない名前など）
r.stable;   // false なら解析中にファイルが変わった。計算し直す（§10）
```

hashするバイト列（`REVISION_FORMAT = katastudio-revision-v1`）:

```
katastudio-revision-v1\n
f <内容のsha256> <path>\n     各ファイル（pathのUTF-16コード単位順）
s <reason> <path>\n           辿らなかった・列挙から外したエントリ（symlink等）
p <code> <path>\n             問題（契約のパスにできない名前など）
limit <maxFiles>\n            ファイル数の上限で打ち切ったときだけ
```

- パスはプロジェクト相対のPOSIX形式・NFC（契約の `RelPathSchema`）。macOSがNFDで返す名前もNFCにしてからhashする。チェックアウト先の絶対パス、列挙順、OS、mtimeはhashに入らない。
- 内容は生のバイト列でhashする（改行コードを正規化しない。1バイトの変更でrevisionが変わる）。fixtureはルートの `.gitattributes` で改行変換を止めている。
- 同じrevisionなら、Analyzerへの入力（ファイル集合と内容、辿らなかったエントリ、問題）が同じ。Analyzerの版・設定は `analyzerVersion` 側で区別する。

## 列挙の方針（`enumerateFiles`）

| 対象 | 扱い |
|---|---|
| `.git`・`node_modules`・`dist`・`build`・`coverage`・`.wrangler`・`.turbo`・`.vite`・`.cache`・`__pycache__`・`.venv` 等 | 無視（列挙もhashもしない。`DEFAULT_IGNORED_DIRECTORIES`） |
| `.DS_Store`・`Thumbs.db`・AppleDouble（`._*`）・`*.tsbuildinfo` | 無視（E13-03で、macOSのtarが作る `._*.ts` がLinuxでだけ出力を変えた） |
| `.env`・`.env.*`（`.env.example` を除く）・`.dev.vars*` | 無視。秘密はhashにも入れない（短い秘密は内容hashから総当たりで戻せるため） |
| symlink（ファイル・ディレクトリ・プロジェクト外・リンク切れ） | 辿らない。`skipped`（reason `symlink`）に載せ、リンク先は読まない |
| ルート自体がsymlink（macOSの `/tmp`・`/var` 等） | 利用者が選んだディレクトリとして1度だけ実パスに解決し、その下のsymlinkは辿らない |
| 同じディレクトリで大文字小文字（またはUnicode正規化）だけが異なる名前 | 全部を `skipped`（reason `case-collision`）。契約が拒否し、大文字小文字を区別しないFSで曖昧なため |
| 契約のパスにできない名前（`:`・`\`・制御文字等） | `problems`（`invalid-path`、名前はJSONエスケープ）。推測で別名にしない |
| FIFO・socket等 | `skipped`（reason `special`） |
| バイナリ（先頭8000バイトにNUL。gitと同じ判定） | hashする。`kind: binary` |
| `maxFileBytes`（既定1MiB）を超えるファイル | hashする（変更でrevisionが変わる）。`kind: huge`。Analyzerは解析せず skipped とする |
| `maxFiles`（既定20000）を超えるファイル数 | 正規の走査順で打ち切り、`limitExceeded`・`partial`。どのファイルを残すかも決定的 |
| `maxDepth`（既定64）より深いディレクトリ | `skipped`（reason `depth-limit`）、`partial` |

- `revisionOfFiles`／`fileSetFromPaths` に渡したパスも同じ方針: ルート（またはその実パス）からファイルまでの各ディレクトリをlstatで確かめ、symlinkのディレクトリを経由するパスは読まずにそのリンクを `skipped`（`computeRevision` と同じエントリ）に載せる。呼び出し側が実パスを渡すことには依存しない（TypeScriptは `preserveSymlinks` でリンクのパスを返す）。ファイルはO_NOFOLLOWで開き、開いた後のfstatでlstat時と同じファイルかを確かめる。確認と読み込みの間に親ディレクトリを差し替える競合は残る（Nodeの同期APIでは閉じられない）。
- `.gitignore` は読まない。TypeScriptのAnalyzerは、独自の走査でなくtsconfigのProgramのファイル集合を `revisionOfFiles` に渡す（E13-03 §7）。
- 走査順は、各ディレクトリの名前をNFCにしてUTF-16コード単位順に並べた深さ優先。`readdir` の返す順（FS依存）には依存しない（試験は `reorder` で逆順・乱順を与えて確かめる）。
- 上限の既定値はこのハーネスの暫定値で、解析の時間・ファイル数・メモリの上限はE17-01で実測して決める（推測）。

## golden比較

```ts
import { checkGolden, formatEnvelopeGolden, formatGolden, goldenUpdateRequested } from '@katastudio/analyzer-core';

checkGolden(formatEnvelopeGolden(envelope), goldenPath, { update: goldenUpdateRequested() });
```

- `formatGolden`: キーをUTF-16コード単位順に並べ、`undefined` を除き、CRLFをLFにし、`roots` の絶対パスを `<root>` に置き換えた2スペースJSON。配列の順はAnalyzerが正規化する（ここでは並べ替えない）。
- `formatEnvelopeGolden`: graph-contractで検証してから `serializeEnvelope` の正規形で出す（不正なenvelopeはgoldenにできない）。
- `checkGolden`: 不一致なら `GoldenMismatchError`（unified diffと更新手順を含む）を投げる。goldenが無い場合も失敗する。改行コードは両側でLFに揃えて比較する。
- `diffLines`: `--- expected`／`+++ actual`／`@@ -l,n +l,n @@` 形式の差分。大きすぎる入力（行数の積が400万超）は変化した範囲をまとめて表示する。

### 更新手順

1. 出力を変える変更を入れる。
2. `UPDATE_GOLDEN=1 npm test --workspace packages/analyzer-core`（または対象のAnalyzerのworkspace）を手元で実行する。更新は `UPDATE_GOLDEN=1` の明示指定のときだけで、`CI` が設定されていると `goldenUpdateRequested` が例外にする。
3. goldenの差分をレビューし、意図した変化だけであることを確認してコミットする。

## 訪問順の決定性（`checkVisitOrderDeterminism`）

`spikes/e13-03/run-all.mjs` の方法を移した。実行 `i` の訪問順は sorted・reverse・`shuffle:<i>`（seed固定のmulberry32）の繰り返しで、既定10回の出力のsha256が全て一致することを確かめる。Analyzerは毎回キャッシュなしで解析し直す。

## 試験

- `test/revision.test.ts`: 列挙順・チェックアウト先に依らないrevision（AT01）、1バイトの変更でrevisionが変わる（AT02）、NFD名、symlink（ファイル・ディレクトリ・プロジェクト外・リンク切れ）、大文字小文字の衝突（区別するFSでだけ実行）、バイナリ・巨大ファイル、既定の無視規則と秘密ファイル（canaryが結果に出ない）、ファイル数・深さの上限による部分結果、契約にできない名前、Programのファイル一覧からのrevision（symlinkの親ディレクトリ・ファイル自体のsymlink・symlinkのルート）
- `test/golden.test.ts`: goldenとの不一致が差分つきで失敗する（AT03）、CRLF、goldenが無い場合、明示フラグでだけ更新・CIでは拒否、差分の形式、envelopeの正規形
- `test/fixtures-determinism.test.ts`: `tests/fixtures/analyzer/` の§10.4の13件が、10通りの訪問順で同じ列挙・revisionになり、`revisions.golden.json` と一致する。CIの `determinism` ジョブがUbuntuとmacOSでこのファイルと `revision.test.ts` を実行する（`npm run test:determinism`）

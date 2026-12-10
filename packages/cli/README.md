# @katastudio/cli

`kata` CLI。MIT（`LICENSING.md`。生成アプリが依存するもの）。現時点では契約（`src/contracts/`）だけを持ち、コマンドの実装は E32-05 以降。Issue E32-01、ADR-023・ADR-025、設計書§22.2・§22.3・§29.5・§29.8。

依存は `zod@4.6.7` だけ。契約はデータの形だけを定め、I/Oをしない。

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
| 1 | 内部エラー（未捕捉の例外を含む） | internal-error | 2 |
| 2 | 入力・非互換（何も変えていない） | invalid-input、incompatible、plan-mismatch | 2 |
| 3 | 競合（利用者のファイルは上書きしていない） | conflict、busy | 2 |
| 4 | 検証失敗（未変更または戻した） | verification-failed | 2 |
| 5 | 復旧必要 | recovery-pending、recovery-required | 2 |

Claude CodeのcommandフックはHookの終了コード2だけをblockingとして扱い、1やその他の非0は処理を止めない（code.claude.com/docs/en/hooks、2026-12-10取得。`docs/planning/research/02-claude-code.md` F-46・F-47）。kataの終了コードをHookにそのまま返すと、検証失敗（4）は素通りし、入力エラー（2）は検査の失敗のように止める。そこで **Hookのハンドラはkataの終了コードを素通しせず、`hookExitCode()` で写像する**: 0だけを0（続行）とし、それ以外（1〜5、表に無い値、異常終了・timeout）はすべて2（block）にして、`--json` のdiagnosticsの要約をstderrに出す（秘密は出さない）。どのHookイベントで使うか、回数上限は ADR-028（E37-01）が決める。

## JSON Schema

`packages/module-registry/schema/manifest.schema.json` はZodスキーマから生成する（`npm run generate:schema -w @katastudio/cli`）。`test/json-schema.test.ts` が生成結果との一致、トップレベルの欄の一致、全objectが閉じていることを検査する。

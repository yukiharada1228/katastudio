# @katastudio/skills

KataStudioの生成アプリに同梱するAgent Skills。

- `upstream/`: [engineering-video-skills](https://github.com/yukiharada1228/engineering-video-skills) の固定commit（`scripts/skills/upstream.json`）から、`skills/` 配下の全Skillと `LICENSE` を**無改変で**複製したもの。ライセンスは `upstream/LICENSE`（MIT。参照した動画・字幕・スライド等の第三者資料は対象外）、通知文は `upstream/NOTICE.md`。再配布の条件は `docs/legal/skills-redistribution.md`（E01-08）。
- `manifest.json`: Skill ID、各ファイルのsha256、上流commit、ライセンス、出典。
- このパッケージのうちKataStudioが作成した部分（manifest、README、今後追加するStudio固有Skill）は `LICENSE`（MIT）。

`upstream/` は手で編集しない。更新は `node scripts/skills/sync-upstream.ts`（固定commitを変える場合は `scripts/skills/upstream.json` を更新し、E01-08の検査を再実行してから）。`npm run check:skills` が、配置物とmanifestの一致を検査する。

## 検査器 `bin/verify.mjs`（MIT）

`node bin/verify.mjs [--dir <dir>] [--expect-commit <sha>] [--json]` は、ビルド不要・依存なし（Node組込みモジュールのみ）で配布集合を検査する。生成アプリのCIでも使える（組込みの判断はE34-00）。検査項目: manifestの欠落・破損、Skill ID集合の一致（欠落・余剰・重複）、各ファイルのsha256とサイズ、manifestにない余剰ファイル、`LICENSE`・`NOTICE.md` の存在、SKILL.mdのfront matter（[Agent Skills仕様](https://agentskills.io/specification)の `name`・`description` 制約、2026-12-09取得）、SKILL.mdからの相対リンク先の存在、`references/*.md` の出典URL、symlink・特殊ファイル・実行属性・path traversal、秘密らしき文字列（一致した文字列は出力しない）。終了コードは0（成功）、1（検査失敗）、2（引数誤り）。

固定commitの上流と同一であること（git tree ID）の照合は、上流のpinを持つStudio側の `scripts/skills/sync-upstream.ts --check` が行う。`bin/verify.mjs` はmanifestを基準に照合するため、manifestと配置物を同時に整合的に改変された場合は検出できない。

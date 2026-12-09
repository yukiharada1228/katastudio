# @katastudio/skills

KataStudioの生成アプリに同梱するAgent Skills。

- `upstream/`: [engineering-video-skills](https://github.com/yukiharada1228/engineering-video-skills) の固定commit（`scripts/skills/upstream.json`）から、`skills/` 配下の全Skillと `LICENSE` を**無改変で**複製したもの。ライセンスは `upstream/LICENSE`（MIT。参照した動画・字幕・スライド等の第三者資料は対象外）、通知文は `upstream/NOTICE.md`。再配布の条件は `docs/legal/skills-redistribution.md`（E01-08）。
- `manifest.json`: Skill ID、各ファイルのsha256、上流commit、ライセンス、出典。
- このパッケージのうちKataStudioが作成した部分（manifest、README、今後追加するStudio固有Skill）は `LICENSE`（MIT）。

`upstream/` は手で編集しない。更新は `node scripts/skills/sync-upstream.ts`（固定commitを変える場合は `scripts/skills/upstream.json` を更新し、E01-08の検査を再実行してから）。`npm run check:skills` が、配置物とmanifestの一致を検査する。

# 07. engineering-video-skills の全件搭載・ライセンス・更新方式

調査日: 2026-12-09。調査は読み取りのみ（clone内スクリプト・テスト・install は未実行。統計は scratchpad 側の自作スクリプトでファイルを読んで集計）。
表記: `evs@454e0d9` = `yukiharada1228/engineering-video-skills@454e0d9ff50cc13487eed95929847ced25713acc`。

---

## 1. 確認した事実

### 1.1 リポジトリ構造（evs@454e0d9）

| パス | 内容 | 配布対象か |
|---|---|---|
| `skills/<name>/SKILL.md` | 118件 | 対象 |
| `skills/<name>/references/<videoId>.md` | 191件（全て11文字のYouTube動画ID名） | 対象 |
| `skills/<name>/agents/openai.yaml` | 10件（Codex向け表示メタデータ。`interface.display_name` / `short_description` のみ） | 対象（付属ファイル） |
| `sources/videos.json` (187動画) / `sources/playlists.json` (11リスト) / `sources/notes/*.md` (187件) | 出典の正本 | skills/ の外 |
| `scripts/*.py` 6本、`tests/*.py` 2本 | 取得・検証・導入 | skills/ の外 |
| `docs/*.md` 5本 | 確認記録・対応監査 | skills/ の外 |
| `.github/workflows/validate.yml` | CI | - |
| `LICENSE`, `README.md`, `CONTRIBUTING.md`, `requirements-research.txt`, `.gitignore` | - | - |

- `skills/` 配下は合計 319 ファイル・1,020,214 bytes。内訳は SKILL.md 118 + references 191 + agents/openai.yaml 10。`scripts/` `assets/` を持つSkillは無い。
- **存在しないもの**: `.claude-plugin/marketplace.json`、`plugin.json`、`NOTICE`、git tag（0件）、GitHub release（0件）、Skill単位のversion、Skill単位のLICENSE。（`gh api repos/.../tags`, `/releases` がいずれも長さ0）
- `.gitignore` は `local/`、`__pycache__/`、`.venv/`、`.DS_Store`。`local/raw/<video-id>/` に元動画・字幕・画像を置く運用で Git 対象外（`evs@454e0d9:README.md:176-178`、`CONTRIBUTING.md`）。clone内に `local/` は存在しない。
- symlink: 0件。実行ビット付きファイル: 0件。リポジトリ全体の拡張子は md 503 / py 8 / yaml 10 / json 2 / yml 1 / txt 1 のみで、バイナリ・画像・動画・字幕ファイルは無い。100KB超は `sources/videos.json` のみ（skills/ の外）。skills/ 内の最大ファイルは 7,573 bytes。
- GitHub上は public、fork でない、default branch `main`、最終push 2026-12-02T17:28:45Z。

### 1.2 Skill の件数・ID・frontmatter

- **118件**。ディレクトリ名と frontmatter `name` の不一致 0件、重複 name 0件。
- 全118件の frontmatter は `name` と `description` の2キーのみ（各1行）。`license`、`when_to_use`、`disable-model-invocation`、`allowed-tools` 等は無い。
- name は全て `[a-z0-9]+(-[a-z0-9]+)*` に適合。最長35文字（`deterministic-policy-gradient-check`）。
- description にYAMLを壊す文字列（`: `、行頭の特殊記号、` #`）は0件。全件が日本語（ASCIIのみのdescriptionは0件）。
- 全118件の本文に `DRAFT` 表記がある（上流 `validate.py:33` が必須としている）。README も「現在は全118個ともDRAFT」と明記（`evs@454e0d9:README.md:5`）。

全Skill ID（118件、アルファベット順）:

```
a3c-worker-update-check, actor-critic-update-check, affine-coupling-density-check, ai-code-verification-loop,
arma-shock-dynamics, attention-alignment-design, average-reward-policy-check, basis-coordinate-recovery,
bayes-conditioning, bayesian-latent-model-framing, bayesian-network-assumptions, bellman-backup-check,
bert-task-adaptation, beta-binomial-estimation, black-scholes-model-check, bleu-evaluation-protocol,
boltzmann-joint-model-check, boltzmann-learning-phase-check, brownian-sde-simulation,
categorical-correspondence-scoring, categorical-dqn-projection-check, clean-architecture-boundaries,
cnn-block-tradeoffs, cnn-design-check, contextual-layer-mixing, cors-diagnosis, data-system-design,
database-performance-diagnosis, ddpg-update-check, deep-belief-training-check, deep-rl-objective-framing,
deterministic-policy-gradient-check, diffusion-elbo-training-check, diffusion-process-check,
discounted-policy-value-check, document-vector-inference, double-dqn-target-check, dqn-training-check,
dueling-q-decomposition-check, eigenbasis-operator-check, elbo-objective-check, eligibility-trace-check,
epsilon-delta-proof-check, equality-constrained-stationarity, event-sourcing-consistency,
event-storming-workshop, factor-analysis-vs-pca, frontend-performance-investigation,
functional-domain-modeling, game-policy-value-training, gan-alternating-update-check,
gaussian-graphical-modeling, generative-latent-model-framing, hierarchical-rate-estimation,
in-context-example-design, intrinsic-curiosity-check, ito-integral-transform, kl-divergence-objective-check,
language-model-evaluation, language-model-impact-review, language-model-scaling-plan,
language-model-transfer-plan, legacy-tdd, lexical-search-ranking-diagnosis, linear-recurrence-eigenbasis,
local-app-security-testing, logit-probability-check, matrix-vector-interpretation, microservice-migration,
multibrand-system-integration, multistep-return-check, neural-training-framing,
next-app-router-data-security, next-cache-revalidation, nice-density-transform-check,
noisy-network-exploration-check, oidc-workload-federation-check, optimal-transport-distance-check,
permutation-memory-pretraining, pixel-autoregressive-check, policy-gradient-estimator-check,
policy-value-mcts-check, ppo-clip-update-check, presentation-story-rehearsal, pretraining-comparison-design,
prioritized-replay-check, quality-and-delivery, quantification-discriminant-solver,
quantification-method-selection, react-server-component-boundaries, reinforce-monte-carlo-update,
reinforcement-task-framing, reversible-development-workflow, sem-model-design, sequence-task-framing,
shared-parameter-model-design, similarity-spectral-layout, sparse-attention-tradeoffs,
sparse-document-vector-design, sql-antipattern-review, sqs-lambda-processing, subword-embedding-check,
symmetric-quadratic-decomposition, tabular-mdp-planning, tabular-td-control, tabular-td-prediction,
text-to-text-task-design, transformer-attention-check, translation-decoding-tradeoffs, trpo-update-check,
typescript-boundary-contract-check, vae-reparameterization-check, var-impulse-response-identification,
var-predictive-causality, variational-flow-posterior-check, wasserstein-critic-training-check,
word-embedding-objectives, zero-shot-language-evaluation
```

（機械可読な集計結果: `<scratch>/work/skills.json`）

### 1.3 サイズ分布（自作集計、`work/stats.py`）

| 指標 | 値 |
|---|---|
| description 文字数（Unicode code point） | 合計 9,329 / 最大 113 / 最小 45 / 平均 79.1 / 中央値 78 |
| description UTF-8 bytes | 合計 24,307 |
| name + description 文字数 | 合計 12,370（1件あたり区切り5文字を足すと 12,960） |
| name のみ（+区切り3文字） | 合計 3,395 |
| SKILL.md bytes | 合計 481,682 / 最大 7,311 / 最小 1,694 / 平均 4,082 |
| SKILL.md 文字数 | 合計 200,275 / 最大 3,205 / 平均 1,697 |
| SKILL.md 行数 | 最大 84 / 平均 36 / 最小 18 |
| references bytes | 合計 536,604 / 最大 7,573 / 平均 2,809 |
| Skillあたりファイル数 | 2: 71件、3: 29件、4: 7件、5: 7件、6: 2件、7: 1件、8: 1件 |

description が 1,536 文字や 1,024 文字を超えるものは無い（最大113）。

### 1.4 カテゴリ分布（referencesの動画ID → `sources/videos.json` の所属から集計）

- AIcia Solid Project の11再生リスト由来: **95件**（READMEの記載と一致）。リスト別の延べ数は 強化学習 27、Deep Learning 24、自然言語処理 22、生成モデル 16、線型代数 6、いろんな分析 6、数量化理論 5、時系列 4、ベイズ統計 3、確率微分方程式 3、解析学 3（複数リストに跨るSkillがあり合計は95を超える）。
- 個別動画由来（ソフトウェア工学・Web・インフラ・セキュリティ・プレゼン）: **23件**。clean-architecture-boundaries、legacy-tdd、functional-domain-modeling、event-storming-workshop、microservice-migration、event-sourcing-consistency、sqs-lambda-processing、data-system-design、database-performance-diagnosis、sql-antipattern-review、cors-diagnosis、frontend-performance-investigation、react-server-component-boundaries、next-cache-revalidation、next-app-router-data-security、typescript-boundary-contract-check、oidc-workload-federation-check、local-app-security-testing、ai-code-verification-loop、multibrand-system-integration、quality-and-delivery、reversible-development-workflow、presentation-story-rehearsal。
- つまり全体の約80%（95/118）は、KataStudioが生成するWebアプリ（Hono/tRPC/Drizzle/D1）の開発と直接関係しない数学・統計・ML領域。

### 1.5 スクリプトと検証

| ファイル | 内容 | 外部通信・依存 |
|---|---|---|
| `scripts/validate.py` (57行) | 後述の検査 | stdlibのみ、通信なし |
| `scripts/coverage_audit.py` (111行) | 再生リスト→出典メモ→Skillの対応監査。`--local` で `local/raw` の字幕ハッシュ照合 | stdlibのみ、通信なし |
| `scripts/install.py` (40行) | skills/ を対象ディレクトリへコピー。既定先は `$CODEX_HOME/skills`。`--allow-drafts` 無しでは拒否。既存ディレクトリがあれば全体を中止 | stdlibのみ、通信なし |
| `scripts/add_source.py` (32行) | 動画URLを `sources/videos.json` に登録 | stdlibのみ |
| `scripts/prepare.py` (66行) | `yt-dlp` / `ffprobe` / `ffmpeg` を subprocess で起動 | **YouTubeへ通信、yt-dlp・ffmpeg依存** |
| `scripts/playlists.py` (247行) | `yt-dlp` で再生リスト・動画・字幕を取得 | **YouTubeへ通信、yt-dlp依存** |

- Skill ディレクトリ内に実行スクリプトは**無い**。設計書11.1「Skill付属スクリプトは実行前に監査」の対象は、この固定commitでは0件。
- `validate.py` の検査内容（`evs@454e0d9:scripts/validate.py:6-54`）:
  1. `sources/videos.json` の動画ID重複なし、`playlists.json` のID重複なし・URL形式・所属の整合
  2. `caption_analysis == reviewed` の動画に `sources/notes/<id>.md` がある
  3. 各 `skills/*/SKILL.md` が `---\n` で始まり、frontmatterに `name: <ディレクトリ名>` と `description: ` がある
  4. 本文に `DRAFT` を含む
  5. SKILL.md内の相対リンク先ファイルが存在する
  6. `references/*.md` が1件以上あり、各referenceに `youtube.com/watch?v=<id>&t=<秒>s` があり、IDが登録済みで秒が動画尺内
  7. リポジトリ全体（`local`、`.git`、`.venv` を除く）に `.mp4 .webm .json3 .vtt .srt` が無い
- `validate.py` の弱点（コードを読んだ結果）: name検査は `f'name: {dir}' in front` の部分一致（`validate.py:31`）で、`name: foo-bar` はディレクトリ `foo` でも通る。重複name、name文字種、description長、symlink、path traversal（`../` リンクは `is_file()` が真なら通る）、秘密は検査しない。
- CI（`.github/workflows/validate.yml`）: `python -m unittest discover -s tests` → `validate.py` → `coverage_audit.py` → `install.py --target /tmp/video-skills-check --allow-drafts` と `legacy-tdd/SKILL.md` の存在確認。`permissions: contents: read`。actionは `@v4` / `@v5` のタグ参照（SHA固定ではない）。
- SKILL.md の相対リンクは191件全て `references/` 配下。Skillディレクトリ外を指すリンク（`../`）は0件。
- 191件の `skills/*/references/<id>.md` は全て `sources/notes/<id>.md` とバイト一致（自作比較。上流 `coverage_audit.py:30-31` も同じ検査をする）。同じ出典メモが複数Skillに重複同梱されている（notes 187件に対し references 191件）。

### 1.6 秘密・第三者コンテンツ

- 鍵形式のパターン（PEM秘密鍵ヘッダ、`AKIA…`、`ghp_…`、`sk-…`、`xox[bp]-…`、JWT様文字列）: **0件**。メールアドレス形式: 0件。
- `token|secret|password|api key` の語を含む行は69行あるが、1行ずつは精査していない（ML文脈の token、OIDC Skill 等と推測）。
- skills/ 内の外部URLは youtube.com 2,438件（時刻付きリンク）、arxiv.org 41、web.stanford.edu 26、proceedings.mlr.press 11、nextjs.org 8 ほか公式資料・論文へのリンク。画像埋め込み（`![]()`）は0件。
- references の中身は、登壇者名、動画の要旨1文、時刻リンク＋独自の要約1文の箇条書き、解釈上の限界、確認状態（`legacy-tdd/references/WQRU_BJaVoU.md` で確認）。「時刻は該当話題の導線であり、逐語引用の開始位置ではない」と明記。
- 40文字以上の「」引用は skills/ 全体で2件で、いずれも動画タイトル。字幕全文・スライド転記は見当たらない（全191件を通読したわけではなく、機械的な検査と抜き取り）。
- 各SKILL.mdは「講演の逐語記録ではなく、講演から着想した実務手順」「登壇者の公式Skillや監修済み資料と称さない」と記載（`legacy-tdd/SKILL.md` で確認）。

### 1.7 ライセンス

- `LICENSE`: MIT License、`Copyright (c) 2026 yukiharada1228`。末尾に独自の追記がある:
  > This license applies only to original material in this repository. Referenced videos, captions, slides, books, trademarks and other third-party material remain subject to their respective owners' rights and licenses.
- この追記のため、GitHubのライセンス自動判定は **`NOASSERTION`**（`gh api repos/yukiharada1228/engineering-video-skills` の `license.spdx_id`）。SPDXベースの自動ライセンス検査は MIT と認識しない。
- 著作権者 `yukiharada1228` は、KataStudio作業リポジトリの git user（`yukiharada1228`）と同一アカウント名。
- Skill単位の権利表示・`license` frontmatterは無い。`skills/` だけをコピーすると LICENSE 本文は付いてこない。
- MITの条件は「著作権表示と許諾表示を、ソフトウェアの全ての複製または重要な部分に含める」こと。

### 1.8 Claude Code の現行Skill仕様（公式docs、2026-12-09取得）

**発見場所**（skills「Choose where skills load」）
- Enterprise（managed settings dir）、Personal `~/.claude/skills/<name>/SKILL.md`、Project `.claude/skills/<name>/SKILL.md`、Nested `<subdir>/.claude/skills/`、`--add-dir`、Plugin `<plugin>/skills/<name>/SKILL.md`、claude.aiアカウント同期。
- 同名の優先順位: Enterprise > Personal > Project。**Personal が Project に勝つ**。Plugin skill は `/plugin-name:skill-name` と名前空間化されるので両方ロードされる。
- 名前比較は大文字小文字・空白・不可視文字・全角/ダッシュ異体を同一視する。
- 予約名: フォルダ名 `synced`、`anthropic-skills` および `anthropic-skills:` で始まる名前はロードされない。
- Project の `.claude/skills/<name>` は symlink でもよい（リンク先から読む）。
- Skillディレクトリの変更はセッション中に監視・反映される。出ない場合は `/reload-skills`。

**frontmatter**
- Claude Code では「All fields are optional. Only `description` is recommended」。`name` は省略時ディレクトリ名。認識しないフィールドはエラーなく無視。YAMLがパースできない場合はフィールド無しでロードされる。
- Claude Code docs に name の長さ上限の記載は無い。拒否される文字（ゼロ幅・制御文字、私用領域、双方向制御、連続空白、`<` `>`）の記載のみ。
- Agent Skills 標準（agentskills.io/specification）: `name` 必須・1〜64文字・`a-z0-9-`・先頭末尾ハイフン不可・連続ハイフン不可・**親ディレクトリ名と一致**。`description` 必須・1〜1024文字。SKILL.md は500行未満推奨、本文5,000トークン未満推奨。
- 上流118件は両方の制約に適合（1.2、1.3）。

**skill listing の予算と切り詰め**（skills「Skill descriptions are cut short」、settings-reference、env-vars）
- 「The listing always contains every skill name, but if you have many skills, Claude Code drops some descriptions to fit the listing's character budget」
- 「The budget scales at 1% of the model's context window.」env-vars: 「with a fallback of 8,000 characters」
- 超過時: 「drops descriptions starting with the skills you invoke least」。**名前は全件残り、descriptionだけが落ちる**。settings-reference: 「Claude can still invoke those skills but is less likely to choose one on its own」
- 1件あたり description + when_to_use は 1,536 文字で切り詰め（`skillListingMaxDescChars`、既定 1536）。
- 調整手段:
  - `skillListingBudgetFraction`（settings、Scope: Any file、既定 `0.01`、0超〜1以下）
  - `SLASH_COMMAND_TOOL_CHAR_BUDGET`（環境変数、固定文字数。「Legacy name kept for backwards compatibility」）
  - `skillOverrides`（settings）: `"on"` / `"name-only"` / `"user-invocable-only"` / `"off"`。SKILL.md を編集せずに可視性を変えられる。**Plugin skill には効かない**。
  - frontmatter `disable-model-invocation: true`（description がコンテキストに入らない。ユーザーの `/name` では呼べる）
- 計測手段: `/doctor`（listingのコスト推定と上位寄与）、`/skill-doctor`（v2.1.252以降、Skillごとのコストと使用頻度）、`/context` のSkills行（v2.1.196以降は予算適用後の値）、`--debug` ログに予算超過の警告。
- 「Every skill in the skill listing adds to your context on every turn, whether or not Claude ever uses it.」
- 自動compaction後は、呼び出し済みSkillを直近から各5,000トークン、合計25,000トークンまで再添付。

**Plugin / marketplace**（plugins/marketplace-reference、plugins/loading、plugins/manifest-reference、plugins/org、settings-reference）
- marketplace は `.claude-plugin/marketplace.json`（必須: `name`, `owner`, `plugins[]`。各entryは `name`, `source`）。
- plugin source: 相対パス、`github`（`repo`, `ref`, `sha`）、`url`、`git-subdir`（`url`, `path`, `ref`, `sha`）、`archive`、`npm`、`command`。`sha` は「a full 40-character lowercase commit SHA」。
- marketplace自体を固定するには source の `ref` にフルSHA（Claude Code v2.1.324以降）。
- `plugin.json` は任意。「Without it, Claude Code loads the components it finds in the standard layout」。標準レイアウトの Skills は `skills/<name>/SKILL.md`。plugin.json が無い場合は marketplace entry がmanifestになる。
- plugin skill は `plugin-name:skill-name` で名前空間化。
- プロジェクトの `.claude/settings.json` に `extraKnownMarketplaces` と `enabledPlugins` を書ける。ただし:
  - `extraKnownMarketplaces` は workspace trust dialog 承認後のみ有効。未信頼フォルダや `-p` では無視。
  - 「Setting `enabledPlugins` in the repository doesn't install the plugin.」各人が `claude plugin install <name>@<marketplace> --scope project` を実行する必要がある。例外は local の `directory` / `file` marketplace が相対パス source でpluginを載せる場合。
  - 「Claude Code doesn't scan a project's `.claude/plugins/` directory.」
- git系marketplaceのpluginは `~/.claude/plugins/cache/<marketplace>/<plugin>/<version>/` にコピーされる。version未指定の `github`/`url`/`git-subdir` はcommit SHA先頭12文字がversion。
- auto-update は第三者marketplaceでは既定off。
- コンテナ向け: `CLAUDE_CODE_PLUGIN_SEED_DIR`（読み取り専用のseedディレクトリからmarketplaceとpluginキャッシュをcloneなしで利用）。
- plugin内symlinkはplugin外（marketplace外）を指すとスキップされる。component pathの `..` は拒否。

### 1.9 「ファイルとして存在」と「自動発見される」の差の見積もり

公式の予算は「コンテキストウィンドウの1%、フォールバック8,000文字」。「1%」をトークン→文字へ換算する係数は公式docsに書かれていない。フォールバック値（8,000文字 = 200,000トークン × 1% × 4文字）から **4文字/トークン換算と推測**すると:

| コンテキスト | 予算（推測） | 上流118件のlisting（12,370〜12,960文字） | 結果 |
|---|---|---|---|
| 200K、既定 0.01 | 8,000文字 | 約1.55〜1.62倍 | **超過。descriptionが落ちる** |
| 200K、0.02 | 16,000文字 | 収まる（残り約3,000文字） | Studio固有17件＋bundled skillで余裕は小さい |
| 200K、0.03 | 24,000文字 | 収まる | 余裕あり |
| 1M、既定 0.01 | 40,000文字 | 収まる | 余裕あり |

- 単純にアルファベット順で詰めると 8,000文字に収まるのは約73件（実際の脱落順は「使用頻度の低い順」で、新規プロジェクトでは全件未使用のため順序は未検証）。
- この予算は上流118件だけでなく、Studio固有Skill（設計書の候補は延べ17件）、Claude Code同梱のbundled skill、利用者の Personal skill、plugin skill と共有される（bundled/pluginが同じ予算に入るかはdocsに明記が無く未検証）。
- 文字数予算とは別にトークン消費がある。descriptionは全て日本語で、日本語は1文字あたりのトークン数が英語より多い。12,000文字超のlistingは「1%」の名目（200Kで2,000トークン）を大きく上回る可能性が高いが、**実測していない**。
- 参考観測（統制していない）: 本調査を実行した Claude Code 2.1.332 のセッションでは、利用者の `~/.claude/skills`（168エントリ、上流Skillを含む）に対し、skill listing の後半が名前のみ（description無し）で渡されていた。docsの記述と整合する挙動。

### 1.10 Studio固有Skillとの名前衝突

設計書の候補17件（11.2の13件、24.3の `studio-architecture-generation` `studio-verification-loop`、28.3の `astryx-ui`、モジュール例の `studio-auth`）と上流118件の**完全一致は0件**。上流に `studio`、`astryx`、`kata` で始まる名前は無い。

近い名前（別ID、混同の余地あり）:
- `domain-modeling` ↔ 上流 `functional-domain-modeling`
- `architecture-boundary-check` ↔ 上流 `clean-architecture-boundaries`、`typescript-boundary-contract-check`
- `studio-verification-loop` ↔ 上流 `ai-code-verification-loop`
- `database-migration` ↔ 上流 `microservice-migration`

---

## 2. 根拠となる公式資料（確認日 2026-12-09）

| 資料 | URL |
|---|---|
| Claude Code Skills | https://code.claude.com/docs/en/skills （`.md` を取得。112,260 bytes） |
| Settings reference（`skillListingBudgetFraction`, `skillListingMaxDescChars`, `skillOverrides`, `extraKnownMarketplaces`） | https://code.claude.com/docs/en/settings-reference |
| Environment variables（`SLASH_COMMAND_TOOL_CHAR_BUDGET`, `CLAUDE_CODE_PLUGIN_SEED_DIR`, `CLAUDE_CODE_PLUGIN_CACHE_DIR`） | https://code.claude.com/docs/en/env-vars |
| Create a marketplace | https://code.claude.com/docs/en/plugin-marketplaces |
| Marketplace reference（plugin sources、`sha`/`ref`） | https://code.claude.com/docs/en/plugins/marketplace-reference |
| Plugin manifest reference | https://code.claude.com/docs/en/plugins-reference（manifest-reference へ転送） |
| Plugin loading（cache、version、repository plugin、auto-update） | https://code.claude.com/docs/en/plugins/loading |
| Host a marketplace（symlink） | https://code.claude.com/docs/en/plugins/host-marketplace |
| Manage plugins for your organization（per-repository、seed） | https://code.claude.com/docs/en/plugins/org |
| Agent Skills specification | https://agentskills.io/specification |
| 上流リポジトリ | https://github.com/yukiharada1228/engineering-video-skills |

取得したdocsの写し: `<scratch>/work/docs/`

---

## 3. 参照したリポジトリのcommit SHA

| リポジトリ | 完全SHA | ブランチ | commit日時 |
|---|---|---|---|
| yukiharada1228/engineering-video-skills | `454e0d9ff50cc13487eed95929847ced25713acc` | main | 2026-12-03T02:28:40+09:00（Merge pull request #70） |

- shallow clone（depth 1）。`gh api .../commits/main` のSHAとも一致（2026-12-09時点のmain HEAD）。
- tag・releaseは無いので、固定はcommit SHAでしか表現できない。

---

## 4. 技術的な制約

1. **`.claude/skills/` には名前空間が無い**。フラットなディレクトリで、名前空間（`plugin:skill`）が付くのはplugin skillだけ。「Studio固有Skillは名前空間で分離」（11.1）を `.claude/skills/` で実現する手段は命名プレフィックスの規約しかない。
2. **Personal skill が Project skill に優先する**。利用者の `~/.claude/skills/` に同名Skillがあると、生成プロジェクト側の固定版ではなく個人側が使われる。Studio Sandbox内は制御できるが、Studio外へexportしたプロジェクトでは制御できない（上流の導入手順 `npx skills add … -g` を実行済みの利用者が該当する）。
3. **既定予算（200Kコンテキストで8,000文字と推測）では118件のdescriptionは全ては載らない**（1.9）。名前は全件載る。
4. `skillOverrides` はproject/user/local settingsではSkill名で照合され、plugin skillには効かない。plugin化すると個別の `name-only` 調整ができなくなる。
5. projectの `enabledPlugins` はpluginを自動インストールしない。`extraKnownMarketplaces` はtrust dialog承認後のみ有効で、`-p` では無視される。
6. 上流 `validate.py` は `sources/videos.json` と `sources/playlists.json` を必要とするため、**生成プロジェクトにコピーされた `.claude/skills/` 単体には適用できない**。同期時に上流checkoutに対して実行するしかない。
7. 上流にSkill単位のversion・tag・releaseが無い。更新検知はcommit SHAとファイルhashの差分でしか行えない。
8. MIT条件上、コピー先に著作権表示と許諾表示が必要。`skills/` だけのコピーでは満たせない。
9. GitHubのSPDX判定は `NOASSERTION`。自動ライセンス検査は例外登録が要る。
10. 上流は全件が自己申告で DRAFT。上流の `install.py` は `--allow-drafts` 無しでは導入を拒否する設計。

---

## 5. 未検証事項

- 「コンテキストの1%」のトークン→文字換算係数（4文字/トークンは8,000文字フォールバックからの推測）。文字数の数え方（code point / UTF-16 / bytes）も未確認。日本語descriptionで不利になるかは実測が必要。
- 予算超過時の脱落順（全Skill未使用の新規プロジェクトでどれが落ちるか）。
- bundled skill、plugin skill が同じlisting予算に入るか。
- 118件＋Studio固有Skillを入れた状態の実トークン消費（`/context`、`/doctor`、`/skill-doctor`）。
- 代表タスクで適切なSkillが自動選択されるか。数学・ML系95件がWebアプリ開発タスクで誤発火するか。
- plugin.json の無い上流リポジトリを、KataStudio側marketplaceの `github` source＋`sha` 指定でそのままpluginとしてロードできるか（docsの記述からは可能と読めるが未実行）。
- `CLAUDE_CODE_PLUGIN_SEED_DIR` がCloudflare Sandbox（Containers）イメージで期待どおり動くか。
- `npx skills add`（vercel-labs/skills）の挙動。上流READMEの推奨導入方法だが今回は未実行・未調査。
- shallow cloneのため、過去のcommit履歴に元動画・字幕・秘密が含まれていたかは未確認。
- references 191件の全文通読はしていない（機械検査と抜き取り）。要約が各動画の著作物の翻案に当たるかの法的評価はしていない。
- 登壇者名・チャンネル名の記載に関する権利（氏名表示、パブリシティ）の評価。
- 上流 `validate.py` / `coverage_audit.py` / テストの実行結果（ブリーフの制約で未実行。CIの成否も未確認）。
- 設計書が想定する「固定バージョン」のClaude Codeの版。docsの記述は機能ごとに最低版が異なる（`/skill-doctor` v2.1.252、`/context` の予算適用後表示 v2.1.196、marketplaceのSHA固定 v2.1.324）。

---

## 6. 設計書v0.10との矛盾

| # | 設計書 | 事実 | 種別 |
|---|---|---|---|
| C1 | 11.1「Studio固有Skillは名前空間で分離」、23節相当（L734）「公式モジュール用の追加Skillは上流全件とは別名前空間」 | `.claude/skills/` に名前空間機構は無い。11.2の候補13件のうち10件（`mvp-scope`、`domain-modeling`、`database-migration` 等）はプレフィックスが無く、24.3/28.3の `studio-*` / `astryx-ui` と規則が揃っていない | 設計内不整合＋実現手段の欠落 |
| C2 | 11.1「上流リポジトリ内の検証スクリプトも適用可能な範囲で実行」、AG-04「欠落・改変・出典欠落をCIで検出」 | `validate.py` は上流リポジトリ全体が前提で、生成プロジェクト内のコピーには適用不可。重複ID・symlink・path traversal・秘密は上流スクリプトの検査範囲外 | 適用範囲の限定が必要 |
| C3 | 11.1 は品質状態に触れていない。AG-03/INIT-03 は全件を初期配置 | 上流は118件全てDRAFTで、上流自身が導入時に `--allow-drafts` の明示同意を求める。初心者向けの生成プロジェクトへ既定で全件配置することは、上流の同意ゲートを素通りする | 人間判断が必要 |
| C4 | 11.1「権利・出典・ライセンスを確認して保持」、manifestに「ライセンス・出典」 | Skill単位のライセンス表示は無く、LICENSEはリポジトリ直下のみ。出典の正本 `sources/videos.json` は `skills/` の外。manifestのライセンス欄は全件同一値（MIT＋追記）になり、出典欄は references のファイル名（動画ID）から導出するしかない | manifest仕様の具体化が必要 |
| C5 | 11.1「description予算・切り詰め…を実測」「制限がある場合は公式対応の明示呼び出しや索引を検証し、無断でSkillを削減しない」 | 既定設定（200K）では上流だけで予算を超える見込み（1.9）。公式の対処は `skillListingBudgetFraction` 引き上げ、`skillOverrides: name-only`、`disable-model-invocation`。後2者は上流ファイル非改変で可能なのは `skillOverrides` のみ | 設計は方向として整合。具体策が未定 |
| C6 | 11.1「上流Skillを無断改変しない」、24.3「上流ファイルは改変しない」 | frontmatterで呼び出し制御（`disable-model-invocation`）を付けるには SKILL.md の改変が要る。非改変を守るなら `.claude/settings.json` の `skillOverrides` を使う | 手段の制約 |
| C7 | 11.1「Skill付属スクリプトは実行前に権限・依存・外部通信を監査」 | 固定commitではSkill内スクリプトは0件。監査対象は将来の上流更新時のみ。上流のリポジトリ直下 `scripts/prepare.py` `playlists.py` は外部通信するが配布対象外 | 矛盾ではなく範囲の明確化 |
| C8 | 26節（L688）「README確認済み、固定commitの実ファイル・権利・互換性は要検証」 | 本調査で実ファイルを確認。固定候補は `454e0d9…`。権利面はMIT＋第三者資料の留保 | 解消（法的評価を除く） |
| C9 | 11.4相当（L175）「初期Git commitにはソース、lockfile、migration、Skillsを含め」、L242 `.claude/skills/` に上流全件＋Studio固有 | コピー方式を前提としており、plugin方式・submodule方式は現行の要求文言（AG-03「生成プロジェクトに存在しmanifestと一致」）を満たさない | 方式選択の拘束 |
| C10 | 30節（L1171）「Skill ID…は互換性のため維持」 | 上流IDは安定（ディレクトリ名=name）だが、上流にID安定性の明文規約は無い（CONTRIBUTINGは「判断や利用場面が同じなら既存Skillのreferenceを増やす」程度）。改名・統合が起きた場合の扱いが設計に無い | 更新フローの欠落 |

---

## 7. 推奨する解決方法

### 7.1 配布方式の比較

| 観点 | (a) `.claude/skills/` へ全件コピー | (b) plugin + marketplace（SHA固定） | (c) git submodule / subtree |
|---|---|---|---|
| 再現性 | 高。テンプレートのhashに含まれる | 高（`sha` 固定）。ただし導入時にネットワークとgitが必要。seedで回避可 | submoduleは高。ただし上流全体（scripts、sources）を引き込む |
| AG-03 / INIT-03（生成プロジェクトに存在） | 満たす | **満たさない**（実体は `~/.claude/plugins/cache`） | submoduleは `.claude/skills/` 直下にならず、上流の `skills/` を指すsymlinkか配置変更が要る |
| 更新 | 同期スクリプト＋本人承認＋差分提示（設計どおり） | `claude plugin update`。固定SHAの書き換えで更新 | `git submodule update` / `subtree pull`。初心者には難しい |
| ローカル改変検出 | manifestのhash照合とgit diffで可能 | cacheは利用者が編集しない前提。検出不要だが利用者が編集・所有できない | submoduleはdirty検出可。subtreeは(a)と同等 |
| Studio外での独立利用 | そのまま動く（cloneすれば `.claude/skills/` がある） | 各人が `claude plugin install … --scope project` を実行。trust dialog承認が前提 | submoduleは `--recurse-submodules` が必要 |
| コンテキスト予算 | `skillOverrides` と `skillListingBudgetFraction` をproject settingsで制御可 | `skillOverrides` が効かない。pluginごとの有効/無効のみ | (a)と同じ |
| 名前空間 | 無し（プレフィックス規約） | `engineering-video-skills:<name>` で自動分離。Personalとの同名衝突も回避 | 無し |
| 上流の変更要否 | 不要 | KataStudio側でmarketplaceを持てば上流変更は不要の見込み（未検証） | 不要 |
| Sandbox初期化コスト | 319ファイル・約1MBのコピー | seedをイメージに焼く、または初回clone | cloneに上流全体（約4MB） |

**推奨: (a) を正とする。** 現行要求（AG-03、AG-04、INIT-03、L175の初期Git commit、L734の「Studio SaaSなしでもローカルで利用できる」）を満たすのは(a)だけで、ローカル改変検出と本人承認付き更新も設計どおりに実装できる。(b) はP1以降の任意経路（Studio外の既存プロジェクトへ後付けする手段）として別途検討し、初期版の必須にしない。(c) は採らない。

### 7.2 (a) の具体化

1. **配置**
   - 上流: `.claude/skills/<upstream-name>/`（上流ディレクトリをバイト同一でコピー。`agents/openai.yaml` も含める）。
   - 権利表示: `.claude/skills/` の外、例えば `.claude/skills-upstream/engineering-video-skills/{LICENSE, MANIFEST.json, SOURCES.json}` に置く。LICENSE は上流LICENSEのバイト同一コピー。Skillディレクトリ内に独自ファイルを足さない（上流非改変とhash照合を単純に保つ）。配置パスは `.claude/skills/` 直下に非Skillディレクトリを置いた場合の挙動が未検証のため、Spike S1で確定する。
   - Studio固有: 全て `studio-` プレフィックス（`astryx-ui` は28.3で確定済みなので `studio-` と `astryx-` の2プレフィックスを予約）。11.2の候補10件はプレフィックス付きへ改名するか、例外として列挙するかをADRで決める。
2. **manifest**（1ファイル、決定的な並び順）
   - 上流: `repo`、`commit`（40桁）、`commit_date`、`license_spdx`（`MIT` と `license_note`: 第三者資料の留保文）、`license_file_sha256`。
   - Skillごと: `id`（=ディレクトリ名=frontmatter name）、`files[]`（相対パス、sha256、bytes）、`tree_sha256`（ファイル一覧のhash）、`source_video_ids[]`（`references/*.md` のファイル名から導出）、`description_chars`、`draft: true`。
   - 出典の詳細（タイトル、URL、チャンネル）は `sources/videos.json` から該当IDだけ抜粋して `SOURCES.json` に入れる。字幕ハッシュ等の `review` 情報は含めても秘密ではないが、配布は必要最小限にする。
3. **同期スクリプト**（KataStudioリポジトリ側、`packages/skills/`）
   - 入力: 固定SHA。`git fetch --depth 1 <repo> <sha>` で取得し、`rev-parse HEAD` が一致することを確認。
   - 取り込み前検査: 通常ファイルのみ（symlink・デバイス・実行ビットを拒否）、パスに `..` や絶対パスが無い、拡張子許可リスト（`.md`、`.yaml`）、サイズ上限、禁止拡張子（`.mp4 .webm .json3 .vtt .srt` と画像）、SKILL.md内の相対リンクがSkillディレクトリ内に解決する、frontmatterが `name`/`description` を持ち name==ディレクトリ名（完全一致）、name が Agent Skills 標準の文字種・64文字以内、重複（大文字小文字・全角を正規化して比較）、予約名（`synced`、`anthropic-skills*`）と Studio予約プレフィックスとの非衝突、秘密パターン検査。
   - 上流 `validate.py` と `coverage_audit.py` は、取得した上流checkoutに対して隔離環境で実行（ネットワーク不要、stdlibのみ）。結果をmanifest生成の前提条件にする。上流の `prepare.py` `playlists.py` `add_source.py` `install.py` は実行しない。
   - 出力: `.claude/skills/` へのコピー、manifest、SOURCES、LICENSE。再実行で差分が出ないこと（決定的）。
4. **CI検査**（AG-04）
   - 上流ID集合（固定SHAから再取得）＝ manifest ID集合 ＝ テンプレート内の上流Skillディレクトリ集合。
   - 全ファイルのsha256がmanifestと一致（改変検出）。manifestに無いファイルが上流Skillディレクトリ内に無い。
   - 各Skillに `source_video_ids` が1件以上あり、対応する `references/<id>.md` がある（出典欠落検出）。
   - LICENSEのhash一致。
   - Studio固有SkillのIDが予約プレフィックスに従い、上流ID集合と交わらない。
5. **コンテキスト予算**
   - `.claude/settings.json` に `skillListingBudgetFraction` を設定する案（値はSpike S2の実測で決める。机上では200Kで 0.02 は余裕が小さく、0.03 で収まる）。
   - 代替案: Web開発に直接関係する23件＋Studio固有を `on`、数学・ML系95件を `skillOverrides: "name-only"` にする。全件がファイルとして存在し、名前はlistingに載り、`/name` と Skillツールで呼べる。設計書の「無断でSkillを削減しない」に対し、これは可視性の調整で削減ではないが、自動選択されにくくなるため**人間の承認事項**（9節）。
   - どちらの案でも上流SKILL.mdは改変しない。
6. **更新フロー**
   - 上流main HEADと固定SHAを定期比較（読み取りのみ）→ 差分のSkill ID追加・削除・改名、ファイルhash差分、LICENSE差分、禁止物検査 → manifest再生成 → 発見・予算の回帰（S2の計測を自動化）→ テンプレート版を上げる。
   - ID削除・改名は「配布集合の縮小」に当たるため自動適用せず、リリースブロッカーとして人間判断へ。
   - 既存プロジェクト: 現行ファイルのhashを旧manifestと照合。一致するSkillだけ置換候補とし、不一致（ローカル改変）は衝突として表示。適用前にcheckpoint、適用は本人承認後。旧manifest＋旧テンプレート版から復元可能にする。

### 7.3 ライセンス対応

- 再配布（生成プロジェクトへのコピー、KataStudio OSSリポジトリへの同梱）は MIT で許諾されている。条件は著作権表示＋許諾表示の同梱。7.2-1 の LICENSE 同梱で満たす。
- KataStudioリポジトリの `THIRD_PARTY_NOTICES`（または相当）に、上流リポジトリURL、固定SHA、MIT全文、追記段落を記載する。
- 追記段落（第三者資料は各権利者の権利に従う）により、MITが及ぶのは「original material」のみ。references の要約・時刻リンク・登壇者名は上流作者の自作要約という位置づけだが、翻案該当性の評価は本調査の範囲外。権利者が同一アカウントであることは、MIT条件の履行を不要にはしない（生成プロジェクトの受領者は第三者）。
- SPDX自動判定が `NOASSERTION` になる点は、ライセンス検査の許可リストに「repo＋LICENSE sha256」で例外登録する。上流側で追記段落を別ファイル（NOTICE等）へ分ければ `MIT` 判定に戻る可能性があるが、上流変更は別判断。

---

## 8. 必要なSpike

### S1. 118件＋Studio固有Skillの発見件数・名前衝突・配置の実測
- **目的**: 固定版Claude Codeで、`.claude/skills/` に上流118件とStudio固有（ダミー17件）を置いたとき、全件が発見されるか。`.claude/skills/` 直下に非Skillディレクトリ（manifest置き場）を置けるか。
- **手順概要**: 空リポジトリに固定SHAのskillsをコピー → 対話セッションで `/skills` と `/` メニューの件数を記録 → `-p --output-format stream-json --verbose` のinitイベントでSkill一覧を取得 → Personalに同名Skillを1件置いて優先順位を確認 → 非Skillディレクトリの有無で差を確認。
- **合否基準**: 発見件数が 118＋Studio件数と一致。Personal優先の挙動がdocsどおり。非Skillディレクトリが警告・誤検出を出さない配置が1つ決まる。
- **ブロックする設計判断**: manifest/LICENSEの配置パス、Studio固有Skillの命名規則（C1）、E12-01の受入条件。

### S2. skill listing 予算とトークン消費の実測
- **目的**: 既定予算で何件のdescriptionが落ちるか、日本語descriptionの実トークン消費、`skillListingBudgetFraction` の必要値。
- **手順概要**: S1の環境で、(i) 既定、(ii) fraction 0.02 / 0.03、(iii) 95件を `name-only`、の3条件について `/context` のSkills行、`/doctor` の推定、`--debug` の予算超過警告、listing中のdescription有無を記録。200Kと1Mの両コンテキストで実施。
- **合否基準**: 各条件で「description付き件数」「Skills行のトークン数」が数値で得られ、全件description付きにする最小設定と、そのトークンコストが確定する。
- **ブロックする設計判断**: 11.1の「description予算・切り詰め」方針、`.claude/settings.json` の既定値、C5、E12の発見・予算検証Issue。

### S3. 代表タスクでの自動選択と誤発火
- **目的**: Web開発タスクで適切なSkill（例: `clean-architecture-boundaries`、`legacy-tdd`、`next-cache-revalidation`、Studio固有）が選ばれるか。数学・ML系95件が無関係なタスクで発火しないか。Studio固有Skillと近い名前の上流Skill（1.10）の取り違えが起きるか。
- **手順概要**: 10〜15個の固定プロンプト（依存方向の整理、テスト無しコードの改修、DB性能、CORS、Studioモジュール追加等）を S2 の条件(i)(ii)(iii)で各3回実行し、Skillツール呼び出しを記録。
- **合否基準**: 期待Skillの呼び出し率と誤発火率を条件別に表にできる。条件間の差が判断材料になる水準で得られる（非決定性のため合格閾値は結果を見て人間が決める）。
- **ブロックする設計判断**: 全件 `on` か 95件 `name-only` か（9節の承認事項）、Studio固有Skillのdescription設計。

### S4. 同期スクリプトの再現性と上流検証の隔離実行
- **目的**: 固定SHAから同一のmanifest（バイト一致）が再生成できること、上流 `validate.py` / `coverage_audit.py` をネットワーク遮断下で実行できること。
- **手順概要**: 隔離環境で固定SHAを取得 → 取り込み前検査 → 上流検証スクリプト実行 → manifest生成を2回行い比較。負例fixture（symlink、`../` リンク、重複name、欠落reference、1バイト改変、禁止拡張子）で検出を確認。
- **合否基準**: 2回の出力がバイト一致。負例が全て検出される。上流スクリプトがネットワーク無しで終了コード0。
- **ブロックする設計判断**: manifestスキーマ、AG-04のCI検査項目、C2。

### S5.（P1・任意）plugin方式の成立性
- **目的**: 上流を変更せず、KataStudio側marketplaceの `github` source＋`sha` で上流を plugin としてロードできるか。`CLAUDE_CODE_PLUGIN_SEED_DIR` でSandboxイメージに事前配置できるか。
- **手順概要**: ローカルの `directory` marketplace に上流を指すentryを書き `claude plugin validate` → install → `claude plugin details` でSkills件数を確認 → seedディレクトリから起動。
- **合否基準**: Skills (118) と表示され、`engineering-video-skills:<name>` で呼べる。seedからcloneなしでロードされる。
- **ブロックする設計判断**: (b) をP1経路として計画に載せるか。初期版の判断はブロックしない。

---

## 9. 人間の承認が必要な事項

1. **固定commitの確定**: `454e0d9ff50cc13487eed95929847ced25713acc`（2026-12-03）を初期版の固定SHAとするか。
2. **全件DRAFTのSkillを初心者向け生成プロジェクトへ既定配置すること**。上流は導入時に `--allow-drafts` の明示同意を要求している。CLAUDE.mdやUIでDRAFTである旨を表示するかも含む。
3. **ライセンスの扱い**: MIT＋第三者資料留保の追記を受け入れ、LICENSE同梱で再配布すること。references内の講演要約・登壇者名・時刻リンクを含めて配布してよいかの最終判断（翻案該当性は法的判断）。
4. **数学・ML系95件の可視性**: 全件 `on`＋予算引き上げ（毎セッションのコンテキスト消費増）か、95件を `name-only`（自動選択されにくくなる）か。設計書の「無断でSkillを削減しない」に関わる。
5. **Studio固有Skillの命名**: 11.2の候補を `studio-` プレフィックスへ統一改名するか。
6. **Personal skill優先の受容**: Studio外で利用者の `~/.claude/skills/` に同名Skillがあると固定版が使われない点を、既知の制約として文書化するだけでよいか。
7. **上流への変更依頼の要否**: tag/releaseの付与、追記段落のNOTICE分離（SPDX判定の回復）、`validate.py` のname完全一致化、ID安定性の明文化。上流と同一所有者だが別リポジトリへの書き込みになる。
8. **配布方式**: (a) コピーを正とし、(b) plugin をP1任意とする方針。

---

## 10. Issue計画への具体的提案

既存（`pkg/planning/issues.json`）: E01-02、E12-01、E34-00、E30-01、E34-01、E37-02、E39-04 がSkillsに関係。E12はSub-issueが E12-01 の1件のみで、設計書11.1の範囲（権利確認、同期、manifest、発見・予算、CLAUDE.md、更新、回帰）に対して粗い。

### 10.1 既存Issueの修正

- **E01-02（VideoQ・全Skills・IDE等のライセンス調査）**
  - 受入条件へ追記: 「engineering-video-skills は固定SHA `454e0d9…`、MIT（Copyright 2026 yukiharada1228）＋第三者資料留保の追記、GitHub SPDX判定 NOASSERTION、Skill 118件・全件DRAFT、skills/ 内に動画・字幕・画像・実行スクリプト・symlink無し、を記録。LICENSE同梱を再配布条件として明記。references の要約配布とDRAFT配布について人間の承認記録を残す」。
  - 本調査で事実確認は済んでいるので、残作業は承認記録（9節の1〜3）。
- **E12-01（全Skills同期・manifest・CLAUDE.md）** → 分割する（下記 E12-01〜E12-06）。現行の依存 `E01-02, E10-02` は同期・manifest部分に引き継ぐ。CLAUDE.md は Studio固有Skillと合わせて別Sub-issueへ。
- **E34-00 / E30-01**: 依存先を E12-01 から「E12-02（manifest）と E12-04（予算設定）」へ変更。受入条件の「全Skill保持」を「manifestのID集合・全ファイルhash一致、LICENSE同梱、`.claude/settings.json` のSkill関連設定がテンプレートhashに含まれる」へ具体化。
- **E37-02 / E39-04 / E34-01**: 受入条件の「全Skills保持」を「E12-03のCI検査が緑」へ置換（各Issueで独自に検査を作らない）。Studio固有Skillの命名は E12-05 の規約に従う旨を追記。

### 10.2 新規・分割Issue案

| ID案 | タイトル | 範囲 | 受入条件 | 依存 |
|---|---|---|---|---|
| E12-01 | 上流Skill同期スクリプト | 固定SHA取得、取り込み前検査（symlink、path traversal、拡張子・サイズ、禁止メディア、frontmatter、name完全一致、正規化重複、予約名、秘密パターン）、上流 `validate.py`/`coverage_audit.py` の隔離実行、`.claude/skills/` への決定的コピー | 固定SHAから2回実行してバイト一致。負例fixture 7種以上を検出。ネットワーク遮断下で上流検証が成功。上流の取得系スクリプトを実行しない | E01-02, E10-02 |
| E12-02 | Skill manifest・出典・LICENSE同梱 | manifestスキーマ（上流commit、Skill ID、ファイルsha256、tree hash、source_video_ids、license、draft）、SOURCES抜粋、LICENSEコピー、THIRD_PARTY_NOTICES、SPDX例外登録 | 118件のIDとファイル319件のhashが記録され、各Skillに出典IDが1件以上。LICENSE hash一致。スキーマ検証が通る | E12-01 |
| E12-03 | Skill整合のCI検査 | 上流ID集合＝manifest＝テンプレート、全hash一致、余剰ファイル無し、出典欠落無し、Studio固有IDとの非交差、symlink/実行ビット無し | 欠落・改変・出典欠落・重複・衝突の負例がそれぞれCIで失敗する（AG-04） | E12-02 |
| E12-04 | Skill発見・listing予算の実測と既定設定（Spike S1〜S3） | 固定版Claude Codeでの発見件数、description脱落数、トークン消費、代表タスクの呼び出し率を計測。`.claude/settings.json` の `skillListingBudgetFraction` / `skillOverrides` 既定値をADR化 | S1〜S3の合否基準を満たす計測記録。採用設定と根拠、未採用案、再計測手順がADRにある。「ファイルとして存在」と「自動発見」の件数を別々に記録 | E12-01、Claude Code版固定（E10系） |
| E12-05 | Studio固有Skillの命名規約・配置・CLAUDE.md | 予約プレフィックス（`studio-`、`astryx-`）、11.2候補の改名可否、上流近似名との区別（description設計）、CLAUDE.mdのSkill関連記述（DRAFT表示、上流は改変しない） | 全Studio固有IDが規約に適合し上流ID集合と交わらない。CLAUDE.mdに上流SkillがDRAFTである旨と出典の辿り方がある | E12-02、ADR承認（9節-5） |
| E12-06 | 上流更新の検知・既存プロジェクトへの承認付き更新 | SHA差分検知、ID追加・削除・改名の分類、ライセンス差分、回帰（E12-04の計測の自動化）、既存プロジェクトでのローカル改変衝突検出、checkpoint、前版復元 | 改変済みSkillを含むfixtureで衝突が検出され未承認では書き換えない。ID削除を含む更新は自動適用されずブロッカーになる。前版へ復元できる | E12-03, E12-04, checkpoint系（E18/E19相当） |
| E12-07（P1） | plugin/marketplace 経路の成立性（Spike S5） | KataStudio側marketplace、`sha` 固定、seedディレクトリ | S5の合否基準。初期版の必須にしない | E12-02 |

### 10.3 依存の変更

- E12-04（実測）は E12-01 の完了だけで着手できる。E12-02/03 と並行可。初期テンプレートの `.claude/settings.json` を決めるため、**E34-00 と E30-01 は E12-04 に依存させる**。
- E12-05 は E37-02（CLAUDE.md自律CLI規則）と E39-04（astryx-ui Skill）の前提にする。現行では E37-02 が E12 系に依存していない。
- E01-02 の承認記録（DRAFT配布、要約配布）が無い限り E12-02 を完了扱いにしない（設計書11.1「不足を黙認せずリリースブロッカー」）。
- 受入試験（acceptance-tests.json）の「全Skill照合」は E12-03 の検査を正とし、E2E側は「初期化後のプロジェクトで E12-03 相当の検査が通る」ことだけを見る。

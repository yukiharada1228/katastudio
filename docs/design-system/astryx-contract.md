# Astryx採用契約（ADR-032）

Issue E39-01（#89）。2026-12-10、委任に基づく決定（`docs/planning/delegation.md`）。決定の記録は `planning/src/adrs.txt` の ADR-032・ADR-043（`docs/adr/` は生成物）。

この文書は、KataStudioのStudio画面（`packages/studio-ui`）と生成アプリ（`packages/starter`、`packages/starter-ui`）がAstryxをどう使うかの契約である。当初は机上の契約で、install・build・ブラウザ表示はE39-06（`docs/spikes/E39-06.md`、2026-12-10、条件付き成立）で実測した。実ビルドの検証はE39-06、CLI・旧UI再導入の検出はE39-04、日本語表示はE39-07、更新手順はE39-08で行う。

名称の表記、Astryx由来のソースのライセンス表示、同梱・再配布の3点（第10節）は、当初は規約・ライセンスの解釈が変わる判断として所有者確認待ちにしていたが、2026-12-10に所有者が個別に委任し、一次資料に基づいて決定した（Issue E39-01の追補）。**第10節は法的助言ではない。**

## 1. 固定版

| パッケージ | 版 | 依存の種類 | 使い方 |
|---|---|---|---|
| `@astryxdesign/core` | `0.7.20` | dependencies | コンパイル済み部品（dist）と CSS（`reset.css`、`astryx.css`、`tailwind-theme.css`） |
| `@astryxdesign/theme-neutral` | `0.7.20` | dependencies | `theme.css` と `@astryxdesign/theme-neutral/built`（Provider用） |
| `@astryxdesign/cli` | `0.7.20` | devDependencies | package.json の script から呼ぶ（第7節） |
| `@stylexjs/stylex` | `0.19.2` | dependencies | 直接は使わない。Astryxのdistが実行時に import する |

- 版は `^` を付けない完全一致で、`packages/starter/dependency-allowlist.json` に `version_basis: ADR-032` で登録した（ADR-031の追加手順）。
- `@astryxdesign/*` は常に同じ版にし、同時に更新する。`@astryxdesign/theme-neutral@0.7.20` の peer が `@astryxdesign/core: 0.7.20`（完全一致）のため。
- `@stylexjs/stylex` は「ビルドプラグインは要らないがパッケージは要る」。`@astryxdesign/core@0.7.20` の `dist/Button/Button.js` 等が `import * as stylex from '@stylexjs/stylex'` を持つ。
- 使わないもの: `@astryxdesign/build`・`@stylexjs/unplugin`・`@stylexjs/babel-plugin`（StyleXソースビルド用）、`@astryxdesign/charts`・`@astryxdesign/vega`（canaryのみ、安定版なし）、`@astryxdesign/lab`（npmに公開されない）、無スコープの npm `astryx`（0.0.0、ISC、無関係の別パッケージ。公式も `npx astryx` を使わないよう案内している）。

### 1.1 確認コマンドと結果（取得日 2026-12-10）

```sh
npm view @astryxdesign/core@0.7.20 version license peerDependencies dependencies scripts.postinstall dist.integrity --json
npm view @astryxdesign/theme-neutral@0.7.20 version license peerDependencies dependencies --json
npm view @astryxdesign/cli@0.7.20 version license peerDependencies engines bin scripts.postinstall --json
npm view @stylexjs/stylex@0.19.2 version license dependencies gitHead --json
npm view @astryxdesign/core time --json            # 公開日の一覧
npm view astryx@latest name version license --json # 無関係の別パッケージの確認
npm view @astryxdesign/core@0.7.20 exports --json        # source 条件の範囲（第2.1節）
npm view @astryxdesign/theme-neutral@0.7.20 exports --json
npm pack --ignore-scripts @astryxdesign/core@0.7.20 @astryxdesign/theme-neutral@0.7.20 @astryxdesign/cli@0.7.20 @stylexjs/stylex@0.19.2
python3 -I scripts/framework/check_starter_licenses.py <作業ツリー外の作業dir> <Astryx 4件だけの許可リスト>
```

環境: macOS、Node 26.13.1、npm 11.20.0、レジストリ `https://registry.npmjs.org/`。`npm pack` は `--ignore-scripts` で、パッケージのコードは一切実行していない。

| パッケージ | 公開日（UTC） | license | peerDependencies | dependencies | その他 |
|---|---|---|---|---|---|
| `@astryxdesign/core@0.7.20` | 2026-12-07T19:19:18Z | MIT | `react >=19.0.0`、`react-dom >=19.0.0`、`@stylexjs/stylex ^0.19.0` | `intl-messageformat ^11.2.9` | postinstall あり。provenance（SLSA v1）あり。integrity `sha512-b7ZwK1gL8+ONiiZqeIgZqA6A4RucKwL8UC2eYSrbp4lF+VqCMa+i0pHlPZnKrptEDlmfZ+YYhTsPVGBMrXMdSA==` |
| `@astryxdesign/theme-neutral@0.7.20` | 2026-12-07T19:14:27Z | MIT | `react >=19`、`@astryxdesign/core 0.7.20` | `lucide-react ^1.66.0` | integrity `sha512-WIvA94QFUqu1k1ZtAASLcBsCIInHhgasL0DjHJmMRZNpA1/f6qCZv9dEJG1FgDI8hOgbBXGMkEeoZwxmwn9bgw==` |
| `@astryxdesign/cli@0.7.20` | 2026-12-07T19:17:10Z | MIT | `@astryxdesign/core *` | 21件（`@babel/core 7.29.7`、`jscodeshift ^17.4.0`、`esbuild-wasm ^0.28.2`、`linkedom ^0.18.15`、`@stylexjs/babel-plugin ^0.19.1`、`zod ^4.6.7` 等） | `engines.node >=22.13.0`。bin `astryx`・`cli` → `./clients/cli/bin/astryx.mjs`。postinstall あり。integrity `sha512-V1uIK8LtCxXIWEwK8grDl3yx7UJ/86eV1xU8v4mv4WDSl1e89Z+pM89cjabsQS1vXk2DnsaQLOxSq8k8vNISsg==` |
| `@stylexjs/stylex@0.19.2` | （latest、2026-11-12更新） | MIT | なし | `styleq 0.2.1` | gitHead `facebook/stylex@d7e6174c5384c64b87bc5fde1f57eedd7c11c5aa` |
| `astryx@0.0.0` | — | ISC | — | — | 無関係の別パッケージ |

tarballのSHA-256（`npm pack` の出力）: core `9292fff5cf1d56343d71c9d44933208a7660301019147fd7a1aa3af2fcf32739`、theme-neutral `e93b5634f71c4f62894d7c343d80ee39b837773bb43961057b6825028c7b332c`、cli `bf891d9277450300d6c88e5a651a2215112977395fffa7c3bdeca2c3be8a5efb`、stylex `86f8be90628b0f58b95d3ef9d667ffbfcdad7c2f4bf71285db6f1f324be4895f`。

ライセンス本文（`check_starter_licenses.py`）: cli は `LICENSE` がMITと一致（text_matches）。core・theme-neutral・stylex は tarball に LICENSE ファイルが無い（no_license_file）。上流の本文は `meta/astryx@63b4f0fd359c8f6897a19a6d989a3b2dc4741c8f` の `LICENSE`（MIT、Copyright (c) 2026 Meta Platforms, Inc.）と、stylex の gitHead の `LICENSE`（MIT、Copyright (c) Meta Platforms, Inc. and affiliates）で確認した。

### 1.2 0.7.20 を選んだ理由

- latest は `0.7.22`（2026-12-09公開）、`0.7.21` は 2026-12-08公開。どちらも公開から2日以内で、tarballの中身を確かめていない。
- `0.7.22` は patch だが、`DateRangeInput` の既定表示を粗いポインタ（スマートフォン等）で popover から bottom sheet に変える挙動変更を含む（core の CHANGELOG）。patch でも挙動が変わるため、範囲指定（`^0.7.20`）で自動的に取り込まない。
- `0.7.20` は 2026-12-09 の調査（`docs/planning/research/06-astryx.md`）と本Issueで、peer・exports・postinstall・CSS・CLIを tarball で確かめた版である。
- `0.7.20` も公開から3日で、E09-03 の「公開後2週間以上」の選び方とは違う（ADR-031 と同じ残余リスク。公開から一定期間を置く規則はADR-048で扱う）。

## 2. pre-built専用とstarter-uiのソース配布制約

Studio・starter-ui・生成アプリは、Astryxの**コンパイル済み部品**と **className・style・Tailwindユーティリティ**だけで画面を作る。

許すもの:

- `@astryxdesign/core/<Component>`（例 `@astryxdesign/core/Button`）や `@astryxdesign/core/theme` など、`dist` を指す subpath の import。
- `@astryxdesign/core`（ルート）の import。既定の条件では `dist/index.js` に解決される。subpath と同じく `source` 条件を持つため、F10 の禁止が前提（第2.1節）。
- いずれも「既定の解決条件（`import`・`require`・`default`・`types` 等）で `dist` を指す」ことが許可の根拠で、`source` 条件を有効にしない（F10）ことと組で成り立つ。
- `@astryxdesign/theme-neutral/built`、`@astryxdesign/theme-neutral/theme.css`、`@astryxdesign/theme-neutral/fonts.css`。
- 部品への `className`・`style`、Tailwindユーティリティ、KataStudioが書いたCSS（第3節の規則の範囲）。

禁止するもの（starter-ui はこれらを含むソースを**配布しない**）:

| ID | 内容 | 理由 |
|---|---|---|
| F1 | `stylex.create`・`stylex.props`・`stylex.defineVars` 等のStyleX API（`@stylexjs/stylex@0.19.2` の `lib/stylex.d.ts` が export する17個。`stylex` と `.` の間の改行、`stylex['create']`、`stylex?.create` を含む） | アプリ側でStyleXのコンパイルが要り、`@astryxdesign/build`＋`@stylexjs/unplugin`＋`@stylexjs/babel-plugin`＋`@babel/core` の追加ビルドプラグインが必須になる（`astryx@63b4f0f:packages/cli/assets/docs/tree/styling-basics.doc.mjs`） |
| F2 | `@stylexjs/stylex`（とその subpath）の直接 import。`from`・副作用 import（`import '@stylexjs/stylex'`）・`require()`・`import()`、テンプレートリテラルの指定子を含む | F1 の入口。実行時依存としては必要だが、アプリのコードから使う必要は無い |
| F3 | `xstyle` prop（`xstyle=`、`containerXstyle=` 等） | StyleXのスタイルオブジェクトを渡す口で、F1 を前提にする |
| F4 | `astryx swizzle` の出力（`astryx-swizzle.json` マーカーのあるフォルダ） | 部品のStyleXソースを取り出すもので、`@astryxdesign/build` でのコンパイルが前提（`swizzle.doc.mjs`） |
| F5 | `stylex.create` を含む公式ページテンプレート（0.7.20では58個中17個。`settings-dialog`、`editor`、`shell-nav`、`shell-top-nav`、`table-filter`、`kanban-board`、`canvas-editor`、dashboard系等） | F1 と同じ |
| F6 | `@astryxdesign/theme-neutral`（無印）の import | exports の `"."` はStyleXソース（`dist/source.mjs`）で、ソースビルド用 |
| F7 | `@astryxdesign/core/src/...` の参照（import、alias、`@import` のパス） | `src/` の360ファイルが `stylex.create` を含む StyleXソース |
| F8 | `@astryxdesign/build` と、`@stylexjs/stylex` 以外のすべての `@stylexjs/*`（`unplugin`、`babel-plugin`、`postcss-plugin`、`rollup-plugin`、`webpack-plugin`、`nextjs-plugin` 等。subpath 付きの `@stylexjs/unplugin/vite` 等を含む） | StyleXソースビルド用（許可リストに無いので未承認依存として拒否される）。cli 0.7.20 の文書は `postcss-plugin`（12箇所）・`rollup-plugin`（15）・`webpack-plugin`（10）・`unplugin`（11）・`babel-plugin`（16）・`nextjs-plugin`（2）に言及する |
| F9 | 無スコープの `astryx` パッケージ: 依存としての指定（版・範囲・`latest`・`npm:` 等）、`npm:astryx@` の別名、download runner（`npx`・`bunx`・`bun x`・`pnpm dlx`・`yarn dlx`・`npm exec`、間のフラグ・`@版` 付きを含む）、`npm install astryx` 等の追加 | 無関係の別パッケージ。cli 0.7.20 の `foundation/discovery/runner-commands.mjs` 冒頭コメントが、これらの download runner に無スコープ名を渡すと「無関係の同名パッケージを取得する」と明記している。package.json の script 名 `"astryx": "node ..."`（第7節）と `npm run astryx` は対象外 |
| F10 | `source` 条件を有効にする設定（Vite・esbuild・Rollup 等の `conditions`／`exportConditions`、tsconfig の `customConditions` に `"source"`、Node の `--conditions=source`・`-C source`） | core の exports 185件中179件が `source` 条件（`./src/...`）を持ち、許可した `./Button`・`./theme`・ルート `"."` も含む。有効にすると許可した import がすべて無警告で StyleXソースに解決される（第2.1節） |

理由のまとめ:

1. **ビルド**: ADR-032 の判断基準「生成アプリが追加ビルドプラグインなしでbuildできること」。`stylex.create` を含むソースが1つでも入るとStyleXコンパイラ一式が要り、VideoQから継承したVite＋SWC＋PostCSSの構成（ADR-031）に未検証のBabel経路が加わる。
2. **由来の明確さ**: starter-ui はMIT対象（LICENSING.md）で、KataStudioが書いたソースだけを配る。Astryx由来のソース（公式テンプレート、swizzle出力）を複製すると、MITの著作権表示・許諾表示を配布物に含める義務が生じる。本契約では starter-ui に Astryx由来のソースを**一切入れない**（`stylex.create` を含まないテンプレートも含めない）。生成アプリで利用者が取り込んだ場合の表示は第10.2節で決める。
3. **機械検査**: 下の禁止パターンはE39-04の検査（旧UI再導入・未承認依存の検出）が使う。

禁止パターン（`tests/framework/astryx-contract.test.ts` が正例・負例で検査する。E39-04 が同じ定義を使う）:

```json astryx-forbidden-patterns
[
  { "id": "F1", "pattern": "\\bstylex\\s*(?:\\?\\.|\\.|\\[\\s*['\"`])\\s*(?:create|createTheme|defaultMarker|defineConsts|defineMarker|defineVars|env|firstThatWorks|keyframes|legacyMerge|positionTry|types|unstable|viewTransitionClass|when|attrs|props)\\b" },
  { "id": "F2", "pattern": "(?:\\bfrom|\\bimport|\\brequire)\\s*\\(?\\s*['\"`]@stylexjs/stylex(?:/[^'\"`]*)?['\"`]" },
  { "id": "F3", "pattern": "\\b[a-z]*[xX]style\\s*=" },
  { "id": "F4", "pattern": "astryx-swizzle\\.json" },
  { "id": "F6", "pattern": "['\"`]@astryxdesign/theme-neutral['\"`]" },
  { "id": "F7", "pattern": "@astryxdesign/core/src/" },
  { "id": "F8", "pattern": "['\"`]@(?:astryxdesign/build|stylexjs/(?!stylex[/'\"`])[\\w.-]+)(?:/[^'\"`]*)?['\"`]" },
  { "id": "F9", "pattern": "['\"`]astryx['\"`]\\s*:\\s*['\"`](?:[\\^~>=<\\s]*\\d|\\*|x['\"`]|latest|next|canary|npm:|git|github:|https?:|file:|link:)|npm:astryx@|\\b(?:npx|bunx|bun\\s+x|pnpm\\s+dlx|yarn\\s+dlx|npm\\s+exec)(?:\\s+--?[\\w-]+(?:=\\S+)?)*\\s+astryx(?:@\\S*)?(?=$|[\\s'\"`;&|)])|\\b(?:npm\\s+(?:i|install|add)|pnpm\\s+add|yarn\\s+add|bun\\s+add)(?:\\s+--?[\\w-]+)*\\s+astryx(?:@\\S*)?(?=$|[\\s'\"`;&|)])" },
  { "id": "F10", "pattern": "\\b\\w*[cC]onditions['\"]?\\s*:\\s*\\[[^\\]]*['\"`]source['\"`]|--conditions(?:=|\\s+)['\"]?source\\b|(?:^|\\s)-C\\s*['\"]?source\\b" }
]
```

F5 は F1 で検出する（テンプレートの中身が `stylex.create` を含むため）。

パターンは正規表現の行内・ファイル内検査で、F7・F10 の対象は依存先の識別子だけでなく設定ファイル（`vite.config.*`、`tsconfig*.json`、`postcss.config.*`、package.json の script、`.npmrc` の `node-options` 等）も含む。文字列を実行時に組み立てる等の意図的な回避は検出できない（第11節）。

### 2.1 `source` 条件の範囲（F7・F10 の根拠、取得日 2026-12-10）

`npm view @astryxdesign/core@0.7.20 exports --json` の結果:

- exports は185件。うち179件が `source` 条件（`./src/...`）を持つ。持たないのは `./docs.mjs`、`./reset.css`、`./astryx.css`、`./groups.doc.mjs`、`./locales/*.json`、`./tailwind-theme.css` の6件。
- 許可した import もすべて `source` を持つ。例: `"."` は `{"types":"./dist/index.d.ts","source":"./src/index.ts","default":"./dist/index.js"}`、`./Button` は `{"types":"./dist/Button/index.d.ts","source":"./src/Button/index.ts","default":"./dist/Button/index.js"}`、`./theme` も同じ形。
- `@astryxdesign/theme-neutral@0.7.20` の exports は `source` 条件を持たない（`"."` が `import`／`require` で `dist/source.*`、`./built`・`./theme.css`・`./fonts.css`）。

したがって「許可した import が dist を指す」のは既定の解決条件の下だけで、`source` 条件を有効にした bundler・実行環境では、許可した import がそのまま `src/` の StyleXソースに解決される。これは ADR-032 の CRIT（追加ビルドプラグインなしでbuild）を破るため F10 で禁止する。

確認（exports をそのまま写したスタブパッケージで解決先だけを見た。Astryx本体はinstallしていない。Node 26.13.1、`@typescript/native` 7.0.2）:

| 解決方法 | `@astryxdesign/core/Button` | `@astryxdesign/core` |
|---|---|---|
| `node a.mjs`（`import.meta.resolve`、既定条件） | `dist/Button/index.js` | `dist/index.js` |
| `node --conditions=source a.mjs` | `src/Button/index.ts` | `src/index.ts` |
| `tsc`（`moduleResolution: nodenext`、`customConditions: ["source"]`、`traceResolution`） | `dist/Button/index.d.ts` | （未測定） |

tsc は条件を exports のキー順に見るため、先頭の `types` が先に一致し、`customConditions` を足しても型の解決は dist のまま（上の測定）。それでも tsconfig の `customConditions` を F10 に含めるのは、tsconfig の条件を読む他のツールが同じ設定で実行時の解決を変えうるための予防である（推測。個別のツールは確かめていない）。Vite（`resolve.conditions`）・esbuild（`conditions`）での解決はE39-06で実測し、Node の測定と同じだった: Vite 8.3.8 で `conditions: ['source', ...defaultClientConditions]` にすると `vite build` は成功するが、`@astryxdesign/core` のモジュール428件すべてが `src/` に解決され、実行時に `Unexpected 'stylex.defineVars' call at runtime` で描画されない。esbuild 0.28.2 の `conditions: ['source']` も428件すべてが `src/`（既定ではどちらも428件すべて `dist/`）。ビルドが警告しないため F10 の静的検出が要る。

## 3. CSSの読込順（Tailwind CSS v4との併用）

アプリのCSSエントリは1ファイルとし、**ページで最初に読まれるスタイルシート**にする。形は次のとおり（公式レシピ `astryx@63b4f0f:apps/example-vite-tailwind/src/index.css` と同じ順）。

```css
@layer reset, theme, base, astryx-base, astryx-theme, components, utilities;
@import "tailwindcss/theme.css" layer(theme);
@import "tailwindcss/preflight.css" layer(base);
@import "@astryxdesign/core/reset.css";
@import "@astryxdesign/core/astryx.css";
@import "@astryxdesign/theme-neutral/theme.css";
@import "@astryxdesign/core/tailwind-theme.css";
@import "tailwindcss/utilities.css" layer(utilities);
```

規則:

1. `@layer` の宣言行を、すべての `@import "tailwindcss..."` より**前**に置く。後ろに置くとカスケードが黙って反転し、Astryxのresetが全ユーティリティに勝つ。ビルドもコンソールもエラーを出さず、描画だけが壊れる（`tailwind.doc.mjs`）。
2. `@import "tailwindcss"`（一括形）は使わない。VideoQの `apps/web/src/index.css` は一括形だが、レイヤ順を宣言できないため分割形にする。
3. `@astryxdesign/core/tailwind-theme.css`（Tailwindブリッジ）は入れる。新規アプリで、Tailwindをレイアウト・補助用に限り、並行デザインシステムを作らないため（設計書§28.2）。
4. アプリの `@theme` や `:root` で、Astryxのトークン名（`--color-*`、`--spacing-*`、`--radius-*`、`--font-*` 等）と、`--_` で始まるAstryx内部変数を再定義しない。VideoQのshadcn系トークン（`--color-border`、`--radius-sm/md/lg` 等）は名前が重なるため継承しない。
5. `@astryxdesign/theme-neutral/fonts.css` は読む（第8節）。読む場合は `@layer` 行の後、`reset.css` の前に置く。
6. Tailwindの統合は ADR-031 の固定版（`tailwindcss`・`@tailwindcss/postcss` 4.3.5）を維持する。公式例は `@tailwindcss/vite` だが、PostCSS経路でも上の分割importとレイヤ順が成り立つことをE39-06で確かめた（ビルド出力と実ブラウザのCSSOMの実効順が `reset > theme > base > astryx-base > astryx-theme > components > utilities`）。ただし本番ビルドではTailwindの optimize が先頭の `@layer` 行を消し、各層の最初の出現順だけが残る（順序の意味は同じ）。検査は出力の先頭行ではなく実効順で行う（ADR-032 DEC (13)）。

## 4. テーマの適用

```tsx
import { Theme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';

<Theme theme={neutralTheme}>{/* app */}</Theme>; // mode は既定の 'system'（'light' | 'dark' も可）
```

- ルートの `Theme` は `<html>` に `data-astryx-theme` と `data-theme="light|dark"` を書く。ルートの `Theme` は1ドキュメントに1つ。Studioと生成アプリは別ドキュメント（生成アプリはiframeまたは別タブの別origin）で、それぞれが自分のルート `Theme` を持つ（ADR-043）。
- テーマの変更は `defineTheme({ name, extends: neutralTheme, tokens: { ... } })` のトークン上書きだけで行う。`packages/design-tokens` は非機密のトークン初期値だけを持つ（ADR-043）。
- i18n（`InternationalizationProvider` と i18next の locale 同期）はE39-07で扱う。

## 5. 旧UIの除外一覧（E09-01のinventoryと整合）

`docs/framework/videoq-inventory.md` §5 と ADR-031 の許可リスト（`excluded`）と同じ。Studio・starter・starter-ui・公式モジュールに持ち込まない。

| 種類 | 対象（VideoQ固定commit `65e242ef48c6c46226ec3aea920aedfa115fe52d` のパス・依存） |
|---|---|
| デジタル庁デザインシステム由来の部品 | `apps/web/src/components/ui/`（shadcn形式、31ファイル） |
| クラス結合 | `apps/web/src/lib/digital-agency/`（`cn.ts`、extendTailwindMerge） |
| スタイル・トークン | `apps/web/src/styles/`（`digital-agency.css`、`digital-agency.tokens.json`、`digital-site.css` ほか） |
| shadcn設定・同期 | `apps/web/components.json`、`apps/web/scripts/sync-digital-agency-ui.mjs`、`check-design.mjs`、package.json の `ui:sync` |
| 告知・テスト | `apps/web/NOTICE`、`apps/web/THIRD_PARTY_LICENSES.md`、`apps/web/src/__tests__/digitalAgencyRegistry.test.ts` |
| それにのみ使われる直接依存 | `@radix-ui/react-checkbox`、`@radix-ui/react-select`、`@radix-ui/react-slot`、`class-variance-authority`、`clsx`、`tailwind-merge` |
| 混在ファイル（分割して抽出） | `apps/web/src/components/common/FeedbackProvider.tsx`（挙動だけを抽出し、表示はAstryxで作り直す）、`apps/web/src/index.css`（デジタル庁CSSのimportを除き、第3節の形に置き換える）、`.storybook/main.ts`・`preview.tsx` |

shadcn/ui とデジタル庁デザインシステムは導入しない（設計書§28）。Astryx等の正当な依存が推移的に Radix 等を使うことまでは禁止しない（0.7.20 の core の dependencies は `intl-messageformat` だけ）。

## 6. 依存しない外部サービス

Studioはローカルツール（ADR-050）で、Astryxのために外部へ通信しない。

- 公開MCP（`https://astryx.atmeta.com/mcp`）は使わない。Claude Codeにはプロジェクト内のCLI（第7節）を使わせる。
- `astryx blog`（フィード取得）と `astryx gap-report`（`gh` CLIを使う）は使わない。
- CLIの更新チェックはグローバルインストールだけが行い、プロジェクト内のコピーは行わない（`updates.doc.mjs`）。グローバルインストールはしない。

## 7. CLIと `astryx init`

package.json の script:

```json
{ "scripts": { "astryx": "node node_modules/@astryxdesign/cli/clients/cli/bin/astryx.mjs" } }
```

| コマンド | 扱い |
|---|---|
| `component`、`search`、`docs`、`manifest --json`、`doctor` | 使う（読み取り） |
| `template <id>`（path省略、標準出力） | 使う（書き込まない）。出力にF1〜F10が含まれる場合は採用しない |
| `template <id> <path>` | 生成アプリでの使用はE39-04の検査を通す場合だけ。プロジェクト外は `ERR_PATH_TRAVERSAL`、既存ファイルは `--overwrite` なしで `ERR_FILE_EXISTS`。starter-ui には入れない（第2節） |
| `swizzle` | 使わない（F4） |
| `theme add/use/remove/build/eject`、`upgrade --apply` | 更新手順（第9節、E39-08）の中だけで使う |
| `init`（既定形） | **Studioもstarterも実行しない**（下記） |
| `init --user`、`--to user` | 使わない（`~/.agents/skills/astryx/SKILL.md` と `~/.claude/skills` へのリンクを書き、プロジェクトの外を変える） |
| グローバル導入（`npm install -g @astryxdesign/cli`） | 使わない・案内しない（E39-06: `CI=1` でも `~/.claude/skills/astryx/SKILL.md` 等の利用者単位の Skill を書き、`CI` が無いと切り離されたワーカーで registry へ通信する） |
| `mcp`、`blog`、`gap-report` | 使わない（第6節） |

実行環境（ADR-032 DEC (15)、E39-06 §3.9）: CLI はプロジェクトに入れた固定版を npm script `astryx`（E39-04 のラッパー）経由で、環境変数 `CI=1` を付けて呼ぶ。0.7.20 は `CI` が無いと、利用者の設定フォルダ（macOS は `~/Library/Application Support/astryx/state.json`）に実行したプロジェクトの絶対パスを書く。`NO_UPDATE_NOTIFIER` ではこの記録は止まらない。プロジェクトの版は `CI` の有無によらず外部通信と背景ワーカーが無かった。

`astryx init` への対処:

- 0.7.20 の `init` は、`AGENTS.md` と Claude Code の指示ファイル（`CLAUDE.md`、無ければ `.claude/CLAUDE.md`）に管理ブロックを書き、`GEMINI.md` に `AGENTS.md` の import 行を足す（`clients/cli/commands/init.doc.mjs`）。starter の `CLAUDE.md` は KataStudio が管理するファイル（設計書§26.3、§28.3）で、無断の書き換えは避ける。
- Astryxの使い方は、Studio固有のUI Skill と starter の `CLAUDE.md` の記述で与える（E39-04）。Skill の名前はE12-04の命名規約に従い、`astryx` を名前・接頭辞にしない（第10.1節。公式の `astryx` Skill と取り違えられ、公式の提供と誤認されうるため）。`init` の出力を取り込みたい場合は、管理ファイルに触れない `init --to <フォルダ> --once` を使い、その中身を Skill に反映する。
- core と cli の postinstall は「`astryx init` を実行せよ」という1行を標準出力に出す。0.7.20 の tarball で、書込・spawn・通信のコードが無いことを確認した（`scripts/postinstall.mjs`、判定は `agent-doc-state.mjs`）。install scripts を止める必要は無いが、Claude Code がこの案内を見て `init` を実行しうる。E39-04 は、`init` で `CLAUDE.md`・`AGENTS.md`・`GEMINI.md` に Astryx の管理ブロックが入ったことを検出し、`astryx init --remove` で戻す手順を示す。

## 8. 日本語フォント

- 日本語フォントは同梱しない。`@astryxdesign/theme-neutral/fonts.css` は Figtree の latin・latin-ext（400〜700、woff2、OFL-1.1、`fonts/figtree.LICENSE.txt` を同梱）だけを持ち、日本語の文字はOSのシステムフォントにフォールバックする。
- 外部CDNのフォント（Google Fonts等）は読まない。ローカルツールとして通信を増やさず、配布サイズとライセンスの判断を増やさないため。
- 変更が要る場合は、テーマトークン（`--font-family-body`・`--font-family-heading`・`--font-family-code`。0.7.20 の `theme.css` にある名前）の上書きで行う。行高・折返し・IMEの確認はE39-07。

## 9. 更新

- patch: `@astryxdesign/*` を同時に同じ版へ上げ、`npm run astryx -- upgrade --from <旧版> --apply`、型検査・build・視覚回帰を通し、ADR-032 に FIND を追記し、許可リスト・package.json・lockfile を同じPRで変える（ADR-031 の手順）。
- minor: 0.x では破壊的変更を含みうる（上流の `docs/release.md`）。新しいADRで扱う。
- 手順の詳細とリハーサルはE39-08。

## 10. 名称・ライセンス表示・同梱（委任に基づく決定）

2026-12-10、所有者が個別に委任した（所有者の発言: 「1 確認してあなたが判断して、2 調査してあなたが判断して、3 あなたが判断して多分ダメじゃない？」）。番号は当初の未決事項 O1〜O3 に対応する。委任に基づく決定（`docs/planning/delegation.md`）で、記録は ADR-032 の DEC (9)〜(11)・HUM・FIND。所有者はいつでも覆せる。

**この節は法的助言ではない。** 公開された一次資料（第10.4節）を実装担当が読んで、保守的な側に倒して決めた運用規則である。外部への提供・公開の前（E44-02）に、必要なら専門家の確認を受ける。

### 10.1 名称（O1）

一次資料: Meta Open Source の Trademark Policy は、Metaのオープンソースのソフトウェア・プロジェクトの名前とロゴ（OS Trademarks）について、次の3条件をすべて満たす「指名的使用（nominative fair use）」を認める。(1) 商標を使わなければ特定できない（例: 第三者のソフトウェアがそのソースを使うと事実を述べる）、(2) 特定に必要な最小限（名前は可、様式化した表記・ロゴは不可）、(3) Metaとの後援・推奨・提携を示唆しない。商標・会社名・商号・ユーザー名・アプリ名・ドメインとして、またはその一部として使うこと、フォークや「Metaのオープンソースの上に作ったプロジェクト」の名前・ロゴに使うことは禁じる。MIT License は商標を許諾しない。

決定:

| 対象 | 「Meta」 | 「Astryx」 |
|---|---|---|
| 製品名・パッケージ名（npm scope を含む）・CLI名・コマンド名・Skill名・リポジトリ名・ドメイン・アカウント名 | 使わない | 使わない（名前の一部・接頭辞も不可） |
| ロゴ・様式化した表記・配色を真似たマーク | 使わない | 使わない |
| Studioの UI の外枠（ヘッダ、タイトル、ログイン、スプラッシュ、ファビコン）・宣伝・告知 | 使わない | 使わない |
| Studioのライセンス表示画面・`THIRD_PARTY_NOTICES.md`・LICENSE の原文 | 著作権表示の原文のまま使う | 名前だけを使う |
| 文書（README、docs、Skill の説明文、CLAUDE.md） | 出典の事実記述だけ（「Meta Platforms, Inc. が MIT で公開する」） | 事実の記述だけ（「UIにAstryx（MIT）を使う」「Astryx CLIで部品を調べる」） |

- 提携・推奨・後援を示唆する表現（「Meta公式」「Powered by Meta」「Astryx認定」「Astryx Studio」等）を使わない。
- Studioのライセンス表示画面と `docs/legal/third-party-licenses.md` に「KataStudioはMeta Platforms, Inc.と提携しておらず、推奨・後援も受けていない」と書く。
- 例外として許すもの: 固定版CLIを呼ぶ npm script 名 `astryx`（第7節。道具をその名前で呼ぶ事実の参照で、製品名ではない）、`@astryxdesign/*` の依存宣言と import（上流の名前そのもの）、禁止パターン F9 の検査対象の名前。
- Studio固有のUI Skill（E39-04）の名前はE12-04の規約のStudio接頭辞を使い、`astryx` を含めない。説明文で「Astryx（MIT）を使ったUI実装の手順」と事実を書くのは可。

### 10.2 ライセンス表示（O2）

一次資料: MIT License の条件は「上記の著作権表示とこの許諾表示を、ソフトウェアのすべての複製または重要な部分に含める」の1つだけ。Astryx の著作権表示は `Copyright (c) 2026 Meta Platforms, Inc.`（`meta/astryx@63b4f0fd` の `LICENSE`）。公式テンプレート（`@astryxdesign/cli` の `assets/templates`）は1,641ファイル中1,628が先頭行 `// Copyright (c) Meta Platforms, Inc. and affiliates.` を持つ。残る13件はすべてJSONでコメントを持てず、著作権表示行が無い（`components.generated.json`、`themes/<6テーマ>/palette.config.json`、`themes/<6テーマ>/<name>Palettes.generated.receipt.json`。tarball sha256 `bf891d92…` を2026-12-10に再展開して数えた）。`astryx template <id> <path>` の書込み（`api/template/copy/copy.mjs`）は、テンプレートを1ファイルそのままではなく、デモ用の内容・画像の参照を置き換え（`replaceTemplateDemos`）、アイコンを利用者の設定に合わせて書き換えて（`mapTemplateIcons`）書き、テンプレートID・出力先・ファイル名・所有パッケージを持つ receipt（`type: "template.copy"`）を返す。`astryx init` も `assets/templates/pages/<name>/page.tsx` を複製する（`api/init/run/run.mjs` 629行目）。

決定:

- **starter-ui・studio-ui・starter**: Astryx由来のソースを入れない（第2節を維持）。npm依存を import するだけでは Astryx のソースを複製しないため、表示ファイルは要らない。
- **生成アプリで Astryx由来のソースを取り込んだ場合**（利用者または Claude Code が `npm run astryx -- template <id> <path>` を使う。swizzle 出力と `stylex.create` を含むテンプレートは第2節で禁止のまま）:
  1. 取り込んだファイル先頭の `Copyright (c) Meta Platforms, Inc. and affiliates.` 行を消さない。
  2. 生成アプリのリポジトリのルートに **`THIRD_PARTY_NOTICES.md`** を置く。内容は、Astryx由来のファイルの一覧（パス、テンプレートID、`@astryxdesign/cli` の版。テンプレートIDはファイル内容から導けないため、次項の由来の記録から取り、記録が無いファイルは「不明（記録なし）」とする）と、MIT License の全文（`Copyright (c) 2026 Meta Platforms, Inc.` を含む原文のまま）。
  3. 全文の原文は、固定版の `node_modules/@astryxdesign/cli/LICENSE`（0.7.20 の tarball にあり、SHA-256 `a6855be541fc8f446acd1bc4f2f8efce1ace6dce71dba32fcd8da553ee54b473` で上流の `LICENSE` と一致）から写す。core・theme-neutral の tarball には LICENSE ファイルが無いため使わない。
- **由来の記録（検出の主手段）**: 著作権表示行だけでは Astryx由来のファイルを取りこぼす。(i) 利用者や Claude Code が行を消した・`'use client'` や import の下へ動かしたファイル、(ii) コメントを持てないJSON（上記13件。どのCLIコマンドがこれらを生成アプリへ書くかは未確認）、(iii) その他行を持たないファイル、である。そこで、starter の npm script `astryx` は固定版CLIを直接ではなく、E39-04 が実装するラッパー `packages/starter/scripts/astryx.mjs` 経由で呼ぶ。ラッパーは、生成アプリへ書き込む呼出し（`template <id> <path>`、`init`、`theme` の書込み系）が成功したら、CLI の receipt（`template.copy` の `data.template`・`outputDir`・`fileName`・`package`。receipt を機械可読で受け取れない場合は、実行前後のファイル一覧と内容の差分）から書き込まれたファイルを特定し、生成アプリのルートの **`third-party-provenance.json`** に、パス・テンプレートID（またはコマンド）・`@astryxdesign/cli` の版・書込み直後の SHA-256・日付を追記する。記録は内容が変わってもパスが残る限り消さない（改変後も「重要な部分」を含みうるため）。固定版テンプレート集合との内容ハッシュ照合は、上記の置換で出力が原本と一致しないため主手段にしない（E39-04 が補助として加えるのは可）。
- **作る主体**: starter のスクリプト `npm run notices`（E39-04 が `packages/starter/scripts/` に実装）が、`third-party-provenance.json` の記録と、ソース中（`node_modules`・ビルド出力を除く）のいずれかの行に `Copyright (c) Meta Platforms, Inc.` を含むファイル（先頭行に限らない）の和集合から `THIRD_PARTY_NOTICES.md` を生成・更新する。Studio固有のUI Skill（E39-04）は、テンプレートは必ず `npm run astryx -- template <id> <path>` で書き込み（パス無しで印字した出力を Claude Code が自分で書き写すことを禁じる）、取込み後に `npm run notices` を実行するよう Claude Code に指示する。E39-04 の検査は、(a) 記録または著作権表示行を持つファイルがあるのに `THIRD_PARTY_NOTICES.md` が無い、(b) MIT の全文・著作権表示行・そのファイルのパスが欠ける、(c) 記録のパスにファイルが無い（移動・削除。記録の更新を求める）、のいずれかで失敗する。負例fixtureに、著作権表示行を消したファイルと、ヘッダを持たないJSONを、記録付きで含める。初期 starter は該当ファイルを持たないため、`third-party-provenance.json` も `THIRD_PARTY_NOTICES.md` も持たない（E34-00・E34-01 で確認）。
- **残る取りこぼし**: ラッパーを通らずに取り込み（印字した出力やドキュメント・`node_modules` からの手作業の写し）、かつ著作権表示行を持たない・消したファイルは、記録にも行の検索にも掛からず、検査は通ってしまう。Skill の指示と第11節の残余リスクで扱う。
- 生成アプリの依存（Astryx の dist、StyleX、Figtree）は、利用者が自分のアプリをビルドして公開する際にビルド成果物へ入る。この表示は利用者自身の配布の判断で、KataStudio は配布しない（第10.3節）。Studio固有のUI Skill と starter の README で、公開時に依存のライセンス表示が要りうることを案内する（E39-04）。

### 10.3 同梱・再配布（O3）

一次資料: MIT は表示を含めれば複製・再配布を許す。Figtree の SIL Open Font License 1.1 は、ライセンス本文と著作権表示を含めればソフトウェアと同梱して再配布でき、フォント単体の販売を禁じる（`fonts/figtree.LICENSE.txt`、Reserved Font Name の指定なし）。`@astryxdesign/core`・`@astryxdesign/theme-neutral`・`@stylexjs/stylex` の tarball には LICENSE ファイルが無い（第1.1節）。

決定: **同梱・再配布しない。**

- KataStudio の配布物（Studio、kata CLI、検査プラグイン、starter・starter-ui の配布物。配布方式はE32-13・ADR-053）に、`@astryxdesign/core`・`@astryxdesign/theme-neutral`・`@astryxdesign/cli`・`@stylexjs/stylex` のファイル、Figtree のフォントファイル、それらを取り込んだビルド済みバンドル（Vite の出力等）を入れない。`node_modules` も入れない。
- 生成アプリと Studio は、利用者のPCで npm registry から固定版（第1節）を取得する。フォントは同梱せず、theme-neutral の `fonts.css` が `node_modules` の Figtree を読む（第8節）。
- 理由: ライセンス上は表示を付ければ同梱できるが、(1) core・theme-neutral・stylex の tarball に LICENSE ファイルが無く、表示を上流の LICENSE から別に組み立てて版ごとに照合する手間と誤りの余地が生じる、(2) ローカル専用（ADR-050）で、利用者のPCが npm registry から取得すれば足り、同梱する必要が無い、(3) 配布物を KataStudio が書いたコード（MIT・PolyForm の区分、LICENSING.md）に限ると、ライセンス境界の検査が単純になる。
- 同梱が必要になった場合（オフライン配布、Studio UI のビルド済み配布等）は**新しいADR**で決める。その場合は `THIRD_PARTY_NOTICES.md` に Astryx と StyleX の MIT 全文、core の `src/theme/syntax/THIRD_PARTY_LICENSES.md` の第三者表示、Figtree の OFL-1.1 全文と著作権表示を含める。

### 10.4 一次資料（取得日 2026-12-10）

- https://opensource.fb.com/legal/trademark/ （Meta Open Source、Trademark Policy。Nominative Fair Use Allowed、Unauthorized Use、FAQ）
- https://opensource.fb.com/legal/terms/ （Meta Open Source、Terms of Use、2020-12-01発効。GitHub上のコードの利用には各オープンソースライセンスが適用されるとする。astryx.atmeta.com のフッタがリンクする）
- https://www.meta.com/brand/resources/meta/company-brand/ （Meta Brand Resources。Metaの商標はガイドラインまたは許可の範囲でのみ使え、Metaのロゴの用途は正式な提携等に限る）
- https://github.com/meta/astryx の commit `63b4f0fd359c8f6897a19a6d989a3b2dc4741c8f` の `LICENSE`（MIT、SHA-256 `a6855be5…`）と `README.md`（License 節は「MIT」のみ。商標ポリシー・NOTICE は無い）
- npm registry の tarball（`npm pack --ignore-scripts`）: `@astryxdesign/core`・`theme-neutral`・`cli` 0.7.20、`@stylexjs/stylex` 0.19.2（sha256 は第1.1節と同じ）。package.json の `license` はいずれも `MIT`、`author` は core・theme-neutral・cli が `Meta Open Source`。`LICENSE` を持つのは cli だけ。
- `@astryxdesign/theme-neutral@0.7.20` の `fonts/figtree.LICENSE.txt`（93行、SHA-256 `ee23e6c84000126692e112ff067b456470493349f993ceaa8b4d3766dd6fad5d`、SIL Open Font License 1.1、Copyright 2022 The Figtree Project Authors）。https://github.com/google/fonts の `ofl/figtree/OFL.txt`（main、2026-12-10取得）と、1行目（Italic の著作権行の追記）と行末の空白以外は一致した。
- MIT License の本文: https://opensource.org/license/mit （「shall be included in all copies or substantial portions of the Software」）。

`astryx template` の出力は先頭の著作権表示行を保つ（E39-06、0.7.20。login・blank・contact-form・dashboard の4つで、標準出力の1行目とパス指定で書いた `page.tsx` の1行目が `// Copyright (c) Meta Platforms, Inc. and affiliates.`）。複数ファイル・JSONを書くテンプレートは未確認（E39-04）。未確認:商標の登録状況（「Astryx」が登録商標か）は調べていない。保守的に、登録の有無にかかわらず上記の規則を守る。

## 11. 未検証事項と残余リスク

- install・`vite build`・HMR・Storybook build・ブラウザ描画は、VideoQの構成（`@vitejs/plugin-react-swc` 4.3.3、`@tailwindcss/postcss` 4.3.5、Vite 8.3.8、TypeScript 6.0.2／native 7.0.2、Storybook 10.6.9）でE39-06が実測し成立した（macOS arm64・Chromium 159のみ）。型検査は Storybook 10.6.9 の型定義が `skipLibCheck: false` で失敗するため、Storybook の設定と Story だけを別の tsconfig で `skipLibCheck: true` にし、アプリと Node 側の設定は型定義も検査する（ADR-032 DEC (14)）。実際のOSのIME、Firefox・WebKit、Windows・Linux は未確認（`docs/spikes/E39-06.md` §7）。
- CSSのレイヤ順の誤りはビルドもlintも検出しない（E39-06で再現: `@layer` 行を後ろに置くとPostCSS経路では Tailwind の preflight が Astryx の部品スタイルに勝ち、一括 `@import "tailwindcss"` では Astryx の reset と部品スタイルがユーティリティに勝つ）。ビルド出力の実効レイヤ順の静的検査（`@media`・`@supports`・`@container` の中の `@layer` も数え、ページが読む順に判定する）と、実ブラウザの計算スタイルのプローブの組（参考実装 `spikes/e39-06/`、ADR-032 DEC (13)）をE39-04・E39-02で採り入れる。
- `astryx.css` は全部品込みの単一ファイル 331,707 bytes（非圧縮）。pre-built経路ではCSSのtree-shakingが無い。
- 依存するCSS・DOM機能（`light-dark()`、`@property`、`@starting-style`、`:has`、container query、anchor positioning、Popover API、`<dialog>`）について、公式の対応ブラウザ表は確認できていない。
- Beta（0.x）で、約5.5か月に安定版56回（`docs/planning/research/06-astryx.md` §1.2）。版固定と更新手順（第9節）で扱う。
- Claude Code が postinstall の案内を見て `astryx init` を実行しうる（第7節、検出はE39-04）。
- ラッパーを通らずに `CI` なしで CLI が呼ばれると、利用者の設定フォルダにプロジェクトの絶対パスが残る。利用者が自分でグローバル導入した版は KataStudio の側で止められない（第7節、E39-04）。
- Astryx由来のファイルの検出（第10.2節）は、ラッパー `astryx.mjs` の由来の記録と著作権表示行の検索に頼る。ラッパーを通らずに取り込まれ、かつ行を持たない（行を消した、コメントを持てないJSON。固定版テンプレートでは13件）ファイルは偽陰性になり、`THIRD_PARTY_NOTICES.md` 無しで検査が通る。CLI の receipt を機械可読で受け取れるか、`theme` 系のコマンドがテンプレートのJSONを生成アプリへ書くかは未確認（E39-04 で測る）。
- 禁止パターン（第2節）は正規表現で、文字列の実行時組立・別ファイル経由の設定の合成等の意図的な回避は検出できない。`source` 条件を Vite・esbuild で有効にした場合の解決先はE39-06で実測した（第2.1節。ビルドは警告なしに成功し、実行時に落ちる）。

## 12. 一次資料

- npm registry（`npm view`、`npm pack --ignore-scripts`、2026-12-10取得）: `@astryxdesign/core`・`@astryxdesign/theme-neutral`・`@astryxdesign/cli` 0.7.20 と 0.7.22（CHANGELOG）、`@astryxdesign/build` 0.7.22、`@stylexjs/stylex` 0.19.2、`astryx` 0.0.0。
- `@astryxdesign/cli@0.7.20` の tarball（sha256 `bf891d9277450300d6c88e5a651a2215112977395fffa7c3bdeca2c3be8a5efb`、2026-12-10取得）: `foundation/discovery/runner-commands.mjs`（download runner と無スコープ名）、`assets/docs/` の StyleX ビルドプラグインへの言及。`@stylexjs/stylex@0.19.2` の `lib/es/stylex.d.ts`・`lib/cjs/stylex.d.ts`（F1 の API 一覧）。
- https://github.com/meta/astryx の commit `63b4f0fd359c8f6897a19a6d989a3b2dc4741c8f`（2026-12-09の調査で読んだもの。`docs/planning/research/06-astryx.md`。`LICENSE`・`README.md` は2026-12-10に再取得）。
- 名称・ライセンス表示・同梱の判断に使った一次資料は第10.4節。
- https://github.com/facebook/stylex の `LICENSE`（gitHead `d7e6174c5384c64b87bc5fde1f57eedd7c11c5aa`、2026-12-10取得、SHA-256 `da6d3703ed11cbe42bd212c725957c98da23cbff1998c05fa4b3d976d1a58e93`）。
- https://github.com/videoq-jp/videoq の commit `65e242ef48c6c46226ec3aea920aedfa115fe52d`（読み取りのみ。`docs/framework/videoq-inventory.md`）。

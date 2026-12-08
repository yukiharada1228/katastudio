# 06. Astryx・React・Vite・Storybookの互換性（調査日 2026-12-09）

調査方法: 公式リポジトリのshallow clone（読むだけ）、`npm view`、公開tarballの展開（`npm pack --ignore-scripts`、スクリプト未実行）、公式サイトへのcurl。**install・build・起動・ブラウザ表示は一切行っていない**。したがって「動く」と書いた箇所はすべて公式資料・ソース上の記載であり、実機確認ではない。

表記: `astryx@63b4f0f:<path>` = meta/astryx の commit 63b4f0fd…、`videoq@65e242e:<path>` = videoq-jp/videoq の commit 65e242ef…、`npm:<pkg>@<ver>` = npm registry / 公開tarball。

---

## 1. 確認した事実

### 1.1 存在・名称・版（設計前提は崩れていない）

| 項目 | 事実 | 根拠 |
|---|---|---|
| リポジトリ | `meta/astryx` は公開・非archive、default branch `main`、MIT、作成 2026-01-09、最終push 2026-12-08 | https://api.github.com/repos/meta/astryx |
| 公式サイト | https://astryx.atmeta.com/ は HTTP 200（Vercel/Next.js）。トップに「Beta」表記 | curl |
| `@astryxdesign/core` | latest **0.7.20**（2026-12-07公開）、MIT、初版 2026-06-24。peer: `react >=19.0.0` / `react-dom >=19.0.0` / `@stylexjs/stylex ^0.19.0`。dependencies は `intl-messageformat ^11.2.9` のみ | `npm view` |
| `@astryxdesign/theme-neutral` | latest 0.7.20、MIT。peer: `react >=19` / **`@astryxdesign/core: 0.7.20`（完全一致ピン）**。dependencies: `lucide-react ^1.66.0` | `npm view` |
| `@astryxdesign/cli` | latest 0.7.20、MIT。peer: `@astryxdesign/core: *`。`engines.node >=22.13.0`。bin名は `astryx` | `npm view`、astryx@63b4f0f:packages/cli/package.json |
| `@stylexjs/stylex` | latest 0.19.2、MIT（facebook/stylex） | `npm view` |
| `@astryxdesign/build` | latest 0.7.20、MIT。peer: `vite ^8.1.3` / `@babel/core >=7` / `@stylexjs/unplugin >=0.18.0` / `@stylexjs/babel-plugin >=0.18.0`。**StyleXソースビルド用**（設計書に未記載のパッケージ） | `npm view`、astryx@63b4f0f:packages/build/README.md |
| dist-tags | 全`@astryxdesign/*`共通: `latest 0.7.20` / `canary 0.7.21-canary.g63b4f0f` / `vanilla-poc` / `bootstrap` | `npm view` |
| canary専用 | `@astryxdesign/charts` `@astryxdesign/vega` は `latest` が `0.0.0-bootstrap.0`（安定版なし）。`@astryxdesign/lab`（実験的部品）は「npmに公開しない」とREADMEに記載 | `npm view`、astryx@63b4f0f:README.md |
| 設計書の名称 | 設計書26.2・28.2の3+1パッケージ名は**すべて正しい** | 上記 |
| 要注意 | 無スコープの npm `astryx`（0.0.0、ISC、別メンテナ）は**無関係の別パッケージ**。公式も「`npx astryx` は使うな、必ず `@astryxdesign/cli`」と明記 | `npm view astryx`、astryx@63b4f0f:packages/core/README.md、https://astryx.atmeta.com/llms.txt |

### 1.2 安定度・リリース頻度

- READMEに「**Currently in Beta**」。全パッケージが 0.x。 astryx@63b4f0f:README.md
- 安定版は 2026-06-24〜12-07 の約5.5か月で **56回**（0.0.15〜0.7.20）。`npm view @astryxdesign/core time`
- 破壊的変更は「0.x の間は**minorでのみ**許可、patchでは拒否」とリリース手順に明記。astryx@63b4f0f:docs/release.md（"Changesets and codemods"）
- CHANGELOGで `#### Breaking Changes` を持つ版: 0.1.0/0.1.1/0.1.2/0.1.3/0.1.7/0.1.8/0.2.0/0.3.0/0.4.0/0.5.0/0.6.0/**0.7.0**。0.2.0（7/30）→0.7.0（10/13）は1〜3週間ごとにminor。0.7.0以降は約8週間patchのみ（0.7.1〜0.7.20）。astryx@63b4f0f:packages/core/CHANGELOG.md
- 破壊的変更にはcodemodを付け、`astryx upgrade --from <旧> --apply` で移行する方式。astryx@63b4f0f:docs/release.md、packages/cli/README.md
- mainの宣言版は 0.7.21（次もpatch計画）。astryx@63b4f0f:packages/core/package.json
- 公開はGitHub Actions + npm trusted publishing（OIDC、provenance付き）。astryx@63b4f0f:docs/release.md

### 1.3 導入方式（コンパイル済みCSS）

- **ビルドプラグイン不要**の経路が公式の第一推奨。「Vite: Same CSS imports and providers as above. No build plugins needed」。astryx@63b4f0f:packages/core/README.md（Quick Start）
- CSS importパス（順序に意味あり）:
  ```css
  @import '@astryxdesign/theme-neutral/fonts.css';
  @import '@astryxdesign/core/reset.css';      /* @layer reset */
  @import '@astryxdesign/core/astryx.css';     /* @layer astryx-base */
  @import '@astryxdesign/theme-neutral/theme.css'; /* @layer astryx-theme */
  ```
  exports実体: `./reset.css`→`src/reset.css`、`./astryx.css`→`dist/astryx.css`、`./tailwind-theme.css`→`src/tailwind-theme.css`。astryx@63b4f0f:packages/core/package.json
- テーマ適用はProvider: `import {Theme} from '@astryxdesign/core/theme'` + `import {neutralTheme} from '@astryxdesign/theme-neutral/built'` → `<Theme theme={neutralTheme}>`。**`/built` を使う**（素の `@astryxdesign/theme-neutral` はStyleXソースビルド用）。astryx@63b4f0f:packages/themes/neutral/README.md
- light/dark: `Theme` の `mode` prop（`'system'` 既定 / `'light'` / `'dark'`）。ルートの`Theme`が `<html>` に `data-astryx-theme` と `data-theme="light|dark"` を書く。ネストした`Theme`は`<html>`を変えない。astryx@63b4f0f:packages/core/src/theme/Theme.tsx:482,572、docs/architecture/theme-application.md
- トークンのカスタマイズ: テーマはCSS custom propertyの上書き層。`defineTheme({name, extends: neutralTheme, tokens: {'--color-accent': [light, dark]}})` で派生。`[light, dark]` は `light-dark()` にコンパイルされる。`--_` で始まるCore内部変数の上書きは `theme build` が拒否。本番用CSSは `astryx theme build` で生成。astryx@63b4f0f:packages/cli/assets/docs/tree/define-the-theme.doc.mjs
- **`@stylexjs/stylex` は実行時にも必要**: 公開distの各コンポーネントJSが `import * as stylex from '@stylexjs/stylex'` を持つ（コンパイル済みだがruntimeを呼ぶ）。npm:@astryxdesign/core@0.7.20:dist/Button/Button.js
- distは `react` の `use` をimport（React 19必須の実体）。同上
- `dist/astryx.css` は**全コンポーネント分の単一ファイル、331,707 bytes（非圧縮）**。`@property` 63、`@starting-style` 17、`@container` 11、`:has(` 88、`color-mix(` 20、`light-dark(` 146、anchor positioning 2箇所を含む。npm:@astryxdesign/core@0.7.20
- unpackedSize: core 34.8MB（5,475ファイル）、cli 26.4MB、theme-neutral 0.35MB。`npm view`
- **postinstallスクリプトあり**（core・cli両方）。coreのものは「`astryx init` を実行せよ」という1行を標準出力に出すだけで、ファイル書込・通信のコードは無い。astryx@63b4f0f:packages/core/scripts/postinstall.mjs、packages/cli/scripts/postinstall.mjs（writeFile/fetch/spawnの出現なし）

### 1.4 Tailwind CSS v4との併用（公式記載あり）

- 公式に Tailwind **v4** ブリッジ `@astryxdesign/core/tailwind-theme.css` を同梱（`@theme reference inline` でAstryxトークンをTailwindユーティリティへ写像）。astryx@63b4f0f:packages/cli/assets/docs/tree/tailwind.doc.mjs
- 新規アプリ用の公式レシピ（`apps/example-vite-tailwind` と同一）:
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
  astryx@63b4f0f:apps/example-vite-tailwind/src/index.css
- 公式が明記する落とし穴（すべて tailwind.doc.mjs）:
  1. `@layer` 行は**必ず** `@import "tailwindcss"` より上。下に置くとカスケードが黙って反転し、Astryxのresetが全ユーティリティに勝つ。「ビルドもコンソールもクリーンなまま、描画結果だけが壊れる」。
  2. このCSSがページで**最初に**読まれるスタイルシートでなければならない（レイヤ順位は最初に名前を出したシートで決まる）。
  3. 既存Tailwindアプリでは `tailwind-theme.css` を**入れない**レシピが別にある（`rounded-lg` `shadow-md` 等Tailwind既定名の意味が変わるため）。
  4. アプリ側の `@theme` キーや `:root` 変数がAstryxトークン名（`--color-*` `--spacing-*` `--radius-*` 等）と同名だと衝突する。「同名のアプリトークンは改名せよ」。
- 公式Vite+Tailwind例は **`@tailwindcss/vite`** と **`@vitejs/plugin-react ^5.2.0`**、`vite ^8.1.3`、`react ^19.3.1`。astryx@63b4f0f:apps/example-vite-tailwind/package.json

### 1.5 StyleXビルドプラグインが必要になる条件

- コンパイル済み部品を使い、自前スタイルを `className`（Tailwind/CSS）で書く限り不要。astryx@63b4f0f:README.md（"No styling lock-in"）
- **必要になる場合**（`@astryxdesign/build` + `@stylexjs/unplugin` + `@stylexjs/babel-plugin` + `@babel/core`）:
  - アプリコードで `stylex.create()` / `xstyle` propを使う。astryx@63b4f0f:packages/cli/assets/docs/tree/styling-basics.doc.mjs
  - `astryx swizzle <Component>` でコンポーネントのソースを取り出す（出力先に `astryx-swizzle.json` マーカーを置き、`@astryxdesign/build` がコンパイルする前提）。astryx@63b4f0f:packages/cli/clients/cli/commands/swizzle.doc.mjs
  - **公式ページテンプレート58個中17個が `stylex.create` を含む**（`settings-dialog` `editor` `shell-nav` `shell-top-nav` `table-filter` `kanban-board` `canvas-editor` 各dashboard系 等）。`ide` `login` `settings` 等は含まない（`style=` のinline）。CLIはscaffold時に「不足パッケージ・StyleXコンパイラ不足」を `notes` で返す。astryx@63b4f0f:packages/cli/assets/templates/pages/*/page.tsx、packages/cli/api/template/template.type.mjs:89
- 公式のStyleXソースビルドVite例は `plugins: [...astryxStylex(), react()]`（`@vitejs/plugin-react`）。astryx@63b4f0f:apps/example-vite/vite.config.ts

### 1.6 React・Router・Query

- React 19以上必須（peer + `use` の使用）。上記
- React Router / TanStack Query / tRPC への依存は無い（coreのdependenciesは `intl-messageformat` のみ）。ルーターとの接続点は `LinkProvider`（`import {LinkProvider} from '@astryxdesign/core/Link'`、`<LinkProvider component={Link}>`）。公式例はNext.jsの`Link`のみで、React Routerの例は確認できず。astryx@63b4f0f:packages/core/README.md

### 1.7 提供コンポーネント（coreのexports、0.7.21時点のmain）

exportsのコンポーネントsubpathは約115、公開MCPの自己申告は「178 components」（サブコンポーネント込みと推測）。astryx@63b4f0f:packages/core/package.json、https://astryx.atmeta.com/mcp

| KataStudioの用途 | Astryxの該当 | 備考 |
|---|---|---|
| split pane | `Resizable`（`useResizable` + `ResizeHandle`、`LayoutPanel`の`resizable` prop） | キーワードに split/splitter。公式`ide`テンプレートが使用 |
| 5タブ | `TabList` / `Tab` / `TabMenu` | |
| ダイアログ | `Dialog`（native `<dialog>.showModal()`）、`AlertDialog`、`Drawer`、`BottomSheet`、`Popover` | |
| フォーム | `FormLayout` `Field` `TextInput` `TextArea` `NumberInput` `Selector` `MultiSelector` `CheckboxInput` `RadioList` `Switch` `DateInput` `FileInput` `Typeahead` | |
| 表 | `Table`、`Pagination` | |
| 通知 | `Toast`（`useToast`）、`Banner` | |
| シェル | `AppShell` `TopNav` `SideNav` `Layout` `Toolbar` `Breadcrumbs` `CommandPalette` | |
| ツリー・コード表示 | `TreeList`、`CodeBlock`（表示のみ）、`Markdown`、`Chat` | |
| ページ雛形 | `ide` `editor` `login`/`login-card`/`login-split`/`login-sso` `settings`/`settings-dialog` `file-explorer` `dashboard` `table-*` `form-*` など58ページ | astryx@63b4f0f:packages/cli/assets/templates/pages |

**無い／安定版に無いもの**: ターミナル（xterm相当）、ノードグラフ（React Flow相当）、コードエディタ（`lab/CodeEditor`は非公開）、リッチテキスト（`packages/richtext`は公開一覧に無し）、チャート（`charts`/`vega`はcanaryのみ）。→ 設計書26.1の例外（xterm.js・code-server・React Flow・Recharts維持）と整合。

### 1.8 アクセシビリティ・i18n・アイコン

- a11y基盤は**独自実装**。coreはReact Aria / Radix / Floating UI等に依存しない（dependenciesが`intl-messageformat`のみ）。レイヤはブラウザのtop layer（`dialog.showModal()`、Popover API `showPopover()`）＋ `createPortal`。astryx@63b4f0f:packages/core/src/Dialog/Dialog.tsx:775、packages/core/src/Layer/useLayer.tsx:35,1228,1649
- 上流CIでStorybookストーリーに対するaxe-core監査（baseline方式）、WebKit週次、インタラクション録画テストあり。astryx@63b4f0f:CONTRIBUTING.md:551-560、.github/workflows/
- i18n同梱: `InternationalizationProvider`（`@astryxdesign/core/i18n`）。**`ja-JP` を含む30ロケール**のカタログを同梱（`@astryxdesign/core/locales/ja-JP.generated.js`）。既定は英語のみで、他言語は `messages` propで明示的に渡す。astryx@63b4f0f:packages/core/locales/、packages/cli/assets/docs/tree/i18n-quick-start.doc.mjs
- **i18nextとの単一カタログ統合は未提供**（`Translator`アダプタはroadmap、meta/astryx#4029）。現状は「2つのProviderを並べ、localeを同期させる」が公式手順。astryx@63b4f0f:packages/cli/assets/docs/tree/i18n-library-integration.doc.mjs
- IME: `isImeKeyEvent`（`isComposing || keyCode===229`）でDialogのEscape、TypeaheadのEnter等をガード。astryx@63b4f0f:IME_GUARD_DESIGN.md
- RTL: `useDirection`、論理プロパティ、Storybookの`rtl-audit`あり。astryx@63b4f0f:packages/core/src/i18n/index.ts、apps/storybook/package.json
- アイコン: coreはアイコンライブラリ非依存（registry方式）。**theme-neutralがLucide（`lucide-react ^1.66.0`）を同梱マッピング**。astryx@63b4f0f:packages/themes/neutral/src/icons.tsx
- フォント: theme-neutralはFigtreeのwoff2（**latin / latin-extのみ**、400〜700）を同梱。`fonts.css`を読まなければシステムフォントにフォールバック（公式に「サポートされる選択」）。日本語グリフは同梱されない。npm:@astryxdesign/theme-neutral@0.7.20:fonts/

### 1.9 CLI・AI向け提供物

- 設計書28.3の候補コマンドは**実在**。READMEが推奨するscript:
  ```json
  "scripts": {"astryx": "node node_modules/@astryxdesign/cli/clients/cli/bin/astryx.mjs"}
  ```
  → `npm run astryx -- component --list`。astryx@63b4f0f:README.md
- 実コマンド（生成表）: `blog` `build` `component` `discover` `docs` `doctor` `experimental` `gap-report` `hook` `init` `integration` `mcp` `search` `swizzle` `template` `theme` `upgrade`（＋`manifest`）。全コマンド `--json`（型付きenvelope、安定エラーコード）。`astryx manifest --json` でコマンド仕様を機械可読に取得可。astryx@63b4f0f:packages/cli/README.md
- 書込みを行うコマンドと範囲:
  - `template <id> <path>`: **プロジェクトルート内のみ**（＋OS tempへのscratch）。それ以外は `ERR_PATH_TRAVERSAL`。既存ファイルは `--overwrite` なしで `ERR_FILE_EXISTS`。pathを省略すればソースを標準出力に出すだけ。`--skeleton` `--list` は書込みなし。template.doc.mjs
  - `swizzle <Component>`: 既定 `./components/astryx` へコピー。プロジェクト外では拒否。swizzle.doc.mjs
  - `init`: 対話なし。**`AGENTS.md` と `CLAUDE.md`（無ければ `.claude/CLAUDE.md`）にAstryxガイドの管理ブロックを書き、`GEMINI.md` にimport行を足す**。`--agent-docs-path <path>` / `--to skills|<folder>` / `--once` / `--remove` で書込先を制御可。`--user` は `~/.agents/skills/astryx/SKILL.md` と `~/.claude/skills` へのリンクを書く。init.doc.mjs
  - `theme add/use/remove/build/eject`、`upgrade --apply`（codemod）もプロジェクトを書き換える。
- MCP: `astryx mcp`（stdio、全コマンドをツール化）、`astryx mcp --docs-only`（読取系のみ）。**公式サイトが公開MCPを運用**: `POST https://astryx.atmeta.com/mcp` に `initialize` を送ると `serverInfo {name:"astryx", version:"0.7.21"}` が返ることを確認。mcp.doc.mjs、curl
- `https://astryx.atmeta.com/llms.txt` あり（200、1,180 bytes。「サイトをクロールせずCLIを使え」と案内）。`llms-full.txt` は404。curl
- 公式のClaude Code用プラグイン/Skillがリポジトリにある: `.claude-plugin/marketplace.json`、`plugins/astryx/skills/astryx/SKILL.md`。astryx@63b4f0f
- 通信: 更新チェックは**グローバルインストールのみ**（「アプリ自身のコピーは更新チェックをしない」）。`CI` または `NO_UPDATE_NOTIFIER` で停止。`blog` はフィード取得、`gap-report` は `gh` CLIを使う。astryx@63b4f0f:packages/cli/assets/docs/tree/updates.doc.mjs、ci-and-containers.doc.mjs

### 1.10 Storybook

- Astryx自身のStorybookは **Storybook 10**（`storybook ^10.6.2`、`@storybook/react-vite ^10.4.6`、addon-docs/links）。ただし**StyleXソースビルド構成**（`astryxStylex()` + workspace alias）で、コンパイル済みCSS経路の消費者向けStorybook例ではない。`@storybook/addon-a11y` は使っていない（a11yはPlaywright+axeの別ジョブ）。astryx@63b4f0f:apps/storybook/package.json、.storybook/main.ts
- CLIドキュメントツリーに消費者向けStorybook統合ガイドは見当たらない（`storybook`の言及は `export-pages` のみ）。astryx@63b4f0f:packages/cli/assets/docs/tree/

### 1.11 ライセンス・同梱資産・商標

- 本体: MIT、`Copyright (c) 2026 Meta Platforms, Inc.`。astryx@63b4f0f:LICENSE
- Figtree: SIL OFL 1.1（`fonts/figtree.LICENSE.txt` 同梱）。npm:@astryxdesign/theme-neutral@0.7.20
- Lucide: theme-neutralのdependency（ライセンス本文は本調査で未読）。
- 商標: リポジトリに商標ポリシー・NOTICE・ブランドガイドのファイルは無い（README/LICENSE/CONTRIBUTING/CODE_OF_CONDUCT/SECURITYをgrep）。サイトのフッタは https://opensource.fb.com/legal/terms と /privacy にリンク（本文未読）。MITは商標権を許諾しない。

### 1.12 VideoQとの照合（videoq@65e242e）

| 項目 | VideoQ（lockfile解決版） | Astryx要件 | 判定（宣言上） |
|---|---|---|---|
| react / react-dom | 19.3.1 | `>=19.0.0` | 充足 |
| vite | 8.3.8（apps/web） | pre-built経路は要件なし。`@astryxdesign/build`は `^8.1.3` | 充足 |
| Reactプラグイン | `@vitejs/plugin-react-swc` 4.3.3 | 公式例は `@vitejs/plugin-react ^5.2.0` のみ | **公式未検証の組合せ** |
| tailwindcss | 4.3.5、**`@tailwindcss/postcss`**、`@import "tailwindcss"` 一括 | v4ブリッジ。公式例は `@tailwindcss/vite` + 分割import | メジャー一致、**統合方式が公式例と異なる** |
| storybook | 10.6.9、react-vite、addon-a11y / addon-vitest / addon-docs、msw-storybook-addon | Astryx自身も10系 | メジャー一致、消費者構成は未検証 |
| lucide-react | 1.77.0 | theme-neutral `^1.66.0` | 充足（dedupe可能） |
| Node | `.nvmrc` 26.14.0 | CLI `>=22.13.0` | 充足 |
| TypeScript | 6.0.2（＋native 7系） | Astryx例は `^6.0.3` | 概ね一致、型検査は未検証 |
| `@stylexjs/stylex` | 無し | peer `^0.19.0` | **新規追加が必要** |

- VideoQの `src/index.css` はshadcn系トークンを `@theme inline` で定義しており、`--color-border` `--radius-sm/md/lg` 等が**Astryxのトークン名／ブリッジ名と重なる**。設計書どおり旧UIのCSSを継承しないなら問題にならないが、部分流用すると1.4-4の衝突に該当する。videoq@65e242e:apps/web/src/index.css:8-20
- VideoQは `components.json`（shadcn new-york）と `ui:sync`（digital-agency同期スクリプト）を持つ。videoq@65e242e:apps/web/components.json、package.json

---

## 2. 根拠となる公式資料（確認日はすべて 2026-12-09 JST）

- https://github.com/meta/astryx （commit 63b4f0fd…をclone）
- https://astryx.atmeta.com/ （トップ、`/llms.txt`、`/robots.txt`、`/mcp` へのinitialize）
- https://api.github.com/repos/meta/astryx
- npm registry: `@astryxdesign/core` `theme-neutral` `cli` `build` `charts` `lab` `theme-stone`、`@stylexjs/stylex`、`astryx`（`npm view`）
- 公開tarball: `@astryxdesign/core@0.7.20`、`@astryxdesign/theme-neutral@0.7.20`（展開先 scratchpad/repos/astryx-npm-0.7.20/）
- https://github.com/videoq-jp/videoq （既存clone、commit 65e242ef…）

公式サイトのdocs各ページ本文はブラウザで読んでいない（CLI同梱のdocsソース `packages/cli/assets/docs/tree/*.doc.mjs` を一次資料として読んだ。llms.txtも「サイトではなくCLIを読め」と案内している）。

## 3. 参照したリポジトリのcommit SHA

| repo | 完全SHA | branch | commit日時 |
|---|---|---|---|
| meta/astryx | `63b4f0fd359c8f6897a19a6d989a3b2dc4741c8f` | main | 2026-12-07T13:30:57-08:00（"chore(release): plan v0.7.21"） |
| videoq-jp/videoq | `65e242ef48c6c46226ec3aea920aedfa115fe52d` | main | 2026-12-07T02:52:55Z |

注意: astryxのmainは **0.7.21（未リリース計画版）** を宣言しており、公開latestの0.7.20とは1 patch分ずれる。版に依存する事実（peer、exports、dist）は0.7.20のnpm側で確認した。

## 4. 技術的な制約

1. **全`@astryxdesign/*`を同一の完全一致版で固定する必要がある**。themeのpeerがcoreを完全一致で指す。`^`範囲は不可。更新は core + theme + cli (+ build) を同時に。
2. **`@stylexjs/stylex` は実行時依存**として生成アプリ・Studio双方に入る（ビルドプラグインは不要でもパッケージは必要）。
3. **CSSの読込順とレイヤ宣言が壊れても検知されない**（公式明記）。lintやビルドでは捕まらず、描画でしか分からない。
4. `astryx.css` は全部品込み332KB（非圧縮）の単一シート。pre-built経路ではCSSのtree-shakingが無い。VideoQ由来のJS/性能予算を継承するなら別枠が要る。
5. 新しめのCSS/DOM機能に依存（`light-dark()`、`@property`、`@starting-style`、`:has`、container query、`color-mix`、anchor positioning、Popover API、`<dialog>`）。公式の対応ブラウザ表は確認できなかった。
6. `stylex.create` を含むコード（swizzle出力、公式テンプレート17個、`xstyle`利用）を生成アプリに入れると、`@astryxdesign/build` + `@stylexjs/unplugin` + Babel一式が必須になる。
7. ルート`Theme`は `<html>` の属性を書き換える。1ドキュメントにルートテーマは1つ。Studioと生成アプリのテーマ分離は**別ドキュメント（iframe/別origin）であること**に依存する。
8. レイヤはtop layerを使うため、iframe内のダイアログ・ポップオーバーはiframeの矩形を越えられない。逆にStudio側のダイアログは同一ドキュメント内のxterm等より必ず上に出る（z-index調整では制御できない）。
9. CLIは Node >=22.13。`init` と core の postinstall は、エージェントに `AGENTS.md`/`CLAUDE.md` を書き換えさせる方向に誘導する設計。
10. i18nは二重Provider（i18next + Astryx）でlocaleを手動同期。
11. 日本語フォントは同梱されない。Figtree→システムフォントのフォールバックで日本語が描画される。
12. Betaで、minorごとに破壊的変更が入りうる（codemod付き）。

## 5. 未検証事項

- 実際のinstall / `vite build` / HMR / Storybook build / ブラウザ描画（一切未実行）。
- `@vitejs/plugin-react-swc` 4.x との組合せ（pre-built経路では理屈上プラグイン非依存だが、公式例・CIに無い）。
- `@tailwindcss/postcss` + 一括 `@import "tailwindcss"` 構成でのレイヤ順（公式例は `@tailwindcss/vite`）。`tw-animate-css` との共存。
- Storybook 10 の消費者構成（pre-built CSS、`addon-a11y`、`addon-vitest`、portal/top layerのストーリーiframe内挙動、視覚回帰）。
- TypeScript 6.0.2 / native TS 7 でのAstryx型定義の型検査。
- 対応ブラウザの公式範囲、Safari/Firefoxでの実挙動。
- `ja-JP` カタログの翻訳網羅率・品質、日本語の行高・字間・折返し。
- React Router 8 の `Link` を `LinkProvider` に渡した際の型・挙動。
- `discover` 等のCLIコマンドがプロジェクト内CLIで外部通信するか（`blog`・`gap-report`・グローバル更新チェック以外）。
- 公開MCP（astryx.atmeta.com/mcp）の利用条件・レート制限・提供ツール一覧（initializeのみ確認）。
- Meta Open Sourceの利用規約・商標条項の本文、Lucideのライセンス本文。
- `astryx.css` のgzip/brotli後サイズ、初期表示への影響。
- `Resizable` が KataStudio の split pane 要件（最小幅、永続化、キーボード、iframe上のドラッグ取りこぼし）を満たすか。
- サイトのdocs本文とCLI同梱docsの差異。

## 6. 設計書v0.10との矛盾・不足

| # | 設計書の記載 | 事実 | 種別 |
|---|---|---|---|
| C1 | 29.11「packages/starter-ui は生成物用の**ソース配布**」 × 28.2「StyleXのアプリ側ビルドプラグインは…不要なら追加しない」 | ソース配布物に `stylex.create`（swizzle出力・公式テンプレート17/58・`xstyle`）が1つでも入るとビルドプラグイン一式が必須になる。両立には「starter-uiのソースはpre-built部品 + `className` のみ」という制約が必要 | **潜在矛盾（要決定）** |
| C2 | 28.3「Claude CodeはUI実装前に…公式Astryx CLIのドキュメントを調査」「公式CLIのテンプレート生成は…通す場合のみ許可」 | `astryx init` と core postinstall が `CLAUDE.md`/`AGENTS.md`/`GEMINI.md` を書き換える。Studioが管理するCLAUDE.md（26.3、28.3）と競合しうる。設計書は`init`の存在と挙動に触れていない | 不足 |
| C3 | 26.2 Design system行「@astryxdesign/core / theme-neutral / @stylexjs/stylex」 | 版は**完全一致で連動固定**が必須（theme peer）。`@astryxdesign/build` の扱い（excluded か optional か）が未定義 | 不足 |
| C4 | 28.2「i18next…既存採用方針は維持」 | Astryx内蔵文言（ページネーション、閉じる等のaria-label）は別Provider。i18next単一カタログ化は未提供（#4029）。DS-02の「日本語」受入にAstryx側ロケール配線が含まれていない | 不足 |
| C5 | 26.2「tailwindcss / @tailwindcss/postcss … core」 | 公式検証済みは `@tailwindcss/vite` + 分割import + 先頭`@layer`行。VideoQ方式は公式例の外 | 未検証の前提 |
| C6 | 26.2「@vitejs/plugin-react-swc … core」 | 公式例・ソースビルド例とも `@vitejs/plugin-react` | 未検証の前提 |
| C7 | DS-02「Storybook…を通過」、E39-05「visual regression」 | 上流に消費者向けStorybook手順なし。上流自身はaddon-a11yを使わずaxe+Playwright | 不足（自前で確立が必要） |
| C8 | 28.1「CLIサブコマンド…は実装前に確認」 | `component --list` は実在。加えて `search` `build` `doctor --built` `manifest --json` `mcp` `upgrade` があり、AG-05（search/list→dry-run→add/generate→check）に対応させられる。ただしAstryx CLIに**dry-runフラグは無い**（`template`はpath省略で標準出力、`--skeleton`で無書込） | 補足 |
| C9 | 28.2「日英フォントの競合を試験」 | Figtreeはlatinのみ同梱。日本語フォントの方針（システムフォント任せか、Noto Sans JP等を足すか）が未決定 | 不足 |
| C10 | FE-04/26.3「未承認依存の差分を検出」 | Astryx導入で `intl-messageformat`、`@stylexjs/stylex`、（CLI経由で）Babel・jscodeshift・esbuild-wasm・linkedom等が入る。許可リストに事前登録が要る。core/cliにpostinstallあり | 不足 |
| C11 | 28.1「2026-12-09確認…React 19+、StyleX、MIT、Beta」 | すべて事実と一致 | 整合 |
| C12 | 28.2「Astryxのcanary chartsを初期必須にしない」 | charts/vegaは安定版なし。整合 | 整合 |

設計前提を崩す事実（リポジトリ・パッケージの不在、名称違い、非MIT）は**無い**。

## 7. 推奨する解決方法

以下は調査者の提案であり、未検証の前提（5章）を含む。

1. **ADR-032で「pre-built専用」を明文化する**。生成アプリとstarter-uiでは `stylex.create` / `xstyle` / `astryx swizzle` / `@astryxdesign/build` を禁止（CIのimport検査で負例化）。必要になったらADRで解禁。これでC1が解消し、SWC・Tailwind構成への影響も最小になる。
2. **版固定ルール**: `@astryxdesign/core` `theme-neutral` `cli` を同一の完全一致版（現時点の候補 0.7.20）、`@stylexjs/stylex` はlockfileで固定。更新PRは「3パッケージ同時 + `astryx upgrade --from X --apply` + 視覚回帰」を1単位に。minor更新はupgrade ADR必須。
3. **CSSエントリを1ファイルに固定し、機械検査する**。先頭が `@layer reset, theme, base, astryx-base, astryx-theme, components, utilities;` であること、`@import "tailwindcss"`系より上にあること、エントリがアプリの最初のCSS importであることを静的検査。加えて実ブラウザで「Astryx Buttonにユーティリティ（例 `p-8`）を当てて計算値が変わる」「preflightがAstryx baseに負ける」をアサートする（公式が「描画でしか分からない」と言う故障モードのため）。
4. **Tailwindブリッジ `tailwind-theme.css` は採用する**（新規アプリなので28.2「並行デザインシステムを作らない」に合う）。アプリ側 `@theme` でAstryxトークン名を再定義することを禁止。
5. **`astryx init` をそのまま走らせない**。Studio管理のCLAUDE.mdを守るため、(a) `init --to skills` または `--agent-docs-path` でStudio管理外のファイルへ出す、(b) 公式 `plugins/astryx/skills/astryx/SKILL.md` を基にStudio固有 `astryx-ui` Skillを作る、のいずれかをE39-04で決める。core postinstallの誘導文でClaude Codeが自発的に`init`を実行するケースをHook/許可設定で扱う。
6. **Claude Codeの調査経路**: `npm run astryx -- search "<語>" --json` → `component <Name> --json` → `template <id>`（path省略=標準出力）→ 実装 → `doctor --built .`。MCPは「コマンドを実行できるエージェントには不要」と公式が述べているので、Sandbox内ではCLI直叩きを標準にし、公開MCPは使わない（egress最小化）。
7. **i18n**: アプリ文言はi18next、Astryx内蔵文言は `InternationalizationProvider locale={i18n.language} messages={{'ja-JP': jaJP}}` をstarterのProviders層に1か所だけ置き、locale同期をテストする。
8. **フォント**: 初期値は「Figtree（`fonts.css`）+ 日本語はシステムフォント」とし、外部CDNフォントを足さない。変更はテーマトークン `--font-family-*` で。人間の承認事項（9章）に挙げる。
9. **Studioと生成アプリの分離**: 別ドキュメント前提を29.11に明記。Studio内に同居するxterm.js等にはAstryx reset（`@layer reset`）が当たるので、E39-03で埋め込みUIの見た目非改変を実ブラウザで確認する。
10. **依存許可リスト**（E38-01/E38-04）に Astryx経由の推移依存と postinstall の存在を登録。Sandboxで `--ignore-scripts` を使うなら、coreのpostinstallは通知のみなので機能影響は無い見込み（未検証）。

## 8. 必要なSpike

### S6-1 pre-built Astryx × VideoQスタックの最小統合
- 目的: 5章の最大の未検証（SWC・`@tailwindcss/postcss`・Vite 8.3.8・TS 6/7）を潰す。
- 手順概要: VideoQ固定commitの版で空のVite SPAを作り、`@astryxdesign/core@0.7.20` `theme-neutral@0.7.20` `@stylexjs/stylex` を追加。CSSエントリを (A) 公式分割import + `@tailwindcss/postcss`、(B) `@tailwindcss/vite` の2通りで用意。Button/Dialog/TabList/Table/Toast/Resizable/FormLayoutを1画面に置き、install→typecheck→dev(HMR)→build→preview。
- 合否基準: ビルドプラグイン追加なしで全コマンド成功。Chromium/WebKit/Firefoxでlight/dark切替、ユーティリティがAstryx既定を上書きできる、preflightがAstryx baseを壊さない（計算スタイルで判定）。型エラー0。
- ブロックする設計判断: 26.2のTailwind統合方式（postcss維持か`@tailwindcss/vite`へ変更か）、SWC維持、ADR-032の固定版。

### S6-2 CSSレイヤ順の故障注入
- 目的: 「黙って壊れる」故障を検査で捕まえられるか。
- 手順概要: `@layer`行を下に移す／エントリより先にtheme.cssを読む／アプリ`@theme`で`--spacing-4`を再定義、の3負例を作り、静的検査と実ブラウザ検査のどちらで検出できるか記録。
- 合否基準: 3負例すべてがCIで赤になる検査の組が存在する。
- ブロックする設計判断: E39-04の検査仕様、DS-02の受入方法。

### S6-3 Storybook 10 消費者構成
- 目的: C7。
- 手順概要: S6-1のアプリにStorybook 10.6.9 + addon-a11y + addon-vitest。preview.tsxでCSSエントリと`Theme`デコレータ（light/dark/locale切替）。Dialog/Popover/Toast/Tooltipのストーリーでtop layer描画、addon-a11y実行、Playwrightスクリーンショット差分。
- 合否基準: `storybook build` 成功、portal系がストーリーiframe内で正しく表示、a11yの重大違反0（または既知として記録）、同一入力で画素差分が安定（フォント読込待ちを含む）。
- ブロックする設計判断: E39-05の視覚回帰ツール選定、E38-03との依存。

### S6-4 Astryx CLIのSandbox内挙動
- 目的: C2・C8・C10、egress。
- 手順概要: ネットワーク遮断＋読取専用HOMEのコンテナで `npm ci`（scripts有/無）、`npm run astryx -- component --list --json`、`search`、`template ide`（標準出力）、`template login ./src/x`、`doctor --built .`、`init`、`init --to skills`、`init --agent-docs-path`。ファイル差分と通信試行を記録。
- 合否基準: 読取系が無通信で成功。書込みがプロジェクト内に限定。`init`の書込先を制御でき、Studio管理CLAUDE.mdが不変に保てる手順が1つ以上ある。
- ブロックする設計判断: 28.3のCLI許可範囲、`astryx-ui` Skillの作り（公式Skill流用か自作か）、Hookの要否。

### S6-5 Studioシェル適合（split pane・5タブ・埋め込み）
- 目的: `Resizable`/`TabList`/`Dialog`がStudio外枠に足りるか、埋め込みUIを汚さないか。
- 手順概要: 公式`ide`テンプレートを土台に、左右split + 5タブ + iframe（code-server相当のダミー）+ xterm.jsを配置。ドラッグがiframe上で途切れないか、キーボードでのリサイズ、ダイアログがxterm/iframeの上に出るか、Astryx resetがxtermの描画に影響しないか。
- 合否基準: ポインタ・キーボード双方でリサイズ可、フォーカストラップ正常、xtermの見た目差分なし。
- ブロックする設計判断: E18（Studioシェル）がAstryxのみで組めるか、補助ライブラリの要否。

### S6-6 日本語・i18n二重Provider
- 目的: C4・C9。
- 手順概要: i18next + `InternationalizationProvider`（`ja-JP.generated.js`）を同期させ、Pagination/Dialog close/Selector/DateInput等の内蔵文言とaria-labelを日本語で確認。IME変換中のEnter/Escape、長い日本語ラベルの折返し、システムフォントでの行高。
- 合否基準: 英語残りの内蔵文言を列挙できる（0が望ましい）。IME確定でダイアログが閉じない・送信されない。
- ブロックする設計判断: DS-02の「日本語」受入内容、フォント方針。

### S6-7 upgradeリハーサル
- 目的: Betaリスクの実測。
- 手順概要: 0.6.x最終版で作ったfixtureを0.7.20へ `astryx upgrade --from --apply`。codemodの適用範囲、手修正量、視覚差分を記録。
- 合否基準: 手順と所要を文書化でき、codemod後にtypecheck/buildが通る。
- ブロックする設計判断: 28.5の更新運用、upgrade ADRのテンプレート。

## 9. 人間の承認が必要な事項

1. **Beta（0.x）採用の再確認**: 5.5か月で56リリース、minorごとに破壊的変更。固定版 0.7.20 でR0を始めてよいか。
2. **pre-built専用方針（StyleX記述・swizzle・`@astryxdesign/build`の禁止）**でよいか。これは「starter-uiのソース配布」の中身を制約する。
3. **Tailwind統合方式**: VideoQ準拠の `@tailwindcss/postcss` を維持するか、Astryx公式例の `@tailwindcss/vite` に寄せるか（S6-1の結果次第。後者は26.2「VideoQ依存の継承」からの逸脱でADR要）。
4. **`astryx init` の扱い**とCLAUDE.md/AGENTS.mdの所有権。公式Skill（MIT）を取り込むか。
5. **フォント**: Figtree + 日本語システムフォントを初期値とするか、日本語webフォントを追加するか（配布サイズ・ライセンス・外部通信に影響）。
6. **名称・商標**: StudioのUI/ドキュメント/マーケティングで "Astryx" "Meta" をどう表記するか。MITは商標を許諾せず、リポジトリに商標ポリシーは見当たらない。Meta Open Source規約の確認と法務判断が必要。
7. **公開MCP（astryx.atmeta.com/mcp）を使わない**方針でよいか（使う場合はegress許可と利用条件確認）。
8. **ブラウザ対応範囲**: 新しめのCSS機能に依存するため、Studio・生成アプリの対応ブラウザ下限を決める必要がある。
9. `astryx.css` 332KBを性能予算上どう扱うか。

## 10. Issue計画への具体的提案

既存: E39-01(R0) / E39-02(R1) / E39-03(R2) / E39-04(R2) / E39-05(R2)、E38-01〜05。

### 既存Sub-issueの修正

- **E39-01**（Astryx固定版・テーマ・UI除外契約）
  - 受入に追加: 「`@astryxdesign/core`・`theme-neutral`・`cli` を同一完全一致版で固定し、themeのexact peerを満たすことをlockfileで示す」「`@stylexjs/stylex` を実行時依存として記録」「無スコープ `astryx` パッケージの誤導入を負例で検出」「pre-built専用方針（`stylex.create`/`xstyle`/swizzle/`@astryxdesign/build` 禁止）の可否をADR-032に記録」「postinstallの有無と内容を記録」。
  - 本調査で「公式版・peer・license・CLI・CSSパス」の机上確認は済。残るのは実証（S6-1）なので、**E39-01を机上契約（ADR-032草案）と実証Spikeに分割**することを提案（下のE39-01a/b）。
- **E39-02**（starter-ui・studio-ui・テーマ契約）
  - 受入に追加: 「CSSエントリ単一化とレイヤ順の静的検査＋実ブラウザ検査（S6-2の負例3種が赤）」「starter-uiのソースに `@stylexjs/stylex` の直接importが無い」「`InternationalizationProvider` と i18next の locale 同期」「`Theme mode` の light/dark/system 切替」「Studioと生成アプリが別ドキュメントであること」。
  - 依存 `E38-02` は妥当。S6-1/S6-2の結果（E39-01b）を前提に追加。
- **E39-03**（Studioと公式モジュールUI統合）
  - 受入に追加: 「`Resizable` によるsplit paneのポインタ・キーボード操作、iframe上ドラッグ」「同一ドキュメント内のxterm.jsにAstryx resetの視覚影響が無い」「top layerのダイアログが埋め込みより上」。S6-5を前提Spikeに。
- **E39-04**（CLI・Skill・禁止旧UI検査）
  - タイトル案: 「Astryx CLI・Skill・`init`制御・禁止import検査」。
  - 受入に追加: 「`package.json` scriptは `node node_modules/@astryxdesign/cli/clients/cli/bin/astryx.mjs`」「読取系（search/component/docs/template標準出力/doctor）が無通信で動く証跡」「`astryx init` 実行後もStudio管理CLAUDE.mdが不変、または管理ブロックの出力先が制御されている」「`template <id> <path>` の書込みがプロジェクト内・非上書きであることの負例」「`swizzle` と `stylex.create` を含むテンプレートの導入が検査で止まる」。S6-4を前提に。
  - AG-05との対応付け（search/list→無書込プレビュー→scaffold→doctor）を明記。Astryx CLIにdry-runフラグは無い点を受入文言に反映。
- **E39-05**（Storybook/a11y/視覚回帰）
  - 受入に追加: 「Storybook 10 + pre-built CSSの構成でportal/top layer系ストーリーが描画」「フォント読込完了待ちを含む決定的スクリーンショット」「addon-a11yの結果と、上流方式（axe+Playwright）のどちらを正とするかの決定」。S6-3を前提に。
- **E38-01**（VideoQ依存inventory）
  - 追記: Astryx導入で増える推移依存（`intl-messageformat`、`@stylexjs/stylex`、CLI経由のBabel/jscodeshift/esbuild-wasm/linkedom/zod等）をinventoryの対象に含める。`tw-animate-css` と `class-variance-authority`/`tailwind-merge` をAstryx併用下でcore/optionalのどちらに置くか再判定。
- **E38-03**（品質基盤移植）: Storybook部分はE39-05のS6-3結果に依存する旨を追記（現状はE39-05→E38-03の片方向依存のみ）。
- **E38-04**（依存検査と更新）: 「Astryx 3パッケージ同時更新 + `astryx upgrade --apply` + 視覚回帰」を更新手順の受入に追加（S6-7）。

### 新規Issue案

| 案ID | タイトル | 範囲 | 受入条件 | 依存 |
|---|---|---|---|---|
| E39-01a | ADR-032草案（机上契約） | 本調査の事実を固定版・import path・禁止事項・更新運用としてADR化。承認事項（9章）の決定を記録 | 9章1〜5,8が決定済み。固定版・exact pin・pre-built専用可否・Tailwind方式・`init`方針・フォント方針が明記 | E38-01 |
| E39-01b | Spike: pre-built Astryx × VideoQスタック統合（S6-1+S6-2） | 空SPAでinstall/typecheck/HMR/build、3ブラウザ、レイヤ順負例 | S6-1・S6-2の合否基準。証跡（commit SHA、lockfile、コマンド出力、スクリーンショット） | E39-01a、E03-01 |
| E39-06 | Spike: Astryx CLIのSandbox挙動と`init`制御（S6-4） | 無通信・読取専用HOMEでのCLI挙動、書込範囲、CLAUDE.md保護 | S6-4の合否基準 | E39-01b |
| E39-07 | Spike: Studioシェル適合（S6-5） | `ide`テンプレート土台のsplit/5タブ/iframe/xterm同居 | S6-5の合否基準。不足部品の一覧 | E39-01b |
| E39-08 | i18n二重Provider・日本語・IME検証（S6-6） | locale同期、ja-JPカタログ、IME、フォント | S6-6の合否基準。英語残り文言の一覧 | E39-02 |
| E39-09 | Astryx upgradeリハーサルと更新Runbook（S6-7） | 旧minor→固定版のcodemod適用、視覚差分 | S6-7の合否基準。upgrade ADRテンプレート | E39-05 |
| E39-10 | 名称・商標・同梱ライセンス表記 | "Astryx"/"Meta"の表記方針、MIT・OFL（Figtree）・Lucideの表記を生成アプリとStudioのNOTICEに反映 | 法務/ユーザー承認の記録。生成アプリのexport物にライセンス表記が含まれる | E39-01a |

### 依存の変更案

- E39-02 の depends_on に **E39-01b** を追加（机上契約だけでは着手しない）。
- E39-03 の depends_on に **E39-07** を追加。
- E39-04 の depends_on に **E39-06** を追加。
- E39-05 は S6-3 を内包するか、R1へ前倒しした小Spikeに分ける（E38-03がStorybookを移植する時点でAstryxのCSS/Theme配線が要るため、現行の「E39-05がE38-03に依存」だけだと順序が逆転しうる）。
- R0（設計書30節相当の「Astryx・依存のSpike」）には E39-01a / E39-01b / E39-06 を置くのが妥当。

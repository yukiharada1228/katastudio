# @katastudio/graph-ui

Studioのグラフ表示の基盤（読み取り専用）。PolyForm Noncommercial 1.0.0（`LICENSING.md`。Studio本体）。Issue E20-01、ADR-042、ADR-014。依存してよいのは MIT の `@katastudio/graph-contract`（PolyForm→MITは可）。

## 構成

- `src/model.ts`: 未信頼の入力を graph-contract の `validateEnvelope` で検査し、描画モデルへ変換する。違反なら何も描かない（`ContractError` は問題のコードとJSONパスだけを表示し、入力の値を表示しない）。矢印にするのは `resolved` の辺だけで、`unresolved`・`unknown`・`ambiguous` は起点ノードの件数と詳細パネルの文字で示す（ADR-042）。
- `src/layout.ts`: 決定的なレイアウト。契約は座標を持たない（ADR-014）。
  - `hierarchy`: `@dagrejs/dagre` に、ノード・辺をID順（UTF-16コード単位）で入れ、ノードの大きさ（220×56）と設定（`HIERARCHY_OPTIONS`）を固定する。dagre 3.1.4 は乱数を使わない。
  - `concentric`: 設計タブの同心円。レイヤー分類（内側からの順と各ノードのレイヤー）から座標を直接計算する。分類の無いノードは外周。
- `src/layout.worker.ts`・`src/layout-protocol.ts`・`src/layout-engine.ts`: レイアウトを Web Worker で実行し、結果をメモリ上だけに保持する（キーは revision・表示種別・描画するIDの指紋。同じrevisionに複数のAnalyzerのenvelopeがあるため）。Workerが無い・失敗した場合は同じ関数をメインスレッドで実行し、結果は同じ。
- `src/navigation.ts`: キーボード操作。グラフ全体で1つのタブ位置（roving tabindex）。→/← で読み順（上の行から、左から）の次・前へ進み、→の繰り返しで全ノードに到達する。↓/↑ は下・上の行の最も近いノード、Home/End は最初・最後。Enter/Space で詳細パネルを開き、Escape で閉じてノードへ戻る。
- `src/graph-view.tsx`・`src/graph-canvas.tsx`・`src/panels.tsx`: `GraphView`（React Flow）、解析状態（partial・failed・stale・未検証を文言で表示）、凡例、詳細パネルの枠、縮退表示。ノードはドラッグ・接続・削除できない（配置は常にレイアウトの結果）。
- 上限: 既定でノード500・描く辺2000（`DEFAULT_LIMITS`、`limits` で変更可）。超えたら図もレイアウトも作らず、種類別の件数表を表示する。
- `src/graph-ui.css`: React Flow の構造用CSS（`base.css`）を `components` 層に入れ、システムカラーで描く。

## 依存の選定（2026-12-10、ADR-048 (7) の14日規則）

| パッケージ | 版 | 公開日（npm registry） | ライセンス |
|---|---|---|---|
| `@xyflow/react` | 13.0.3 | 2026-11-23 | MIT |
| `@xyflow/system`（推移） | 1.0.1 | 2026-11-23 | MIT |
| `@dagrejs/dagre` | 3.1.4 | 2026-11-24 | MIT |
| `@dagrejs/graphlib`（推移） | 4.0.8 | 2026-11-24 | MIT |
| `zustand`・`classcat`・`react-compiler-runtime`（推移） | 5.1.0・5.0.5・1.0.0 | 2026-11-06・2024-04-02・2025-10-07 | MIT |
| `d3-*`（推移、zoom・drag・selection等） | 3.0.x・3.1.1 | 2026-11-03 | ISC（`d3-ease` は BSD-3-Clause） |
| `@types/d3-selection`（推移） | 3.0.13（ルートの overrides） | 2026-11-24 | MIT |
| `axe-core`（試験のみ、devDependencies） | 4.14.1 | 2026-11-16 | MPL-2.0 |

- ELK.js（EPL-2.0 OR GPL-3.0-or-later）は使わない（Issueのresearch_notes、LICENSING.md）。
- `@types/d3-selection` の最新 3.0.14 は公開7日（2026-12-04）のため、ルートの `overrides` で 3.0.13 に固定した。
- `axe-core` は試験だけで使い、Studioのバンドルに入らない（starter の依存閉包にも同じ版がある）。
- `@xyflow/react` 13.0.3 の型定義は `exactOptionalPropertyTypes` のもとで TS2344 が19件出る（`InternalNodeBase` と `NodeBase`）ため、`tsconfig.json` は `skipLibCheck: true`。このパッケージのコードは `exactOptionalPropertyTypes` で検査する。

## 試験

- `test/layout.test.ts`: `tests/fixtures/analyzer` のGraphEnvelope golden 全件の配置を `test/golden/` のgoldenと比較し、入力順を入れ替えても同じ配置になること、箱が重ならないこと、300ノードの配置時間、Workerの通信と縮退時のメインスレッド実行、キャッシュ。goldenの更新は `UPDATE_GOLDEN=1 npx vitest run test/layout.test.ts`（差分は画面上のノードの移動なのでレビューする）。
- `test/navigation.test.ts`: 全fixtureと300ノードで、→の繰り返しで全ノードに到達すること。
- `test/graph-view.test.tsx`（jsdom）: E20-01-AT01〜AT03、0ノード・孤立ノード、契約違反の不描画、入力値を表示しないこと・ブラウザのstorageに書かないこと、各状態の axe（jsdomでは計算できない color-contrast を除く）。
- `stories/`: fixture goldenと合成グラフ（300・501ノード）、契約違反のStorybook。`npm run build` が `storybook build` を実行する。
- 実ブラウザ（手動、CIでは動かさない）: `npm run build` 後に `storybook-static/` を 127.0.0.1 で配信し、Chromium系ブラウザで全Storyに axe-core 4.14.1（color-contrastを含む）を当てて違反0件、Large300でWorker（`layout.worker-*.js`）の読込み・300ノードの描画・キーボードでの移動と詳細パネルの開閉を確認した（2026-12-10）。React Flow の帰属リンク（#999、2.84:1）は `graph-ui.css` で上書きしている。

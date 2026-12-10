# tests/fixtures/analyzer-domain/

設計書§10.4に無い、Domain解析（Issue E15-01、`packages/analyzer-ts` の `analyzeDomain`）用のfixture。規約はADR-007（`packages/modules/<context>/domain/` と、型だけの宣言キット `packages/shared/domain-kit.ts` のマーカー。宣言元の同一性で判定）。§10.4の `reservation-domain`・`union-states`・`ambiguous-function` のgoldenは `tests/fixtures/analyzer/<case>/expected/analyzer-ts.domain.golden.json`。

```
<case>/
  fixture.json                                   # 目的と期待する結果
  project/                                       # 解析対象（tsconfig.json とソース）
  expected/analyzer-ts.domain.golden.json        # Domain解析の結果
```

| case | 内容 |
|---|---|
| `markers` | E10-04の `c-marker`（意図した要素14件のうちマーカーのある13件、負例6件、名前だけ同じローカルの `Entity`、別名import）に、`function` 宣言の操作・型別名の `Operation`・interfaceのheritageのマーカー・`let` の操作（marker-misused）、2つ目のコンテキスト（同名の `Money`、`export { a as b }`）、domain外のマーカー（outside-domain）、規約外の `domain` ディレクトリのexport関数（outside-layout、受入試験AT02）を足したもの |
| `transitions` | E10-04の `c-marker-transitions`（遷移導出の境界例11操作）に、stateをextendsしたinterface・インデックスアクセス・配列・別名の循環・型引数2個の `Operation`・interfaceとprimitiveの入力（作成）・状態でない出力を足したもの |
| `unresolved` | 解決できないマーカー（存在しないファイルからのimport）、解決できない入力、構文エラーのファイル（Test Plan failure） |
| `no-kit` | kitの無いdomain（`domain/kit/missing`。名前だけ同じローカルの `Entity` はマーカーにならない） |
| `starter-booking` | `project/` を持たない。解析対象は `packages/starter/test/fixtures/booking`（E10-02の予約ドメイン、受入試験AT01）で、tsconfigはstarterの `tsconfig.inner.json`。このfixtureは他のIssue（application・adapter・試験）でも変わるため、goldenのrevisionはプレースホルダに置き換えて比較する（Domainの結果が変わったときだけ失敗する）。kitのshimがstarterの `packages/shared/domain-kit.ts` を再exportするため、ルート外のファイルを読み `revisionPartial: true` になる |

- fixtureのコードは型検査・Lintの対象外（ルートの設定が `tests/fixtures/**` を除外）。`transitions` の `more.ts` は、別名の循環と型引数の不足を意図した型エラーとして含む
- 改行コードは変換しない（ルートの `.gitattributes`）。秘密情報・個人情報を置かない
- goldenの更新: `UPDATE_GOLDEN=1 npm test --workspace packages/analyzer-ts`（CIでは拒否）。差分をレビューしてコミットする

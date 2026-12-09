# TypeScriptの型契約と実行時の入力境界

アルゴリズムの誤算「なぜ人類は静的型に平伏したのか｜動的型の熱狂からTypeScript・Rustの制圧まで、型システム半世紀の歴史」。[元動画](https://www.youtube.com/watch?v=5iwZbRdCTLU)。2026-12-01、字幕1〜3312秒・1446行を全文精読。動画本体・日本語自動字幕・メタデータを取得し、ffprobeの尺3314.754秒と登録尺3315秒を照合。音声付き全編視聴・代表映像や全図表の照合は未実施。字幕を逐語転載せず独自に再構成した。

[106秒](https://www.youtube.com/watch?v=5iwZbRdCTLU&t=106s)から文字列の価格と数値の送料を加える例。[282秒](https://www.youtube.com/watch?v=5iwZbRdCTLU&t=282s)から型の概念と歴史。[935秒](https://www.youtube.com/watch?v=5iwZbRdCTLU&t=935s)からduck typing。[1100秒](https://www.youtube.com/watch?v=5iwZbRdCTLU&t=1100s)から大きいコードで暗黙の契約を追う負担。[1289秒](https://www.youtube.com/watch?v=5iwZbRdCTLU&t=1289s)からフィールド変更とリファクタリング。[1569秒](https://www.youtube.com/watch?v=5iwZbRdCTLU&t=1569s)から段階的な型付け。[1627秒](https://www.youtube.com/watch?v=5iwZbRdCTLU&t=1627s)から構造的部分型。[1678秒](https://www.youtube.com/watch?v=5iwZbRdCTLU&t=1678s)から型消去とエディタ支援。[1961秒](https://www.youtube.com/watch?v=5iwZbRdCTLU&t=1961s)からUnionとnarrowing。[2104秒](https://www.youtube.com/watch?v=5iwZbRdCTLU&t=2104s)から非同期通信の状態例。[2236秒](https://www.youtube.com/watch?v=5iwZbRdCTLU&t=2236s)から網羅性とテストの役割。[2395秒](https://www.youtube.com/watch?v=5iwZbRdCTLU&t=2395s)から複雑な型演算と検査費用。[2527秒](https://www.youtube.com/watch?v=5iwZbRdCTLU&t=2527s)からany・assertion・型の健全性。[2644秒](https://www.youtube.com/watch?v=5iwZbRdCTLU&t=2644s)から段階移行。[2668秒](https://www.youtube.com/watch?v=5iwZbRdCTLU&t=2668s)からunknown・schema・parser。[2745秒](https://www.youtube.com/watch?v=5iwZbRdCTLU&t=2745s)からbrand。[2770秒](https://www.youtube.com/watch?v=5iwZbRdCTLU&t=2770s)から他言語の型ヒント。[2948秒](https://www.youtube.com/watch?v=5iwZbRdCTLU&t=2948s)から論理と型、Rustの検査。[3172秒](https://www.youtube.com/watch?v=5iwZbRdCTLU&t=3172s)からAI生成コードと型検査。

## 採用した内容と独自補足

動画の後半で述べる、境界をunknownで受け、schemaを通した結果を内部へ渡す設計と、既存anyを一括で改修せず対象を絞って進める考え方を中心にSkillを作成した。既存functional-domain-modelingは業務状態と遷移を主題にするため、新SkillはTypeScriptの静的契約・実行時の入力・移行と検査の接続へ範囲を絞った。

独自補足として、型注釈とasや!では実行時検査を追加できず、トランスパイルのみのビルドは型検査の成功とは別である。parserで成功した後は元入力ではなく出力を渡す。型の推論元をschemaへ寄せても、設定されていない業務規則、認可、データの鮮度まで保証されない。stringのIDをbrandで区別することも実行時の値の出自を自動で証明しない。

動画の「switchの分岐漏れが全てエラーになる」にはnever等の網羅性検査が必要。通信中に既存データを保持する仕様もあり、booleanの組み合わせの全てを不正と断定しない。構造的型が余分なキーを常に禁止するわけでもない。strict/noImplicitAnyと明示的anyのlintも区別する。動画の一律の型演算・assertionの禁止はそのまま普遍的ルールにはせず、複雑さや検査時間を計測して適用範囲を決める。

普及の「制圧」、10万行という崩壊の閾値、静的型の絶対的安全性、テストの半数や実行時間の一般化、特定企業の移行理由、言語を使えば必ず速くなるという説明は、独立に裏付けた事実や採用判断の根拠にはしない。型のないコードのバグが誰にも検出・証明できないという主張も採らない。歴史全般、他言語の型機構、Rustの安全性の全主張を検証したとはしない。説明欄の章時刻と実際の字幕の位置にはずれがあるため、上記は取得字幕の時刻に基づく。

## 一次資料による補足確認

- [TypeScript Everyday Types: Type Assertions](https://www.typescriptlang.org/docs/handbook/2/everyday-types.html#type-assertions): assertionが除去され実行時の検査を行わないことを確認。
- [TypeScript Narrowing: Exhaustiveness checking](https://www.typescriptlang.org/docs/handbook/2/narrowing.html#exhaustiveness-checking): neverへの代入で分岐漏れを検出する形を確認。
- [Zod Basic usage](https://zod.dev/basics): parse/safeParseの出力・失敗、型推論、入力と出力が異なる場合を確認。schemaで定めた検査だけを保証として扱う。
- [TypeScript strict](https://www.typescriptlang.org/tsconfig/strict.html)、[JSからの移行](https://www.typescriptlang.org/docs/handbook/migrating-from-javascript.html): strict系の設定と、変換後に型エラーが発生し得ること、出力とエラーの区別を確認。
- [TypeScript Performance](https://github.com/microsoft/TypeScript/wiki/Performance): extendedDiagnostics、型の命名・明示、interfaceと交差型の関係の該当箇所を確認。特定の構文を全面禁止する根拠にはしない。

独自の小さい例でTypeScriptの正例・誤用の拒否、Zodの入力拒否と解析結果、assertionが誤った入力を検査しないことを検証する。元動画のコードや性能の再現、実サービスの改修は実施していない。

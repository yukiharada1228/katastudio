# RSCの設計とClient境界

[元動画](https://www.youtube.com/watch?v=qOC5gMhNxA8&t=0s)。2026-11-29に日本語自動字幕全文（0〜525秒）を精読。動画本体・字幕はローカル取得済み。音声付き全編視聴・紹介コードの実行は未実施。

- [52秒](https://www.youtube.com/watch?v=qOC5gMhNxA8&t=52s): サーバーでできる処理とクライアント処理を切り分ける方針。
- [98秒](https://www.youtube.com/watch?v=qOC5gMhNxA8&t=98s): サーバーから利用できるセッション情報の扱い。
- [151秒](https://www.youtube.com/watch?v=qOC5gMhNxA8&t=151s): 状態・Effect・ブラウザAPI等が必要な部分の切り出し。
- [227秒](https://www.youtube.com/watch?v=qOC5gMhNxA8&t=227s): 更新操作とServer Actionsに関する説明。
- [282秒](https://www.youtube.com/watch?v=qOC5gMhNxA8&t=282s): イベントハンドラーの説明。
- [361秒](https://www.youtube.com/watch?v=qOC5gMhNxA8&t=361s): サーバーに置くデータ取得モジュールとserver-only。
- [382秒](https://www.youtube.com/watch?v=qOC5gMhNxA8&t=382s): SWRの紹介。
- [436秒](https://www.youtube.com/watch?v=qOC5gMhNxA8&t=436s): Contextでユーザー情報を渡す説明と例。

## 適用限界・独自補足

概要欄には7:44のContext説明への訂正がある。訂正先コードは本確認では実行していない。React ContextをServer Componentsから直接読むことはできない。onChange等をReactが自動でClientへ分割するという説明は採用しない。GET以外のHTTPメソッドが技術的に使えないという一般化ではなく、レンダー中に更新を行わないという責務と区別する。useSWRはServer Component内で利用できない。

[Next.js公式の境界とContext](https://nextjs.org/docs/app/getting-started/server-and-client-components)に照合。イベント・状態・EffectはClient側に置き、Client providerをServer側から配置してもServer ComponentがContextを直接消費できるわけではない。[SWR公式](https://swr.vercel.app/docs/with-nextjs)もuseSWR等のフックはClient側とする。server-onlyは誤importを防ぐ仕組みであり、認可や機密情報の出力検査を代替しない。

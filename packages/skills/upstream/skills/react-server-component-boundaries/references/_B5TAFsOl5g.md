# React Server Components概要

[元動画](https://www.youtube.com/watch?v=_B5TAFsOl5g&t=0s)。2026-11-29に日本語自動字幕全文（0〜541秒）を精読。動画本体・字幕はローカル取得済み。音声付き全編視聴・紹介コードの実行は未実施。

- [60秒](https://www.youtube.com/watch?v=_B5TAFsOl5g&t=60s): サーバーで処理する部分のJavaScriptをブラウザへ送らないという動機。
- [94秒](https://www.youtube.com/watch?v=_B5TAFsOl5g&t=94s): SSRとhydrationを説明。
- [108秒](https://www.youtube.com/watch?v=_B5TAFsOl5g&t=108s): RSC payloadを使う構成の紹介。
- [167秒](https://www.youtube.com/watch?v=_B5TAFsOl5g&t=167s): クライアントで実行・hydrationする対象を減らす狙い。
- [224秒](https://www.youtube.com/watch?v=_B5TAFsOl5g&t=224s): コンポーネント単位のサーバーデータ取得。
- [296秒](https://www.youtube.com/watch?v=_B5TAFsOl5g&t=296s): ブラウザ依存の操作をClient Componentへ切り出す。
- [382秒](https://www.youtube.com/watch?v=_B5TAFsOl5g&t=382s): 状態・Effectを使うライブラリとサーバー実行の境界。

## 適用限界・独自補足

RSCとSSRを排他的な三択にしない。CSRが常に最遅、RSCが常に最速という性能順位やSEO効果は保証として採用しない。getServerSidePropsは特定フレームワークのAPIであり、SSR全般の制約ではない。ライブラリがServer Component内で動かないことと、RSCを使うアプリ全体から排除すべきことは別。

[React公式](https://react.dev/reference/rsc/server-components)ではRSCはビルド時にもリクエスト時にも実行されうる。Next.jsの初回表示ではSSRによるHTML生成も組み合わさる。Server Component自体のコードを送らない利点と、Client ComponentのJS・RSC payloadの転送コストを分ける。

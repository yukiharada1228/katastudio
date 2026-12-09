---
name: react-server-component-boundaries
description: React Server Componentsを使う画面で、データ取得と操作UIの境界、Context、ブラウザ依存ライブラリ、サーバー専用モジュールを配置・点検するときに使う。
---

DRAFT: 字幕全文を確認した出典から再構成した非公式Skill。実務手順と公式仕様による訂正は独自補足。

# RSCとClient Componentの境界を設計する

[概要編](references/_B5TAFsOl5g.md)は狙い、[実践編と訂正](references/qOC5gMhNxA8.md)は実装の境界を確認するときに参照する。動画の単純化された性能順位やライブラリの排除指示を一般則にしない。

React・フレームワーク・Routerの版と構成を調べてから設計する。RSCはSSRの代替となる排他的な方式ではない。初期HTML、RSC payload、Client用JSとhydrationをそれぞれ追い、削減したい転送・処理を決める。

## 必要な部分にClient境界を置く

- データ取得と非対話の構成はServer側、状態・Effect・通常のonClick/onChange・ブラウザAPIはClient側を候補にする。イベントをReactが自動でClientへ切り出すとは考えない。
- use clientはモジュールの境界。importの連鎖がClient側へ入ることと、Server側で作った要素をchildren等で渡すことを区別する。ページ全体への宣言を避けること自体を目的にせず、実際の境界とバンドルを調べる。
- Client Componentも初期表示でサーバー上の処理に関わりうる。window等を無条件にモジュールのトップレベルで参照せず、Effectやイベントなど利用可能な段階で扱う。
- Contextが必要ならClient providerを配置してClient側で消費する。Server ComponentがContextからユーザー情報を直接読む設計にしない。Server側で取得した渡せるデータをprops等で渡す。
- ブラウザ用ライブラリは適切なClient wrapper内で使えるか調べる。ライブラリ全体の置換を先に決めない。useSWRはClient側で使い、サーバー対応の一部APIと混同しない。

## データ取得と更新の責務を分ける

Serverから必要なデータを取得し、表示に必要なシリアライズ可能な値だけをClientへ渡す。server-onlyでサーバー専用モジュールの誤importを検出しても、秘密・認可の検査は別に必要。リクエスト由来のユーザーを正しく識別し、共有変数をセッション置場にしない。

レンダー中に更新の副作用を実行せず、Server Actionや更新APIの明示的な操作へ分ける。「Server ComponentsはGETしか送信できない」というHTTP制限には置き換えない。Cookieによる認証連携は一つの方式で、サーバーから利用できるセッション情報と既存の認証契約を先に確認する。

実装後は、初回表示・対話・更新・再訪、境界から渡る値、クライアントバンドルを確認する。RSCへ移しただけで速くなる、SEOが改善するとは報告しない。

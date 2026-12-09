---
name: cors-diagnosis
description: ブラウザのCORSエラーをOrigin、プリフライト、レスポンスヘッダー、中継の設定から診断する。
---

# CORSの失敗箇所を特定する

DRAFT: 字幕に基づく整理。音声付き全編視聴の検証は未完了。以下は講演の逐語記録ではなく、講演から着想した実務手順であり、補足した判断を含む。

## 出典の読み方

必要な話題の参照を読み、動画の主張とこのSkillで補った手順を区別する。登壇者の公式Skillや監修済み資料と称さない。

- [5OjVLSFcaWQ](references/5OjVLSFcaWQ.md) — 適用根拠・時刻・講演に固有の条件を確認する。

## 適用する手順
最初にブラウザの実際の通信を確認する。サーバー間の成功やcurlの成功だけでブラウザのCORS成功を判定しない。

1. 要求元と要求先のscheme・host・portを記録する。実際にブラウザが使ったURLで比較し、DNSの内部経路やCDNの裏側の別サーバーをOriginの差と混同しない。Redirect後の宛先も見る。
2. 実行場所がBrowserかServerか、通常の画像表示かfetch等の読取りかを確認する。画像表示ができてもCanvasの画素読取りまで可能とは限らない。
3. DevToolsでOPTIONSと本リクエストを分けて見る。本リクエストが送られていないのか、返ったレスポンスをJavaScriptが読めないのか、HTTPやNetwork自体が失敗したのかを区別する。
4. Method、Content-Type、追加Headerからプリフライトの要否を確認する。GETでもAuthorization等で必要になり得る。OPTIONSが認証、CDN、Proxy、Routerで落とされていないか調べる。
5. 許可Origin、Method、Header、資格情報モードを照合する。資格情報付きで許可Originに`*`を返す修正をしない。必要なOriginを明示し、動的に返すなら応答キャッシュもOriginに応じて扱う。エラー応答にも必要なHeaderが付くか確認する。
6. 修正箇所を実際に応答する層へ絞る。複数の層で同じHeaderを重複付与しない。ブラウザから成功・不許可Origin・実際に使うHeaderとMethodで再確認する。プリフライトcacheの影響も区別する。

CORSは認証やCSRF対策の代替にしない。単純なリクエストは副作用が起きてから読取りが制限されることもある。`no-cors`やブラウザの保護無効化を通常の修正にしない。

成果物は、Origin比較、失敗した段階、観測した要求・応答、原因となる層、最小の設定変更とブラウザ検証。追加資料は [MDN CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS)。

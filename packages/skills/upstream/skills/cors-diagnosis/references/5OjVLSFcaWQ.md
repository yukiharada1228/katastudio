# 5OjVLSFcaWQ

登壇者・解説者: りょうま

SOPを緩和するCORS、適用条件、プリフライトを実務例で説明する。

## 出典へ戻る

- [00:00](https://www.youtube.com/watch?v=5OjVLSFcaWQ&t=0s) — レスポンスが返らないことと、ブラウザがJavaScriptへ公開しないことを区別する。
- [03:00](https://www.youtube.com/watch?v=5OjVLSFcaWQ&t=180s) — CORSはサーバーの許可ヘッダーをブラウザが検査する仕組み。
- [09:30](https://www.youtube.com/watch?v=5OjVLSFcaWQ&t=570s) — scheme・host・portでOriginを比較する。
- [11:40](https://www.youtube.com/watch?v=5OjVLSFcaWQ&t=700s) — サーバー側fetch、同一OriginのProxy、画像表示、ブラウザfetchを比べる。
- [15:00](https://www.youtube.com/watch?v=5OjVLSFcaWQ&t=900s) — 単純でないクロスOriginリクエストに先立つOPTIONS。
- [18:20](https://www.youtube.com/watch?v=5OjVLSFcaWQ&t=1100s) — JSONやAuthorizationを伴うとプリフライトが必要になる例。
- [20:00](https://www.youtube.com/watch?v=5OjVLSFcaWQ&t=1200s) — CDN等の中継でもOPTIONSを通す設定を考える。

## 解釈上の限界

CORSだけでCSRF対策は完結しない。画像表示とCanvasの画素読み取りは別。クッキーは任意のOriginから読み出せるものではなく、送信条件に従う。自動字幕の「発生します/しません」の反転を鵜呑みにしない。

## 確認状態

DRAFT。日本語自動字幕をもとに独自に整理。映像抽出は補助資料であり、音声付き全編視聴の完了記録ではない。時刻は該当話題の導線であり、逐語引用の開始位置ではない。

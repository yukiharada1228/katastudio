# 関数としてのRNNの使い方

AIcia Solid Project。[元動画](https://www.youtube.com/watch?v=IcCIu5Gx6uA&t=0s)。2026-11-25に日本語自動字幕全文（0〜746秒）を確認。音声付き全編視聴・全数式の画面照合は未実施。

- [91秒](https://www.youtube.com/watch?v=IcCIu5Gx6uA&t=91s): 系列入力と初期状態、系列出力と最終状態を区別。
- [137秒](https://www.youtube.com/watch?v=IcCIu5Gx6uA&t=137s): 系列→系列、系列→1個、1個→系列の3パターン。
- [205秒](https://www.youtube.com/watch?v=IcCIu5Gx6uA&t=205s): 可変長を固定次元へ表す使い方。
- [334秒](https://www.youtube.com/watch?v=IcCIu5Gx6uA&t=334s): 条件から系列を出すデコーダー。
- [397秒](https://www.youtube.com/watch?v=IcCIu5Gx6uA&t=397s): 文章分類等の系列→ベクトルの例。
- [467秒](https://www.youtube.com/watch?v=IcCIu5Gx6uA&t=467s): 画像キャプションのベクトル→系列の例。
- [554秒](https://www.youtube.com/watch?v=IcCIu5Gx6uA&t=554s): 入出力の対応に応じた系列変換。
- [641秒](https://www.youtube.com/watch?v=IcCIu5Gx6uA&t=641s): エンコーダーとデコーダーを接続する例。

## 独自補足と限界

系列→系列というセルの利用形式と、長さが異なる変換タスクを区別する。音声認識が必ず1対1対応であるとは説明しない。固定長状態から完全な意味が得られる保証はない。

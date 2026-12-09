# 数量化IV類

AIcia Solid Project。[元動画](https://www.youtube.com/watch?v=xSoAy0wXu8s&t=0s)。2026-11-25に日本語自動字幕全文（0〜1013秒）を確認。音声付き全編視聴・全数式の画面照合・コード実行は未実施。字幕の用語誤認識を文脈から補正。

- [48秒](https://www.youtube.com/watch?v=xSoAy0wXu8s&t=48s): 距離・相関・主観評定等の類似度から可視化。
- [174秒](https://www.youtube.com/watch?v=xSoAy0wXu8s&t=174s): 多次元尺度構成法との関連を紹介。
- [424秒](https://www.youtube.com/watch?v=xSoAy0wXu8s&t=424s): 大きいほど似る類似度へ向きをそろえる。
- [494秒](https://www.youtube.com/watch?v=xSoAy0wXu8s&t=494s): 類似度で重み付けした得点差の二乗を用いる目的を説明。
- [621秒](https://www.youtube.com/watch?v=xSoAy0wXu8s&t=621s): 尺度の制約を置く必要性。
- [670秒](https://www.youtube.com/watch?v=xSoAy0wXu8s&t=670s): 固有値問題に帰着し、自明なゼロの成分を除く説明。
- [773秒](https://www.youtube.com/watch?v=xSoAy0wXu8s&t=773s): 相関行列から科目を可視化する個別例。

## 独自補足と限界

距離の符号反転、指数変換、相関は同じ問題を表すと限らない。負の重みと非負の重みでは目的の性質が異なる。中心化・尺度・自明解の除外・軸の選び方を省いた式をそのまま実装しない。MDSの全手法と同一と定義しない。

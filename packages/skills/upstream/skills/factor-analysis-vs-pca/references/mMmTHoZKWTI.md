# 主成分分析の導入

AIcia Solid Project。[元動画](https://www.youtube.com/watch?v=mMmTHoZKWTI&t=0s)。2026-11-25に日本語自動字幕全文（0〜1486秒）を精読。数式の全記号・全映像・音声の照合は未実施。字幕の用語誤認識を文脈に基づき補正した。

- [58秒](https://www.youtube.com/watch?v=mMmTHoZKWTI&t=58s): 相関のあるデータを圧縮する動機。数学テスト4つを合計する例は導入であり、PCAを単純な合計と定義していない。
- [242秒](https://www.youtube.com/watch?v=mMmTHoZKWTI&t=242s): 単位長さの重みベクトルで射影得点の分散を最大化する考え方。
- [337秒](https://www.youtube.com/watch?v=mMmTHoZKWTI&t=337s): 分散を保持することを「情報」の保持として説明。Shannon情報量や予測に必要な情報すべてとの同一視は避ける。
- [545秒](https://www.youtube.com/watch?v=mMmTHoZKWTI&t=545s): 先の成分と直交する次の成分を探す。無相関であることを独立の保証としない。
- [679秒](https://www.youtube.com/watch?v=mMmTHoZKWTI&t=679s): 圧縮後からの復元と誤差最小化の関係に言及。証明は省略されている。
- [825秒](https://www.youtube.com/watch?v=mMmTHoZKWTI&t=825s): 人工の12科目データに適用し、成分の重みと得点を説明。
- [1110秒](https://www.youtube.com/watch?v=mMmTHoZKWTI&t=1110s): 寄与率と残す成分数の関係。80〜90%という紹介値を普遍的な合格基準にしない。
- [1276秒](https://www.youtube.com/watch?v=mMmTHoZKWTI&t=1276s): 高次元の単語ベクトルを圧縮する応用例。疎行列を密行列化するとメモリを圧迫しうるため、そのまま実装指示にしない。中心化PCAと非中心化の打切りSVDを区別する必要がある。

前処理・検証・情報量の解釈に関する注意点は独自補足。実演のコードをこの確認で実行検証したわけではない。寄与率と下流の性能を別々に報告する。

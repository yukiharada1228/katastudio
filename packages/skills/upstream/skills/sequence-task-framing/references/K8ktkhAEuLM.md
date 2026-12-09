# GRUのゲート

AIcia Solid Project。[元動画](https://www.youtube.com/watch?v=K8ktkhAEuLM&t=0s)。2026-11-25に日本語自動字幕全文（0〜1032秒）を精読。音声付き全編視聴・コードの実行は未実施。 代表画像は[405]秒を確認。

- [75秒](https://www.youtube.com/watch?v=K8ktkhAEuLM&t=75s): SimpleRNNの更新式と情報が上書きされるという動機。
- [282秒](https://www.youtube.com/watch?v=K8ktkhAEuLM&t=282s): GRUの更新式を導入。
- [383秒](https://www.youtube.com/watch?v=K8ktkhAEuLM&t=383s): 更新ゲートを前の状態と候補の配合比として読む。
- [524秒](https://www.youtube.com/watch?v=K8ktkhAEuLM&t=524s): 候補状態へ使う過去情報をリセットゲートで調整。
- [653秒](https://www.youtube.com/watch?v=K8ktkhAEuLM&t=653s): 候補状態と状態更新の関係。
- [796秒](https://www.youtube.com/watch?v=K8ktkhAEuLM&t=796s): 式を演算グラフに対応させる。

## 実装との照合・独自補足

405秒の画像で、講義の更新は h=(1-z)⊙h_prev+z⊙candidate と確認した。この規約ではzが小さいほど前状態を保持する。対して[PyTorch GRU公式仕様](https://docs.pytorch.org/docs/2.15/generated/torch.nn.GRU.html)ではzが前状態の係数である。さらにresetの積を行列変換の前に置くか後に置くかも異なりうる。変数名だけ合わせて重みや式を移植しない。これは講義の誤りと断定する箇所ではなく、規約・実装差の照合である。

ゲートは成分ごとに動き、r=0でも更新ゲートが以前の状態を直接保持できるため、「resetが0ならセルの記憶全部が消える」と解釈しない。ベクトルの向きが変わるという説明だけを、勾配消失の数学的証明とは扱わない。長期依存の解決を任意の系列長に対する保証にしない。

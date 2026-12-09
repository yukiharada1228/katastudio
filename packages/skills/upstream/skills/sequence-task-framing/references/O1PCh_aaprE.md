# 双方向LSTMと利用できる文脈

AIcia Solid Project。[元動画](https://www.youtube.com/watch?v=O1PCh_aaprE&t=0s)。2026-11-25に日本語自動字幕全文（0〜428秒）を精読。音声付き全編視聴・コードの実行は未実施。 全編の映像照合は未実施。

- [19秒](https://www.youtube.com/watch?v=O1PCh_aaprE&t=19s): 単方向では前の文脈だけを使うという問題。
- [61秒](https://www.youtube.com/watch?v=O1PCh_aaprE&t=61s): 未知の単語でも後ろの文脈が解釈に役立つ例。
- [235秒](https://www.youtube.com/watch?v=O1PCh_aaprE&t=235s): 順方向と逆方向の2つのLSTMを導入。
- [269秒](https://www.youtube.com/watch?v=O1PCh_aaprE&t=269s): 逆方向は系列末尾から処理する。
- [321秒](https://www.youtube.com/watch?v=O1PCh_aaprE&t=321s): 同じ位置に対応する順逆の出力を組み合わせる。

## 実装との照合・独自補足

双方向は後ろの入力も参照するため、未来の観測が利用できない逐次予測へ、そのまま使うと情報漏洩になる。一方、既に全体が与えられた文章の処理には後方文脈を利用できる。未来という言葉を機械的に禁止せず、推論時に何が入力済みかで判断する。

逆順で計算した出力を元の位置にそろえ、結合方法と出力次元を確認する。[PyTorch LSTM公式仕様](https://docs.pytorch.org/docs/2.15/generated/torch.nn.LSTM.html)では各位置の順逆出力を連結する。最後のoutput要素と順逆の最終hidden stateは同じではない。この形状・状態の注意は独自補足で、講義で詳細に実演されたものではない。

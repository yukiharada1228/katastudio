# LSTMの状態とゲート

AIcia Solid Project。[元動画](https://www.youtube.com/watch?v=oxygME2UBFc&t=0s)。2026-11-25に日本語自動字幕全文（0〜1568秒）を精読。音声付き全編視聴・コードの実行は未実施。 代表画像は[385]秒を確認。

- [384秒](https://www.youtube.com/watch?v=oxygME2UBFc&t=384s): 6本の式を提示。
- [516秒](https://www.youtube.com/watch?v=oxygME2UBFc&t=516s): cとhを長期・短期という比喩で区別。
- [578秒](https://www.youtube.com/watch?v=oxygME2UBFc&t=578s): 前のcell状態を忘却ゲートで残し、候補を入力ゲートで加える。
- [923秒](https://www.youtube.com/watch?v=oxygME2UBFc&t=923s): 出力ゲートでhへ渡す情報を制御。
- [1125秒](https://www.youtube.com/watch?v=oxygME2UBFc&t=1125s): cellの加算経路と出力の役割をまとめる。
- [1399秒](https://www.youtube.com/watch?v=oxygME2UBFc&t=1399s): 式と図の演算を対応させる。

## 実装との照合・独自補足

385秒の板書では h=o⊙c と読め、標準的な出力式のtanhが見当たらない。[PyTorch LSTM公式仕様](https://docs.pytorch.org/docs/2.15/generated/torch.nn.LSTM.html)では h=o⊙tanh(c) と定義される。講義の式をそのまま標準実装として転記しない。講義の簡略化か特定の変種かは確認できておらず、標準実装との差として記録する。

cはcell state、hはhidden stateとして扱う。長期・短期の比喩は保持期間を保証しない。hも再帰の入力として次のゲートに影響する。LSTMという名前を「人間の長期記憶と短期記憶を併せ持つこと」の厳密な定義としない。勾配・学習の難しさがすべて解消されたという保証にも広げない。

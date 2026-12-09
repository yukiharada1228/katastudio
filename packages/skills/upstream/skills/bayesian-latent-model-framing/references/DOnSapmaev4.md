# 階層ベイズモデリング導入

AIcia Solid Project [元動画](https://www.youtube.com/watch?v=DOnSapmaev4&t=0s)。2026-11-25に日本語自動字幕全文（0〜1520秒）を確認。音声・画面全体・コードの実行は未確認。

- [98秒](https://www.youtube.com/watch?v=DOnSapmaev4&t=98s): 観測の背後の構造を確率の言葉で仮定する。
- [157秒](https://www.youtube.com/watch?v=DOnSapmaev4&t=157s): 仮定したモデルの下で未知パラメータを推定する。
- [308秒](https://www.youtube.com/watch?v=DOnSapmaev4&t=308s): 再生と高評価・低評価の関係へ潜在的な「面白さ」を置く仮説。
- [428秒](https://www.youtube.com/watch?v=DOnSapmaev4&t=428s): 評価の期待的な件数を再生量と指数関数的な係数で表す例。これをそのまま確率や率の実装にしない。
- [603秒](https://www.youtube.com/watch?v=DOnSapmaev4&t=603s): パラメータを与えたとき観測が従う分布まで決めて確率モデルになると説明。
- [649秒](https://www.youtube.com/watch?v=DOnSapmaev4&t=649s): MCMCとPyMCを使った計算に言及。事前分布や全実装の詳細は字幕で確認できていない。
- [725秒](https://www.youtube.com/watch?v=DOnSapmaev4&t=725s): パラメータ・個体別潜在変数の事後分布を読み取る例。
- [1134秒](https://www.youtube.com/watch?v=DOnSapmaev4&t=1134s): 公開直後の動画は評価されがちなため過大評価かもしれないと講師が留保。
- [1414秒](https://www.youtube.com/watch?v=DOnSapmaev4&t=1414s): 適合や仮説の検討への言及。詳細な診断はこの回で示されていない。

潜在変数を「本質」と呼ぶ説明は動機として扱う。尤度・事前分布・階層・識別を明示せず分析を完成扱いしない。指数関数の一次近似、各倍率、ランキングはこの動画の個別例で、普遍的な率として流用しない。評価件数から作った尺度を真の面白さの実証としない。生成モデル・推定・モデルの検証を別々に行う確認手順を独自に補った。

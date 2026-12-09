# 構造方程式モデリング入門

AIcia Solid Project [元動画](https://www.youtube.com/watch?v=GCuT6NY4ins&t=0s)。2026-11-25に日本語自動字幕全文（0〜1499秒）を確認。全映像・音声・数式記号の照合、実演コードの実行は未実施。

- [177秒](https://www.youtube.com/watch?v=GCuT6NY4ins&t=177s): 因子分析を復習し、観測変数と潜在変数を区別。
- [247秒](https://www.youtube.com/watch?v=GCuT6NY4ins&t=247s): パス図を導入し、特定の潜在変数と観測項目を対応させること、潜在変数間の関係・共分散を表すことを説明。
- [372秒](https://www.youtube.com/watch?v=GCuT6NY4ins&t=372s): 一方向の矢印と、相関を示す両方向の曲線を区別。
- [426秒](https://www.youtube.com/watch?v=GCuT6NY4ins&t=426s): 誤差・独自成分も図に含める。
- [526秒](https://www.youtube.com/watch?v=GCuT6NY4ins&t=526s): シンプルな図を方程式として読む。講師自身が図に厳密には問題がある旨に触れるため、その例を識別済みの完成モデルとして再利用しない。
- [868秒](https://www.youtube.com/watch?v=GCuT6NY4ins&t=868s): 観測の相関を再現する係数を求める。推定法の詳細は省略。
- [978秒](https://www.youtube.com/watch?v=GCuT6NY4ins&t=978s): 外生変数・誤差の分布を仮定し、含意される相関を再現する考え方。
- [1079秒](https://www.youtube.com/watch?v=GCuT6NY4ins&t=1079s): 人工のテストデータで言語力・数理力等を置いた例。化学や歴史科目の係数からモデル変更を考える。
- [1284秒](https://www.youtube.com/watch?v=GCuT6NY4ins&t=1284s): ワークエンゲイジメントと仕事・会社への気持ち、物質面・心理面の満足を結ぶ例。

## 独自の補足と一般化の制限

因子分析も制約付きモデル・斜交回転を扱えるため、「SEMだけが特定の負荷をゼロにできる」「因子は必ず独立」と一般化しない。線形SEMの導入例からSEM全体が常に一次式・正規分布に限定されるとも説明しない。観測との適合が良ければ実際の心の構造や因果が確定する、という実務手順にはしない。識別条件・尺度の固定・標本誤差・妥当性の確認を独自に追加した。講義例の係数を別の組織の改善効果に転用しない。

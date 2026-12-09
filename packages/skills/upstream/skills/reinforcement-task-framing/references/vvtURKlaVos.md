# GPIとデータ・方策・価値・環境の依存関係

AIcia Solid Project [動画](https://www.youtube.com/watch?v=vvtURKlaVos)。2026-12-01、取得済み字幕0〜975秒を全文精読。音声付き全編視聴・映像の全図照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[135秒](https://www.youtube.com/watch?v=vvtURKlaVos&t=135s)から状態・行動・報酬の復習、[198秒](https://www.youtube.com/watch?v=vvtURKlaVos&t=198s)から収集と改善のループを説明する。[270秒](https://www.youtube.com/watch?v=vvtURKlaVos&t=270s)からGPIを方策改善と方策評価の繰り返しと定義し、[303秒](https://www.youtube.com/watch?v=vvtURKlaVos&t=303s)からV・Qの推定、[360秒](https://www.youtube.com/watch?v=vvtURKlaVos&t=360s)から価値が方策の評価になる理由を扱う。

[484秒](https://www.youtube.com/watch?v=vvtURKlaVos&t=484s)からデータで方策・価値のどちらを学ぶか、[555秒](https://www.youtube.com/watch?v=vvtURKlaVos&t=555s)からデータ使用の有無、[587秒](https://www.youtube.com/watch?v=vvtURKlaVos&t=587s)からQだけを学習し選択規則で行動する構成、[636秒](https://www.youtube.com/watch?v=vvtURKlaVos&t=636s)から方策だけを学ぶ構成を挙げる。[684秒](https://www.youtube.com/watch?v=vvtURKlaVos&t=684s)からデータD・方策π・価値V/Q・MDPの四対象、[774秒](https://www.youtube.com/watch?v=vvtURKlaVos&t=774s)からQ学習・方策反復・AlphaGoの概略図を比較する。各手法の更新式・収束条件の導出ではない。

独自補足・修正: GPIは方策評価と方策改善の相互作用であり、データ収集を必須とする定義ではない。Qだけの学習でも行動を選ぶ方策は存在し、方策用の独立したパラメータがないことと方策がないことは異なる。Q^πの正確さを高めることと数値を大きくすることを混同しない。方策間の比較には報酬・割引率・状態や初期分布をそろえる必要がある。

greedyな選択の根拠がQ^πなのか最適Q*なのか推定値なのかを区別し、推定誤差のある近似値を最大化するだけで最適性・単調改善を断定しない。動画のAlphaGoの図は説明用の概略として扱い、特定の版の完全な訓練手順として実装しない。学習対象・既知モデル・データ生成・更新の各矢印を説明できることを成果とする。

定義の照合は[Sutton・Barto, Reinforcement Learning: An Introduction, 第2版の2014–2015年草稿](https://web.stanford.edu/class/psych209/Readings/SuttonBartoIPRLBook2ndEd.pdf)の§3.3–3.4・3.7・4.6。収益・価値の独自数値例を検算した。著者コード・実データ・強化学習モデルの訓練や性能評価は未実施。

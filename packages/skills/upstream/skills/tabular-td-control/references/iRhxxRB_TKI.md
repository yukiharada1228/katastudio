# オン／オフの名称より収集方策と対象を明示する

AIcia Solid Project [動画](https://www.youtube.com/watch?v=iRhxxRB_TKI)。2026-12-01、取得済み字幕0〜801秒を全文精読。音声付き全編視聴・映像の全図照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[45秒](https://www.youtube.com/watch?v=iRhxxRB_TKI&t=45s)からアルゴリズムの分類、[71秒](https://www.youtube.com/watch?v=iRhxxRB_TKI&t=71s)から定義の揺れへの問題提起、[104秒](https://www.youtube.com/watch?v=iRhxxRB_TKI&t=104s)から二択に分けにくい例、[234秒](https://www.youtube.com/watch?v=iRhxxRB_TKI&t=234s)から名称から性質を決めず具体的な性質を先に読む提案を扱う。

[369秒](https://www.youtube.com/watch?v=iRhxxRB_TKI&t=369s)からSARSAとQ学習を比較し、[383秒](https://www.youtube.com/watch?v=iRhxxRB_TKI&t=383s)から実行する方策と評価する方策の一致、[446秒](https://www.youtube.com/watch?v=iRhxxRB_TKI&t=446s)から五つ組のa′と方策依存、[499秒](https://www.youtube.com/watch?v=iRhxxRB_TKI&t=499s)から過去の別方策のデータを使えるかという観点を説明する。[560秒](https://www.youtube.com/watch?v=iRhxxRB_TKI&t=560s)から観点による分類の違い、[646秒](https://www.youtube.com/watch?v=iRhxxRB_TKI&t=646s)からデータ効率と安定性の傾向を挙げる。

独自補足・修正: 「明確な定義がない」を一般的な結論としない。標準的には収集する行動方策bと、価値を学ぶ対象方策πが一致するかを明記し、異なる方策の経験から対象を学ぶoff-policyを定義できる。データを再利用するか、古いログを使うか、どの補正があるかは別の軸として確認する。Sutton・Barto§5.5のbehavior/targetの定義と照合した。

Q学習も(s,a)の分布はbに依存する。定常なMDPで(s,a)を条件とした環境の(r,s′)の分布が方策に依存しないことと、全データが方策に無関係なことは異なる。古いログを使う場合も環境・報酬・状態表現が変わっていないか、必要な状態行動を含むかを確認する。基本SARSAで古いa′をそのまま使えば当時の方策を標的へ混ぜる。補正や対象方策からの再選択を伴う別方式まで不可能と断定しない。

多段の報酬を用いる方式は中間行動の分布も関わるため、最後にmaxがあるだけで補正不要としない。未精読のn-step以降の動画の手順を確認済みとはせず、ここでは一段の更新に限定する。on-policyは必ず安定、off-policyは必ず不安定・高効率という保証を避け、表形式の収束条件と近似・標本の違いを点検する。

定義は[Sutton・Barto第2版の2014–2015年草稿](https://web.stanford.edu/class/psych209/Readings/SuttonBartoIPRLBook2ndEd.pdf)の§2.4・5.5・6.1–6.5と照合。 独自の有限MDPで標本更新と表形式の学習を検算した。著者コード・実データ・深層モデルの訓練や性能評価は未実施。

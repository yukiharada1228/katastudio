# REINFORCEの収益標的とbaseline回帰

AIcia Solid Project [動画](https://www.youtube.com/watch?v=H_cx9IZseK0)。2026-12-01、取得済み字幕0〜1609秒を全文精読。音声付き全編視聴・映像の全図照合は未実施。自動字幕の誤認識は逐語引用しない。

[84秒](https://www.youtube.com/watch?v=H_cx9IZseK0&t=84s)から手法の出典の紹介。[389秒](https://www.youtube.com/watch?v=H_cx9IZseK0&t=389s)から期待値と標本平均。[440秒](https://www.youtube.com/watch?v=H_cx9IZseK0&t=440s)からQを実収益で近似する発想。[475秒](https://www.youtube.com/watch?v=H_cx9IZseK0&t=475s)から現在方策でのデータ収集。[508秒](https://www.youtube.com/watch?v=H_cx9IZseK0&t=508s)からエピソードの状態・行動・報酬。[566秒](https://www.youtube.com/watch?v=H_cx9IZseK0&t=566s)から方策勾配の復習。[644秒](https://www.youtube.com/watch?v=H_cx9IZseK0&t=644s)からQの条件付き期待値。[681秒](https://www.youtube.com/watch?v=H_cx9IZseK0&t=681s)から割引収益を計算する。[734秒](https://www.youtube.com/watch?v=H_cx9IZseK0&t=734s)から実収益による勾配の推定。[818秒](https://www.youtube.com/watch?v=H_cx9IZseK0&t=818s)から勾配上昇の更新。[884秒](https://www.youtube.com/watch?v=H_cx9IZseK0&t=884s)から複数エピソードの添字。[941秒](https://www.youtube.com/watch?v=H_cx9IZseK0&t=941s)から標本数と理論保証。[1065秒](https://www.youtube.com/watch?v=H_cx9IZseK0&t=1065s)からbaselineの選択。[1088秒](https://www.youtube.com/watch?v=H_cx9IZseK0&t=1088s)から行動平均と状態価値。[1149秒](https://www.youtube.com/watch?v=H_cx9IZseK0&t=1149s)からパラメータ付き状態価値の推定。[1207秒](https://www.youtube.com/watch?v=H_cx9IZseK0&t=1207s)からbaselineの回帰更新。[1424秒](https://www.youtube.com/watch?v=H_cx9IZseK0&t=1424s)から収集と更新の繰返し。

独自補足・修正: 報酬の添字はこのノートとSkillでは行動A_tの後をR_{t+1}へ統一する。G_t=R_{t+1}+γG_{t+1}を終端から後ろ向きに計算すれば全時刻O(T)。エピソード境界をまたいで足さず、計算上の打切りと真の終端を区別する。末尾に推定値を入れる場合は完全なMonte Carlo標的からの変更として扱う。

現在方策で収集し、同じθでscoreを評価したエピソード単位の増分和について不偏な期待勾配との対応を確認する。データの平均の一致を中心極限定理だけで説明せず、大数の法則の条件と、学習中に方策・分布が変化する問題を分ける。古いログへの無制限の反復更新や、可変長の全遷移数で割る平均を、エピソードごとの期待勾配と無条件に同一視しない。

baselineとして状態価値を学習しても、それだけでbootstrapping型Actor-Criticとは分類しない。actor重みに使うG−Vと、baselineへの回帰勾配は別に配線する。値の回帰損失が小さいこと・ネットワークを使うことを、TDの課題が解決済み・高次元でも学習が必ず成功する証拠にしない。歴史の年号や略語の逐語再現を実装根拠にせず、取得字幕だけで書誌の正確さを保証しない。

[Sutton・Barto第2版の2014–2016年草稿](https://web.stanford.edu/class/psych209/Readings/SuttonBartoRL.pdf)§13.3–13.5と§12.2を本文で照合した。草稿の逐次更新と期待勾配に関する脚注、終端・bootstrap・勾配の評価時点を確認。草稿にも一部の式と疑似コードで時間重みの規約が異なる箇所があるため、独自の式は対象の前方増分と対応させて検算した。著者コード・実環境・深層モデル訓練は未実施。

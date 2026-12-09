# 文脈表現の層を選んで混合する：出典 hMrOcH5dcGM

AIcia Solid Project [動画](https://www.youtube.com/watch?v=hMrOcH5dcGM)。2026-11-30、取得済み字幕0〜610秒を全文精読。音声付き全編視聴・図中数式の全行照合・モデル実行は未実施。自動字幕の誤認識は原論文と区別して扱う。

[59秒](https://www.youtube.com/watch?v=hMrOcH5dcGM&t=59s)から下流モデルの単語表現を改善する位置づけ。[133秒](https://www.youtube.com/watch?v=hMrOcH5dcGM&t=133s)から順方向・逆方向の言語モデルを説明。[211秒](https://www.youtube.com/watch?v=hMrOcH5dcGM&t=211s)から積層LSTM、[279秒](https://www.youtube.com/watch?v=hMrOcH5dcGM&t=279s)から共有する入力と出力、方向ごとに異なるLSTMを紹介。

[332秒](https://www.youtube.com/watch?v=hMrOcH5dcGM&t=332s)から既存特徴との連結、[391秒](https://www.youtube.com/watch?v=hMrOcH5dcGM&t=391s)から複数層の順逆状態、[426秒](https://www.youtube.com/watch?v=hMrOcH5dcGM&t=426s)からタスク別混合とスケールを説明する。異なる層の情報を使うのが主眼。

独自補足: [原論文](https://arxiv.org/html/1802.05365v2)と照合。混合係数はsoftmax正規化する。凍結したbiLMの特徴を使う基本形と、biLMのドメイン適応を区別する。両方向の利用可能性、token位置の整列、比較の方法は実務用の補足。上層ほど単に文脈量が多いという一軸の説明に固定せず、層の寄与を評価する。

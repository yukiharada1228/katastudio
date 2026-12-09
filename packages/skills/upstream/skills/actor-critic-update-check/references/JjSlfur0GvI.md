# TD標的によるActor-Criticと近似誤差

AIcia Solid Project [動画](https://www.youtube.com/watch?v=JjSlfur0GvI)。2026-12-01、取得済み字幕0〜1882秒を全文精読。音声付き全編視聴・映像の全図照合は未実施。自動字幕の誤認識は逐語引用しない。

[85秒](https://www.youtube.com/watch?v=JjSlfur0GvI&t=85s)からactorとcriticの役割。[159秒](https://www.youtube.com/watch?v=JjSlfur0GvI&t=159s)からA2Cの名称の紹介。[306秒](https://www.youtube.com/watch?v=JjSlfur0GvI&t=306s)から二種類のパラメータ。[322秒](https://www.youtube.com/watch?v=JjSlfur0GvI&t=322s)からTDと多段への発展。[435秒](https://www.youtube.com/watch?v=JjSlfur0GvI&t=435s)から方策勾配とREINFORCEの復習。[689秒](https://www.youtube.com/watch?v=JjSlfur0GvI&t=689s)からエピソード終了を待つ問題。[707秒](https://www.youtube.com/watch?v=JjSlfur0GvI&t=707s)から将来収益を次状態の価値へ置換。[747秒](https://www.youtube.com/watch?v=JjSlfur0GvI&t=747s)から一段TD標的。[809秒](https://www.youtube.com/watch?v=JjSlfur0GvI&t=809s)からTD誤差の形。[874秒](https://www.youtube.com/watch?v=JjSlfur0GvI&t=874s)からactorとcriticの更新。[1032秒](https://www.youtube.com/watch?v=JjSlfur0GvI&t=1032s)からactorの式を分解。[1169秒](https://www.youtube.com/watch?v=JjSlfur0GvI&t=1169s)からTD誤差とbaseline。[1232秒](https://www.youtube.com/watch?v=JjSlfur0GvI&t=1232s)から行動の良さの説明。[1450秒](https://www.youtube.com/watch?v=JjSlfur0GvI&t=1450s)からcriticの更新。[1493秒](https://www.youtube.com/watch?v=JjSlfur0GvI&t=1493s)から標的と予測の差。[1734秒](https://www.youtube.com/watch?v=JjSlfur0GvI&t=1734s)から全体のまとめ。

独自補足・修正: r+γV(S')は実現した将来収益そのものではなく、将来部分を推定したbootstrap標的。真のVπならE[δ|s,a]=Aπ(s,a)だが、近似Vでは条件付きバイアスがある。単一標本のδの符号を、その行動の真の優劣や因果効果と断定しない。次状態の価値を過大評価するとactor更新が真の勾配と逆を向く例を検算した。

criticの一段TD更新は標的を固定するsemi-gradientとして配線し、δ全体を損失として両端の値を微分する更新と区別する。更新前の同じ値でδを一回計算し、actorとcriticの順序で暗黙に違うδを使わない。終端は継続値0、途中打切りは別に判定する。

actorとcriticが存在する構造全般を、特定の同期バッチ方式A2Cと常に同一視しない。深いネットワークは必須ではなく、全Actor-Criticがon-policyであるとも言わない。ここで扱う現在方策の一段・多段推定と、別方策の補正が必要な方式を分ける。学習率を小さくすることだけで収束や単調改善を保証しない。

[Sutton・Barto第2版の2014–2016年草稿](https://web.stanford.edu/class/psych209/Readings/SuttonBartoRL.pdf)§13.3–13.5と§12.2を本文で照合した。草稿の逐次更新と期待勾配に関する脚注、終端・bootstrap・勾配の評価時点を確認。草稿にも一部の式と疑似コードで時間重みの規約が異なる箇所があるため、独自の式は対象の前方増分と対応させて検算した。著者コード・実環境・深層モデル訓練は未実施。

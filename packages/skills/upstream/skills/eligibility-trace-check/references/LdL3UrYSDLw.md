# 訪問の重複をまとめるtraceと更新の再帰

AIcia Solid Project [動画](https://www.youtube.com/watch?v=LdL3UrYSDLw)。2026-12-01、取得済み字幕0〜2189秒を全文精読。音声付き全編視聴・映像の全図照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[4秒](https://www.youtube.com/watch?v=LdL3UrYSDLw&t=4s)から前編の指数を時刻差に訂正し、[33秒](https://www.youtube.com/watch?v=LdL3UrYSDLw&t=33s)から現在のδを過去へ配る重み、[136秒](https://www.youtube.com/watch?v=LdL3UrYSDLw&t=136s)から履歴を時刻差で更新する式を説明する。[234秒](https://www.youtube.com/watch?v=LdL3UrYSDLw&t=234s)から同じ状態を時刻2・4・6に訪れ時刻10で更新する例、[263秒](https://www.youtube.com/watch?v=LdL3UrYSDLw&t=263s)から(γλ)^8+(γλ)^6+(γλ)^4へまとめ、[337秒](https://www.youtube.com/watch?v=LdL3UrYSDLw&t=337s)からtraceの定義に対応させる。

[406秒](https://www.youtube.com/watch?v=LdL3UrYSDLw&t=406s)から予想より大きい報酬の例、[710秒](https://www.youtube.com/watch?v=LdL3UrYSDLw&t=710s)から複数訪問分をまとめる直観、[980秒](https://www.youtube.com/watch?v=LdL3UrYSDLw&t=980s)から一時刻進む際の時間差、[1081秒](https://www.youtube.com/watch?v=LdL3UrYSDLw&t=1081s)から現在も同じ状態なら1を足す説明、[1165秒](https://www.youtube.com/watch?v=LdL3UrYSDLw&t=1165s)から初期化・減衰・加算の再帰、[1250秒](https://www.youtube.com/watch?v=LdL3UrYSDLw&t=1250s)からαδzによる価値更新を扱う。

[1315秒](https://www.youtube.com/watch?v=LdL3UrYSDLw&t=1315s)からVとzの配列による実装、[1363秒](https://www.youtube.com/watch?v=LdL3UrYSDLw&t=1363s)から初期化、[1380秒](https://www.youtube.com/watch?v=LdL3UrYSDLw&t=1380s)からδの計算、[1389秒](https://www.youtube.com/watch?v=LdL3UrYSDLw&t=1389s)からzの更新、[1434秒](https://www.youtube.com/watch?v=LdL3UrYSDLw&t=1434s)からVの更新、[1558秒](https://www.youtube.com/watch?v=LdL3UrYSDLw&t=1558s)からδ_2とδ_3の係数の比較、[1807秒](https://www.youtube.com/watch?v=LdL3UrYSDLw&t=1807s)からまとめる。

独自補足・修正: 累積traceの再帰はe_t=γλe_{t−1}+one_hot(S_t)。繰り返し状態の全訪問を足すのでe_t(s)>1にもなり、確率や正規化した貢献率ではない。上書きで1にするreplacing traceとは別。大きい報酬でもδ全体の符号を確認し、更新量を報酬の符号だけで決めない。

実装は更新前のVでδを一回計算して保存し、古いtraceを減衰し現在状態へ1を足して、同じδでV全体を更新する。エピソードの開始時にe=0へ戻し、終端への最後の報酬による更新の前に消さない。履歴の全走査は不要になるが、密な配列では一段O(|S|)の更新と二つの配列の記憶が必要。オンラインのVの変化による前方観測との差は別に残る。

定義・同値の範囲・Q(λ)との違いは[Sutton・Barto第2版の2014–2015年草稿](https://web.stanford.edu/class/psych209/Readings/SuttonBartoIPRLBook2ndEd.pdf)の§7.3–7.6と照合した。独自の有限系列で訪問和と再帰、凍結した前方・後方の増分、オンラインとの差、終端とリセットを検算。著者コード・実データ・深層モデルの訓練や性能評価は未実施。

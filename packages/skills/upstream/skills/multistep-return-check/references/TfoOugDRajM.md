# λ-returnの重み・正規化・端点

AIcia Solid Project [動画](https://www.youtube.com/watch?v=TfoOugDRajM)。2026-12-01、取得済み字幕0〜1091秒を全文精読。音声付き全編視聴・映像の全図照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[122秒](https://www.youtube.com/watch?v=TfoOugDRajM&t=122s)からTDの発展としての位置付け、[210秒](https://www.youtube.com/watch?v=TfoOugDRajM&t=210s)から一段TDとn-step TDを復習する。[382秒](https://www.youtube.com/watch?v=TfoOugDRajM&t=382s)からnを選ぶ課題、[419秒](https://www.youtube.com/watch?v=TfoOugDRajM&t=419s)から複数のn-step誤差を混ぜる式、[488秒](https://www.youtube.com/watch?v=TfoOugDRajM&t=488s)からλの名前と範囲を扱う。

[516秒](https://www.youtube.com/watch?v=TfoOugDRajM&t=516s)からλ=1を直接代入する問題と極限の別定義、[594秒](https://www.youtube.com/watch?v=TfoOugDRajM&t=594s)から全部のnを使い遠いnの重みを下げる意図、[648秒](https://www.youtube.com/watch?v=TfoOugDRajM&t=648s)からλ=1/2の例、[734秒](https://www.youtube.com/watch?v=TfoOugDRajM&t=734s)から係数の和が2になること、[753秒](https://www.youtube.com/watch?v=TfoOugDRajM&t=753s)から1/2倍の調整、[768秒](https://www.youtube.com/watch?v=TfoOugDRajM&t=768s)から一般の1−λの正規化を説明する。[931秒](https://www.youtube.com/watch?v=TfoOugDRajM&t=931s)からλも選ぶ必要があること、[970秒](https://www.youtube.com/watch?v=TfoOugDRajM&t=970s)から後方観測とtraceの次回案内へ進む。

独自補足・修正: 固定した同じ候補vによるn-step収益の重みは(1−λ)λ^(n−1)。λ<1で和1であり、n=1の指数は0。γは元の収益の時間割引、λはn-step標的の混合比であり同じ役割ではない。正規化された重みで誤差を混ぜることと、収益を混ぜて同じv(s)を引くことは一致する。同じ値を使う前提を途中で変えない。

終端まで残りmステップなら、n<mの重み付き収益に加えて、完全収益へλ^(m−1)の残りの重みをまとめる。有限のデータ列なのに無限和を途中で切り、最後の質量を捨てない。λ=0は一段、λ=1は有限エピソードの完全収益となる。継続課題のλ=1は、γ<1・有界報酬と候補など収益が定まりbootstrapの極限が消える条件を先に置く。

どのn・λでも同じ固定方策の価値を評価するので、「より良い別の解へ収束する」という一般化はしない。有限標本の誤差・分散・計算遅延を含めて比較する。有限列の重み和と端点、混合した収益を再帰式で検算した。後方観測のeligibility traceやオンラインで値が変わる場合の同値性は、この回で確認済みとはせず後続動画の対象として分ける。

定義と終端の重みは[Sutton・Barto第2版の2014–2015年草稿](https://web.stanford.edu/class/psych209/Readings/SuttonBartoIPRLBook2ndEd.pdf)の§7.1–7.2と照合。独自の有限列・有限MDPで期待値・重み・終端・方策の違いを検算した。著者コード・実データ・深層モデルの訓練や性能評価は未実施。

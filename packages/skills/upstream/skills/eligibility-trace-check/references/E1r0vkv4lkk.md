# TD誤差の望遠和とλ-returnの展開

AIcia Solid Project [動画](https://www.youtube.com/watch?v=E1r0vkv4lkk)。2026-12-01、取得済み字幕0〜2516秒を全文精読。音声付き全編視聴・映像の全図照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[97秒](https://www.youtube.com/watch?v=E1r0vkv4lkk&t=97s)から前方観測TD(λ)、[211秒](https://www.youtube.com/watch?v=E1r0vkv4lkk&t=211s)から後方観測、[281秒](https://www.youtube.com/watch?v=E1r0vkv4lkk&t=281s)から貢献の直観を紹介する。[451秒](https://www.youtube.com/watch?v=E1r0vkv4lkk&t=451s)から時刻と状態の関数z_t(s)、[474秒](https://www.youtube.com/watch?v=E1r0vkv4lkk&t=474s)から過去の訪問時刻の重みの和、[556秒](https://www.youtube.com/watch?v=E1r0vkv4lkk&t=556s)から初期値0・減衰・現在状態への加算の再帰、[661秒](https://www.youtube.com/watch?v=E1r0vkv4lkk&t=661s)から状態行動のtraceに触れる。

[768秒](https://www.youtube.com/watch?v=E1r0vkv4lkk&t=768s)からn-step誤差と一段誤差の和、[995秒](https://www.youtube.com/watch?v=E1r0vkv4lkk&t=995s)から展開と中間の価値の打消し、[1296秒](https://www.youtube.com/watch?v=E1r0vkv4lkk&t=1296s)からn-step標的の置換の説明、[1591秒](https://www.youtube.com/watch?v=E1r0vkv4lkk&t=1591s)からλ誤差と(γλ)の重みを持つ一段誤差の和、[1750秒](https://www.youtube.com/watch?v=E1r0vkv4lkk&t=1750s)から和の順序と等比級数で係数を整理する。[2200秒](https://www.youtube.com/watch?v=E1r0vkv4lkk&t=2200s)から前方の更新式を並べ、[2333秒](https://www.youtube.com/watch?v=E1r0vkv4lkk&t=2333s)から得られたδを先に足す説明へ進み、続きは後編へ分かれる。

独自補足・修正: 同じ候補vから全時刻のδ_t=R_{t+1}+γv(S_{t+1})−v(S_t)を作れば、G_t^(n)−v(S_t)=Σ_{k=0}^{n−1}γ^kδ_{t+k}と望遠和で示せる。値を更新してvの版が変わると中間項が同じ数でなくなり、同じ証明は使えない。有限エピソードでは終端値0を置き、λ-returnの最後の質量も含めてΣ(γλ)^kδへまとめる。無限和の交換には絶対収束などを置き、γλ=1の継続課題で無条件に交換しない。

traceは訪問履歴とγλから決まる重みであり、報酬によらない。大きいzを良い状態・正の収益への因果的貢献と解釈しない。更新の向きと大きさにはδとαも必要。状態行動traceを使う場合もSARSA(λ)と各種Q(λ)の対象方策・切断条件は別に確認する。英語の語源の説明は数式・実装の根拠にしない。

定義・同値の範囲・Q(λ)との違いは[Sutton・Barto第2版の2014–2015年草稿](https://web.stanford.edu/class/psych209/Readings/SuttonBartoIPRLBook2ndEd.pdf)の§7.3–7.6と照合した。独自の有限系列で訪問和と再帰、凍結した前方・後方の増分、オンラインとの差、終端とリセットを検算。著者コード・実データ・深層モデルの訓練や性能評価は未実施。

# ε–δの誤差評価からδを作り、証明を完成する

AIcia Solid Project [ε–δ論法の演習](https://www.youtube.com/watch?v=yfu3_G4eyCk)。2026-12-01、取得済み字幕0〜1207秒・308行を全文精読。[1137秒の代表フレーム](https://www.youtube.com/watch?v=yfu3_G4eyCk&t=1137s)も確認し、字幕だけでは同定しにくかった演習の式x³と1/(1+x²)を照合した。音声付き全編視聴・動画の全図照合は未実施。自動字幕の誤認識は逐語引用しない。

[100秒](https://www.youtube.com/watch?v=yfu3_G4eyCk&t=100s)から連続性の定義の復習。[176秒](https://www.youtube.com/watch?v=yfu3_G4eyCk&t=176s)からx²の連続性を例にする。[199秒](https://www.youtube.com/watch?v=yfu3_G4eyCk&t=199s)から定義を書いて止まる例。[335秒](https://www.youtube.com/watch?v=yfu3_G4eyCk&t=335s)から問題の全体像。[381秒](https://www.youtube.com/watch?v=yfu3_G4eyCk&t=381s)から誤差の見通しから始める方法。[427秒](https://www.youtube.com/watch?v=yfu3_G4eyCk&t=427s)から連続の直感。[523秒](https://www.youtube.com/watch?v=yfu3_G4eyCk&t=523s)からx=a+hの展開。[616秒](https://www.youtube.com/watch?v=yfu3_G4eyCk&t=616s)から差分を定数倍で抑える発想。[700秒](https://www.youtube.com/watch?v=yfu3_G4eyCk&t=700s)から出力誤差から入力幅を決める。[777秒](https://www.youtube.com/watch?v=yfu3_G4eyCk&t=777s)から正のaでの証明。[837秒](https://www.youtube.com/watch?v=yfu3_G4eyCk&t=837s)から局所範囲を制限する理由。[897秒](https://www.youtube.com/watch?v=yfu3_G4eyCk&t=897s)からεによる最終評価。[932秒](https://www.youtube.com/watch?v=yfu3_G4eyCk&t=932s)から探索と完成した証明の違い。[1011秒](https://www.youtube.com/watch?v=yfu3_G4eyCk&t=1011s)から解き方のまとめ。[1134秒](https://www.youtube.com/watch?v=yfu3_G4eyCk&t=1134s)からx³と有理関数の演習。[1151秒](https://www.youtube.com/watch?v=yfu3_G4eyCk&t=1151s)から微分による目安。

動画の中心は、先にx=a+hと置いて出力の差を調べ、局所的に定数倍で抑える見通しを得てからδを選び、最後に定義の順で証明を書くこと。動画はa>0に制限してx²を示すが、独自補足ではa=0・負のaも扱う。定義から書き始める手順自体を禁止する規則にはしない。

独自に完成したx²の証明: 任意のa∈R、ε>0に対しC=2|a|+1、δ=min(1,ε/C)>0と置く。|x−a|<δならh=x−aとして|h|<1、|x²−a²|=|h||2a+h|≤|h|(2|a|+|h|)≤|h|C<δC≤ε。δはεとaから選び、その後の任意のxへ同じ値を使う。局所条件1を落とすと大きいεで評価が成立しない場合がある。

代表フレームの二演習も独自に評価した。x³は|h|<1で|(a+h)³−a³|≤(3a²+3|a|+1)|h|なのでδ=min(1,ε/(3a²+3|a|+1))。g(x)=1/(1+x²)は分母(1+x²)(1+a²)≥1+a²より、δ=min(1,ε(1+a²)/(2|a|+1))で同様に示せる。これらは映像にある問題に対する独自の解答で、登壇者がこの解答を提示したとはしない。

微分の目安には局所半径が必要。|f′(u)|≤M、M>0をa近くで使えるなら、平均値の定理等の前提を確かめ、その近傍の半径ρとε/Mのminを取る。δ=ε/(|f′(a)|+1)だけを全εへ無条件に使わない。独自の反例f(x)=1000x²、a=0、ε=0.01ではその目安のδ=0.01内のx=0.005でも|f(x)|=0.025>ε。局所範囲の条件を落としたことが原因。

定数倍の評価は便利だが、全ての連続関数に同じ形の局所Lipschitz評価が必要なわけではない。例えばsqrt(x)を定義域[0,∞)の0で示すならδ=ε²でよい。点での連続性と一様連続性も区別する。x²は各aで連続だがR全体で一様連続ではなく、ε0=1、任意のδ>0に対してx=1/δ、y=x+δ/2を選ぶと|x−y|<δだが|x²−y²|=1+δ²/4>1となる。

数値の近接テストは全xを覆う証明ではない。量化順序、定義域、局所条件、δの正値、最後の厳密な不等号を式で確認した上で、小さい有限配列を反例・計算ミスの点検に使う。実施したのは字幕全文・代表一枚の確認と独自の証明・検算で、演習の全映像や外部の形式証明システムによる検証は未実施。

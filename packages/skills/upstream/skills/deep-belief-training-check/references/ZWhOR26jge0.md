# DBNの上位無向モデル・下位の有向生成と学習段階

AIcia Solid Project [生成モデルに潜入 第8回](https://www.youtube.com/watch?v=ZWhOR26jge0)。2026-12-01、字幕0〜1929秒・886行を全文精読。音声付き全編視聴・全映像や図表の照合は未実施。自動字幕を逐語転載せず独自に整理した。

[52秒](https://www.youtube.com/watch?v=ZWhOR26jge0&t=52s)から原論文と歴史的背景。[164秒](https://www.youtube.com/watch?v=ZWhOR26jge0&t=164s)から画像生成と分類。[249秒](https://www.youtube.com/watch?v=ZWhOR26jge0&t=249s)からBoltzmann machineの復習。[412秒](https://www.youtube.com/watch?v=ZWhOR26jge0&t=412s)から局所の条件付き確率。[464秒](https://www.youtube.com/watch?v=ZWhOR26jge0&t=464s)から二群間だけに結合するRBM。[512秒](https://www.youtube.com/watch?v=ZWhOR26jge0&t=512s)からデータ固定と自由な分布の学習。[682秒](https://www.youtube.com/watch?v=ZWhOR26jge0&t=682s)からDBNの層と画像・ラベル。[759秒](https://www.youtube.com/watch?v=ZWhOR26jge0&t=759s)から上位の双方向と下位の一方向。[848秒](https://www.youtube.com/watch?v=ZWhOR26jge0&t=848s)から上位associative memoryと下位の変換。[923秒](https://www.youtube.com/watch?v=ZWhOR26jge0&t=923s)から重み共有・無限の深さという解釈。[1024秒](https://www.youtube.com/watch?v=ZWhOR26jge0&t=1024s)から学習の二段階。[1088秒](https://www.youtube.com/watch?v=ZWhOR26jge0&t=1088s)から層ごとのgreedy学習。[1165秒](https://www.youtube.com/watch?v=ZWhOR26jge0&t=1165s)から推定した表現を上位の訓練入力へ使う。[1229秒](https://www.youtube.com/watch?v=ZWhOR26jge0&t=1229s)からcomplementary priorと保証の説明。[1269秒](https://www.youtube.com/watch?v=ZWhOR26jge0&t=1269s)からup-downとepoch数。[1358秒](https://www.youtube.com/watch?v=ZWhOR26jge0&t=1358s)から上向き推定から生成側を更新。[1446秒](https://www.youtube.com/watch?v=ZWhOR26jge0&t=1446s)から上位のGibbs更新と下向き生成。[1514秒](https://www.youtube.com/watch?v=ZWhOR26jge0&t=1514s)から生成とrecognitionの重みを分ける。[1671秒](https://www.youtube.com/watch?v=ZWhOR26jge0&t=1671s)からラベルを固定した画像生成。[1754秒](https://www.youtube.com/watch?v=ZWhOR26jge0&t=1754s)から別の初期化と短い鎖。[1805秒](https://www.youtube.com/watch?v=ZWhOR26jge0&t=1805s)から観測画像からの分類。

動画はRBMの条件付き推定を下から積み上げ、上位の二層を無向のassociative memory、下位を上から下への有向生成にしたモデルを説明する。観測画像とラベルの同時モデルとして生成も分類も行い、層ごとのgreedy学習を初期値にup-downで調整する。上向きrecognitionと下向き生成の重みを分けることも紹介する。歴史的な画像例・分類誤差は動画の紹介であり、こちらでのMNIST訓練や性能再現ではない。発表年等の沿革全般や「epoch」という語の起源の推測はSkillの根拠にしない。

独自にp(v,h1,h2,h3,y)=p_top(h2,h3,y)p(h1|h2)p(v|h1)と書く。上位の正規化した同時分布と、各親で正規化した下向き条件付き分布から、全体の同時分布が決まる。生成の向きと推定の方向は別で、上向きのqを全体の厳密事後と仮定しない。全層を一つの無向エネルギーとするDBMとも区別する。原論文名・著者はHinton・Osindero・Teh (2006)。

表現の独自補足: 28×28は784画素。二値化した入力と確率値を入力する近似を分け、上位への二値標本と活性確率を取り違えない。a∈{0,1}が確率1/2、子の条件付きがσ(−1+4a)なら、確率の平均は約0.610758だが、aを平均1/2に置換するとσ(1)≈0.731059になる。ラベルのone-hotも独立なBernoulli群と同じ状態空間ではない。

更新の独自補足: 有向Bernoulli子のlog尤度を直接微分すると、親aからの重みの勾配はa(s−p_model)となる。共分散E[as]−E[a]E[s]では一般に代用できない。親を常に1、子の観測平均を0.75、モデル予測を0.2とすれば、共分散は0でも条件付きlog尤度の平均勾配は0.55。動画の同時活動と各周辺の積の説明は、下位の全有向重みへそのまま適用する実装規則として採用しない。上位RBMの正負差と、生成・recognitionそれぞれの条件付き誤差を分ける。

下限の独自整理: 下位p(v|h)とq(h|v)を固定した時、上位p(h)を変えるELBOの差はE_q log p_new(h)−E_q log p_old(h)。出発点で下限が厳密なら、厳密な下限改善からその出発点以上のlog尤度を示せる。しかし近似推定や短いCD鎖を使った各更新に同じ保証を先取りしない。生成的な目的であることも過学習しない根拠にはならず、検証データで調べる。

一次資料の補足照合: [Hinton・Osindero・Teh原論文の著者公開版](https://www.cs.toronto.edu/~hinton/absps/fastnc.pdf)の§4–5とAppendix Bで、下位固定の下限の議論、CDでの保証の限定、生成とrecognitionの別更新を確認した。§6.1では30 epochは各層に対する設定であり、微調整の短い上位鎖は生成図の長い鎖と別だと照合した。全文精読や擬似コードの実行はしていない。

生成ではラベルを固定して上位を動かせるが、分類では正解ラベルを入力しない。サンプラーの初期化・固定変数・更新回数・下向き確率を標本か平均で出すかも記録する。独自の小さい有限ハイブリッドモデルの正規化と周辺化、条件付きlog尤度の勾配、下限の関係を検算した。原論文の擬似コードをコピーした学習実装やMNIST再現はしていない。

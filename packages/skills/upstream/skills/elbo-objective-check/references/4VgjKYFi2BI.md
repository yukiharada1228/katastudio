# ELBOの複数表現と固定項・下限の読み方

AIcia Solid Project [生成モデルに潜入](https://www.youtube.com/watch?v=4VgjKYFi2BI)。2026-12-01、取得済み字幕0〜1974秒・787行を全文精読。音声付き全編視聴・全映像の照合は未実施。自動字幕を逐語転載せず独自に整理した。

[84秒](https://www.youtube.com/watch?v=4VgjKYFi2BI&t=84s)から記号と計算困難な周辺・事後の復習。[356秒](https://www.youtube.com/watch?v=4VgjKYFi2BI&t=356s)から同時分布の分解と五つの姿。[391秒](https://www.youtube.com/watch?v=4VgjKYFi2BI&t=391s)から定義式。[475秒](https://www.youtube.com/watch?v=4VgjKYFi2BI&t=475s)からlog比を差へ分ける。[510秒](https://www.youtube.com/watch?v=4VgjKYFi2BI&t=510s)からθに依存しない項。[559秒](https://www.youtube.com/watch?v=4VgjKYFi2BI&t=559s)から事前と条件付き生成による分解。[680秒](https://www.youtube.com/watch?v=4VgjKYFi2BI&t=680s)から再構成の相性という直感。[807秒](https://www.youtube.com/watch?v=4VgjKYFi2BI&t=807s)から事前へのKLのマイナス。[881秒](https://www.youtube.com/watch?v=4VgjKYFi2BI&t=881s)から正則化としての解釈。[992秒](https://www.youtube.com/watch?v=4VgjKYFi2BI&t=992s)から周辺と事後による分解。[1110秒](https://www.youtube.com/watch?v=4VgjKYFi2BI&t=1110s)から推定と真の事後のKL。[1203秒](https://www.youtube.com/watch?v=4VgjKYFi2BI&t=1203s)から独立観測のlog尤度の和。[1305秒](https://www.youtube.com/watch?v=4VgjKYFi2BI&t=1305s)からELBOとlog尤度の下限関係。[1537秒](https://www.youtube.com/watch?v=4VgjKYFi2BI&t=1537s)から五つの姿の復習。

動画は定義、θの分離、生成と推定の相性と正則化、事後との相性と尤度、下限という五つの用途で同じELBOを読む。式の表現と用途を整理したもので、独立した五つの目的関数を足し合わせる設計ではない。①E_q log(pθ(x,z)/q)、②E_q log pθ(x,z)+H(q)、③E_q log pθ(x|z)−D(q||p(z))、④log pθ(x)−D(q||pθ(z|x))、⑤L≤log pθ(x)という関係を、同じqと観測について扱う。

独自補足: ②でH(q)を落としてよいのはqがθに依存せずφを固定したθの偏微分。φについては期待値の測度・サンプルとlog qも動くため、θの簡略化を使い回せない。共有パラメータやθに依存する推定器なら独立の記号を使っていても依存関係を再確認する。③の第1項は観測分布のlog尤度で、仮定なしにMSEと同一視しない。KLの罰則は硬い制約ではない。

④⑤は事後KLが非負なので下限だと説明する。条件付き事後へのKLと事前へのKLは違う。近似族が真の事後を含まなければ、最適化後も下限のギャップが残り得る。和のELBOと一標本、ミニバッチ平均・全データ和の尺度も区別する。独立同分布の前提なく各観測の尤度を掛け合わせない。

動画は変分自由エネルギーの呼称で最大化する符号を使う。独自SkillはLをELBO、loss=−Lと明示し、free energyの名前だけから最適化方向を決めない。一次資料の補足照合として[Kingma–Welling原論文](https://arxiv.org/pdf/1312.6114)§2.2式(1)〜(3)で事後KL・下限・事前KLの三表現を確認した。[FristonらのDEM原論文](https://www.fil.ion.ucl.ac.uk/spm/doc/papers/DEM_A_variational_treatment_of_dynamic_systems.pdf)のVariational Bayes for static models・式(1)の直後には、物理の対応量と符号を逆にしてlog evidenceとともに増やす流儀だという注記がある。両論文を全編精読した記録ではなく、関係する式と注記の照合。

独自の確率推定の注意: q=(1/2,1/2)、pθ(x,z)=(0.4,0.2)ならlog pθ(x)=log0.6。一標本z=1で計算するlog[pθ(x,z)/q(z|x)]=log0.8はlog0.6より大きい。理論的な期待値の下限と、Monte Carlo推定値が毎回下限内にあることは別である。有限モデルの全列挙と勾配の検算を行い、実生成モデルの訓練はしていない。

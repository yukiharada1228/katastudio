# パラメータ空間のtraceと勾配の評価時点

AIcia Solid Project [動画](https://www.youtube.com/watch?v=pXJigtsFiaA)。2026-12-01、取得済み字幕0〜2704秒を全文精読。音声付き全編視聴・映像の全図照合は未実施。自動字幕の誤認識は逐語引用しない。

[124秒](https://www.youtube.com/watch?v=pXJigtsFiaA&t=124s)から一標本ずつの更新。[270秒](https://www.youtube.com/watch?v=pXJigtsFiaA&t=270s)からn-stepへの置換。[344秒](https://www.youtube.com/watch?v=pXJigtsFiaA&t=344s)からλ-return。[381秒](https://www.youtube.com/watch?v=pXJigtsFiaA&t=381s)からTD誤差の展開。[458秒](https://www.youtube.com/watch?v=pXJigtsFiaA&t=458s)から前方と後方の表。[588秒](https://www.youtube.com/watch?v=pXJigtsFiaA&t=588s)から得られたTD誤差を過去へ配る。[762秒](https://www.youtube.com/watch?v=pXJigtsFiaA&t=762s)から最初のパラメータ更新。[993秒](https://www.youtube.com/watch?v=pXJigtsFiaA&t=993s)から過去の状態の勾配を足す。[1154秒](https://www.youtube.com/watch?v=pXJigtsFiaA&t=1154s)から共通のδを括り出す。[1213秒](https://www.youtube.com/watch?v=pXJigtsFiaA&t=1213s)からベクトルtraceの定義。[1496秒](https://www.youtube.com/watch?v=pXJigtsFiaA&t=1496s)からtraceの再帰。[1576秒](https://www.youtube.com/watch?v=pXJigtsFiaA&t=1576s)からactorのscoreを使うtrace。[1846秒](https://www.youtube.com/watch?v=pXJigtsFiaA&t=1846s)から状態全体にまとめる視点。[2031秒](https://www.youtube.com/watch?v=pXJigtsFiaA&t=2031s)からパラメータへの感度。[2134秒](https://www.youtube.com/watch?v=pXJigtsFiaA&t=2134s)から重み付き勾配の和。[2200秒](https://www.youtube.com/watch?v=pXJigtsFiaA&t=2200s)から誤差逆伝播との類比。[2453秒](https://www.youtube.com/watch?v=pXJigtsFiaA&t=2453s)から過去の微分係数が変わらないという説明。[2575秒](https://www.youtube.com/watch?v=pXJigtsFiaA&t=2575s)から再帰とまとめ。

独自補足・修正: 非線形の近似器では、微分というだけで過去状態の勾配がパラメータ更新後も同じとは言えない。通常の再帰traceが保持するのは、その時点のパラメータで計算して保存した過去の勾配。全過去状態を現在のパラメータで再評価した和とは異なる。V(w)=w²でwが1から2へ動けば勾配は2から4へ変わる反例を確認した。

パラメータtraceは符号を持ち、勾配が相殺し得る。線形近似でも特徴の内積を介して別状態へ影響するため、正のδなら過去の全状態価値が同時に増えるとは限らない。誤差を各出力からパラメータへ戻す類比と、環境の時間遷移やδの全依存を微分するBPTTを区別する。全体の収益の厳密な勾配を計算できたとの証明に使わない。

割引された初期収益のactor更新には時刻の重みも対応させる。Skillでは独自に、critic e_w=γλ_w e_w+∇V、actor e_θ=γλ_θ e_θ+I_t∇logπ、I_t=γ^tという規約を示し、固定した勾配列・δ列について前方の時間重みと後方の増分が一致することを検算した。動画の式へ無条件に同値とせず、平均報酬などの別目的とも分ける。通常onlineの値・勾配の変化がある場合、凍結した前方標的との厳密な一致を主張しない。

[Sutton・Barto第2版の2014–2016年草稿](https://web.stanford.edu/class/psych209/Readings/SuttonBartoRL.pdf)§13.3–13.5と§12.2を本文で照合した。草稿の逐次更新と期待勾配に関する脚注、終端・bootstrap・勾配の評価時点を確認。草稿にも一部の式と疑似コードで時間重みの規約が異なる箇所があるため、独自の式は対象の前方増分と対応させて検算した。著者コード・実環境・深層モデル訓練は未実施。

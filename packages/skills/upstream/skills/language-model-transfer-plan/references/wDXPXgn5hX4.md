# 言語モデルを下流タスクへ転移する：出典 wDXPXgn5hX4

AIcia Solid Project [動画](https://www.youtube.com/watch?v=wDXPXgn5hX4)。2026-11-30、取得済み字幕0〜1527秒を全文精読。音声付き全編視聴・図中数式の全行照合・モデル実行は未実施。自動字幕の誤認識は原論文と区別して扱う。

[445秒](https://www.youtube.com/watch?v=wDXPXgn5hX4&t=445s)からラベル作成の負担を起点に、[555秒](https://www.youtube.com/watch?v=wDXPXgn5hX4&t=555s)から事前学習とfine-tuningを説明。[612秒](https://www.youtube.com/watch?v=wDXPXgn5hX4&t=612s)から次単語予測、[836秒](https://www.youtube.com/watch?v=wDXPXgn5hX4&t=836s)から出力層の変更と下流学習を説明する。

[1026秒](https://www.youtube.com/watch?v=wDXPXgn5hX4&t=1026s)からdecoder由来の構造、学習する位置埋め込み、causal maskを紹介。[1202秒](https://www.youtube.com/watch?v=wDXPXgn5hX4&t=1202s)からタスク用出力、[1325秒](https://www.youtube.com/watch?v=wDXPXgn5hX4&t=1325s)から文の組や質問と候補の入力系列化を説明する。

訂正・独自補足: [GPT初代の原論文](https://cdn.openai.com/research-covers/language-unsupervised/language_understanding_paper.pdf)と照合。事前学習はBooksCorpusで、1B Wordは比較対象のデータであり両方で同じモデルを学習したとしない。各タスクへ別々に調整するので、同一重みで全タスクを解く説明ではない。最終層の変更と全体の重み更新を区別し、fine-tuningの補助LM損失の存在も補足。選択式QAは候補間softmaxで、独立二値分類とは同義ではない。NLIを意見への賛否と定義せず、含意・矛盾・中立として扱う。

# ユーザー体験からフロントエンドの遅さを切り分ける

[元動画](https://www.youtube.com/watch?v=j0MtGpJX81E&t=0s)。2026-11-27に日本語自動字幕全文（0〜9362秒）を精読。動画本体・字幕はローカル取得済み。音声付き全編視聴・画面の全操作確認・紹介ツールの実行は未実施。

- [475秒](https://www.youtube.com/watch?v=j0MtGpJX81E&t=475s): 拡張や環境のノイズを抑えた計測。
- [690秒](https://www.youtube.com/watch?v=j0MtGpJX81E&t=690s): 指標の点数だけを目的にせず、CPU・通信等へ分解する。
- [750秒](https://www.youtube.com/watch?v=j0MtGpJX81E&t=750s): 先読みには競合や転送コストもある。
- [996秒](https://www.youtube.com/watch?v=j0MtGpJX81E&t=996s): ユーザー体験の計測はサーバー応答や往復も含む。
- [1900秒](https://www.youtube.com/watch?v=j0MtGpJX81E&t=1900s): Coverageで観測したコードの実行割合を見る。
- [2221秒](https://www.youtube.com/watch?v=j0MtGpJX81E&t=2221s): LCP要素だけでなく、そこへ至るロードと描画を追う。
- [2374秒](https://www.youtube.com/watch?v=j0MtGpJX81E&t=2374s): Coverageとチャンク細分化のトレードオフ。
- [4138秒](https://www.youtube.com/watch?v=j0MtGpJX81E&t=4138s): 第三者通信をローカルで遮断し見通しを良くする。
- [5304秒](https://www.youtube.com/watch?v=j0MtGpJX81E&t=5304s): 初期表示を全データ取得まで待つ設計の検討。
- [3738秒](https://www.youtube.com/watch?v=j0MtGpJX81E&t=3738s): リクエストの待ち時間とサーバー処理を分ける論点。
- [6418秒](https://www.youtube.com/watch?v=j0MtGpJX81E&t=6418s): mountを起点とする取得などの依存をコードで確認する。
- [6912秒](https://www.youtube.com/watch?v=j0MtGpJX81E&t=6912s): API応答をlocal overrideする。
- [7118秒](https://www.youtube.com/watch?v=j0MtGpJX81E&t=7118s): CSSを差し替えてフッターの初期ちらつきの仮説を検証。
- [7476秒](https://www.youtube.com/watch?v=j0MtGpJX81E&t=7476s): 複数回の計測とキャッシュによる変動。
- [7723秒](https://www.youtube.com/watch?v=j0MtGpJX81E&t=7723s): bundle analyzerで重複する依存を見る。
- [8241秒](https://www.youtube.com/watch?v=j0MtGpJX81E&t=8241s): 重いコンパイル処理をWorkerへ移す案。
- [9138秒](https://www.youtube.com/watch?v=j0MtGpJX81E&t=9138s): 改善案の選択と議論の素材として計測する。

## 確認範囲と限界

LAPRASの特定時点の調査実演であり、当方で現行サイトを計測・改修した記録ではない。字幕の単位や関数名に誤認があるため、297MB等の数値は採用しない。国別のGoogle評価設定、SIの価値、指標と原因の一対一の対応、常にソースコードを見ない方がよいといった発言は一般則にしない。API並列化のために認証・認可を省くことは指示しない。

## 2026-11-27の公式資料との照合（独自補足）

- [Long Task](https://web.dev/articles/optimize-long-tasks)は50msを超えるタスク。字幕の150msという言及や60fpsの約16.7msのフレーム予算とは分ける。
- [INP](https://web.dev/articles/inp)は操作から次の描画までの応答性で、初期ロード後に入力を受け付けるまでの待ち時間ではない。TBTと同一の指標にも置き換えない。
- [localStorage](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage)はプライベートモードだから常に存在しないわけではない。そのセッションの終了時に消えることや、保存を拒む設定の影響を区別する。
- [NetworkのTiming](https://developer.chrome.com/docs/devtools/network/reference/#timing-explanation)ではQueueing/Stalledはブラウザ側の待ちも含む。Waiting/TTFBもネットワーク往復とサーバーの応答準備を含むため、待ち時間をすべてサーバー処理時間としない。
- [Local overrides](https://developer.chrome.com/docs/devtools/overrides/)ではローカルに変更したリソースを返し、キャッシュも無効化される。動画中の差替え前後で時間が不変という説明を仕様として固定しない。

# Next.js App Routerのデータ境界と認可

ムーザルちゃんねる「知らないとあぶない？Next.jsセキュリティの話」。[元動画](https://www.youtube.com/watch?v=LolugLiLhHs)。公開日2024-06-28。2026-12-02、字幕0〜952秒・365行を全文精読。動画本体・日本語自動字幕・メタデータを取得し、ffprobeの953.634秒と登録尺954秒を照合。音声付き全編視聴・代表映像と全図表の照合は未実施。字幕を逐語転載せず独自に整理した。

[105秒](https://www.youtube.com/watch?v=LolugLiLhHs&t=105s)からClient Componentのpropsへの余分な情報の転送。[141秒](https://www.youtube.com/watch?v=LolugLiLhHs&t=141s)からDB由来のユーザーオブジェクトの例。[255秒](https://www.youtube.com/watch?v=LolugLiLhHs&t=255s)からselectとDTOによる対策。[365秒](https://www.youtube.com/watch?v=LolugLiLhHs&t=365s)からORMのomitへの言及。[380秒](https://www.youtube.com/watch?v=LolugLiLhHs&t=380s)からServer Actionsの引数。[410秒](https://www.youtube.com/watch?v=LolugLiLhHs&t=410s)から本人のuserIdを送る例。[432秒](https://www.youtube.com/watch?v=LolugLiLhHs&t=432s)からクライアントによる書き換え。[508秒](https://www.youtube.com/watch?v=LolugLiLhHs&t=508s)からサーバー側のsessionと権限確認。[540秒](https://www.youtube.com/watch?v=LolugLiLhHs&t=540s)から認証・認可の配置。[622秒](https://www.youtube.com/watch?v=LolugLiLhHs&t=622s)から当時のMiddlewareの制約。[679秒](https://www.youtube.com/watch?v=LolugLiLhHs&t=679s)からlayoutの検査。[707秒](https://www.youtube.com/watch?v=LolugLiLhHs&t=707s)から描画順序の説明。[751秒](https://www.youtube.com/watch?v=LolugLiLhHs&t=751s)から遷移時の再レンダーの注意。[770秒](https://www.youtube.com/watch?v=LolugLiLhHs&t=770s)からpageとデータ取得・更新関数の検査。[839秒](https://www.youtube.com/watch?v=LolugLiLhHs&t=839s)からHTTP経由のDB接続の補足。[888秒](https://www.youtube.com/watch?v=LolugLiLhHs&t=888s)からまとめ。

## Skillへ整理した内容と補正

動画の三つの中心は、Clientへ渡すpropsからの情報漏洩、Server Actionsで本人のIDをクライアントから信じる危険、データに近い位置での認証・認可である。既存react-server-component-boundariesはRSCの配置や実行場所が中心のため、新Skillはデータの最小化と認可のレビューへ絞った。動画の三つだけでWebセキュリティ全体を網羅するとはしない。

独自補足として、DTOの型注釈だけでは実体の余計なフィールドは消えない。明示的な新しいオブジェクトやselectで投影する。server-onlyが防ぐ誤importと、許可されない値をpropsで渡すことも別である。画面に表示しなくても、転送された値は確認できる場合がある。

Server Actionの本人は検証済みsessionから取得する。userIdを引数に取ること自体を禁止せず、編集対象のIDと実行者を区別し、その対象を操作してよいか確認する。入力schemaの通過、ログイン、対象の認可、許可する更新フィールドはそれぞれ別の条件である。

707秒からの「pageが先でlayoutが後」という順序の説明を、全構成の厳密な実行順の保証としては採用しない。重要なのはlayoutが子の実行や送信を止める認可境界ではなく、遷移時の部分再利用もあること。pageの検査だけでactionsまで保護されるとも考えない。

622秒以降のMiddlewareがEdge runtimeに限定されNode.js APIを使えないという説明は2024年時点の背景として残す。現行ではNext.js15.5でMiddlewareのNode.js runtimeが安定化し、16でProxyへ改称・Node.jsが既定となるため、現在の普遍的制約にしない。動画自身も839秒以降でHTTPベースのDB接続の選択肢に触れている。ORMのomitの現行APIや採用driverを再現したとはしない。

## 公式資料による補足確認

- [Next.js Data Security](https://nextjs.org/docs/app/guides/data-security): DALの認可と最小DTO、Clientへのデータ転送、server-only、直接POSTされるServer Actionsと入力検証、action内の再認証・認可、Origin/Host照合の該当本文を確認。
- [Next.js Authentication](https://nextjs.org/docs/app/guides/authentication#layouts-and-auth-checks): layoutの部分再利用と子の実行・RSC payload、データに近い検査の該当本文を確認。
- [Next.js Proxy](https://nextjs.org/docs/app/api-reference/file-conventions/proxy#runtime): 現行runtime、matcherとServer Functions、version historyを確認。旧動画のMiddlewareの説明と現行仕様を区別する。

2026-12-02時点の公式ガイドの該当箇所を確認したもので、全てのNext.js版や脆弱性を調査済みとはしない。独自の小さい関数でDTOの実行時投影と型注釈だけの漏洩、sessionを使った本人更新、他人・tenantの操作拒否と副作用がないことを検算する。Next.jsの実ビルドでのRSC payload・直接POST・遷移の再現、実アプリへの修正やスキャンは未実施。

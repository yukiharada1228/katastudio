# 私の開発ワークフロー：原因仮説と可逆な増分

和田卓人「基調講演: 私の開発ワークフロー (和田 卓人) - REDMINE JAPAN Vol.2」、Redmine Japan。[元動画](https://www.youtube.com/watch?v=IQ7lDefJLtk)。2026-12-03、日本語自動字幕0〜2440秒・949行を全文精読。動画本体・字幕・メタデータを取得し、ffprobe 2442.934秒と登録尺2443秒を照合。音声付き全編視聴・代表映像や全図表の照合は未実施。字幕には誤認識が多いため、画面上のコードや図の正確な再現を行ったとはしない。独自に整理し、字幕全文は配布しない。

## 内容と時刻

- [336秒](https://www.youtube.com/watch?v=IQ7lDefJLtk&t=336s)：プログラマーを問題解決者として捉え、現状と望む状態の差へ向き合う。
- [438秒](https://www.youtube.com/watch?v=IQ7lDefJLtk&t=438s)：留学生の日本語学習の振り返りが続かない事例。入力画面の改善へ直行しない。
- [599秒](https://www.youtube.com/watch?v=IQ7lDefJLtk&t=599s)：現象から原因方向へ掘り下げる。[687秒](https://www.youtube.com/watch?v=IQ7lDefJLtk&t=687s)：ヒアリングから起動・ログイン・自発的な開始・長文入力の負荷を探る。
- [765秒](https://www.youtube.com/watch?v=IQ7lDefJLtk&t=765s)：慣れたツール、通知、短い対話を候補にし、LINE Botへ。技術での解決へ偏りがあることも本人が述べる。
- [933秒](https://www.youtube.com/watch?v=IQ7lDefJLtk&t=933s)：現在地から意味のある最小の一歩を踏み出し、評価し修正する反復。
- [1072秒](https://www.youtube.com/watch?v=IQ7lDefJLtk&t=1072s)：one-way/two-way door、決定の可逆性。[1150秒](https://www.youtube.com/watch?v=IQ7lDefJLtk&t=1150s)：undo、抽出とインライン化、Gitを戻る技術として紹介。
- [1254秒](https://www.youtube.com/watch?v=IQ7lDefJLtk&t=1254s)：新旧を共存させて段階的に置き換える話と橋の事例。
- [1432秒](https://www.youtube.com/watch?v=IQ7lDefJLtk&t=1432s)：学びと価値を積み上げる増分。[1531秒](https://www.youtube.com/watch?v=IQ7lDefJLtk&t=1531s)：技術検証とゼロフィーチャーリリース。[1596秒](https://www.youtube.com/watch?v=IQ7lDefJLtk&t=1596s)：最小アプリの配備と動作観測。[1709秒](https://www.youtube.com/watch?v=IQ7lDefJLtk&t=1709s)：初期の接続・配備の問題を早く見つける。
- [1743秒](https://www.youtube.com/watch?v=IQ7lDefJLtk&t=1743s)：必要十分なモデリング。事実とそこから得る情報、利用者・会話・メッセージの永続化を段階的に考える。
- [1930秒](https://www.youtube.com/watch?v=IQ7lDefJLtk&t=1930s)：バージョン管理・テスト・自動化の三本柱。
- [1967秒](https://www.youtube.com/watch?v=IQ7lDefJLtk&t=1967s)：DBの一意制約違反を画面で親切に扱う修正例。[2003秒](https://www.youtube.com/watch?v=IQ7lDefJLtk&t=2003s)：コミット種別と本文の理由。[2024秒](https://www.youtube.com/watch?v=IQ7lDefJLtk&t=2024s)：再現テストの失敗確認。[2085秒](https://www.youtube.com/watch?v=IQ7lDefJLtk&t=2085s)：PRの作業一覧。[2146秒](https://www.youtube.com/watch?v=IQ7lDefJLtk&t=2146s)：実装で成功させる。[2185秒](https://www.youtube.com/watch?v=IQ7lDefJLtk&t=2185s)：成功後に整理する。
- [2295秒](https://www.youtube.com/watch?v=IQ7lDefJLtk&t=2295s)：全体のまとめ。システムを作らない解決も含む。[2357秒](https://www.youtube.com/watch?v=IQ7lDefJLtk&t=2357s)以降は司会の応答と終了で、実質的な追加QAはない。末尾2440秒まで確認。

## Skillの範囲と独自補足

既存legacy-tddはテストのないコードの保護と抽出、quality-and-deliveryは品質への投資が中心。今回は課題の捉え方から技術検証・増分・可逆性・作業履歴までをつなぐ開発計画のSkillに絞る。

原因を一つ発見すれば必ず解決するという保証にせず、観察と検証で修正する仮説とする。「なぜ」の固定回数は要求しない。LINE、Node.js、Heroku、初期LINE Botの固定IP等は当時の事例であり、現行サービスの仕様や推奨構成として再現しない。ゼロ機能の配備が業務価値や本番の準備完了を証明するとも扱わない。

以下は講演の実演をそのまま規約にせず加えた実務上の補足。Gitでコードを戻しても外部への副作用や移行済みデータは自動で戻らない。共有履歴の打消しと未共有作業の破棄を分ける。失敗テストをコミットする実演は共有ブランチでCIを失敗させ続ける許可ではない。コミット種別は講演の順序を固定せず既存規約と実際の変更内容に従う。DBの事前バリデーションだけでは競合を防げないため、一意制約を維持したうえで期待する衝突を扱う。講演中の画面コード・DB競合処理・デプロイを実際に再現したとはしない。

## 一次資料による補足確認

- [Git revert公式](https://git-scm.com/docs/git-revert)：既存コミットの変更を打ち消す新しいコミットを記録する操作であり、resetやrestoreと異なる。取り消したい対象と作業ツリーの状態に応じて使い分ける。
- [Danilo Sato: Parallel Change](https://martinfowler.com/bliki/ParallelChange.html)：インターフェイス変更をexpand・migrate・contractの三段階へ分ける原著の説明。動画のシステム更新の比喩と、API移行の具体的な適用範囲を区別する。
- [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/)：typeと任意の本文・footer、fixとfeat、その他のtypeを許す規約。すべてのコミットの本文やtest→feat→refactorの順番を要求する仕様ではない。

2026-12-03に上記の該当部分を確認。実環境の変更・本番配備・特定フレームワークでの動作検証は未実施。

# BvzjpAe3d4g

登壇者・解説者: 成瀬允宣

APIやDBが未完成でも、境界の差し替えで先行開発する。固定したクラス構成をそのまま採用する話ではない。

## 出典へ戻る

- [07:21](https://www.youtube.com/watch?v=BvzjpAe3d4g&t=441s) — APIもDBも未完成だが納期は決まっている状況。触れる試作品で試行錯誤する。
- [15:52](https://www.youtube.com/watch?v=BvzjpAe3d4g&t=952s) — Hexagonal/Ports and Adaptersから、ビジネスを中心に外部を交換可能にする説明。
- [26:39](https://www.youtube.com/watch?v=BvzjpAe3d4g&t=1599s) — Input/Output境界と、制御の流れ・ソースの依存の違い。
- [34:54](https://www.youtube.com/watch?v=BvzjpAe3d4g&t=2094s) — Controllerは入力を変換し、Use Caseはアプリケーションの手順を組み立てる。
- [48:53](https://www.youtube.com/watch?v=BvzjpAe3d4g&t=2933s) — 仮のUse Case、例外を返す実装、インメモリRepositoryでUIやロジックを先行確認する。
- [51:57](https://www.youtube.com/watch?v=BvzjpAe3d4g&t=3117s) — WebのHTTP request/responseとPresenterの接続に課題。
- [60:15](https://www.youtube.com/watch?v=BvzjpAe3d4g&t=3615s) — この実装ではPresenterを省き、Output Dataを戻り値にする選択。
- [62:50](https://www.youtube.com/watch?v=BvzjpAe3d4g&t=3770s) — Message Busで多数のUse Case注入を整理する事例。
- [68:43](https://www.youtube.com/watch?v=BvzjpAe3d4g&t=4123s) — 定型的なコード・DI設定はscaffoldingで支える。
- [78:57](https://www.youtube.com/watch?v=BvzjpAe3d4g&t=4737s) — 依存を逆転する目的は業務側に変更の主導権を置くこと。

## 解釈上の限界

自動字幕が特に不正確。iOS専用起源との説明は一般的定義として採用しない。Presenter省略・Message Busは登壇者の採用例であり必須構成ではない。後半には雑談とQ&Aが含まれる。

## 確認状態

DRAFT。日本語自動字幕をもとに独自に整理。映像抽出は補助資料であり、音声付き全編視聴の完了記録ではない。時刻は該当話題の導線であり、逐語引用の開始位置ではない。

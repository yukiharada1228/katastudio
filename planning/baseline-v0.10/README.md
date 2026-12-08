# KataStudio v0.10 Issue計画（登録前ベースライン）

同梱の詳細設計書第29節・第30節が規範。旧依存表ではなくこのフォルダのJSONを利用する。

- requirements.json: 要求・優先度・受入条件・担当Issue
- epics.json: 親Issueと子ID
- issues.json: 具体的なSub-issue、依存、要求、受入条件、必要証跡
- dependencies.json: blocking → blocked
- milestones.json: 段階別計画
- acceptance-tests.json: 要求・Issueの試験定義（全not_run）
- validate-plan.py / validation-report.json: 構造検査と結果

`python3 planning/validate-plan.py` を展開先で実行。Python標準ライブラリのみ。

R4外部提供の必須ゲートはE23-01→E44-02。イベントではさらにE24-01。MVP共有はE43-03の追加承認後のみ。R5は機能別に承認。

この計画は未登録・未実装の候補。調査・ADR・独立レビューで内容を精緻化し、変更後にvalidatorを再実行する。結果PASSは構造的整合のみを意味する。各受入条件の具体fixture、実行コマンド、期待値は実装前に確定。試験済み・安全性実証済みとは扱わない。人間の承認前にIssueを登録しない。

正式名称はKataStudio、公開CLIは `kata`。第30節の命名検査を既存Issueの受入条件に適用する。

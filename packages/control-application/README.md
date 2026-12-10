# @katastudio/control-application

ローカルの開発環境ライフサイクルのuse-case（start・stop・status・delete、完了通知の `notify`）とPort（`SandboxRuntime`・`Clock`・`WorkspaceRepository`）。Studio本体（PolyForm Noncommercial 1.0.0、`LICENSING.md`）。Issue E04-01、ADR-002（ローカル実行版の決定）、ADR-050。

`SandboxRuntime` は、ホスト提供のSandboxではなく、利用者のPC上でStudioのローカルサーバが管理するdevサーバ等の子プロセスを表す（実装はE06-02）。具象のAdapterはcomposition root（Studioのローカルサーバ、E04-03）でだけ結合する。

## 処理の順序

コマンド: 入力検証（Zod。エラーはパスとコードだけで、受け取った値を返さない）→ 冪等性の確認（再送は保存済みの応答、keyの流用は409相当）→ 読込 → `decide`（純粋）→ 状態と冪等性レコードを1回のcommitで保存（楽観的排他。競合したら読み直して最大5回）→ effectをPort経由で実行。

状態の保存と外部操作をまたぐトランザクションは無い。すべてのeffectと完了通知が世代を持ち、ドメインが古い通知を拒否するため、遅れた通知・重複した通知・偽の通知で状態は壊れない。投入に失敗した操作（Portのpromiseがreject）は、その操作の失敗通知として記録する。

他のownerの、または存在しないworkspaceは `not_found` とする（存在を明かさない）。workspaceの記録は最初のstartで作る。

## テスト用Port

`@katastudio/control-application/testing` の `InMemoryWorkspaceRepository`・`InMemoryClock`・`InMemorySandboxRuntime`。runtimeは投入された操作を保留し、テストが任意の順序・成否で完了させる。生存プロセスのモデルを持ち、独自のfencingを持たない（ドメインの拒否と補償だけで不変条件が保たれることを示すため）。

`test/workspace/property.test.ts` は1,000系列（2つのworkspace、各40操作。完了順の入替え、失敗、重複・偽の通知、クラッシュ、投入の拒否、タイマー）で、世代が減らないこと、存在しない世代のプロセスが生きないこと、deletedが最終であること、収束後に生存プロセスが高々1つで状態と一致することを確かめる。

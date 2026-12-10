# @katastudio/control-domain

ローカルの開発環境（ローカルのプロジェクトのdevサーバ等の開発プロセス）のライフサイクルを扱う純粋なドメイン。Studio本体（PolyForm Noncommercial 1.0.0、`LICENSING.md`）。Issue E04-01、設計書§7・§9、ADR-002（ローカル実行版の決定）、ADR-050。

依存なし。I/O・時刻・乱数を使わない（`test/purity.test.ts` が静的に検査する）。外部操作はeffectとして返し、`@katastudio/control-application` のuse-caseがPort経由で実行する。

## 状態遷移

`decide(state, input, { now, policy }) -> Result<{ state, effects, changed }, WorkspaceError>`

世代（generation）は、ライフサイクルを変える操作（start・stop・delete・再試行の起動）ごとに1つ進む。effectは新しい世代を持ち、完了通知は同じ世代を持つ。

| 状態 | start | stop | delete | 完了通知（現在の世代） |
|---|---|---|---|---|
| new | provisioning(g+1)・launch | 変化なし | deleting(g+1)・remove | unexpected_event |
| provisioning（launching） | 変化なし | stopping(g+1)・terminate | deleting(g+1)・remove | launch_succeeded→running／launch_failed・process_exited→backoff（上限でerror） |
| provisioning（backoff） | 変化なし | stopping(g+1)・terminate | deleting(g+1)・remove | retry_due→launching(g+1)・launch |
| running | 変化なし | stopping(g+1)・terminate | deleting(g+1)・remove | process_exited→error(exited) |
| stopping | **conflict（stop_in_progress）** | 変化なし | deleting(g+1)・remove | stop_succeeded→stopped／stop_failed→error |
| stopped | provisioning(g+1)・launch | 変化なし | deleting(g+1)・remove | unexpected_event |
| error | provisioning(g+1)・launch | stopping(g+1)・terminate（停止の再試行） | deleting(g+1)・remove | unexpected_event |
| deleting | **conflict（delete_in_progress）** | **conflict** | 変化なし | remove_succeeded→deleted／remove_failed→error |
| deleted | deleted | deleted | deleted | deleted |

- 現在と異なる世代の通知は `stale_generation` で拒否し、状態を変えない。古い `launch_succeeded` は所有者のいないプロセスが残る可能性があるため、その世代だけを止める `reap` を補償として返す。
- 停止・削除は起動に優先する（stopping・deleting中のstartは拒否し、待たせない）。provisioning中のstop・deleteは起動を上書きし、起動の遅れた完了通知は古い世代になる。
- backoff中のstopもterminateを出す（直前の起動が投入されていない場合や、以前の停止失敗でプロセスが残っている場合があるため。プロパティテストで見つけた）。
- 起動失敗は `baseDelayMs * 2^(attempt-1)`（`maxDelayMs` で頭打ち）で再試行し、`maxAttempts` 回目の失敗でerrorへ遷移する。初期値は1秒・30秒・5回（E06-02の実測で調整）。
- errorの理由はコードと数値（終了コード、試行回数）だけを持ち、プロセスの出力やstack traceを状態に入れない。

## 冪等性

`(owner, operation, key)` を範囲とし、同じrequest hashなら保存済みの応答を返し（再実行しない）、異なるrequest hashなら `idempotency_conflict`（APIでは409）。期限（初期値24時間）を過ぎたkeyは再利用できる。成功した応答だけを記録する。

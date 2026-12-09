# リスク台帳

> `python3 planning/tools/gen_docs.py` により planning/*.json から生成。手編集しない。

| ID | 重大度 | リスク | 説明 | 対応Issue | Milestone |
|---|---|---|---|---|---|
| RISK-001 | critical | Claude Code第三者ホスティングの規約適合を公式文書の解釈に依拠している（Anthropicの確認なし） | 2026-12-09、所有者がAnthropicへの照会を行わず公式文書に依拠して進めると決定（ADR-001）。ログインコードの端末中継・資格情報のホスト側ディスクへの一時保存が「仲介・保存」に当たると判断された場合は、提供を止めてADR-050へ切り替える。 | E01-01, E01-04, E40-06, E42-04 | R0, R4 |
| RISK-002 | critical | Claude資格情報を任意コードから保護できない可能性 | 未改変CLIのツールを別環境で実行させる公式機能が無く、サンドボックス外の経路（Hooks、MCP等）が残る。 | E40-01, E40-06, E06-03, E07-01, E40-09, E07-04, E40-11 | R0, R2 |
| RISK-003 | critical | egress原則denyとTLS非復号が両立しない可能性 | HTTPSの許可にプラットフォームのTLS終端が伴う。 | E40-02, E40-06, E07-02, E40-10 | R0, R2 |
| RISK-004 | high | Sandbox SDK 1.xで自作範囲が大きくbeta依存がある | preview中継・プロセス管理・idle判定・停止時保存を自作。public beta機能に依存。 | E02-01, E02-04, E02-05, E06-02, E06-04 | R0, R2 |
| RISK-005 | critical | 年齢条件によりイベント参加者へ提供できない可能性 | Claudeの利用は18歳以上。 | E01-01, E24-01, E01-06 | R0, R4 |
| RISK-006 | medium | MIT対象へ含めるコードに作者以外の寄与・非互換ライセンスの第三者資産が混入する | ライセンス構成は2026-12-09に決定済み（Studio本体=PolyForm Noncommercial、生成アプリと依存ツール=MIT、VideoQ抽出部分は作者がMITで許諾）。残るリスクは、抽出対象に作者以外の寄与が含まれる場合と、MIT対象がPolyForm対象に依存する・非互換の第三者資産を含む場合。 | E01-02, E01-03, E09-01, E03-01, E32-13 | R0, R1 |
| RISK-007 | high | DB-09（sqlタグ禁止）とVideoQ実装・Drizzle通常利用の不適合 | D1 adapterにsqlタグ1,243箇所。書換えコストと許容範囲の決定が必要。 | E09-03, E29-07, E29-02 | R0, R1 |
| RISK-008 | high | Drizzle版選定（0.45系／1.0 RC）による生成物形式の差と再移行 |  | E26-03 | R0, R1 |
| RISK-009 | critical | D1のテーブル再構築でCASCADEによりデータを失う可能性 |  | E26-04, E27-01 | R0, R1 |
| RISK-010 | high | 別siteのiframeでのIDE・Preview認証がブラウザにより成立しない可能性 | 第三者Cookie制限。Partitioned Cookieの挙動差。 | E40-03, E05-G05, E19-04 | R0, R3, R5 |
| RISK-011 | high | 同一コンテナ内でPreviewのコードからIDE・PTYへlocalhost到達できる | ブラウザ／gateway経路の分離だけでは防げない。 | E02-03, E40-06, E07-01 | R0, R2 |
| RISK-012 | high | Skill一覧予算の超過で全件が自動発見されない | 118件のdescriptionが既定予算を超える見込み。 | E12-02, E12-04 | R0, R1 |
| RISK-013 | high | TypeScript 7でCompiler APIが利用できずAnalyzerの基盤が不安定 |  | E13-03 | R0 |
| RISK-014 | medium | AstryxがBetaで破壊的変更が多い／CSSレイヤ順の誤りが無警告 |  | E39-01, E39-06, E39-08 | R0, R2 |
| RISK-015 | high | Hooksの失敗・timeoutが既定で素通りし検証ループが強制されない |  | E37-01, E37-03, E36-03 | R0, R2 |
| RISK-016 | high | プラットフォームに費用のハード上限が無い |  | E22-04, E22-01, E22-03 | R2, R3, R5 |
| RISK-017 | medium | Better AuthがGoogleトークンを保存し非保持構成が未検証 |  | E05-S01, E05-G01 | R0, R3 |
| RISK-018 | high | 独立セキュリティレビューの担当確保 | 実装に関与しないレビュー担当が必要。 | E23-02 | R4 |
| RISK-019 | medium | bin名kata・GitHub orgの先行利用 |  | E01-05 | R0 |
| RISK-020 | medium | 保持期間の告知とバックアップ層の実消去時期の乖離 |  | E41-04, E01-06 | R3 |
| RISK-021 | high | 実Google OAuthと30独立アカウントを自動E2Eの合否基準にできない | 人間の作業と読み替えの承認が必要。 | E05-G01, E31-04 | R3 |
| RISK-022 | medium | elkjsのライセンス（EPL-2.0 OR GPL-3.0-or-later） |  | E01-02, E20-01 | R0, R2 |
| RISK-023 | critical | Cloudflareの利用条件（beta条項・第三者コード実行）が未確認 | beta機能（Durable Objectのスケジューリング方式）は試験目的。利用者の悪用でアカウントが予告なく制限され得る（同じアカウントのVideoQにも影響）。コンテナでの任意コード実行が「サービスへのアクセスの販売」に当たるか不明（docs/legal/cloudflare-terms-ledger.md）。 | E01-07, E02-05, E03-03, E07-03, E44-02 | R0, R4 |
| RISK-024 | high | 技術設計の詳細が未決定のADRに依存するIssueが多い | 独立レビューの指摘（ARCH-R09／DAG-R04）。ADRの決定Issueを祖先に持つIssueのみADRを拘束的に参照し、着手時に設計を具体化する運用とした。 | E03-02, E44-03 | R0, R1 |
| RISK-025 | medium | 同一パッケージを並列に変更するIssueのmerge競合 | conflict groupごとの直列mergeで運用する。 | E03-02 | R1, R2 |
| RISK-026 | high | 起動p95 90秒・解析p95 2秒の目標が未実測 |  | E06-05, E13-03, E17-01 | R0, R1, R2 |
| RISK-027 | high | localhostで動くStudioのサーバが、ブラウザ経由で他サイトから操作される | CSRF、DNS rebinding、WebSocket hijacking、Previewからの越境（Cookieはポートで分離されない）。端末を持つため、成立するとPC上でシェルを操作される（docs/security/threat-model.md T-01〜T-06、T-08）。 | E19-01, E40-03, E19-04 | R0, R1, R3 |
| RISK-028 | high | Claude Codeが生成したコードやプロジェクト由来のデータが、利用者の権限でPCに被害を与える | Claude Codeのサンドボックスは既定で無効で、対象もシェルコマンドに限られる。devサーバ・生成アプリはサンドボックスの外で動く（threat-model T-07、T-14、T-15、T-17、T-22）。 | E06-03, E40-01, E20-07, E42-02 | R0, R1, R2 |
| RISK-029 | medium | 信頼していないプロジェクトを開くと、そのコードや設定が実行される | Studioが起動するdevサーバ・検査、プロジェクトのClaude Code設定（hooks、env、MCP）。2026-12-09決定: Studioで作成したプロジェクトだけを開き、登録の無いフォルダではコードを起動しない（threat-model T-10、T-16、§5）。 | E18-01, E30-02, E06-03, E37-03 | R1, R2 |
| RISK-030 | high | KataStudioの配布物・公式モジュール・Skills・依存の改竄 | npmパッケージのなりすまし・乗っ取り、install script、上流Skillsへの悪意ある指示の混入（threat-model T-18〜T-21）。 | E32-13, E03-04, E32-01, E12-03 | R1, R4 |

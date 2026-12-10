# ADR索引

> `python3 planning/tools/gen_docs.py` により planning/*.json から生成。手編集しない。

状態が proposed のADRは候補であり、承認済みではない。決定は担当Issueで行い、人間の承認者・承認日を記録して accepted にする。

| ADR | タイトル | 状態 | 決定を担当するIssue | 関連要求 |
|---|---|---|---|---|
| [ADR-001](ADR-001.md) | Claude Codeホスティング条件と本人認証 | accepted | E01-04, E01-01 | AG-02, LEG-01 |
| [ADR-002](ADR-002.md) | Sandbox SDK現行版・実行基盤の構成 | accepted | E02-05 | SB-01, SB-02 |
| [ADR-003](ADR-003.md) | PTY・IDE・Previewの中継と認証方式 | accepted | E40-03, E19-02 | SB-05, ED-01, PR-01 |
| [ADR-004](ADR-004.md) | ソース永続化と秘密除外 | deferred | E08-04, E08-01 | SB-04, QA-02 |
| [ADR-005](ADR-005.md) | VideoQ抽出範囲とD1経路 | accepted | E09-03, E09-01 | ST-01, ST-02 |
| [ADR-006](ADR-006.md) | レイヤー分類・type-only依存ルール | accepted | E10-03 | ST-03, ARC-02 |
| [ADR-007](ADR-007.md) | Domain解析規約とKoyuki採否 | accepted | E10-04 | AN-04, ARC-03 |
| [ADR-008](ADR-008.md) | Drizzle解析対象範囲 | accepted | E14-01 | AN-02 |
| [ADR-009](ADR-009.md) | Python計算専用サービス契約・DB非所有 | accepted | E11-01 | ST-04, DB-12 |
| [ADR-010](ADR-010.md) | 費用とquota | deferred | E02-05, E22-01, E22-04 | OPS-01, OPS-03 |
| [ADR-011](ADR-011.md) | code-server配布・拡張機能の条件 | deferred | E02-05, E02-02, E06-01 | ED-01 |
| [ADR-012](ADR-012.md) | 未成年者とイベント試用 | deferred | E01-09, E24-01, E01-06 | LEG-01 |
| [ADR-013](ADR-013.md) | デプロイと資格情報 | proposed | E25-01 | DP-01, DB-05 |
| [ADR-014](ADR-014.md) | グラフrevisionとID | accepted | E13-01 | AN-01 |
| [ADR-015](ADR-015.md) | 権限スキップ採否 | proposed | E06-03 | SEC-01 |
| [ADR-016](ADR-016.md) | Drizzle／Wranglerの固定版・生成物配置・適用履歴 | accepted | E26-03 | DB-01, DB-02, DB-06 |
| [ADR-017](ADR-017.md) | DBバックアップ・復元・本番expand／contract | accepted | E26-05, E27-02 | DB-03, DB-04 |
| [ADR-018](ADR-018.md) | 全Skill同期・ライセンス・発見制限と更新方式 | proposed | E01-08, E12-02, E12-01 | AG-03, AG-04, INIT-03 |
| [ADR-019](ADR-019.md) | Drizzle必須・生SQL例外・永続化依存境界・静的検査の限界 | accepted | E29-07 | DB-08, DB-09, DB-10, DB-13 |
| [ADR-020](ADR-020.md) | Better Auth Google OAuth・session・三認証境界 | deferred | E05-S01 | AUTH-01, AUTH-04 |
| [ADR-021](ADR-021.md) | 初期テンプレート版・初期化冪等性・readiness | proposed | E09-04, E30-01, E30-02 | INIT-01, INIT-02, INIT-04 |
| [ADR-022](ADR-022.md) | owner／project隔離・user／global quota・別端末復元 | proposed | E04-03, E22-01 | AUTH-02, AUTH-03, TENANT-01 |
| [ADR-023](ADR-023.md) | 公式モジュール配布・manifest／lock・ソース配置 | accepted | E32-01 | MOD-01, MOD-02 |
| [ADR-024](ADR-024.md) | 追加の排他・journal・復旧とDBの整合 | accepted | E32-12, E32-03 | MOD-03 |
| [ADR-025](ADR-025.md) | CLI独立実行と外部権限・秘密境界 | accepted | E32-01, E32-04 | MOD-01, MOD-05 |
| [ADR-026](ADR-026.md) | モジュール更新・削除・第三者registryの信頼モデル | proposed | E34-04, E34-05 | MOD-08, MOD-10 |
| [ADR-027](ADR-027.md) | 機能生成CLI・構造契約・粒度 | accepted | E35-01 | ARC-01 |
| [ADR-028](ADR-028.md) | Claude Code Hooksの対応版・診断返却・停止条件 | proposed | E37-01 | AG-06 |
| [ADR-029](ADR-029.md) | 独立した品質ゲートと信頼境界 | proposed | E36-03 | AG-07 |
| [ADR-030](ADR-030.md) | AI自律操作の受入評価・非決定性 | proposed | E37-06, E37-04 | AG-05, AG-08 |
| [ADR-031](ADR-031.md) | VideoQ由来の依存選定・固定commit・追加依存の承認 | accepted | E38-01 | FE-01, FE-04 |
| [ADR-032](ADR-032.md) | Astryx採用・固定版・テーマとCSS統合・旧UI除外 | accepted | E39-01 | DS-01, DS-02 |
| [ADR-033](ADR-033.md) | Agent／Execution資格情報境界 | proposed | E40-06, E40-01, E40-09, E40-11 | SEC-01 |
| [ADR-034](ADR-034.md) | 正規認証とegress | proposed | E40-06, E40-02, E40-10 | SEC-02, AG-02 |
| [ADR-035](ADR-035.md) | 独立検証証跡 | deferred | E40-05, E40-04 | SEC-03 |
| [ADR-036](ADR-036.md) | originと接続権限 | accepted | E40-03, E05-G05 | SEC-04 |
| [ADR-037](ADR-037.md) | module保存manifest | proposed | E32-01, E41-01 | PER-01 |
| [ADR-038](ADR-038.md) | リリース段階 | proposed | E44-03, E44-02 | REL-01 |
| [ADR-039](ADR-039.md) | 計画schema | proposed | E44-01 | PLAN-01 |
| [ADR-040](ADR-040.md) | inspectと競合復旧 | accepted | E32-12, E32-08, E32-09 | CLI-01 |
| [ADR-041](ADR-041.md) | ドメイン単位構成 | accepted | E10-01 | ARC-05 |
| [ADR-042](ADR-042.md) | evidence graph | accepted | E13-01, E16-03 | AN-08, AN-09 |
| [ADR-043](ADR-043.md) | UI責務分離 | accepted | E39-01, E39-02 | DS-05 |
| [ADR-044](ADR-044.md) | onboarding／承認 | proposed | E42-03, E42-02, E28-02 | UX-06, DB-14 |
| [ADR-045](ADR-045.md) | 期限付き共有 | deferred | E43-01 | SHARE-01 |
| [ADR-046](ADR-046.md) | quota／retention | deferred | E01-09, E41-04 | OPS-03, OPS-04 |
| [ADR-047](ADR-047.md) | Python時間境界 | proposed | E11-03 | PY-01 |
| [ADR-048](ADR-048.md) | 依存更新 | accepted | E03-04, E38-07 | FE-05 |
| [ADR-049](ADR-049.md) | ライセンス構成（Studio本体=PolyForm Noncommercial／生成アプリと依存ツール=MIT）とVideoQ由来コードの許諾 | accepted | E01-03 | LEG-01, ST-01 |
| [ADR-050](ADR-050.md) | ローカル実行を本線とする提供形態 | accepted | E44-07, E01-04, E40-06 | AG-02, SEC-01 |
| [ADR-051](ADR-051.md) | 配布識別子の衝突対応 | proposed | E01-05 | LEG-01 |
| [ADR-052](ADR-052.md) | Analyzerの型エンジン | accepted | E13-03 | AN-01 |
| [ADR-053](ADR-053.md) | KataStudio由来パッケージの配布方式 | proposed | E32-13 | MOD-01, ST-05 |

# KataStudio — AI-native Software Engineering Platform 詳細設計書

- 文書版：0.10 / 2026-12-09
- 状態：実装計画策定用ドラフト（実装済みを意味しない）
- 対象：AI開発エージェント、設計レビュー担当、Issue計画担当
- 正式名称：KataStudio（ユーザー決定）

## 0. エージェントへの指示

本書を要求の基準として、リポジトリの現状調査、技術検証、ADR、親Issue・Sub-issue、依存関係、受入試験へ分解すること。未確認の外部仕様を実装済みと扱わない。外部サービスの規約・制限・ライセンス・料金の検証を先行させる。設計変更が必要なら理由、代替案、影響、要求IDをADRに記録する。今回の段階ではIssue登録や実装を自動的に開始しない。第29節の実装・安全性規範および第30節の名称・CLI規範が旧記述と衝突する場合に優先する。planning/のJSONは登録前に技術調査・独立レビューを経て確定する。

## 1. ビジョンと非目標

誰もがアイデアを作り、理解し、育てられる環境。初心者にコードや設計の予備知識を要求せず、実際に動くアプリから徐々にデータ、業務ルール、設計、コードへ探索できる。生成物はStudioなしでも継続開発可能でなければならない。教育は強制的な講座ではなく、実際の開発に伴う自然な探索とする。

非目標：独自LLMエージェント、Claude Codeの再実装、独自コードエディタ、AIの推測による設計図、汎用言語の完全な意味解析、初期からのマイクロサービス化、GPU基盤の自作、Studio自身の商用決済（生成アプリ用billingモジュールとは別）、全員への無条件な公開。IDEA BUILD CAMPでの利用は事務局許可と安全性検証を条件とし、未達なら既存ツールを利用する。

## 2. 要求と優先度

P0=外部提供の必須要件、P1=拡張、P2=将来。P0を一括実装する意味ではない。R0〜R5の実装段階と提供ゲートは第29節を正本とする。以下のIDは不変としIssueに引用する。

| ID | 優先 | 要求 | 受入条件 |
|---|---|---|---|
| UX-01 | P0 | アイデアから開始する簡潔なホーム | 技術選定を必須にせず新規作成できる |
| UX-02 | P0 | 左に未改変Claude Code、右にワークスペース | 両者を同時表示し幅変更・全画面化できる |
| UX-03 | P0 | アプリ・データ・ビジネス・設計・コードの5タブ | 同じプロジェクトを参照しタブ移動で作業を失わない |
| UX-04 | P0 | 段階的開示 | 初期表示は平易な日本語、詳細から型・ファイルへ到達できる |
| UX-05 | P0 | エラー、起動待ち、空状態、未解析状態 | 復旧操作と状態が表示され、成功を偽装しない |
| AG-01 | P0 | 公式Claude Codeを未改変で実行 | 正規のバイナリとバージョンを確認できる |
| AG-02 | P0 | 利用者本人の正規認証 | Claudeの全認証方法を制限せず、Studioが資格情報を収集・仲介しない |
| AG-03 | P0 | スキルとプロジェクト規約を配布 | CLAUDE.mdと固定commitに含まれる全Skill・必要な同梱ファイルが生成プロジェクトに存在しmanifestと一致する |
| SB-01 | P0 | 利用者・プロジェクト単位の隔離 | 他者のファイル・プロセス・ポート・管理APIへアクセス不可 |
| SB-02 | P0 | 起動、停止、再開、削除 | 冪等で競合時にも一意な世代が有効 |
| SB-03 | P0 | リソース・時間・通信の制限 | 上限到達時に停止または拒否される |
| SB-04 | P0 | 永続化・復元・エクスポート | 停止後もコードを復元でき、秘密情報は保存対象外 |
| SB-05 | P0 | PTYとプレビューの認証付き中継 | 別利用者からのHTTP/WS接続は拒否 |
| ST-01 | P0 | VideoQから汎用基盤を抽出 | 動画/RAG固有コードを除き独立ビルド可能 |
| ST-02 | P0 | React/Vite、Hono/tRPC、Zod、Drizzle、D1 | サンプルCRUDが型検査・テストを通過 |
| ST-03 | P0 | クリーンアーキテクチャと依存性逆転 | 内側から外側への禁止importを検出できる |
| ST-04 | P0 | オプションPython/FastAPI/uv（計算専用・DB非依存） | Pythonあり・なし両方のテンプレートが動作し、PythonにDB binding・資格情報・ORMを渡さない |
| ST-05 | P0 | 認証・ストレージ・Pythonの追加機能（初期導入はしない） | 検証済みモジュールを必要時に追加でき、未設定時も基本機能が起動。ai/billing/queueはMOD-07（P1） |
| ED-01 | P0 | code-serverを同一workspaceに接続 | AIと人の変更が双方に反映される |
| PR-01 | P0 | Vite/Honoのライブプレビュー | HMRとAPIアクセスが動作、Studio認証と分離 |
| AN-01 | P0 | コードに基づく解析共通基盤 | リビジョン付きのグラフを決定的に生成 |
| AN-02 | P0 | ER図 | スキーマからテーブル・列・制約・外部キーを抽出 |
| AN-03 | P0 | 設計図 | レイヤー別モジュール・実import・違反を可視化 |
| AN-04 | P0 | ビジネス画面 | 明示的な型・操作・エラー・状態契約のみ表示 |
| AN-05 | P1 | PythonとTS間の構造解析 | Python ASTと明示的なOpenAPI契約から関係を表示 |
| AN-06 | P0 | 根拠コードへの移動 | ノードからファイル・行・解析リビジョンを確認可能 |
| AN-07 | P0 | 解析失敗の扱い | 不明・部分解析・古い結果を区別し推測で補わない |
| QA-01 | P0 | 型検査・テスト・設計違反の表示 | 実行結果と対象リビジョンを表示する |
| QA-02 | P0 | Gitチェックポイントと復元 | 変更前のソースを復元できる（DB復元とは別） |
| DP-01 | P1 | 独立した本番デプロイ | 明示承認後に利用者所有の環境へ公開 |
| OPS-01 | P0 | 利用量と予算管理 | 個別・全体上限、緊急停止が機能する |
| OPS-02 | P0 | 運用可観測性 | 秘密を含まない稼働・失敗・課金推定メトリクス |
| AG-04 | P0 | engineering-video-skills全件の再現可能な搭載 | 上流の全Skill ID集合と配布集合が一致し、欠落・改変・出典欠落をCIで検出する |
| DB-01 | P0 | Studio管理DBのバージョン付きmigration | 空DBと旧版DBに適用でき、同一migrationを再実行しても二重適用されない |
| DB-02 | P0 | 生成アプリのコードファーストmigration | Drizzle schema変更からSQLを生成し、開発D1へ適用し、履歴と差分を表示する |
| DB-03 | P0 | 破壊的変更の保護 | 管理された適用経路で危険・不明なSQLを停止し、対象DB・差分・復元点を提示する |
| DB-04 | P0 | DB保存・復元・schema drift検出 | コードとDBの復元点を関連付け、復元後のschemaと履歴を検証する |
| DB-05 | P1 | 本番DBの承認付きmigration | CI・staging・バックアップ・明示承認・直列化・適用後検査を通過する |
| DB-06 | P0 | migration品質検証 | 空DB再構築、旧版upgrade、失敗時の履歴整合性、競合、データ保持を試験する |
| DB-08 | P0 | 通常の永続化はTypeScriptのDrizzle ORM必須 | CRUD、JOIN、集計、認証の永続化がDrizzleまたはその正式アダプタを経由する |
| DB-09 | P0 | 生SQL・直接DBドライバ利用を原則禁止 | D1 prepare/batch/execの直接呼出、SQL文字列・sqlタグによる回避を負例fixtureで検出しCIが失敗する |
| DB-10 | P0 | Drizzle依存を永続化境界に限定 | Domain/Application/PresentationからORM・DB bindingへの直接・間接依存を検出し拒否する |
| DB-11 | P0 | DBアクセス規約の機械的検証 | Studio管理APIと生成テンプレートのCI、ローカル検査、エクスポート先CIで同一規約を適用する |
| DB-12 | P0 | Pythonは計算専用、業務DBの所有者はTypeScriptのみ | PythonにDB依存・接続情報・bindingがなく、HTTP契約経由の計算結果をTS側が検証・保存するE2Eが通る |
| DB-13 | P0 | 例外的SQLは明示管理 | 承認済み限定ファイル・用途・理由・期限・テスト・レビュー証跡を要求し、未承認の例外をCIで拒否する |
| AUTH-01 | P0 | StudioはBetter AuthによるGoogleログインを必須とする | 実Google OAuthで初回登録・再ログイン・ログアウトが成功し同一provider subjectが同一内部IDに対応する |
| AUTH-02 | P0 | ユーザー別プロジェクト所有権 | 初回は空一覧、作成後は本人のプロジェクトのみ一覧・取得できる |
| AUTH-03 | P0 | 全アクセス経路のサーバ側認可 | 他人のID・旧世代・失効セッションによるAPI/WS/IDE/preview/graph/export/snapshot/DBアクセスを拒否する |
| AUTH-04 | P0 | KataStudio・Claude・生成アプリの認証分離 | StudioのGoogleセッションや資格情報をSandbox・生成アプリへ渡さず、Claude認証は公式CLI本人操作のみ |
| INIT-01 | P0 | バージョン固定済み標準テンプレートの自動配置 | 新規workspaceがVideoQ固有機能を含まない最小アプリを起動し、テンプレート版・hashを記録する |
| INIT-02 | P0 | 依存・開発DB・初期migrationの自動準備 | lockfile固定の依存、独立Local D1、初期migration・health checkが成功し再試行で二重適用しない |
| INIT-03 | P0 | 全Skillsの初期配置 | engineering-video-skills全件とStudio固有Skillがmanifestと一致する |
| INIT-04 | P0 | 初期Gitコミットと開発環境起動 | 初期commit・Vite/Hono・PTY・IDE・解析の準備を個別検証し未完了を成功表示しない |
| TENANT-01 | P0 | ユーザー・プロジェクト単位の隔離 | 二人以上かつ各複数projectでFS・DB・port・認証・snapshotの越境がない |
| TENANT-02 | P0 | 本人のプロジェクト永続化・復元 | ログアウト・別ブラウザ・停止後も本人がコード・Git・開発DBを整合した復元点から再開できる |
| TENANT-03 | P0 | 30人同時利用の段階負荷試験 | 1→3→10→30の独立アカウントで起動・編集・保存・停止・復元を測定し隔離・quota・予算を検証する |
| LEG-01 | P0 | 規約・ライセンス・年齢条件 | 根拠と承認を記録し未確認なら外部提供を停止 |

| MOD-01 | P0 | KataStudio CLIと固定版公式レジストリ | Studio外のローカル環境でもinit/list/search/doctor/check/add --dry-run/addが動作し、未認識モジュールを拒否 |
| MOD-02 | P0 | 決定的な追加計画・依存解決 | manifestとlockから同一入力で同一計画を生成し、循環・非互換・競合を変更前に拒否 |
| MOD-03 | P0 | ソース配置・安全な冪等導入 | 追加2回で差分なし、同時追加を排他し、失敗時は既存コード・DBを失わず回復できる |
| MOD-04 | P0 | auth/storage/pythonの公式モジュール | 各単独および組合せをクリーン環境で導入し、未設定の外部サービスなしで基本アプリとテストが起動 |
| MOD-05 | P0 | 権限・外部契約・秘密の分離 | addだけでは外部リソース作成・課金・本番DB変更を行わず、秘密をmanifest/Git/logに含めない |
| MOD-06 | P0 | Drizzle・migration・設計規約の統合 | schema変更はDrizzle Kit経由で検証し、PythonにDB権限を付与せず、導入後の型・テスト・依存規則を検査 |
| MOD-07 | P1 | ai/billing/queueの公式モジュール | ローカルfixtureで契約を検証し、実サービス有効化は別承認とする |
| MOD-08 | P1 | モジュール差分・更新・削除 | 3-way比較で利用者の編集を保護し、依存やデータを壊す削除を拒否、履歴を残す |
| MOD-09 | P0 | コード由来の構造更新・AI操作契約 | Claude CodeがCLIを利用でき、解析は実ソースのrevisionに基づき、導入台帳だけから実装済みと表示しない |
| MOD-10 | P2 | Community/Privateレジストリ | 信頼境界・署名・権限・審査・失効のADRと負例試験完了まで外部モジュール実行を禁止 |
| ARC-01 | P0 | 機能生成CLIによる内向き依存の構造生成 | domain/use-case/repository/routerの生成が型検査・依存規則を通過し、既存ファイルを上書きしない |
| ARC-02 | P0 | レイヤー・モジュール境界の決定的検査 | alias/re-export/type-only/import cycle/禁止SDK/未分類をfixtureで検査し、未解決を合格扱いしない |
| ARC-03 | P0 | 純粋なDomainと明示的なPort・composition root | DBなしの業務ルールテストとAdapter差替え試験が通り、ORM型やHTTP型が内側に漏れない |
| ARC-04 | P0 | コード由来の設計可視化と診断 | 実ソースrevision、依存辺、規約ID、根拠位置を表示し、違反と未解析を区別する |
| AG-05 | P0 | Claude Codeが公式CLIを自律的に優先利用 | 自然言語の要求からsearch/list、dry-run、add/generate、checkを実CLIで実行した証跡を取得する |
| AG-06 | P0 | Hooksによる検査フィードバックと修正ループ | 対応する公式Hookで診断を返し、失敗・タイムアウト時は未検証表示、修正後に再検査できる |
| AG-07 | P0 | 検証ゲートの独立性 | 利用者編集可能な検査設定の改変で管理された検証済み表示や公開承認を偽装できない |
| AG-08 | P0 | AI自律操作の実受入試験 | 固定版Claude Codeで自然言語のみの代表タスクを複数試行しCLI使用・違反修正・承認境界の結果を記録する |

| FE-01 | P0 | VideoQ由来のフロントエンド標準スタック | 固定commitのmanifest・lockfileと採用一覧を照合し、React Router・TanStack Query・tRPC統合を再現する |
| FE-02 | P0 | Astryx UIとVideoQ由来の状態管理・ルーティング規約 | CRUD fixtureで型付きquery/mutation、エラー、キャッシュ更新、ルート遷移が通り、禁止依存を検出する |
| FE-03 | P0 | VideoQ由来の品質基盤 | 型検査、Lint、Vitest、Testing Library、MSW、Storybook、Playwrightを固定依存で実行し証跡を取得する |
| FE-04 | P0 | 依存関係の継承と追加統制 | 汎用依存を分類し、業務固有依存を除外、必要時モジュールと例外を管理し、無断の代替ライブラリ追加をCIで検出する |

| DS-01 | P0 | AstryxをStudioと生成アプリの唯一の標準デザインシステムとする | 初期テンプレート・公式モジュール・Studio画面でAstryxを使用し、旧デザインシステム由来のCSS・部品・直接依存がない |
| DS-02 | P0 | テーマ・Vite・Tailwind・アクセシビリティの統合 | 固定版でclean install、HMR、build、Storybook、light/dark、キーボード・フォーカス・コントラスト検査を通過 |
| DS-03 | P0 | Claude CodeによるAstryx優先利用 | 公式CLIのコンポーネント情報を利用する実タスク証跡と、旧UI再導入を検出する負例試験 |
| DS-04 | P0 | 独立した生成物とテーマ変更 | Studio外でbuildし、テーマ変更が業務ロジックに影響せず、モジュール追加後も設計規約を維持 |

| SEC-01 | P0 | Agent資格情報と任意コードの実行境界 | 模擬秘密を用いた読取・持出し・プロセス探索の負例が拒否され、未成立なら外部提供不可 |
| SEC-02 | P0 | 公式認証とegressポリシー | 全公式認証方式の互換性と許可・拒否通信を実環境で証明し、資格情報を仲介しない |
| SEC-03 | P0 | 独立検証Sandboxと証跡 | 同一ソースhashと固定検査器による結果を管理側で確定し、改変・再送・古い結果を拒否 |
| SEC-04 | P0 | KataStudio・Preview・IDEのオリジン分離 | Cookie、CSRF、WebSocket、ポート横取り、別テナントの負例を拒否 |
| PER-01 | P0 | モジュール別の整合した保存と復元 | ソース・DB・ローカルR2・許可成果物を同一manifestで復元し、秘密を除外 |
| REL-01 | P0 | 段階的リリースと公開ゲート | 未達の必須要件がある状態で外部ユーザーへ公開できない |
| PLAN-01 | P0 | 機械可読な計画・トレーサビリティ | 全要求の割当、DAG、優先度・段階、受入条件を検査し不正計画を拒否 |
| CLI-01 | P0 | inspectと並行編集・クラッシュ復旧 | read-only inspect、revision照合、dirty保護、障害注入後の整合復旧を検証 |
| ARC-05 | P0 | ドメイン単位構成のADR | 固定VideoQの調査と2構成の比較fixtureで採否を決定しCLI・解析・検査に同じ規則を適用 |
| AN-08 | P0 | コード根拠付き画面間関連探索 | 同revisionの実import・契約・参照から関連を辿り、曖昧な関係を表示しない |
| AN-09 | P0 | 編集中・部分解析・検証済みの区別 | 解析失敗、古い結果、変更中の競合で合格を偽装しない |
| DS-05 | P0 | Studioと生成アプリのUI分離 | 生成アプリ単独build、管理API依存なし、テーマとCSS分離を検査 |
| UX-06 | P0 | 初心者向け認証・権限・復旧案内 | 初見利用者がGoogle/Claude認証、許可内容、再試行を理解できるユーザー試験 |
| SHARE-01 | P1 | 期限付きMVP共有（本番公開と別） | 期限切れ・失効・別project・管理経路へのアクセス拒否、共有先でアプリのみ動作 |
| OPS-03 | P0 | 資源・費用・保存期間の強制 | 個別/global予約、実測上限、停止・削除・失効・孤児清掃の負例試験 |
| OPS-04 | P0 | アカウント停止・削除と保存期間 | セッション失効、削除job、保持例外と監査、再作成時の旧データ非公開 |
| PY-01 | P0 | Python計算の時間・取消契約 | 同期上限と非同期jobの契約を検証、Pythonに業務DB権限を付与しない |
| FE-05 | P0 | 固定依存の更新・脆弱性対応 | 互換fixtureとlockfile、更新時の明示承認、脆弱版の停止手順を検証 |
| DB-14 | P0 | DB変更承認の初心者向けUX | 危険・不明な変更では差分・対象・復元点を示し承認なしに管理経路で適用しない |

## 3. UI仕様

デザインシステムは第28節を正本とする。Studioの外枠、ホーム、認証、タブ、各種ダイアログ、可視化の操作UI、生成アプリの初期画面・追加モジュールはAstryxを標準とする。埋め込みClaude Codeとcode-serverの内部UIは改変しない。

ホーム：未認証時はGoogleログインへの入口のみ。認証後は本人のプロジェクト一覧、新規作成、アイデア入力。初回は空一覧と作成CTAを表示し、他人のプロジェクトや架空のサンプルを本人の所有物として表示しない。初期テンプレートは1種類のWeb基盤。Pythonを含む追加機能はStudio CLIから必要時に導入する。アイデア入力はローカルプロジェクト情報として保存し、Claude Codeへ送信するかはユーザーが明示的に操作する。独自Claude OAuthや独自チャットAPIは作らない。

開発画面：上部にプロジェクト名、保存状態、エクスポート、将来の公開ボタン。左はxterm.jsによる実PTYの表示。CLIの出力を解析して擬似チャットに改変しない。右は5タブ。初期選択はアプリ。リサイズ、キーボード操作、フォーカス、画面幅が狭い場合の切替を実装。起動中は進捗、停止中は再開、障害時は再試行とコード持ち帰りを提示。独立した「仕組み」タブ、学習レベルの強制、AI生成の説明ページは不要。

| タブ | 初期表示 | 詳細表示 |
|---|---|---|
| アプリ | 実際の画面 | デバイス幅切替、URL、再読込、別窓 |
| データ | テーブル関係図 | 列・PK/FK・型・制約、開発DBのレコード |
| ビジネス | 業務型と操作の一覧 | シグネチャ、Result、状態契約、定義箇所 |
| 設計 | レイヤー別の全体図 | モジュール、importグラフ、違反、コード |
| コード | code-server | ファイル・検索・編集・ターミナル |

下部パネル：ログ、テスト、問題、Git履歴、Sandbox状態。存在しないデータやテストは空状態。説明は解析された名前や種別に対応する固定文言を利用し、自然言語ラベルは明示的にコードに定義されたもののみ採用。クリックでソースへ移動し、根拠がある関連探索を可能とする（P0、詳細は第29節）。可視化は読み取り専用を初期値とする。DB編集は開発環境限定・明示確認付き（P1）。

### 3.1 初回体験と新規プロジェクトの初期状態（P0）

1. Googleログイン（Studioの本人認証）。初回は内部user IDを発行し、再ログイン時は同じprovider subjectに紐付く既存ユーザーを取得する。
2. マイプロジェクトを表示。初回は空、既存利用者には本人の保存済みプロジェクトのみ表示する。新規作成・名前変更・再開・エクスポート・削除が可能。GitHubやCloudflareの個人アカウントは開発開始の必須条件にしない。
3. 名前（未入力時は仮名）と任意のアイデアから作成。サーバがowner IDとproject IDを発行し、固定template versionを割当てる。ユーザー入力はコードやshell引数として無検証で実行しない。
4. 初期化進捗を表示。依存準備、DB準備、初期Git、Skills、開発サーバ、IDE/PTYを個別に追跡する。失敗箇所・再試行・保存済み状態を表示する。
5. 最小の起動済みアプリを右側の初期タブに表示し、左側には未改変Claude Codeを表示する。Claude本人認証前は公式認証の案内と待機状態を表示し、認証なしでAIが利用できると誤認させない。エディタ・プレビューはClaude認証なしでも利用可能。

| 初期構成 | 初期状態 |
|---|---|
| React/Vite | 最小のウェルカム画面、HMR動作、不要な業務機能なし |
| Hono/tRPC/Zod | healthと最小の型付きAPI、入力検証 |
| Domain/Application/Adapters | 最小構造・依存規則。実業務モデルは利用者の要求から追加 |
| Drizzle / Local D1 | プロジェクト専用の開発DB、最小初期schema/migrationを適用。例示CRUDはfixtureに分離し架空業務データを初期投入しない |
| Git | 独立リポジトリと初期commit、固定template版の記録 |
| 品質 | lint/typecheck/test/build、DB規約・依存規則の設定とsmoke test |
| Claude Code / Skills | 公式CLI、CLAUDE.md、engineering-video-skills全件、Studio固有Skills |
| code-server | 同じworkspaceを参照し起動可能 |
| Python / uv | 実行環境を配置、FastAPIはstudio add pythonで追加。DB資格情報なし |
| KataStudio CLI | 固定版を配置。公式モジュールは未導入、coreのみ。全上流Skillsは既に配置済み |
| 生成アプリのBetter Auth/R2 | 必要時に追加・有効化。Studio側の認証や秘密を流用しない |

初期UIはプレビューを優先し、データ・ビジネス・設計・コードの5タブは維持。抽出対象がない場合は空状態とし、架空の業務モデルを表示しない。初期化の成功は実際のhealth、migration履歴、manifest、Git revision、接続可否で判定する。

### 3.2 初期化・再開の契約

`project.create`は所有権・テンプレート版・初期化操作IDを永続化する。作成と起動は冪等で、同じキーの再送で別projectを作らない。provisioning内の準備段階を `allocated → template_ready → dependencies_ready → db_ready → skills_ready → git_ready → services_ready → ready` として記録する（並行実行可能な段階は個別statusで表現）。失敗時はgenerationと既存成果物のhash・migration履歴を照合し、安全な段階から再試行する。初期Git commitにはソース、lockfile、migration、Skillsを含め、DB実体・認証情報・秘密を含めない。既存プロジェクトの再開は初期テンプレートの再配置ではなく検証済みsnapshotの復元を優先し、既存ファイル・DBを上書き初期化しない。復元不能時は明示エラーと復旧選択肢を表示する。

## 4. システム境界

```mermaid
flowchart LR
  Browser[KataStudio SPA] --> Gateway[Workers gateway / auth]
  Gateway --> DO[Workspace coordinator DO]
  Gateway --> D1[(D1 control plane)]
  DO --> SB[Isolated Sandbox]
  DO --> R2[(R2 source snapshots)]
  subgraph SB[Project Sandbox]
    PTY[Official Claude Code PTY]
    IDE[code-server]
    FS[Project workspace]
    DEV[Vite / Hono / optional FastAPI]
    ANALYZER[Read-only analyzer]
    PTY --> FS
    IDE --> FS
    FS --> DEV
    FS --> ANALYZER
  end
```

管理プレーンと利用者コード実行プレーンを分離する。Workersは認証、認可、ルーティング、利用量制御を担当。DOはワークスペース単位の直列化、世代管理、リースと停止調停を担当。D1は管理メタデータ、R2はソースのスナップショット。Sandboxは信頼しない。管理DB・R2・Cloudflareアカウントの資格情報を渡さない。Sandbox内からの通知は非信頼データとして扱う。共有プロジェクトFSのみがCLI・IDE・開発サーバの共通対象であり、プラットフォームの内部ファイルと分離する。

採用方針：Studio自体はReact/Vite + Hono/tRPC、Better Auth + Google OAuth、Drizzle + Cloudflare D1、DO、R2。Google OAuthの具体設定と現行ライブラリ互換性はSpikeで確認する。Sandbox SDKの現行版と機能はSpikeで確認する。開発環境はCPU Linux。GPUは初期範囲外。実装コードは一つのモノレポ内で管理するが、生成アプリは独立リポジトリとして扱う。

## 5. リポジトリ設計

```text
katastudio/
  apps/studio-web/             # UI、5タブ、xterm.js
  apps/control-api/            # 認証、tRPC/HTTP、認可、proxy
  packages/control-domain/     # workspace、quota、lifecycle
  packages/control-application/# use cases、ports
  packages/control-adapters/   # Cloudflare実装
  packages/graph-contract/     # versioned graph schema
  packages/analyzer-ts/        # TS compiler API
  packages/analyzer-python/    # Python AST adapter
  packages/analyzer-db/        # schema adapter
  packages/graph-ui/           # React Flow、ELK.js
  packages/cli/                # standalone CLI, JSON contract
  packages/module-engine/      # plan/apply/recovery, ports
  packages/module-registry/    # versioned official modules
  packages/starter/            # versioned source template
  packages/skills/             # 上流全件・provenance・manifest付きSkills
  sandbox/                    # pinned image、supervisor、entrypoint
  tests/e2e/ tests/security/ tests/fixtures/
  docs/adr/ docs/operations/ docs/requirements/
```

生成プロジェクト（案）：

```text
project/
  apps/web/                    # React、Vite、React Router、TanStack Query
  apps/api/                    # Hono/tRPC、composition root
  apps/python/                 # optional FastAPI / uv
  packages/domain/<context>/   # entities、value objects、pure operations
  packages/application/<context>/ # use cases、ports
  packages/adapters/           # persistence、inference、HTTP adapter
  packages/infrastructure/     # Drizzle schema、external services
  packages/contracts/          # Zod・OpenAPI等の境界契約
  packages/ui/                 # shared components
  .studio/modules.lock.json    # installed module versions, hashes (no secrets)
  architecture/rules.json      # 明示的な分類・依存ルール（コードとともに管理）
  .claude/skills/ CLAUDE.md    # 上流全件＋Studio固有Skills
  packages/infrastructure/database/migrations/ # SQL・生成メタデータ
  drizzle.config.ts           # 固定版Drizzle Kit用設定
  package.json package-lock.json wrangler.jsonc
```

VideoQのREADMEおよび第26節に記録したpackage.jsonから確認済みの構成はReact/Vite、Hono/tRPC、Drizzle、Better Auth、Neon PostgreSQL、R2、Workers等であり、D1化は別途移植が必要。VideoQの全体をコピーしない。抽出前に対象commit、ライセンス、依存、商標、資産、秘密情報を調査し、再利用対象一覧を作成。元リポジトリへ破壊的変更を加えない。スキーマ、SQL方言、トランザクション、認証、マイグレーションの差異を確認する。初期DBはD1のローカル開発相当を優先。実DBへの接続は初期に不要。

## 6. 依存規則・アプリケーション設計

Domainは純粋な型・関数・業務ルールのみ。ApplicationはDomainと内側のPortを参照し、処理を組み合わせる。AdapterはPortを実装し、Infrastructureは外部SDKやDBを提供する。Composition rootだけが具象と抽象を結合する。Contractsは境界のDTO、Domain型とは必要に応じ変換する。FrontendはAPI契約のみ参照し、サーバ秘密やDB実装を参照しない。

| from | 許可する参照（自分自身を除く） |
|---|---|
| domain | 明示許可された純粋な共有型のみ |
| application | domain、必要な純粋な共有型 |
| adapters | application ports、domain、contracts、infrastructure |
| infrastructure | 外部SDK、必要な純粋な共有型 |
| composition root | 上記すべて |
| web | contracts、UI、許可された型専用API export |

実行時依存とtype-only importを別種として記録する。禁止ルールの例外は明示されたファイル単位のallowlist、理由、期限を要求。循環依存、未分類、動的importの未解決も報告する。Pythonは別サービスであり、TS側はapplication portとHTTP adapterを介して接続する。Pythonはステートレスな計算サービスとし、D1を含む業務DBへの直接接続、DB操作APIへの汎用アクセス、独自DBの標準搭載を禁止する。業務データの取得・認可・永続化はTypeScript側のApplicationと永続化Adapterが担う。契約はOpenAPIと生成TSクライアントで検証。LLM APIはTSで十分な場合はPythonを追加しない。PythonサービスはCPU、時間、入力サイズを制限し、重量級モデルやGPUは別途判断。

### 6.1. 言語間の責務境界（必須）

TypeScriptは業務ルール、認証・認可、ユースケース、ジョブ状態、永続化の唯一の管理主体。Python/FastAPIは任意追加のAI推論・画像処理・数値計算サービスであり、入力を受け取り計算結果を返す。Pythonのプロセス内モデルキャッシュや一時ファイルは許容するが、業務状態の正本にしない。SQLAlchemy/Alembicを標準搭載しない。

```mermaid
flowchart LR
  Web[React] --> API[Hono / tRPC]
  API --> App[Application / Domain]
  App --> Port[Persistence Port]
  Adapter[Drizzle Adapter] -. implements .-> Port
  Adapter --> DB[(D1)]
  App --> AI[Inference Port]
  Client[HTTP Adapter] -. implements .-> AI
  Client --> Py[FastAPI / Python]
```

TypeScript側が認可済み入力・必要最小限のデータを渡し、OpenAPI/Pydanticで定義された結果を受け取り、Zod等で境界を検証してから永続化する。大容量入力は必要時のみ短命・対象限定のオブジェクトアクセスを許可し、DB資格情報は渡さない。長時間処理はTypeScript側がジョブID、状態、再試行、冪等性、結果保存を管理する。Pythonから任意のSQLや汎用DBプロキシを呼び出せない設計とする。

PythonのHTTPインターフェース、タイムアウト、入力サイズ、エラー、再試行、認証の契約は固定し、同期処理と長時間ジョブを分離する。開発Sandbox内で任意コードが動くため、ローカル規約は静的検査であり完全な実行時隔離とはみなさない。本番PythonサービスにはD1 binding、管理API資格情報、広域ストレージ資格情報を付与しない。

## 7. Sandboxライフサイクル

状態：new → provisioning → running → stopping → stopped → provisioning、任意の適切な状態から error、deleting → deleted。停止・削除を優先し世代番号 generation を進める。DOによる直列化だけに依存せず、外部操作完了時にgenerationを照合して古い完了通知を拒否する。起動・停止・保存にはidempotency key。起動失敗は指数バックオフ上限付き。終了処理は保存検証完了後に停止し、強制停止はデータ損失リスクを明示する。

イメージ：非root、固定バージョン・digest、公式Claude Code、Node、npm、Git、Python、uv、code-server、必要なビルドツール。依存は事前インストール可能なものを固定し、SBOMと脆弱性検査を用意。プロジェクトごとのプロセスとポートを管理し、プレビュー・IDE・PTYの準備状態を独立して確認。既存CLIの認証画面をそのまま利用する。端末のresize/reconnect、UTF-8、日本語IME、Ctrl-Cを検証。

初期提案値（実測で調整）：1ユーザー1稼働workspace、アイドル10分、連続4時間、2 vCPU/8GiB候補、プロジェクト保存上限500MiB。長時間テストやAI処理の活動を考慮してアイドル判定し、期限・予算を超える場合は強制終了できる。上限はサーバ側で強制。SDKで通信制限や非root隔離等が実現できなければ代替基盤のADRを起こし、外部利用を保留する。

## 8. セキュリティ・規約

脅威：悪意ある生成コード、任意コマンド、依存パッケージ、XSS、CSRF、SSRF、ポートの横取り、テナント間アクセス、credential exfiltration、パストラバーサル、ZIP bomb、予算DoS、ログへの秘密混入。

- Claude CodeのホスティングはAnthropic Commercial Termsへの同意と公式条件を前提とする。未改変バイナリ、既存認証方式をすべて維持、利用者本人の直接課金、資格情報の収集・保存・仲介なし。Anthropicのログイン画面をStudioのログインと混同させない。OAuthを独自APIやAgent SDKに流用しない。CLI出力の録画・永続化・分析を初期は行わない。認証状態の永続化は規約と安全性を確認するまで行わず、再ログインを許容する。
- Claudeの資格情報が同じユーザー権限の任意コードから読める可能性を脅威として扱う。隔離だけで安全と主張しない。権限スキップは既定OFF。非root、ネットワーク制御、秘密の隔離、任意コマンドのリスク検証後に限り別ADRで判断。ユーザーに権限要求を明示する。
- すべてのHTTP/WS、export、snapshot、analysis、IDEアクセスでowner/role/generationを検証する。推測困難なIDのみを認可にしない。短命な接続権限を使い、URL・ログ・Refererに秘密を残さない。クロスオリジンiframeはStudioと別origin、厳格なCSP、必要最低限の権限。PreviewとIDEも分離し、PreviewからIDEや管理APIへ到達できないことを試験する。HMRとWSのOriginも検査する。
- 任意のホスト・ポートをプロキシしない。管理・メタデータ・プライベートネットワークへのegressを拒否。必要な外部通信（Anthropic、依存レジストリ等）は実現可能な方法で制御。DNS rebinding、redirect、IPv6等も検証。ユーザーの公開アプリに管理資格情報を渡さない。
- スナップショットは明示allowlist方式でソースを選ぶ。環境変数、CLI認証ディレクトリ、SSH鍵、npm認証、IDE状態、node_modules等を除外。symlinkの追跡禁止、サイズ・件数・展開先制限。Git履歴を含める場合も秘密検査し、チェックポイントと公開用exportを分ける。開発DBのバックアップはソースと別オブジェクトとし、継続利用のための整合保存は既定で提供する。ソースのみのexportは別操作。
- 学生の年齢条件、外部AIサービス利用可否、個人情報、事務局の承認を事前確認。本番データや実際の個人情報を扱わせない。未成年に規約違反のアカウント作成や共有を促さない。Anthropicの名称・ロゴを製品名等に使用しない。

### 8.1 Google認証・マルチテナント認可（P0）

Better Authの公式Google providerとDrizzle adapterを用いる。OAuth client secretは管理プレーンのsecret bindingのみに配置する。正式なcallback URL、state・PKCE等の実装、session cookie属性、CSRF/origin対策は公式仕様を確認して設定する。内部user IDはGoogleのprovider account ID/subjectとの一意な対応で管理し、メールアドレスを所有権の主キーとしない。初期版はGoogleのみ、パスワード登録・任意のアカウント連結は非目標。Google OAuth tokenは必要最小限とし、不要なscope・token保持・ログ出力を避ける。ログアウトはStudio sessionおよび接続権限の失効を行う。長時間WSも失効・所有権・generationを再検証し切断する。アカウント停止・削除時も同様。

認証境界は三つ：KataStudio（Google、開発者の識別）、Claude Code（公式CLI本人認証、AI利用契約）、生成アプリ（独自の利用者認証、任意）。StudioのID token・cookie・OAuth secret・管理DBをSandbox/previewに渡さない。Claude資格情報は収集・仲介・通常snapshotへの保存を禁止し、再開時の再認証を許容する。

認可はサーバ由来のsession user IDで `project.owner_id` を検証する。クライアント指定owner IDは信用しない。子資源はprojectとの所属・generationを照合し、管理DB検索はownerで絞る。非所有者には存在を漏らさない404等の統一応答。接続チケットは対象project・session・kind・generation・期限に拘束し、他用途への流用を拒否。preview/IDE/PTY/analysis/DB閲覧/保存/復元/export/deleteすべてを対象とする。R2はprivate、署名済み短命downloadは認可後のみ発行し、直接bucket credentialを渡さない。ログ・運用管理者アクセスは最小権限・監査付き。

複数利用者の独立利用をP0とする。同一projectへの共同編集・招待・組織管理はP2であり、初期版ではownerのみアクセス可能。1人が複数projectを所有できるが同時稼働は初期案1台/人。project単位DOに加えuser単位の原子的な稼働枠予約とglobal quota調停を設け、並行起動・失敗・lease期限切れで枠が二重取得・永久占有されないようにする。

## 9. 管理DB・API契約案

D1テーブル（実装時にmigration、FK、index、ユニーク制約を定義）：

| table | 主な列 |
|---|---|
| users | id, name, email, email_verified, image, created_at, updated_at, status |
| accounts | id, user_id, provider_id, account_id, provider metadata（必要最小限・秘密管理） |
| sessions | id, user_id, token, expires_at, created_at, updated_at（その他は正式schema準拠） |
| verification | Better Authの固定版で必要な検証用schema |
| projects | id, owner_id, name, template_version, template_hash, initial_idea, created_at, updated_at, deleted_at |
| workspaces | id, project_id, generation, state, init_stage, readiness, instance_profile, lease_until, updated_at |
| snapshots | id, project_id, revision, object_key, sha256, size, state, created_at |
| usage_intervals | id, workspace_id, generation, start_at, end_at, estimated_units, source |
| quota_policies | subject_id, max_active, max_seconds, max_cost_minor, version |
| audit_events | id, actor_id, project_id, action, result, request_id, created_at |
| idempotency_keys | owner_id, operation, key, request_hash, result_ref, expires_at |

認証テーブル名・列・制約はBetter Auth固定版の公式schemaを正とし、上記は論理モデル。accountsの(provider_id, account_id)一意制約、projects.owner_idのFK/index、子資源のproject FK、workspaceの世代制約を検証する。管理DBのmigrationもDrizzle Kit経由で管理し認証情報を生成アプリへコピーしない。時刻はUTC、表示は利用者locale。IDはopaque。金額は整数minor units。状態更新と外部操作の分散トランザクションは存在しないため、調停・再試行・補償処理を用意。DOを実行状態の調停主体とし、D1は検索・永続メタデータ用。整合性の回復手順を定義する。

APIは以下の論理契約を基準にtRPCを採用し、WS/ファイル転送はHTTPで提供する。実パスはADRに記録。

| operation | input → output |
|---|---|
| auth.session | session cookie → current user（未認証時401） |
| project.create | name?, idea?, idempotencyKey → projectId, templateVersion, initialization state |
| project.rename | projectId, name, key → updated owner-scoped project |
| project.list/get | cursor / projectId → owner-scoped records |
| workspace.start | projectId, profile, key → generation, state |
| workspace.stop | projectId, generation, key → state |
| workspace.status | projectId → state, readiness, quota |
| workspace.connection | projectId, kind, generation → short-lived connection descriptor |
| snapshot.create | projectId, generation, key → snapshotId, state |
| snapshot.restore | snapshotId, expectedGeneration, key → state |
| project.export | projectId, revision → authorized download |
| graph.get | projectId, revision?, view → GraphEnvelope |
| checks.list/run | projectId, revision → CheckResult[] / jobId |
| project.delete | projectId, key → deletion state |

HTTPエラー：400入力不正、401未認証、403権限不足、404非公開資源、409世代・状態競合、413サイズ超過、429上限、503一時利用不可。tRPCでも等価なエラーコードとretryable、requestIdを返す。内部stacktraceと秘密を返さない。副作用のある操作はGETで実行しない。

## 9.1. DBマイグレーション詳細設計

### 管理DBと生成アプリDBの分離

Studio管理用D1と学生ごとのアプリ用DBは別資源・別binding・別履歴・別権限とする。開発Sandbox内はプロジェクト専用のローカルD1（Wrangler/Miniflare）を標準とし、管理DBや本番資格情報は渡さない。本番は利用者所有のD1をP1で提供する。Pythonは業務DBを所有・操作しない。SQLAlchemy、Alembic、sqlite3等の永続化用DBアクセスを標準テンプレートへ組み込まない。独立DBを追加する場合は本要求の変更として別ADRと人間の承認を必須とする。

### 9.1.1 ORM強制・永続化境界（DB-08〜13）

- Studio管理DBと生成アプリDBの通常のCRUD、JOIN、集計、トランザクション相当の処理はDrizzle Query Builder/Relational Query APIを使用する。D1で利用可能な操作だけを採用し、未対応のトランザクション能力を仮定しない。
- Drizzle schemaと永続化モデルはInfrastructure、Drizzleを利用するRepository実装はPersistence Adapterに置く。認証ライブラリは公式Drizzle adapterを境界内で構成する。Composition rootはbinding注入のみ許可し、業務クエリを実行しない。ORM型をDomainへ漏らさず、明示的なmapperで変換する。
- 生SQL（Drizzleのsqlタグ・rawを含む）、db.prepare/batch/exec等の直接ドライバ呼出、文字列SQLの実行をアプリケーションコードで原則禁止する。Drizzle内部の実装や生成済みmigration SQLはこの禁止の対象外。Drizzleによる型付きbatch等の正式APIは許容する。
- 例外は生成器非対応のDDL、データ移行、読み取り専用DB introspection等、必要性を証明できるものだけ。パラメータ化、権限最小化、専用モジュール、理由、対象API、期限、テスト、承認を記録する。任意SQL実行APIは作らない。通常CRUDの例外を既定で許可しない。
- ESLint/TypeScript ASTと型・import解決、dependency-cruiser等で検査する。alias、再export、別名import、computed access、ラッパー経由の代表的回避を負例化し、未解決な箇所を報告する。Python側はAST/import検査で業務DBドライバ利用を検出する。単純な文字列検索だけで完全性を保証しない。
- `npm run db:policy` を共通検査コマンドとし、CI、品質パネル、リリースゲート、生成プロジェクトの独立CIへ組み込む。検査規則の変更や例外承認は信頼されたレビュー経路で管理し、AIが生成した変更だけで承認済みと扱わない。

### 正本・生成物・適用履歴

- 意図する構造の正本はDrizzle TypeScript schema。バージョン付きSQLとDrizzle生成メタデータはGitに保存し、適用済みDBの状態は実DBとWranglerの適用履歴を正本とする。両者を混同しない。
- 固定版Drizzle Kitでgenerate/check、固定版Wranglerのd1 migrations apply/listで適用・照会する。Drizzle出力形式とWranglerのmigrations_dir/migrations_pattern対応をSpikeで検証し、必要なら決定的なSQL整形・配置アダプタとmanifestを実装する。Drizzle migratorとWranglerを同じDBに混用しない。
- 適用済み・共有済みmigrationの変更、削除、順序の改変をCIで禁止。新規生成物はレビュー対象とする。各migration ID、順序、SQL hash、schema revision、生成ツール版を記録。Wranglerの履歴だけでhash保証がない場合は別manifestと信頼されたリリース証跡で照合する。
- `drizzle-kit push`、本番起動時の自動DDL、適用済みSQLの直接書換え、履歴テーブルの手動改変は禁止。データ移行・生成器非対応DDLには明示的なcustom migrationを使い、理由・事前条件・事後条件を記録する。

### 標準開発コマンド（提案するリポジトリ契約）

| script | 責務 |
|---|---|
| db:generate | Drizzle schema差分からSQLとメタデータ生成 |
| db:check | Drizzle履歴衝突、hash、順序、SQL検査、schema driftの検査 |
| db:status | 未適用migrationと宣言/実DB差分を出力 |
| db:migrate:local | 対象workspaceを検証、直列化、復元点を作成し、ローカルD1へ適用 |
| db:verify | 空DB再構築・旧版upgrade・制約・データ保持を検証 |
| db:seed | 開発専用の再実行可能な合成データ投入（migrationと区別） |
| db:backup / db:restore | 開発DBの整合性あるバックアップと復元（排他制御付き） |
| db:migrate:remote | P1。保護されたリリース経路のみ、承認付きで利用者所有の本番DBへ適用 |

実装例は `drizzle-kit generate`、`drizzle-kit check`、`wrangler d1 migrations list DB --local`、`wrangler d1 migrations apply DB --local`。DBはbindingの例であり実設定に従う。SDK・CLI版により具体的な引数・ファイル配置が異なり得るため固定版でE2E検証する。

### 開発時の状態遷移

schema変更→SQL生成→変更分類→チェックポイントとDBバックアップ→一時DBで試験適用→安全判定→排他的にローカルDBへ適用→実DB introspectionと履歴照合→API/型/統合テスト→プレビュー・ER図更新。安全と判定した開発用変更は自動適用可。危険・不明・失敗は停止し理由と復旧方法を表示。schemaファイル保存だけで実DBへ無条件適用しない。

状態：clean / pending / validating / awaiting_confirmation / applying / applied / failed / drifted。対象workspace世代とmigration集合hashを操作キーに含め、重複実行を防止する。途中クラッシュでは実DB履歴を再照合して再開し、成功済みSQLを盲目的に再適用しない。D1の適用失敗時は失敗したmigrationと先行成功分を区別する。

### 破壊的変更と復旧

DROP TABLE/COLUMN、型・制約変更、NOT NULL追加、データ削除や大規模更新、テーブル再構築、未知SQL、renameの曖昧性は危険候補とする。SQL構文解析・スキーマ差分・一時DB試験で判定し、単純な正規表現だけで安全と宣言しない。SQLiteでは安全な意図の変更でもテーブル再構築が必要な場合があるため、行数・主キー・制約・データ保持を検証する。危険または判断不能な変更はデータへの影響を示し明示承認を求める。

任意コード実行可能な開発Sandbox内ではClaude CodeがローカルDBを直接変更することを完全には禁止できない。承認はStudioが管理するmigration経路の制約であり、隔離・バックアップ・drift検出で事故を軽減する。本番/管理DBはSandboxの外に置き資格情報を隔離することで強制境界とする。

Git rollbackとDB rollbackは別操作。コードの復元だけでDBが元に戻るとは扱わない。開発DBの復元点はコードrevision、migration manifest/hash、DBバックアップ、対象generationを関連付ける。書込み停止または整合性あるバックアップAPIを使用し、SQLite稼働中のファイルを無条件にコピーしない。復元後に履歴・schema・整合性・主要データを検証し、失敗時は公開せず再復旧する。本番は原則forward fix、復元はデータ損失範囲・復旧時点を確認した別の承認操作とする。

### 本番・Studio管理DBリリース

開発→CI（空DB、旧版fixture、失敗・再実行・衝突）→staging→バックアップ/復元可能性確認→対象と差分の承認→直列migration→互換コードdeploy→ヘルスチェック・schema照合。既存アプリの可用性を守るためexpand/contractを基本とする：列追加→互換実装→再開可能なbackfill→検証→旧列削除を別リリースへ分離。複数migrationを一括で原子的と仮定しない。失敗時は新規deployを停止し、部分適用状態を記録、互換旧版またはforward fixで回復する。管理DBは運営者のみ、生成アプリ本番DBは利用者本人承認の保護された経路のみで実施する。

### Dataタブのmigration UI

メインタブを増やさずData内に「データ」「構造（ER図）」「変更履歴」を置く。初期表示は保存された情報と状態（最新・変更待ち・確認が必要・失敗）。詳細でmigration ID、SQL、変更前後のER図、宣言と実DBの差分、適用時刻、エラー、復元点、ソース位置を表示。未適用の宣言を実DBの事実として描画しない。SQL・履歴・schema・introspectionから機械的に生成し、AIの推測で補完しない。

### 検証条件

空DB再構築、旧版からのupgrade、適用済みSQL改変拒否、並行適用、失敗中断と再開、複合FK、rename、列削除、NOT NULL、データ保持、backfill再実行、schema drift、snapshot破損、コードのみrollbackとDB復元の差、本番資格情報へのSandboxアクセス拒否を独立テストする。開発DBのバックアップ方式・Wranglerのローカル永続化パス・本番Time Travel/復元方式は固定版の公式仕様と実機で確認する。

## 10. 可視化エンジン仕様

正本：ソースコードとその明示的な宣言。実行DBの状態、テスト、ログは観測結果であり、ソース由来のモデルと明確に区別する。AIによる図の生成・意味推定は不要。図は編集対象ではなく解析結果。

パイプライン：watcher → debounce（提案500ms）→ 安定したファイル集合とrevision hash → AST/型/スキーマアダプタ → 正規化 → validation → graph diff → UI。解析中の変更で新revisionが生じたら古い結果の上書きを拒否。構文エラー時は最後の正常結果にstale表示。解析は読み取り専用、時間・ファイル数・深さ・メモリの上限を設ける。利用者コードのimportやevalでスキーマを実行しない。SDK上どうしても実行が必要な解析は別途隔離し、初期版の静的解析とは区別する。

```ts
type SourceRef = { path: string; startLine: number; endLine: number; revision: string };
type GraphNode = { id: string; kind: string; label: string; qualifiedName?: string; layer?: string; sources: SourceRef[]; attributes: Record<string, unknown> };
type GraphEdge = { id: string; from: string; to: string; kind: string; sources: SourceRef[]; attributes: Record<string, unknown> };
type GraphEnvelope = {
  schemaVersion: 1; revision: string; analyzerVersion: string;
  status: 'complete' | 'partial' | 'failed';
  nodes: GraphNode[]; edges: GraphEdge[];
  diagnostics: { code: string; severity: 'info'|'warning'|'error'; message: string; sources: SourceRef[] }[];
};
```

ノードIDはパス・qualified name・種別に基づく安定ID。edgeの方向は意味ごとに固定（importsは参照元→参照先、FKは子→親、state transitionは入力→出力）。ID衝突、dangling edge、重複、範囲外行を検証。attributesはkind別のZod schemaで制限し、任意HTMLや実行可能コードを含めない。ソース参照は相対パス、パストラバーサル拒否。解析不能な箇所のcoverageとdiagnosticsを表示する。

### 10.1 Data

Drizzleの静的宣言からtable/column/PK/FK/unique/not-null/型を抽出。relations()による論理的関係とDBの物理FKを分ける。複合キーをサポートし、動的構成はunsupported。SQLite introspectionは開発DBの実態として別表示し、差分を検出する。テーブルのデータ表示は読み取り制限・ページング・機微情報マスクを基本とし、外部DBには接続しない。

### 10.2 Domain

明示的なディレクトリ規則と型・宣言を使い、entity/value object/operation/error/state契約を抽出。一般的なexport関数を業務ルールと断定しない。規約に一致しないものは未分類。判別可能unionと関数入出力の型から遷移候補を導出するが、実行時の到達可能性とは区別。ガード条件・不変条件は明示的な宣言として解析可能な場合のみ表示。ビジネス上のBounded Contextは明示的なモジュール分類からのみ表示する。Koyuki採用は必須ではなく互換性Spike後に判断。

### 10.3 Architecture

レイヤー規則をコード管理し、TS compiler API等でimport/export・alias・workspace packageを解決。Pythonはast.Import/ImportFrom等を解析し、動的importは未解決。OpenAPIの明示契約を跨言語の境界として表示。初期は同心円とモジュールグラフの2表示、詳細でファイルグラフ。規則違反は該当edgeとソースを提示。importだけから実行順序や関数呼出を推測しない。レイヤー分けは構造規約であり、それだけで設計品質を保証しない。

### 10.4 検証fixture

正常な予約ドメイン、違反import、alias、type-only、循環、動的import、複合FK、宣言と実DBの差分、union状態、曖昧な関数、構文エラー、巨大ファイル、symlink、Python optional、クロス言語契約不一致をfixture化。golden JSONとグラフの差分試験で、同じ入力→同じ出力を保証する。

## 11. Agent Skills

### 11.1 全件搭載（必須）

engineering-video-skillsの固定commitに存在する全Skillを搭載する。ソフトウェア工学、数学、統計、機械学習、深層学習等を問わず、用途による選別・間引きをしない。上流skills/以下のSKILL.mdと実行・参照に必要な付属ファイルを、権利・出典・ライセンスを確認して保持する。元動画・全文字幕・抽出画像・local/raw・秘密情報は配布しない。権利や互換性の問題で全件を配布できない場合は不足を黙認せずリリースブロッカーとし、人間の判断を求める。

固定commitを取得する再現可能な同期スクリプト、Skill ID・ファイルhash・上流commit・ライセンス・出典を記録するmanifestを実装。上流のSkill ID集合と生成プロジェクト内の上流Skill ID集合の完全一致、必須参照の存在、重複ID、path traversal、symlink、秘密混入をCIで検査する。上流リポジトリ内の検証スクリプトも適用可能な範囲で実行する。Studio固有Skillは名前空間で分離し、上流Skillを無断改変しない。

全Skillの詳細を毎回プロンプトに連結しない。Claude CodeのネイティブSkill発見・選択・必要時ロードを利用し、固定バージョンで発見件数、名前衝突、description予算・切り詰め、コンテキスト消費、代表的タスクでの呼び出しを実測する。全件がファイルとして搭載されていることと、全件が常時モデルから自動発見されることは区別する。制限がある場合は公式対応の明示呼び出しや索引を検証し、無断でSkillを削減しない。Skill付属スクリプトは実行前に権限・依存・外部通信を監査する。

更新は上流commitの変更を検知→差分・ライセンス・安全性検証→manifest生成→回帰試験→テンプレート版更新。既存プロジェクトは本人承認の上で更新し、ローカル改変との衝突を検出する。前版への復元を可能にする。

### 11.2 Studio固有Skills

新規候補：mvp-scope、studio-starter-conventions、domain-modeling、architecture-boundary-check、database-migration、drizzle-persistence-policy、python-compute-only、python-service-extension、contract-validation、deployment-readiness、studio-module-selection、studio-module-installation、studio-module-maintenance。CLAUDE.mdに依存規則、検査コマンド、秘密の扱い、解析可能な宣言、変更範囲を記述。Skillsは設計判断支援であり、必ず適用される・安全を保証するとは扱わない。CIと受入試験で強制する。スキルの更新はversion管理し既存プロジェクトへ無断上書きしない。

## 12. 保存・公開・運用

チェックポイントはソースリビジョンとテスト結果を関連付け、保存済みrevisionを表示。CLIの動作境界を確実に把握できない場合はユーザーが指示前にcheckpointを作るか、ファイル変更の安定時に保存する。完全な変更前自動取得を保証しない。restoreは開発プロセス停止・世代更新・hash検証・再起動。DB復元は別手順。R2のsnapshotは一時オブジェクト→検証→確定メタデータ。破損・孤児オブジェクトの清掃を設計する。

商用本番公開はP1。期限付きMVP共有は第29節の独立ゲートを満たす場合のみ提供する。開発Sandboxを公開用ホスティングに転用しない。利用者所有のCloudflare等へデプロイし、D1/R2やPython Containersの費用・資格情報を本人が管理する。公開前に認可、秘密、依存、migration、buildを確認し、本人の明示承認を要求。生成アプリ内のAI推論はClaude Code契約と別の課金・認証である。

観測：起動時間、成功率、同時稼働数、CPU・RAM・ディスク・稼働時間、推定費用、強制停止、保存失敗、解析時間とcoverage。端末内容やコードを運用ログに含めない。Retention候補：イベント試用プロジェクト7日、監査30日（事務局と利用者への告知および承認が前提）。削除はsnapshot、DB、実行環境の消去と例外を記録。予算上限は全体と利用者別に設定し、推定誤差を考慮した余裕を設ける。正確な請求額はプロバイダ請求を正本とする。

### 12.1 利用者別の永続化契約

管理DBにowner/project/保存済みrevisionを記録し、R2のprivate namespaceはサーバが内部IDから構成する。ソースとGit履歴（秘密検査済み）、開発用D1の整合したbackup、migration履歴、テンプレート版、復元manifestを関連付ける。DBバックアップはソースとは別オブジェクトとし、ユーザーへの告知・保存設定を明示する。停止後に開発DBを継続利用するための保存経路はP0で提供する。ソースのみ保存した場合はDB未保存であると明示する。ブラウザを閉じても定期保存と停止時保存を行うが、最後の未保存変更の消失可能性を隠さない。復元は本人の認可後のみ行い、最新の検証済み復元点・hash・migration履歴を確認する。別端末からも再開可能。アカウント・project削除では関連データと稼働環境の削除を調停し、保存期間と消去の例外を明示する。

## 13. 非機能要求とリリースゲート

以下は初期の目標値であり測定結果ではない。

| 項目 | 目標・試験 |
|---|---|
| 起動 | 事前準備済みimageでp95 90秒以内を目標、cold/warm別に実測 |
| 解析 | 100 TSファイル程度でp95 2秒以内目標、超過時は部分結果 |
| UI | tab切替でCLIを再起動しない、キーボードで基本操作可 |
| 同時利用 | 1→3→10→30の段階負荷試験、未達段階以上を提供しない |
| 分離 | cross-tenant HTTP/WS/FS/backup/IDEアクセスすべて拒否 |
| 復元 | ソースhash一致、停止・再開・強制終了の試験 |
| 品質 | lint/typecheck/test/build、依存規則、E2E、セキュリティ試験成功 |
| 予算 | quota到達とglobal kill switchの実地確認 |

G0：外部条件とライセンス調査。G1：本人認証・PTY・IDE・HMRの実環境Spike。G2：隔離・egress・秘密・予算・保存の検証。G3：Google認証・認可・初期化・本人別復元（AUTH/INIT/TENANT-01〜02）、テンプレートと決定的な解析、5画面の統合、全Skillのmanifest照合、DB-01〜04/06/08〜13の試験。G3追加：MOD-01〜06/09のCLI・3モジュール・復旧・export試験。G4：独立レビュー・30人段階負荷試験（TENANT-03）・運営許可・利用者への説明。G3追加（v0.6）：ARC-01〜04、AG-05〜08の生成CLI、依存検査、実Claude Code自律操作・Hooks・独立検証を完了する。G3にはFE-01〜05、DS-01〜05、SEC-01〜04、PER-01、CLI-01、ARC-05、AN-08〜09、UX-06、OPS-03〜04、PY-01、DB-14も含める。全P0を満たすまで外部公開しない。R0〜R5と機械可読なゲートの詳細は第29節を優先する。G0/G1で成立しなければ無理に独自OAuth等へ変更せず代替案をADR化する。

## 14. Issue / Sub-issue計画の分解案

下記はv0.8までの親Issue候補・設計背景である。v0.9の登録用依存とmilestoneは同梱planningを正本とし、親範囲指定や旧依存表は登録に使用しない。下記は親Issue候補。各行を必要に応じ実装・試験・レビューへ分割する。要求IDは第2節を参照。依存は完了条件を満たしたIssueへの有向辺とする。G0/G1は実装前に優先。

| Epic | 親Issue候補（Sub-issue候補） | 要求 | 依存 |
|---|---|---|---|
| E01 | 規約調査（Claude条件、学生年齢、事務局、VideoQ/Skillsライセンス） | LEG-01, AG-02, ST-01 | なし |
| E02 | SDK実地Spike（PTY、認証、WS、ports、code-server、HMR、Python、quota） | AG-01, AG-02, SB-05, ED-01, PR-01 | E01のClaude条件 |
| E03 | 基盤モノレポ（CI、型検査、fixture、ADR、lockfile、ローカル起動） | QA-01 | なし |
| E04 | 管理ドメイン（状態機械、ports、D1 migration、DO調停、冪等性） | SB-02, OPS-01, DB-01 | E03, E02 |
| E05 | 認証・認可（Better Auth Google OAuth、owner check、接続権限、Origin/CSRF、HTTP/WS試験） | AUTH-01〜04, SB-01, SB-05 | E04 |
| E06 | Sandbox image（非root、ツール固定、supervisor、SBOM、起動停止） | SB-01, SB-02, AG-01, ED-01 | E02, E03 |
| E07 | Sandboxセキュリティ（egress、秘密、プロセス、ポート、悪意あるコード試験） | SB-01, SB-03, AG-02 | E05, E06 |
| E08 | スナップショット（source allowlist、hash、復元、export、削除） | SB-04, QA-02 | E04, E07 |
| E09 | VideoQ抽出（inventory、独立起動、D1移植、CRUD、CI） | ST-01, ST-02, DB-02 | E01, E03 |
| E10 | ドメイン設計（依存規則、ports、fixture、違反検査） | ST-03, AN-04 | E09 |
| E11 | Python計算専用拡張（uv、FastAPI、OpenAPI、TS adapter、DB非依存、結果保存E2E、CPU試験） | ST-04, AN-05, DB-12 | E06, E10 |
| E12 | Skills（権利確認、全件同期、manifest、発見・予算検証、CLAUDE.md、新規手順、回帰試験） | AG-03, AG-04 | E01, E10 |
| E13 | グラフ契約（schema、revision、ID、diagnostics、golden fixture） | AN-01, AN-07 | E03 |
| E14 | Data analyzer（Drizzle AST、FK、introspection差分） | AN-02 | E09, E13 |
| E15 | Domain analyzer（型、operation、Result、union、明示状態契約） | AN-04 | E10, E13 |
| E16 | Architecture analyzer（import、alias、分類、違反、Python拡張） | AN-03, AN-05 | E10, E13; PythonはE11 |
| E17 | Analyzer orchestration（watch、debounce、revision競合、limits） | AN-01, AN-07 | E13, E06 |
| E18 | KataStudio UI（Google入口、本人home、空状態、split、tabs、keyboard、error、状態管理） | UX-01〜05, AUTH-02 | E03 |
| E19 | 実PTY・IDE・Preview統合（認証proxy、resize、reconnect、HMR） | AG-01, SB-05, ED-01, PR-01 | E05, E06, E07, E18 |
| E20 | 可視化UI（ER、Domain、Clean Architecture、graph layout、source jump） | AN-02〜06, UX-04 | E14, E15, E16, E17, E18 |
| E21 | 品質・履歴パネル（実行結果、revision、rollback、log redaction） | QA-01, QA-02 | E08, E18 |
| E22 | 運用管理（quota、usage、idle、retention、kill switch、runbook） | OPS-01, OPS-02 | E04, E07, E08 |
| E23 | 統合検証（E2E、負荷、独立security review、修正、再検証） | 全P0 | E08〜E22およびE26〜E39のP0 |
| E24 | イベント試用（承認、オンボーディング、予備手段、終了後削除） | LEG-01 | E01, E23 |
| E25 | 本番デプロイ（本人承認、独立公開、費用、rollback） | DP-01, ST-05, DB-05 | E23 |
| E26 | Migration基盤（Drizzle生成、Wrangler適用、hash、競合、空DB・upgrade試験） | DB-01, DB-02, DB-06 | E04, E09 |
| E27 | データ保護（危険判定、DB復元点、排他、失敗復旧、drift） | DB-03, DB-04, DB-06 | E26, E08 |
| E28 | Dataタブmigration表示（履歴、schema差分、承認、エラー・復元状態） | DB-02, DB-03, DB-04 | E27, E14, E18 |
| E29 | ORM強制・DB境界検査（Drizzle adapter、禁止API解析、Python DB非依存、例外管理、CI） | DB-08〜13 | E09, E10, E11, E26 |
| E30 | 初期プロジェクトの自動構築（template、DB、全Skills、Git、health、再試行、UI） | INIT-01〜04 | E05, E06, E09, E12, E18, E19, E26 |
| E31 | マルチテナント統合・永続化・同時利用（所有権、user/global quota、復元、30人試験） | AUTH-02〜04, TENANT-01〜03 | E05, E07, E08, E22, E27, E30 |
| E32 | CLI・モジュールエンジン（manifest、plan、排他、復旧、standalone） | MOD-01〜03, MOD-05 | E03, E10, E26, E27, E29 |
| E33 | 公式モジュール（auth/storage/python、後続ai/billing/queue） | MOD-04, MOD-06, MOD-07, ST-05 | E32, E11, E12 |
| E34 | モジュール統合・可視化・ライフサイクル（CLI Skills、初期配置、検証、更新削除） | MOD-08〜10, MOD-09 | E32, E33, E30, E17, E20, E21 |

E05の追加Sub-issue候補：

| key | 成果物 | 依存 | 受入条件 |
|---|---|---|---|
| E05-G01 | Better Auth/Google OAuth Spike・設定 | E04 | 実Googleログイン、再ログイン、ログアウト、callback/秘密管理を確認 |
| E05-G02 | Drizzle認証schema・owner scope | E05-G01 | provider subject一意、初回空一覧、同一ID維持、他者取得拒否 |
| E05-G03 | 全経路認可・session失効 | E05-G02 | HTTP/WS/接続チケットの越境・期限切れ・ログアウト後を拒否 |
| E05-G04 | 三認証分離・回帰試験 | E05-G03 | KataStudio credentialsがSandbox/生成アプリに渡らずClaude本人認証独立 |

E30のSub-issue候補：

| key | 成果物 | 依存 | 受入条件 |
|---|---|---|---|
| E30-01 | versioned starter manifest | E09, E12 | 全Skills・lockfile・初期schema・template hashが再現可能 |
| E30-02 | 初期化状態機械・冪等処理 | E30-01, E05, E06, E26 | 二重作成・二重migrationなし、失敗段階から再試行 |
| E30-03 | 初期Git・起動・readiness | E30-02, E19 | Vite/Hono、PTY/IDE、解析の個別healthとcommit確認 |
| E30-04 | 初回UI・空状態・再開導線 | E30-03, E18 | Google入口から最小アプリまで技術選択不要、Claude未認証状態を正しく表示 |
| E30-05 | 初期化・既存再開の回帰試験 | E30-04 | 並行作成・途中停止・既存コード上書き防止を検証 |

E31のSub-issue候補：

| key | 成果物 | 依存 | 受入条件 |
|---|---|---|---|
| E31-01 | owner/project隔離の統合試験 | E05, E07, E30 | 2人×2projectのAPI/WS/FS/DB/IDE/preview/graph越境を拒否 |
| E31-02 | user/global稼働枠の調停 | E22 | 同時起動・lease失効・停止競合でも上限を超過しない |
| E31-03 | source/Git/DB保存と別端末復元 | E08, E27, E30 | ログアウト・停止後の復元hashとDB履歴一致、秘密除外 |
| E31-04 | 1/3/10/30人の負荷試験 | E31-01, E31-02, E31-03 | 起動・編集・保存・停止・復元・費用を測定、失敗段階以上の提供を停止 |
| E31-05 | 独立レビュー・修正・再検証 | E31-04 | AUTH/INIT/TENANTの証跡と未達事項を記録 |

E30/E31およびE32〜E34のP0はE23に先行する。E31の負荷試験は機能統合後に行い、E23の最終独立リリースレビューへ証跡を渡す。E05/E18の実装はE30/E31に依存させず循環を回避する。

E25の本番migrationはE26〜E29のP0およびE23に依存する。E26〜E29はE23に依存させない。追加Sub-issueとして、管理DBと生成アプリDBの個別fixture、適用済みhash検査、SQL出力形式のSpike、復元試験、expand/contract手順、本番承認経路、全Skill ID集合照合、Skill discovery検証を独立に計画する。

E29のSub-issue候補（stable key、依存、受入条件）：

| key | 成果物 | 依存 | 受入条件 |
|---|---|---|---|
| E29-01 | 永続化境界とDrizzle標準Repository | E09, E10 | CRUD/JOIN/集計・認証fixtureが通過し内側にORM型が漏れない |
| E29-02 | TS禁止API・依存解析 | E29-01 | 生SQL、直接driver、sqlタグ、alias等の負例を検出し正例を許容 |
| E29-03 | Python計算専用契約・DB非依存検査 | E11 | DB接続なしの推論からTSによる結果保存までE2E成功、禁止import・資格情報の負例を拒否 |
| E29-04 | SQL例外・migration境界 | E26, E29-02 | 生成SQLと承認済み限定例外のみ許容し未承認例外・改変を拒否 |
| E29-05 | db:policy・CI・品質画面統合 | E29-02, E29-03, E29-04 | Studioとexport先CIで同じ違反が失敗し根拠コードを表示 |
| E29-06 | 独立レビュー・回帰検証 | E29-05 | 要求DB-08〜13の証跡、残存する静的解析限界、実行時隔離の検証結果を記録 |

E12では全Skill配布を維持しつつ、追加規約SkillとCLAUDE.mdを更新する。E29の検査が完成する前でもSkillの作成は進められるが、E23の統合ゲートで両者の整合を確認する。E29-05の品質画面接続はE21の公開契約を参照し、E21全体への循環依存を作らない。

E32〜E34の旧Sub-issue候補（v0.9では同梱DAGに置換。P1/P2はP0ゲートの依存にしない）：

| key | 優先 | 成果物 | 依存 | 受入条件 |
|---|---|---|---|---|
| E32-01 | P0 | manifest/lock/CLI JSON契約とADR | E03,E10 | schema検証・固定版・golden plan |
| E32-02 | P0 | resolver/dry-run/競合検出 | E32-01 | 循環・未知・不整合・変更済みファイル拒否、dry-run無変更 |
| E32-03 | P0 | staged apply/排他/journal/復旧 | E32-02,E27 | 同時実行・kill・途中失敗・既存dirty worktreeを試験 |
| E32-04 | P0 | standalone CLI・秘密/外部操作制限 | E32-03,E29 | Studioなしで動作、禁止操作と悪意あるpathの負例を拒否 |
| E33-01 | P0 | auth | E32-04,E26 | Drizzle schema、session、認可、ローカル試験 |
| E33-02 | P0 | storage | E32-04 | R2 adapter、所有権・サイズ制限、ローカルfixture |
| E33-03 | P0 | python | E32-04,E11 | FastAPI、uv lock、OpenAPI、DB非依存 |
| E33-04 | P0 | 3モジュール組合せ・導入回帰 | E33-01,E33-02,E33-03 | 6順列、再追加、既存データ保持、全検査 |
| E33-05 | P1 | ai | E32-04 | port・mock・予算・明示有効化 |
| E33-06 | P1 | billing | E32-04,E33-01 | Stripe test fixture、署名・冪等性、実課金なし |
| E33-07 | P1 | queue | E32-04 | 再試行・冪等性・DLQ・ローカル試験 |
| E34-01 | P0 | CLI Skills・starter最終組込 | E32-04,E33-04,E30 | 全Skill保持、CLI版固定、Claude実操作確認 |
| E34-02 | P0 | コード解析・品質・UI統合 | E34-01,E17,E20,E21 | CLIと手編集の双方でrevision整合、失敗を成功表示しない |
| E34-03 | P0 | 独立レビュー・復旧・export検証 | E34-02 | MOD-01〜06/09の証跡、ローカル再現、回帰試験 |
| E34-04 | P1 | diff/update/remove | E32-04,E33-04 | 利用者変更保持、衝突停止、破壊的DB操作禁止 |
| E34-05 | P2 | 第三者registry ADR | E34-04 | 署名・権限・隔離・失効の審査 |

E30はcore初期化契約のみで完了可能とし、E34-01で最終CLI同梱を検証する。E30をE34に依存させない。E11はPythonテンプレートと契約を先に作り、E33-03がそれを配布する。E23はE34-03およびE35〜E37のP0を待つ。P1/P2は待たない。E25は本番導入を提供するモジュールの個別有効化試験を別途要求する。

追加Epic（v0.6）：

| Epic | 親Issue候補 | 要求 | 依存 |
|---|---|---|---|
| E35 | クリーンアーキテクチャ生成CLI | ARC-01, ARC-03 | E10, E32, E29 |
| E36 | 依存規則・独立検証・診断 | ARC-02, ARC-04, AG-07 | E10, E16, E29, E35 |
| E37 | Claude Code自律CLI・Hooks・修正ループ | AG-05, AG-06, AG-08 | E34-03, E35, E36, E19 |

詳細Sub-issue、受入条件、依存関係は第24節。E35/E36/E37を既存E10/E12/E19/E32/E34の前提に逆向き追加しない。E23のみ追加ゲートを待つ。

追加Epic（v0.7）：

| Epic | 親Issue候補 | 要求 | 依存 |
|---|---|---|---|
| E38 | VideoQフロントエンド・品質基盤継承 | FE-01〜04 | E09, E03 |

E38の詳細Sub-issueは第26節。E39の設計契約と実装は第28節。E23はE38のP0完了を待つ。E09の抽出調査と基盤起動を先行させ、E38をE09の完了条件へ逆向きに追加しない。E30の初期テンプレート受入、E33のモジュールUI、E34のCLI統合、E37の自律開発試験はE38の固定済み標準契約を使用する。実際のSub-issue DAGでは基盤契約の確定（E38-01）と最終統合を区別する。

追加Epic（v0.8）：

| Epic | 親Issue候補 | 要求 | 依存 |
|---|---|---|---|
| E39 | Astryxデザインシステム統合・旧UI除外 | DS-01〜04 | E03、E38-01の依存inventory（完了済みE38全体は前提にしない） |

E39の固定版・テーマ契約（E39-01）をStudio UI、スターター、公式モジュールのUI実装に先行させる。E23はE39の全P0を待つ。実際のDAGは第28節のSub-issue単位で組み、E39とE38/E18/E30/E33の親Issue間の循環を作らない。

Issueテンプレート：

```markdown
## Goal / Requirement IDs
## Scope / Non-goals
## Design / ADR references
## Dependencies (blocking issue IDs)
## Implementation tasks
## Acceptance criteria (Given / When / Then)
## Tests / Negative tests
## Security / Privacy / Cost impact
## Evidence (commit, command, logs with secrets removed)
## Rollback / Migration
## Definition of Done
```

Sub-issueは1つの明確な成果物に限定し、独立テスト可能にする。親Issueは子の全完了と統合検証で閉じる。依存グラフの循環と孤立要求を監査する。P0の未完了をP1/P2で覆い隠さない。Issue作成はdry-runでタイトル・ラベル・要求ID・依存・親子対応表を出し、人間の承認後に登録する。登録時は重複防止用stable keyを本文に保持する。

## 15. テスト・レビュー方針

単体：純粋ドメイン、状態遷移、quota、graph adapters。統合：D1/DO/Sandbox API、generation競合、snapshot破損、PTY/WS、IDEとViteの同一FS。E2E：新規作成→起動→本人ログイン→コード変更→ライブプレビュー→図更新→IDE編集→保存→停止→復元→export。AIの出力は非決定的なので、PTYの契約テストは固定fixtureと実CLI手動受入を区別する。

追加E2E：実Google認証、初回空一覧、同一subject再ログイン、2人×2project、初期化再送・失敗復旧、全Skill照合、別ブラウザ復元、ログアウト後WS失効、30人段階負荷。実認証試験とモック負荷を区別し、実ユーザー30人が未検証なら明記する。

セキュリティ負例：他人のID、期限切れ・旧世代token、CSRF、悪意あるiframe、previewから管理API、SSRF、任意port、path traversal、symlink、secret snapshot、依存インストール、資源枯渇、terminal escape処理、削除中再起動。試験は自分の隔離テスト環境で行う。

DB規約試験：DrizzleによるCRUD・JOIN・集計、直接SQL・ORMの内側依存・Python DBアクセスの拒否、例外の承認検証、Python計算結果のTS保存、実DB接続情報の非付与、export後のCIを検証する。静的解析で検出できない任意コード経路は隔離・権限試験と区別する。

品質ゲート：実装者と別のレビュー担当が受入条件を確認し、指摘→修正→再レビュー。CIが緑でも規約・安全性未検証ならリリースしない。証跡に対象commit、環境、実行コマンド、結果、未検証項目を保存。テスト未実行を成功と記録しない。

## 16. イベント版とその後

12/13のイベントまでに全P0を満たせるとは限らない。イベント試用はG0〜G4が完了した範囲のみ、希望者少数から開始し、事務局の承認を得る。安全な認証を利用できない参加者は既存のChatGPT/Gemini等を利用できるようにする。イベントを利用条件・個人情報に配慮しない強制的なユーザー獲得の場にしない。データ収集は最小限、同意に基づく。

成功指標：初回起動率、最初に動くアプリまでの時間、ソース持ち帰り成功率、解析coverage、復元成功率、参加者が自発的に他タブを探索した割合（同意のある匿名集計のみ）。教育効果を主張するには別途評価が必要。

## 17. 未決事項・ADR候補

ADR-001 Claude Codeホスティング条件と本人認証。002 Sandbox SDK現行版・隔離とegress実現性。003 preview/IDE/PTYのoriginと認証。004 ソース永続化と秘密除外。005 D1移植・VideoQ抽出範囲。006 レイヤー分類・型専用依存ルール。007 Domain解析規約とKoyuki採否。008 Drizzle解析対象範囲。009 Python計算専用サービス契約・DB非所有。010 費用とquota。011 code-server配布・拡張機能の条件。012 未成年者とイベント試用。013 デプロイと資格情報。014 グラフrevisionとID。015 権限スキップ採否。016 Drizzle/Wranglerの固定版・生成物配置・適用履歴。017 DBバックアップ・復元・本番expand/contract。018 全Skill同期・ライセンス・発見制限と更新方式。019 Drizzle必須・生SQL例外・永続化依存境界・静的検査の限界。020 Better Auth Google OAuth・session・三認証境界。021 初期テンプレート版・初期化冪等性・readiness。022 owner/project隔離・user/global quota・別端末復元。

ADR-023 公式モジュール配布・manifest/lock・ソース配置。024 追加の排他・journal・復旧とDBの整合。025 CLI独立実行と外部権限・秘密境界。026 モジュール更新・削除・第三者registryの信頼モデル。

ADR-027 機能生成CLI・構造契約・粒度。028 Claude Code Hooksの対応版・診断返却・停止条件。029 独立した品質ゲートと信頼境界。030 AI自律操作の受入評価・非決定性。

ADR-031 VideoQ由来の依存選定・固定commit・lockfile・UI/ルーティング/状態管理規約・追加依存の承認。

ADR-032 Astryx採用・固定版・テーマとCSS統合・旧デザインシステム除外・CLI連携・Betaリスク。

実機未検証：SDKのPTYとWS経路、egress制御、実インスタンス上限、CLI認証の運用、IDE埋め込み、Pythonリソース、同時利用費用、元リポジトリのライセンスと抽出可能性。正式名称、価格、Retention、対応ブラウザ、公開先は未承認の提案。先行Spikeで確認する。

## 18. 参照情報

- VideoQ: https://github.com/videoq-jp/videoq （READMEとpackage.jsonを確認、実装全体・lockfileは未精査。第26節参照）
- Engineering Video Skills: https://github.com/yukiharada1228/engineering-video-skills （全件搭載方針。README確認済み、固定commitの実ファイル・権利・互換性は要検証）
- Anthropic Legal and compliance: https://code.claude.com/docs/en/legal-and-compliance （2026-12-09確認、外部提供前に再確認）
- Cloudflare Sandboxes: https://developers.cloudflare.com/sandbox/ （現行API・バージョンをSpikeで再確認）
- Cloudflare Sandbox SDK 0.x limits: https://developers.cloudflare.com/sandbox/sdk/platform/limits/ （旧版向け。新規実装の契約根拠にしない）
- code-server: https://coder.com/docs/code-server/guide/ （認証・proxyの候補、埋め込みは未検証）
- Cloudflare Containers pricing: https://developers.cloudflare.com/containers/pricing/ （予算値は最新料金・実測から別途算出）

- Drizzle Kit generate: https://orm.drizzle.team/docs/drizzle-kit-generate
- Drizzle Kit overview: https://orm.drizzle.team/docs/kit-overview
- Wrangler D1 migrations: https://developers.cloudflare.com/workers/wrangler/commands/d1/ （公式文書確認済み、固定版の組合せは実機未検証）

- Better Auth Google provider: https://www.better-auth.com/docs/authentication/google （現行仕様・年齢条件・OAuth設定を実装前に確認）
- Better Auth Drizzle adapter: https://www.better-auth.com/docs/adapters/drizzle （固定版のschema・migration互換性は未検証）

## 19. 次のエージェントの成果物

 v0.6では追加で生成CLIのgolden fixture、依存規則の負例、Hook対応版の調査、実Claude Codeの自然言語タスク評価、独立検証ゲートの脅威モデルを成果物に含める。

1. 既存コード・外部仕様の調査報告、未決事項のADR案、全Skill同期計画とmigrationの固定版互換性検証計画、CLI・registry・公式モジュールの技術検証計画。
2. 要求ID対応表と親Issue・Sub-issue一覧、受入条件、依存DAG、milestone、優先度。
3. P0のクリティカルパス、並列化可能な作業、イベント提供のGo/No-Go条件。
4. Issue登録のdry-run結果と重複・循環・要求漏れの監査結果。
5. 人間の承認が必要な項目の一覧。承認前に本番公開・課金・外部ユーザーへの提供を行わない。


## 20. v0.3変更履歴

- engineering-video-skills全件搭載（v0.2）を維持。
- TypeScript/Drizzleに業務DB管理・マイグレーションを集約。Pythonは計算専用、SQLAlchemy/Alembicを標準搭載しない。
- DB-08〜13、E29と6件のSub-issue候補、ADR-019を追加。DB-07は未割当のまま保持。
- 既存のマイグレーション、バックアップ、復元、承認、全Skill検証を維持。実装・実機検証・Issue登録は未実施。

## 21. v0.4変更履歴

- Googleログイン必須、三認証分離、本人所有projectの管理、全アクセス経路の認可をP0化。
- 初回空一覧、VideoQ由来の動作済み最小テンプレート、自動初期化・再試行・初期Git・全Skills・DB準備を明文化。
- 複数人の独立利用、project別Sandbox、利用者別永続化、30人段階負荷を必須化。共同編集はP2。
- AUTH-01〜04、INIT-01〜04、TENANT-01〜03、E30/E31、E05追加Sub-issue、ADR-020〜022を追加。
- 既存v0.3のDrizzle強制、Python計算専用、全Skills、migration管理、コード由来可視化を維持。
- 本文は設計・実装計画案。Google OAuth、同時利用、初期化・復元の実機検証やIssue登録は未実施。1人1稼働・10分idle等は既存の初期提案値であり実測で調整する。


## 22. KataStudio CLI / モジュールシステム詳細設計（v0.5）

### 22.1 目的と責務

KataStudio Framework（生成アプリのcore）、KataStudio CLI（構成の拡張）、KataStudio Analyzer（コード由来の構造解析）、KataStudio Workspace（Claude Code/code-server/可視化統合）を別々の責務とする。CLIと生成アプリはStudio SaaSの認証・API・Sandboxなしでもローカルで利用できる。CLIは独自AIを持たず、人間または公式Claude Codeが呼び出す。初期状態は動作済みcoreのみ。全engineering-video-skillsは初期から保持する。公式モジュール用の追加Skillは上流全件とは別名前空間で扱う。

モジュールはshadcn/uiに近いソース配置方式。外部ライブラリは通常の依存として固定し、Adapter、Port、UI、設定、テスト、Skill等の統合コードをプロジェクトに配置する。利用者が編集・所有できる。配置後にStudio固有の常時稼働サービスを必須にしない。ソースコードと設定が実装の正本であり、module lockは導入来歴の正本に限る。

### 22.2 コマンド契約

| コマンド | 優先 | 契約 |
|---|---|---|
| kata init | P0 | 空ディレクトリに固定版core、既存ファイルを無断上書きしない |
| kata add <module> [--dry-run] | P0 | 計画・適用、必要依存は解決、外部リソースは作らない |
| kata list | P0 | 導入履歴・版・driftを表示 |
| kata search [query] | P0 | 公式固定版registryの利用可能モジュール |
| kata doctor | P0 | runtime/lock/設定/DB状態の読み取り診断 |
| kata check | P0 | 型・設計・ORM・migration・testの統一入口 |
| kata graph | P0 | Analyzerの版付きJSON契約を出力、解析不能を明示 |
| kata generate <kind> <name> [--dry-run] | P0 | domain/use-case/repository/routerの決定的な生成。第24節の契約に従う |
| kata diff <module> | P1 | 旧版ベース、利用者変更、新版の差分 |
| kata update <module> | P1 | 明示承認、3-way merge、競合時中断 |
| kata remove <module> | P1 | 依存・変更済みファイルを検査、データ削除は別操作 |

全コマンドで `--help` と機械可読 `--json`（schemaVersion、operationId、status、diagnostics、revision、planHash等）を定義。stdoutはJSONモードで機械出力のみ、stderrは秘密除外ログ。終了コードは0成功、2入力・非互換、3競合、4検証失敗、5復旧必要とする初期案。dry-runはプロジェクト、DB、外部サービスへの変更なし。AIはplanのhashを指定して適用でき、変更後の古い計画は拒否する。非対話実行は安全なローカル操作のみ。承認必須操作を `--yes` で回避しない。

### 22.3 Registry / manifest / lock

```text
packages/module-registry/
  auth/manifest.json templates/ integration/ skills/ tests/
  storage/...
  python/...
  ai/...
  billing/...
  queue/...
```

manifestの例（設計上のschema案）：

```json
{
  "schemaVersion": 1,
  "name": "auth",
  "version": "1.0.0",
  "coreCompatibility": "<verified range>",
  "requires": ["core", "database"],
  "provides": ["authentication", "session"],
  "conflicts": [],
  "dependencies": {"better-auth": "<pinned verified version>"},
  "files": [{"source": "templates/auth.ts", "target": "packages/adapters/auth/index.ts", "sha256": "<digest>"}],
  "integrationPoints": ["api-composition-root", "database-schema-index"],
  "migration": {"required": true, "engine": "drizzle-kit"},
  "skills": ["studio-auth"],
  "requiredSecrets": ["BETTER_AUTH_SECRET"],
  "externalCapabilities": ["optional-google-oauth"],
  "checks": ["typecheck", "test", "db:verify", "architecture:check"]
}
```

placeholderは実装時に固定版・hashへ置換する。core/databaseは初期テンプレートのcapabilityで別途追加不要。依存DAG、互換範囲、排他的capability、対象パス、ライセンス、配布元commit/hashを検証。公式registryは検証済みリリースに固定。任意URL・外部manifest・任意shell hookをP0で受け入れない。integration pointは型付き登録ファイルや限定AST変換で扱い、曖昧な文字列置換を避ける。`.studio/modules.lock.json`に版、manifest hash、配置時のファイルhash、core版、導入revision、適用migration参照、依存解決結果を保存。秘密・実DBの値は保存しない。lockの内容と実コードのdriftは表示するが、利用者の編集そのものは禁止しない。

### 22.4 適用プロトコル

1. workspaceの排他leaseと現在revision・dirty差分を記録する。既存の未コミット変更を捨てない。
2. manifest検証、依存解決、変更計画作成。対象パスの正規化、symlink/path traversal、対象範囲、競合、外部能力要求を検査。
3. dry-runならここで終了。実適用は同一plan hashとrevisionを再照合。
4. コード・lock・Git状態・整合した開発DBの復元点を作る。保存できなければ変更しない。IDE/AIの競合編集を検出し、競合なら中断。
5. 隔離されたstaging領域にファイル・依存・統合変更を配置し、lockfileを更新。依存installは既存のネットワーク/実行権限に従う。
6. Drizzle schemaに変更があれば第9.1節のgenerate/check/verifyでSQLを生成し、検証済み開発DBに適用。危険・不明な変更は承認待ち。既存適用済みSQLを改変しない。
7. lint/typecheck/test/build、依存規則、ORM規約、起動healthを検証。成功後に変更を確定しmodule lockを更新、Analyzerへrevisionを通知。
8. 失敗時はjournalに段階と診断を残し、既存編集を保護したまま復元または再試行。FSとDBの完全な分散トランザクションを仮定しない。クラッシュ後はjournalとhash・migration履歴を照合し、半適用状態では正常表示しない。復元失敗時は停止し本人へ明示。

同一モジュール同一版の再追加はno-op（driftがあれば報告し上書きしない）。異なる版はupdateへ誘導する。P0で自動更新・削除はしない。CLIの排他は管理された操作の協調制御であり、Sandbox内任意コードのセキュリティ境界ではない。Gitの復元とDB復元を区別する。

### 22.5 公式モジュールの契約

| module | 優先 | 内容・統合点 | ローカル受入・本番境界 |
|---|---|---|---|
| auth | P0 | Better Auth、Drizzle schema、認証adapter、middleware、UI | 独立した生成アプリのセッション・認可試験。Google等は本人のアプリ用設定が必要。KataStudio/Claudeの認証を流用しない |
| storage | P0 | R2 port/adapter、ファイルmetadata、upload/download契約 | ローカルR2相当、所有権・サイズ・期限・削除検査。本番bucketは別承認 |
| python | P0 | FastAPI/uv、OpenAPI/Pydantic、TS client/port、起動設定 | Python計算結果をTSで検証・Drizzle保存。SQLAlchemy/Alembicなし、DB binding/資格情報なし |
| ai | P1 | 推論port、Workers AI/外部API adapter、mock、timeout/予算 | mockを明示表示、実推論は本人設定・上限・承認。Claudeサブスクの転用禁止 |
| billing | P1 | Stripe adapter、checkout/webhook、Drizzle業務データ | test環境、署名検証、冪等性、認可。live課金は別承認 |
| queue | P1 | Cloudflare Queues adapter、job契約、retry/DLQ | ローカルfixture、重複配送でも業務効果が重複しない。本番queueは別承認 |

依存の具体的範囲はADRで固定。billingで利用者認証が必要な標準構成はauthに依存する。AIとPythonは独立し、必要時のみ併用。将来候補はemail/realtime/search/vector/cron/observability。P2のCommunity/Private registryは公式版の信頼モデルと混同しない。

### 22.6 UX・解析・セキュリティ

ユーザーにCLI操作を強制しない。Claude CodeのCLAUDE.mdとStudio固有Skillsで、認証・保存・AI計算などの要求に対し既存モジュールをまず検索し、dry-run、適用、checkを使うよう案内する。未設定の外部機能は設定待ちとして明示し、基本プレビューを維持する。モジュール管理は設計タブの補助表示や品質パネルに収め、メイン5タブを増やさない。Analyzerは実コードのimport/schema/type/API契約を読み取る。lockだけで設計・機能の存在を断定しない。追加された業務ルールは実装から抽出できるものだけ表示する。

モジュールの導入はローカル構成変更であり、Cloudflare/Stripe/Google等のアカウント連携、本番リソース作成、課金、秘密設定を伴わない。必要資格情報は名前だけ案内し、値は保護された設定経路で管理。SandboxへStudio管理権限や本番DB権限を渡さない。第三者moduleはP2で署名、来歴、権限、審査、失効、悪意あるコードの試験を別途要求する。

### 22.7 受入試験とレビュー

- core単独、auth/storage/python単独、3モジュール全6順列、同一版再追加、依存循環、版不一致、未知module、dirty worktree、同時実行、改変済みファイル、path traversal/symlink、依存install失敗、migration失敗、各段階kill、復元失敗のfixture。
- 既存DBレコードの保持、migration履歴とhash、ORM禁止API、Python DB非依存、全Skill集合の一致、型・依存・テスト・build、プレビュー、解析revisionを検証。
- Studio外の新規cloneでCLI利用・ビルド・テスト・export再現を検証。実サービスを使う試験はmockと区別し、外部料金・認証の承認を得る。
- E34-03で独立レビュー、修正、再検証。P1/P2の未完了機能はUIで利用可能と表示しない。実行性能・互換版・外部規約・実機費用は未検証であり、ADR/Spikeで確定する。

## 23. v0.5変更履歴

- KataStudio CLI・公式registry・ソース配置型module engineを正式採用。MOD-01〜10、E32〜E34、ADR-023〜026を追加。
- 初期版はauth/storage/pythonをP0、ai/billing/queueをP1、外部registryをP2とする提案。初期coreには全SkillsとCLIを配置し、追加機能は未導入。
- v0.4のGoogle認証、隔離、30人試験、Drizzle必須、Python計算専用、全Skills、migration、5タブ・コード由来可視化を維持。
- CLIの実装、外部仕様・依存版の調査、実機試験、GitHub Issue登録は未実施。


## 24. クリーンアーキテクチャ生成・Claude Code自律開発（v0.6）

### 24.1 原則・責務

初期coreは業務固有コードを持たないが、Domain/Application/Adapters/Infrastructureの境界、composition root、型検査、依存規則、テスト、生成CLIを備える。アーキテクチャの質をディレクトリ数や抽象化数で測らない。単純な機能は単純な純粋関数で表現し、外部副作用や差替えが必要な境界にPortを設ける。DDD、関数型、依存性逆転を共通方針とし、Koyukiの採否は既存ADRで判断する。サービスごとのドメイン分割・ルールの妥当性は人間/AIレビューとテストで評価し、静的検査だけで正しさを断定しない。

### 24.2 生成CLIの契約（P0）

```bash
kata generate domain booking --dry-run --json
kata generate domain booking
kata generate use-case booking/create
kata generate use-case booking/cancel
kata generate repository booking
kata generate router booking
kata check --json
```

| kind | 生成物 | 前提・検証 |
|---|---|---|
| domain | packages/domain/<context>/ の純粋型・操作・エラーの最小骨格とテスト | 業務固有のルールはAIが実装、外部SDK禁止 |
| use-case | packages/application/<context>/ のユースケースと必要なPort・テスト | 対象domainが存在、Domainへの依存のみ、I/OはPort経由 |
| repository | 内側の永続化Port、packages/adapters/persistence/ のDrizzle実装骨格 | schemaの有無を検査し、不足なら明示診断。DB変更は既存migration経路のみ |
| router | apps/api/src/routers/ のtRPC境界とZod DTO、composition root登録、APIテスト骨格 | 対象use-caseが存在。認証要件不明なら公開操作を安全側で停止 |

生成対象の名前は正規化した識別子のみ許可し、path traversal、予約名、大文字小文字衝突、symlink、既存ファイル競合を拒否する。暗黙に本番リソース・DB・外部APIを操作しない。`--dry-run --json` は変更なしでファイル計画・必要な前提・診断・planHashを返す。applyは計画とrevisionを再照合し、E32の排他・journal・復元を再利用する。再実行は同一骨格に対してno-op、利用者が変更したファイルは保持してdriftを報告する。生成済み骨格やTODOは業務機能の完成と扱わない。テンプレート自体のテストと利用者の業務実装の受入試験を分離する。CLIと生成コードはStudio SaaSなしで利用可能とする。

### 24.3 Claude Code自律操作ポリシー（P0）

全新規プロジェクトのCLAUDE.mdとStudio固有Skill（studio-module-selection、studio-module-installation、studio-architecture-generation、studio-verification-loop）に以下を標準搭載する。既存engineering-video-skills全件を保持し、上流ファイルは改変しない。

1. ユーザーの意図と既存コードを確認し、`kata search --json` / `kata list --json` を使い利用可能・導入済みの公式モジュールを把握する。
2. 公式モジュールが要求に適合する場合は優先し、認証・ストレージ・Python等を独自再実装しない。適合しない場合は理由を提示し、既存方針の範囲で設計する。利用不可のP1機能を導入済みと表示しない。
3. `kata add <module> --dry-run --json` で計画を検証し、安全なローカル変更はユーザーにCLI入力を求めず適用する。既存の承認必須操作は自動承認しない。
4. 業務機能追加時は `kata generate` を利用して構造を作り、Claude Codeがサービス固有のロジック・テストを実装する。既に適切な構造がある場合は重複生成しない。
5. `kata check --json` で型、依存規則、ORM、migration、テスト、buildを検証する。失敗は診断と根拠コードを読み修正し、再検証する。未検証の作業を完了と報告しない。

自然言語だけで開発できることを目標とするが、モデルの非決定性により毎回のCLI呼出を保証しない。CLIが使われない場合の観測・評価・改善を要求する。未改変の公式Claude Codeを使用し、独自APIによるサブスクリプション流用や認証仲介は行わない。MCPは初期版の必須要件にしない。

### 24.4 Hooksと検証ループ

Claude Codeの公式Hooksを固定版の公式仕様に照らして採用する。編集前後・タスク終了時の候補イベント、入力形式、診断の返却方法、終了コード、非対話時の挙動はE37-01で実証してADR化する。未確認のイベント名や自動再開能力を実装前提にしない。軽量な編集後検査はdebounceとrevision照合を用い、完全検査は明示的なcheckおよび対応する終了時Hookで実施。再帰的なHook起動を防止し、タイムアウトと再試行回数の上限（初期提案3回、実測調整）を設ける。失敗が続く場合は変更を保持し、診断・次の操作を表示する。ユーザーが停止できること。Hookが未対応・停止・改変された場合も検証済みと表示しない。Hookの存在はセキュリティ隔離の代替ではない。

### 24.5 依存規則・独立ゲート

第6節の許可表を正本とし、composition root以外の具象結合を制限する。DomainからReact/Hono/Drizzle/Cloudflare SDK/外部I/Oへの依存、Applicationから具象AdapterやORMへの依存、Webからサーバ実装への依存、循環依存、禁止されたコンテキスト間参照を検査する。TS compiler API等でalias、barrel/re-export、型専用importを解決し、解決不能な動的importはunknownとして報告する。Python計算専用・DB非依存規約とDrizzle必須規約を維持する。例外は既存の承認・期限・用途・テスト規則に従う。

診断はruleId、severity、sourcePath、sourceRange、targetPath、edgeKind、revision、message、statusを持つ。ソースから観測できる違反と設計上の推奨を区別し、可視化で架空の依存辺を追加しない。設計タブに同心円と実モジュールグラフを表示し、ノードからコードへ移動できる。初心者向けには平易な説明を表示し、詳細を開けば規約・根拠が見える。メイン5タブは維持する。

管理された品質確認は利用者が編集できるCLAUDE.md、Hooks、package scripts、rules.json、自己申告JSONだけを信頼しない。固定版の検査ルールと検証器を信頼された別の実行経路で対象revisionに適用し、結果のprovenanceと対象hashを管理プレーンで検証する。任意コードのテストは隔離環境で実行し管理資格情報を与えない。利用者のローカル検査結果と管理された検証結果を区別する。プロジェクト内の検査設定を無断変更しても検証済み表示や公開ゲートを通過しない負例を設ける。ローカル環境の任意コードを完全に拘束できるとは主張しない。

### 24.6 受入試験

- deterministic fixture：空coreからdomain/use-case/repository/routerを生成、dry-run無変更、再実行no-op、dirty編集保持、失敗・競合復元。生成と手編集の両方で同じAnalyzerが更新される。
- 業務fixture：予約の作成・取消、禁止状態のResult型、インメモリPortとDrizzle Adapter差替え、DBなしでDomainテスト、HTTP/ORM型の内側への漏れを拒否。
- 負例：alias/barrel/type-only経由の禁止依存、循環、ORM直接利用、Python DB接続、未分類・未解決import、規約ファイル改変、検証結果偽装、Hook停止・timeout・再帰、古いrevision結果の再利用。
- 実Claude Code：本人認証・固定版・隔離Sandboxで自然言語の予約アプリ、画像投稿SNS、Python画像分析を各複数回試す（初期案3回ずつ）。ユーザーがCLIコマンドを入力せず、適切なモジュール選択、生成CLI、check、違反修正が行われたか、実行証跡と最終コードを評価する。全件成功を初期リリース目標とするが試行数は統計的保証ではない。失敗時は分類・修正・再試験。認証・課金・本番公開は別承認のまま。固定fixture試験と実モデル試験を区別し、ログは同意と秘密除去を前提に保存する。

### 24.7 Issue / Sub-issue追加計画

| key | 優先 | 成果物 | 依存 | 受入条件 |
|---|---|---|---|---|
| E35-01 | P0 | 生成規約・テンプレート契約・ADR-027 | E10,E32 | kind別の責務、命名、前提、JSON契約を確定 |
| E35-02 | P0 | domain/use-case generator | E35-01 | 純粋型・Port・テスト骨格、再実行no-op |
| E35-03 | P0 | repository/router generator | E35-02,E29 | Drizzle境界とtRPC composition、schema不足診断 |
| E35-04 | P0 | 共通plan/apply/recovery・standalone試験 | E35-03,E32 | dirty保護、競合、kill、dry-run、export検証 |
| E36-01 | P0 | 依存規則解析・golden/negative fixture | E10,E16,E29 | alias/re-export/type-only/cycle/unknown検証 |
| E36-02 | P0 | 診断契約・kata check/graph統合 | E36-01,E35-04 | 同じrevisionでCLI・CI・グラフの診断一致 |
| E36-03 | P0 | 独立検証ゲート・ADR-029 | E36-02,E07 | 利用者設定改変・古い結果・自己申告偽装を拒否 |
| E36-04 | P0 | 設計タブ・品質表示接続 | E36-02,E20,E21 | 根拠コード、違反、未解析、未検証を区別 |
| E37-01 | P0 | 公式Hook仕様・固定版Spike・ADR-028 | E02,E19 | イベント/診断/停止/timeout実証、未対応を明示 |
| E37-02 | P0 | CLAUDE.md・自律CLI Skills・初期配置 | E34-03,E35-04 | 全上流Skill保持、公式優先ルールとCLI検査 |
| E37-03 | P0 | Hook検査・修正フィードバック | E37-01,E37-02,E36-03 | 再帰防止、上限、失敗時未検証、再検査成功 |
| E37-04 | P0 | 実Claude Code自律受入・ADR-030 | E37-03,E36-04 | 自然言語タスクの実行・診断修正・承認境界の証跡 |
| E37-05 | P0 | 独立レビュー・修正・再検証 | E37-04 | ARC-01〜04/AG-05〜08の網羅性、回帰、限界を記録 |

E35とE36-01は並列可能。E37-01も既存Spike後に並列可能。E23はE37-05を待つ。既存Epicの完了を後続Epicに依存させない。最終リリースでは初期化、export先、ローカルCLIで新規生成コマンドと規約が利用可能であることを統合検証する。

## 25. v0.6変更履歴

- ARC-01〜04、AG-05〜08、E35〜E37（13 Sub-issue候補）、ADR-027〜030を追加。
- Claude Codeによる公式CLI優先、kata generate、Hooks検査・修正ループ、独立した検証ゲートをP0化。
- v0.5以前の要件を維持。実装、Hook現行仕様の確認、実CLI試験、Issue登録は未実施。外部仕様はSpikeで確定する。


## 26. VideoQ由来の標準ライブラリ・フロントエンド設計（v0.7）

### 26.1. 決定事項と調査証跡

生成アプリケーションの標準ライブラリはVideoQで実際に利用されている汎用依存を継承する。ただしデザインシステムはAstryxへ置換し、デジタル庁デザインシステムの実装・トークン・CSS・コンポーネントは継承しない。StudioのUIもAstryxを採用するが、xterm.js、code-server、React Flow等のStudio固有機能は既存設計の例外として維持する。VideoQ全依存の無条件コピーではない。動画・RAG固有依存は除外し、汎用依存をcore/optional/excludedに分類する。新規ライブラリの恣意的な採用、既存ルーターの置換を禁止する。必要な追加は根拠・互換性・ライセンス・テストをADRで記録する。

2026-12-09にGitHubのデフォルトブランチから以下のmanifestを取得した。以下のSHAはファイルblob SHAであり、リポジトリcommit SHAではない。実装前に単一commitで全manifestとpackage-lock.jsonを再取得し、実際の利用箇所・設定・解決版を照合する。

| ファイル | blob SHA |
|---|---|
| [apps/web/package.json](https://github.com/videoq-jp/videoq/blob/main/apps/web/package.json) | 8cf1a7a2525c4b30efc0eddaa5255bb3be1597c0 |
| [apps/api/package.json](https://github.com/videoq-jp/videoq/blob/main/apps/api/package.json) | 16ced6285773402cde48f4e6b45f9a8e12354f6a |
| [packages/trpc/package.json](https://github.com/videoq-jp/videoq/blob/main/packages/trpc/package.json) | b1cbf8612a2bd827eb030bf91294c855cabd4e75 |
| [package.json](https://github.com/videoq-jp/videoq/blob/main/package.json) | 6a340c15d8e036067e7701ddc950c6259ea4af3a |

### 26.2. 標準フロントエンド依存

版は取得manifestの宣言値でありlockfile解決版ではない。coreは初期スターター、optionalは必要時に既存の標準ライブラリを使う。既存UIのうち業務非依存の挙動・ロジックのみ再利用し、視覚表現と汎用UI部品はAstryxで再構築する。shadcn/uiやデジタル庁デザインシステムは採用しない。

| 領域 | パッケージ | 宣言版 | 分類 |
|---|---|---|---|
| UI | react / react-dom | 19.3.1 | core |
| Router | react-router | 8.5.3 | core |
| Server state | @tanstack/react-query | ^5.108.3 | core |
| RPC | @trpc/client / @trpc/server | ^11.32.2 | core（ブラウザへサーバ実装をbundleしない） |
| RPC integration | @trpc/tanstack-react-query | 11.32.2 | core |
| Build | vite / @vitejs/plugin-react-swc | ^8.3.8 / ^4.3.3 | core |
| Styling | tailwindcss / @tailwindcss/postcss | ^4.1.18 / ^4.3.5 | core |
| 旧UI primitives | @radix-ui/react-checkbox / react-select / react-slot | ^1.4.1 / ^2.4.1 / ^1.2.3 | excluded（旧UI由来の直接依存。Astryx等の間接依存は禁止しない） |
| Design system | @astryxdesign/core / @astryxdesign/theme-neutral / @stylexjs/stylex | ADR-032で固定 | core |
| Design tooling | @astryxdesign/cli | ADR-032で固定 | dev |
| Class utilities | class-variance-authority / clsx / tailwind-merge | ^0.7.1 / ^2.1.1 / ^3.7.1 | optional（旧UIのためだけには継承しない） |
| Icons / CSS animation | lucide-react / tw-animate-css | ^1.77.0 / ^1.4.0 | core |
| i18n | i18next / react-i18next | ^27.2.4 / ^18.0.3 | core（既存設定を抽出） |
| Charts | recharts | ^3.11.0 | optional |
| Drag and drop | @dnd-kit/core / sortable / utilities | ^6.3.1 / ^10.0.0 / ^3.2.2 | optional |
| Markdown | react-markdown / remark-gfm / remark-cjk-friendly | ^10.1.0 / ^4.0.1 / ^2.3.4 | optional |
| Math | katex | ^0.19.1 | optional |
| SSE | eventsource-parser | 4.1.3 | optional |
| Auth | better-auth / @better-auth/api-key / @better-auth/oauth-provider | ^1.7.7 / ^1.7.29 / ^1.7.29 | auth moduleの必要範囲のみ |
| Video | mediabunny | ^1.66.2 | excluded（動画機能固有） |
| Internal | @videoq/domain / @videoq/trpc | 0.1.0 | 汎用契約のみ抽出しStudio生成物用の名前へ変更 |

TanStack Router、React Hook Form、Zustand、TanStack Table/Form/Virtual、Motionは取得したVideoQ web manifestに存在しないため標準採用しない。React Routerを置き換えない。フォームは既存VideoQの実装を調査し、ReactとZodを基本にする。初期はSPA、RSC/SSRは必須としない。

### 26.3. 状態管理と境界

サーバ状態はTanStack Queryに集約し、tRPCのqueryOptions/mutationOptionsと既存VideoQの統合方式を継承する。通常のRPCデータ取得をuseEffect/fetchで独自実装しない。認証、ファイル転送、SSE等の非RPC通信は既存の境界を調査し必要な例外を文書化する。Reactのローカル状態、Context、React RouterのURL状態を使い分け、サーバ状態を別のグローバルストアへ複製しない。mutation後のキャッシュ無効化・更新、エラー、ローディング、セッション切替時のキャッシュ破棄を試験する。生成アプリのユーザー認証とStudioの認証を分離する。

フロントエンドのディレクトリ構成はVideoQの実装調査を先行し、既存の汎用構成を優先する。画面・機能・共有UI・APIクライアントの境界を明示し、バックエンドのClean Architectureを機械的にフロントへ強制しない。ブラウザからDB・サーバ秘密・具象Repositoryへ依存しない。Analyzerは実際のimportと分類規則を表示する。未解析を合格扱いしない。

### 26.4. 品質基盤

VideoQのNative TypeScript（@typescript/native: npm:typescript@^7.0.2）とESLint互換用TypeScript（npm:@typescript/typescript6@^6.0.2）の併用を調査・継承する。ESLint ^10.15.0、typescript-eslint ^8.73.0、eslint-plugin-react-hooks ^7.1.1、eslint-plugin-react-refresh ^0.5.8、Vitest ^5.0.5、@vitest/browser / browser-playwright / coverage-v8、Playwright ^1.65.1、Testing Library（react ^16.3.3、jest-dom ^7.0.1、user-event ^14.6.12）、jsdom ^31.0.1、MSW ^3.0.6、Storybook ^10.6.1、@storybook/react-vite / addon-a11y / addon-docs / addon-vitest ^10.6.9、msw-storybook-addon ^3.0.3を基準とする。ルートoverridesも含め解決版を検証し、版の違いを勝手に解消しない。Storybookはコンポーネント開発・品質保証に利用し、初期のStudioメインタブは増やさない。CIでclean install、typecheck、lint、test、build、Storybook build、ブラウザE2Eを再現する。既存ユーザーの生成物は勝手に依存を更新しない。

### 26.5. バックエンド継承範囲

Hono ^4.13.19、@hono/trpc-server ^0.4.2、tRPC ^11.32.2、Zod ^4.6.7（trpc package ^4.6.5）、Drizzle ORM ^0.45.4、Drizzle Kit ^0.31.11、Better Auth ^1.7.25 と @better-auth/drizzle-adapter ^1.7.18、Wrangler ^4.166.0（web 4.169.1）を基準にする。root overrides、peer dependencies、同一パッケージの版差はlockfileで検証する。Stripe ^23.2.0はbilling moduleで必要時追加。LangChain系、OpenAI、MCP、pg、動画固有実装等はcoreへ無条件導入しない。PostgreSQLからD1への移植は既存の決定を維持する。Python/FastAPI/uv、Cloudflare Sandbox、KataStudio CLI/Analyzer等の既存要求も維持する。Python DBアクセス禁止、Drizzle強制、全engineering-video-skills搭載を変更しない。

### 26.6. CLI・Agent Skills・依存統制

CLAUDE.mdとStudio固有Skillに固定スタック、Astryx UIと既存Router/Queryの利用手順を記載する。全engineering-video-skillsはそのまま搭載する。kata add/generateは既存スタックに沿ったUI・API・テストを生成し、任意のフロントライブラリを自動追加しない。optional依存は公式モジュールまたは既存スタックの手順で追加する。新規フロント生成コマンドやtable/chart等のモジュールは今回必須化しない。依存inventory、lockfile、許可リストと例外を管理し、CIで未承認依存の差分を検出する。これは任意コードを実行できるSandboxのセキュリティ境界ではなく品質規約である。

### 26.7. E38 Sub-issue候補

| ID | 優先 | 成果物 | 依存 | 受入条件 |
|---|---|---|---|---|
| E38-01 | P0 | 固定commit・依存inventory・ADR-031 | E09の調査、E03 | manifest/lock/importを照合しcore/optional/excludedと例外を確定、ライセンス確認 |
| E38-02 | P0 | React Router・Query・tRPC・UI非依存ロジック抽出 | E38-01,E09 | clean install、型付きCRUD、route遷移、cache更新、セッション分離、HMR |
| E38-03 | P0 | VideoQ品質基盤の移植 | E38-01,E09 | native TS/ESLint/Vitest/MSW/Testing Library/Storybook/Playwrightの実行証跡 |
| E38-04 | P0 | CLI/Skills規約・依存検査 | E38-01,E38-02 | 既存stackに沿うfixture、未承認依存の負例、例外の検証、全Skills保持 |
| E38-05 | P0 | 独立レビュー・再現試験 | E38-02,E38-03,E38-04 | 新規プロジェクトとexport先で再現、FE-01〜04の証跡をE23へ渡す |

E33/E34/E37との実操作統合は各既存Epicの受入試験で行う。E38自体はそれらの完了を待たずfixtureで検証可能とし、循環依存を避ける。

## 27. v0.7変更履歴

- VideoQの実manifestに基づく標準ライブラリ採用を明文化。React Routerを維持し、TanStack QueryとtRPC統合を必須化。
- FE-01〜04、E38（5 Sub-issue候補）、ADR-031を追加。既存v0.6以前の要求を維持。
- 依存宣言は確認済み。固定commitのlockfile、実際のimport、抽出・ビルド、互換性、ライセンス、実機試験、Issue登録は未実施。


## 28. Astryx標準デザインシステム（v0.8）

### 28.1 決定・根拠

ユーザー決定：VideoQの汎用技術基盤は維持するが、デジタル庁デザインシステムは採用せずMeta Astryxへ置換する。対象はStudio自身および生成するWebアプリの両方。VideoQ本体の改修は対象外。旧デザインシステムのトークン、テーマ、CSS、UI部品をコピーしない。非UIの機能ロジック、API契約、Router、Query、テスト基盤は再利用する。既存のshadcn/uiに近いソース配置方式という記載はStudio CLIの配布方式の比喩であり、shadcn/uiの依存導入を意味しない。

2026-12-09確認の公式資料： https://astryx.atmeta.com/ および https://github.com/meta/astryx 。React 19+、StyleXで構築、MITライセンス、Beta。公式READMEはコンパイル済みCSSとReactコンポーネントを利用する方式、テーマパッケージ、CLI、テンプレートを案内している。実際のnpm公開版、peer dependency、CSS import path、CLIサブコマンド、ライセンス同梱物は実装前に固定版で確認する。

### 28.2 技術契約

- @astryxdesign/core、@astryxdesign/theme-neutral、@stylexjs/stylex を標準候補として固定版で検証する。@astryxdesign/cli は開発依存とする。Neutralを初期テーマとするのは本設計の提案値であり、ブランドの最終決定ではない。
- React/Vite/SWC、React Router、TanStack Query、tRPC、Tailwind CSS、i18next、Lucide、Recharts、Storybook等の既存採用方針は維持する。Tailwindはレイアウトや補助スタイル用とし、Astryxのトークンを上書きする独自の並行デザインシステムを作らない。StyleXのアプリ側ビルドプラグインは公式のコンパイル済みCSS利用で不要なら追加しない。
- 旧UI専用のRadix等の直接依存・クラスユーティリティはimport inventoryで判定して除去する。Astryxや独立した汎用機能の正当な依存まで禁止しない。Rechartsは維持し、Astryxのcanary chartsを初期必須にしない。
- CSS import順、Tailwind preflight、テーマのスコープ、portal、z-index、埋め込みiframe、ダークモード、日英フォントの競合を試験する。ユーザー生成アプリとStudioのテーマ・CSSを分離する。
- テーマはプロジェクト固有のトークン設定で変更可能にし、業務ロジックに依存させない。日本語表示・レスポンシブ・キーボード操作・フォーカス・コントラストを検証する。コンポーネントの内部を無用にラップしない。

### 28.3 Claude Code・CLI・Skills

初期テンプレート、CLAUDE.md、Studio固有の `astryx-ui` Skill、kata add/generate のUI生成物をAstryxに統一する。全engineering-video-skillsの搭載は維持する。Claude CodeはUI実装前に既存部品と公式Astryx CLIのドキュメントを調査し、適切な公式コンポーネントを優先する。利用コマンドの候補は公式READMEの `npm run astryx -- component --list`。CLIは固定版で動作確認し、package.jsonのscriptで呼び出せるようにする。公式CLIのテンプレート生成は、Studioの依存規約・既存コード保護・外部権限制約を通す場合のみ許可する。AIが独自UIを生成することを完全に検出できるとは主張せず、旧UI import、CSS、依存追加を機械的に検査する。独立検証ゲートを維持する。

### 28.4 E39 Sub-issue候補

| ID | 優先 | 成果物 | 依存 | 受入条件 |
|---|---|---|---|---|
| E39-01 | P0 | ADR-032、版固定、UI inventory、テーマ契約 | E03,E38-01 | npm/peer/license/CLI/CSSの実仕様、旧UI除外一覧、Vite/Tailwind試作を記録 |
| E39-02 | P0 | Astryx共通UI・テーマ・初期テンプレートfixture | E39-01 | clean install/build/HMR、light/dark、日本語、旧UI依存なし、Studio外起動 |
| E39-03 | P0 | Studio画面・公式モジュール用UI統合契約 | E39-02 | home/login/tabs/dialog/formのfixture、auth/storage等のUIテンプレート、埋め込み非改変 |
| E39-04 | P0 | CLI・Skill・依存検査 | E39-02 | 自然言語から公式CLI利用の証跡、禁止importの負例、全Skills保持、生成操作の回帰 |
| E39-05 | P0 | Storybook・a11y・独立レビュー | E39-02,E39-03,E39-04,E38-03 | theme/CSS/portal/keyboard/visual regression、export fixture、未解決の重大欠陥なし |

E39-02/03は統合契約とfixtureで検証し、E18/E30/E33の全実装完了を前提にしない。E18/E30/E33/E34/E37は該当契約を利用し、最終E23で実アプリへの統合を検証する。E38-02は旧UIの抽出を行わず、非UIロジックとRouter/Queryのfixtureに限定する。E38-05はAstryx実統合の完了を前提にせず契約レベルで検証する。

### 28.5 リスク・変更履歴

Betaによる破壊的変更を考慮し、lockfileで版固定、更新PR・回帰試験・変更履歴を要求する。固定版の互換性に問題があればADRで報告し、ユーザー承認なしにデジタル庁や別デザインシステムへ戻さない。公式資料の確認と設計更新のみ完了。インストール、Vite/Storybookビルド、実機試験、Issue登録は未実施。v0.8でDS-01〜04、E39（5 Sub-issue候補）、ADR-032を追加した。


## 29. v0.9 レビュー反映・実装ゲート（規範）

2026-12-09。CR-01〜05、H-01〜12を受け、14項目を反映する。本節は既存要件を削除せず具体化し、衝突時に優先する。外部仕様の新たな実測や承認を意味しない。実装は未着手。外部条件の成立しない場合はADRを作成し、提供を止める。

### 29.1 資格情報と実行の信頼境界（01、SEC-01）

- 管理プレーン（Workers/D1/DO/R2）、Agent環境、未信頼Execution環境、独立Verification環境を別の信頼領域とする。非root、Linux UID、作業ディレクトリ、同じSandboxの別プロセスだけを隔離境界とみなさない。Agent側も未信頼であり管理資格情報を渡さない。
- 候補構成は公式Claude CodeのPTYをAgent環境に配置し、未信頼のアプリ・IDE編集・依存install・テスト・PythonをExecution環境に配置する。workspaceはrevision付きの限定ファイル同期、コマンド実行は対象・引数・期限・実行IDを検証した契約を候補とする。共有FSの直接mountを当然視しない。AgentからBashで任意コードを動かせる場合、別環境だけではClaude資格情報を保護できない。公式の権限・sandbox・hook機構で実行境界を強制可能かを先に検証する。Hooksは補助であり単独のセキュリティ境界ではない。
- 権限スキップはOFF。本人認証情報をStudioが取得・中継・バックアップしない。秘密の保護を証明できない場合は第三者のClaude契約を扱わない。認証情報のない運営者専用fixtureでR0/R1を検証することは可。公式認証方式を壊す回避策や独自OAuthは不可。
- 負例：模擬credentialのread/proc/env、依存install script、任意子プロセス、symlink、localhost横取り、Agent実行の逃避、別project、管理API、ログとsnapshotへの混入。実秘密を試験に使わない。外部レビューで残余リスクと公式条件への整合を確認。成立しない場合は外部提供No-Go。

```mermaid
flowchart LR
  UI[KataStudio Browser] --> CP[Trusted Control Plane]
  CP --> A[Agent environment / official CLI]
  CP --> X[Untrusted Execution / IDE / App]
  A <-->|Versioned workspace / bounded execution candidate| X
  X --> S[Immutable source and asset snapshot]
  S --> V[Isolated Verification Sandbox]
  CP --> V
  V --> CP
  CP --> R[(Private persistence)]
```

図のAgent/Execution分離と実行契約はSpikeで可否を決定する候補であり、SDK機能の存在や安全性を保証しない。

### 29.2 正規認証とegress（02、SEC-02）

公式CLIの固定版・配布元・Commercial Terms等の現行条件を一次資料で再確認し、提供形態、認証方法ごとの必要通信、パッケージ取得、Git、DNS、リダイレクト、WebSocketを実験台帳へ記録する。StudioはClaudeトークンの代理発行・取得・解析・保存・転送をしない。通信仲介が規約上の資格情報仲介に該当しないか確認し、TLSの復号や認証ヘッダ記録を行わない。公式方式を制限する構成を採用しない。認証方式とegress制御の両立不能時は提供停止。

実行環境のegressは原則deny、許可先と用途を版管理。プライベートIP、リンクローカル、metadata、管理ドメイン、他workspace、DNS rebinding、redirect、IPv6、トンネルを負例にする。依存取得は固定registry・lockfile・サイズ/時間制限。利用者が任意の外部APIを接続する場合は個別に明示承認・用途限定し、プラットフォーム秘密を渡さない。許可通信による持出し可能性も残余リスクとして記録し、単なるドメインallowlistで秘密保護を保証しない。

### 29.3 独立Verification Sandbox（03、SEC-03）

管理プレーンが検証jobを発行し、不変のソースsnapshot（対象ファイル、lockfile、migration、設定のcanonical manifestとSHA-256）を固定する。検査器・policy・イメージは管理側固定digest。検証環境にはClaude・本番・管理の秘密を持たせず、別ユーザー環境や公開経路にアクセスさせない。静的検査器は対象コードをimport/実行せず解析する。build/test等の任意コード実行は別の未信頼runnerで行い、管理側が実行終了・timeoutを観測する。runner内のJSON、stdout、利用者のtest自体を信頼の根にしない。検査器と証跡確定経路は任意コードから書き換えできない構成をSpikeで確認する。

証跡契約：verificationId, projectId, generation, sourceDigest, policyDigest, verifierImageDigest, dependencyLockDigest, startedAt, completedAt, checkId, exitStatus, coverage, evidenceDigest, verdict(pass/fail/unknown/cancelled), provenance。管理側のみ書込可、idempotency/replay検査、期限と現revision照合。ユーザーtest成功と管理policy合格は別表示。partial/unknown/staleは公開承認不可。開発者が直接検査設定を編集しても独立結果には影響しない。公開は検証対象digestと配布物digestの対応を照合。失敗・改変・古い結果・偽job ID・タイムアウトを負例にする。

### 29.4 ブラウザ境界（04、SEC-04）

例示ドメイン（実ドメイン未決定）：studio.example.com（管理API含む）、<project>.preview.example.net、<project>.ide.example.org。Preview/IDE/Studioは別originかつ可能な限り別site。Cookieはhost-only、Secure/HttpOnly、適切なSameSite。管理Cookieは別siteに送信しない。管理APIはsession/CSRF/origin/owner/generationを毎回確認。PTYは管理側の認可付きWS、Origin確認、失効時切断。接続チケットは短命・一回使用・kind/host/project/generation/sessionに束縛しURL/Referer/ログへ漏らさない。iframeのsandbox/CSP/frame-ancestors/Permissions-Policyは必要最小限、Previewからtop navigationや管理APIへの操作を禁止。IDEの高い権限はPreviewに渡さない。postMessageはorigin・source・schemaを検証。外部共有は別の公開面。

プロキシは固定されたサービス種別のみ、ポート横取りを考慮し起動時・接続時の対象プロセス/世代の照合方法を実証する。HMR/WS/リダイレクト/認証失効/別project/任意ポート/CSRF/XSSの負例を実ブラウザで検証。成立しない埋め込みは無効化し、安全な同等手段をADRで決める。

### 29.5 永続化と整合復元（05、PER-01）

各公式モジュールは保存対象をmanifestで宣言する。core=source/Git/lock/migration/Local D1、storage=ローカルR2オブジェクトとメタデータ、python=明示された成果物/小型モデルのみ（cache/venv除外）、auth=開発DBのテストデータのみ（資格情報除外）、queue=開発jobの扱いを宣言。IDE設定とClaude会話履歴は既定で保存しない。会話と認証の保存可否は規約/プライバシーのADRを別途必要とする。ディスク全体snapshotは禁止を既定とする。任意コードが秘密を通常ファイルへコピーできる点を考慮し、allowlist＋内容検査＋秘密をそもそも渡さない設計を組み合わせる。完全検出は保証しない。

保存手順：書込を停止または整合snapshot用の排他を取得→世代・ソースrevisionを固定→DBの整合backupとmigration履歴→ストレージinventory/hash→一時オブジェクト→検証→manifestを原子的に公開→旧世代の後処理。manifestにはowner/project/generation/sourceDigest/dbDigest/migrationHead/moduleVersions/assetsDigest/createdAt/sizeを記録。部分失敗時は旧復元点を保持。アプリを止められない場合は整合保存を失敗扱いとする。任意IDE編集との競合を検知し再試行。定期保存のRPOは初期案5分、整合snapshotの実測で調整。復元は別領域へ展開し、hash・DB integrity・参照ファイル・migrationを確認後に世代を切替。source-onlyとfull restoreは別操作。DB変更後に画像が消える、kill中の保存、破損、容量超過、別端末・別ユーザーの負例を試験する。

### 29.6 優先度と段階（06、REL-01）

P0は外部提供前に必須、P1/P2は外部提供の必須機能としない。ST-05はauth/storage/pythonが導入可能であることをP0とするが初期導入は不要。MOD-07はP1。UX-04の段階的開示とAN-08の根拠付き関連探索はP0。R0/R1/R2は運営者の非公開検証であり、第三者に提供しない。R3はマルチテナントの内部検証、R4は全P0・独立レビュー・規約・運営承認後に限り外部提供。R5はP1以降。MVP共有はP1の独立した追加ゲート（SHARE-01）であり、未達なら本人PC上で体験する。商用公開DP-01とは分離する。イベント日程を理由に安全要件を免除しない。

| 段階 | 到達目標 | 提供範囲 |
|---|---|---|
| R0 | 規約・認証・隔離・PTY・origin・Astryx・依存のSpike | 運営者fixtureのみ |
| R1 | 独立Framework、CLI、Drizzle、Python、全Skills、Preview | 運営者のみ |
| R2 | Analyzer、IDE、UI、保存、独立検証、自律CLI | 内部検証のみ |
| R3 | Google認証、全経路認可、quota、30人負荷、復元 | テストアカウントのみ |
| R4 | 全P0、独立レビュー、重大指摘解消、事務局等の承認 | 承認した人数に限定 |
| R5 | 期限付き共有、本番デプロイ、追加モジュール | 機能別ゲート |

### 29.7 計画の正本（07、PLAN-01）

同梱 planning/requirements.json, epics.json, issues.json, dependencies.json, milestones.json, acceptance-tests.json, validate-plan.py を登録前ベースラインとする。旧表の範囲・親ID依存は参照用であり登録しない。edgeはblocking sub-issue IDからblocked sub-issue ID。全要求に実装/試験担当を割当し、各issueの受入条件を保持。全P0の担当issueがR4ゲートまでに完了すること（イベント固有のE24-01はR4後かつイベント提供前に別途完了）、P0がP1/P2に依存しないこと、循環・未知ID・段階逆転・重複・要求漏れを検査する。これは構造検査であり意味上の完全性や実装成功を保証しない。エージェントは実装前に調査結果を反映し、個別issueのGiven/When/Then、担当、証跡、rollbackを精緻化して再検証し、人間の承認後に登録する。

### 29.8 inspect・並行編集・復旧（08、CLI-01）

`kata inspect --json` はread-onlyでframework/template/registry version、source revision、module drift、domains、migration head/pending/drift、解析status/coverage、policy診断を返す。未実行はunknown、DBに接続不能ならunknown。秘密・レコード値を出力しない。終了コードは既存CLI契約に従う。`add/generate` は planDigest と baseRevision/target preimage hash を照合、stagingで検証後に短時間の協調排他を取得し、再照合して適用。IDE保存は完全にロックできると仮定しない。競合時は停止し利用者の変更を保護、強制上書き禁止。journal状態 planned/prepared/applying/verifying/committed/recovery-required。各段階を永続化し、クラッシュ時は対象hash・DB履歴・module lockを照合。自己変更と他者変更を区別し、他者の編集をrollbackで消さない。復旧不能ならread-onlyで診断とexportを提示。DB適用時はdev process停止/排他、承認対象planDigestと復元点を確認。障害注入を各境界で実行する。

### 29.9 ドメイン単位構成の比較ADR（09、ARC-05）

現行のレイヤー単位構造を変更確定しない。固定VideoQ commitから実際のmodule境界を調査し、レイヤー単位と packages/modules/<domain>/{domain,application,adapters} の2案を予約＋決済fixtureで比較する。変更局所性、public API、循環、依存性逆転、可視化の根拠、生成CLI、既存抽出コストを評価。モジュール単位のClean Architectureを有力候補とするがADR承認後に確定。Domainは外部SDK非依存、ApplicationはPort依存、Adapterは内側契約依存、composition rootのみ具象を組立。境界間は公開契約を利用しprivate importを禁止。モジュラーモノリスを維持。小規模では不要な抽象化を強制しない。採択した規則はtemplate/CLI/Analyzer/CI/Skillsに同じ版で適用する。

### 29.10 根拠付き関連探索と解析状態（10、AN-08/09）

グラフは nodeId/edgeId/sourceRevision/evidence(path,range,symbol,kind)/resolutionStatus を持つ。アプリのroute/componentとtRPC呼出、procedureとuse-case、PortとAdapter、Drizzle参照とschemaを型・AST・明示的登録から抽出する。DOMボタンから処理を推測しない。対応可能な場合のみsource mappingで関連ノードへ遷移。dynamic dispatch、reflection、動的SQL、未解決alias等はunknownを表示し、矢印を捏造しない。編集中のpartial結果は最新の独立検証済みrevisionと別表示。古い結果にstale表示、解析世代照合、差分更新、上限、停止、診断を実装。fixtureで未解決・循環・型エラー・削除・同時更新を試験し、ノードからVS Codeの根拠行へ移動可能にする。独立した「仕組み」タブは作らない。

### 29.11 AstryxのUI責務分離（11、DS-05）

packages/studio-ui は管理画面、packages/starter-ui は生成物用のソース配布、design-tokens は非機密のテーマ初期値のみ。生成アプリはStudio管理API、studio-ui、認証sessionに依存しない。双方Astryxを標準、VideoQの旧デジタル庁UIは除外。公式CLIと固定版を用い、StyleX/Tailwind/CSS/portal/テーマの分離をStorybookと実ブラウザで検証。Betaリスクは版固定、視覚回帰、upgrade ADRで管理。生成物を別cloneでbuildし、旧UIの再導入・管理依存をCIの負例とする。既存のVideoQ由来React Router/TanStack Query/tRPC等を維持。

### 29.12 初心者のオンボーディング・承認UX（12、UX-06、DB-14）

初回はGoogleでログイン→空の本人一覧→アイデア→初期化進捗→正常な最小アプリ→公式Claude本人認証→最初の自然言語指示。Claude利用契約の必要性、年齢条件、Studio料金との違いを平易に案内。TUIは未改変、周囲の補助UIに認証・再接続・停止・コピーできる例文を置く。代理ログインや自動承認は禁止。権限要求では操作内容・対象・影響・費用・取消可否を示し、拒否や再試行が可能。DB破壊操作は対象DB、差分、失われる情報、復元点、planDigestを提示し、管理経路では承認がなければ停止。任意コードによるローカルDB直接操作までは完全強制できないため隔離/backupで補う。外部リソース作成・課金・本番migrationは別承認。初見利用者のタスク成功、迷った箇所、アクセシビリティ、回復を観察し、本人同意のもと評価する。

### 29.13 期限付きMVP共有（13、SHARE-01）

開発Sandboxを直接公開しない。固定revisionから独立した共有用実行環境を用意し、公開面はアプリのみ、管理・PTY・IDE・DB explorer・source・開発server・HMRに到達不可。期限初期案2時間、最大24時間、失効/再発行、アクセス上限、同時利用、閲覧/操作権限、デモデータのみ、削除をサーバ強制。URLは十分なentropyと期限を持ち、URL転送のリスクを明示。必要時PIN等の方式をADRで決定。共有用データは開発DBの秘密を含まないfixtureまたは承認した最小限のコピー。外部AIや課金は既定OFF。QRは共有URLのみ。共有先が任意コードを実行した場合も管理プレーンと隔離。期限切れ、失効、他project、未承認、quota、秘密混入、共有アプリからの管理経路アクセスを試験。本人PCでのデモは代替手段。商用デプロイの権限・運用・migrationとは別。

### 29.14 資源・費用・保持期間・運用（14、OPS-03/04、PY-01、FE-05）

管理側でuser/project/globalのquotaを原子的に予約し、generation/lease/fencingで重複起動を防止。開発・Agent・Verification・共有の全稼働を計上する。初期候補：1人1開発workspace、idle10分、連続4時間、保存500MiB、イベント試用7日、監査30日。Agent分離後の必要リソースと上限は実測で再決定。CPU/RAM/disk/process/output/egress/dependency size/DB・R2・Python成果物/解析・検証回数を制御。GPUは初期対象外。費用見積は固定料金表の取得日・通貨・計算根拠を表示し、実請求との誤差を監視。予算予約、soft warning、hard stop、新規起動拒否、緊急停止を実装。利用者に費用を請求することは別の承認・契約。30人試験は段階的に行い、未達段階以上を提供しない。認証情報やソースを運用ログに含めない。

Python同期処理はタイムアウト（初期候補30秒）と入出力サイズ上限。長時間処理はTSがjob状態と結果をDrizzleで管理し、jobId/idempotency/取消/期限/retryを契約にする。QueueモジュールはP1のまま、P0のPythonは同期範囲を超える要求を明示拒否し、非同期契約はfixtureで確認する。Pythonは業務DBに接続しない。アカウント停止でsession/ticket/WSを失効、実行停止、削除job、R2/DB/共有物/孤児清掃を調停。保持例外は理由と期限を記録し本人に告知。再ログインで旧削除データを再露出しない。依存版はtemplate/registry/lockfileに固定し、脆弱性対応と互換試験を行った版のみ新規配布。既存projectの更新は明示承認、検証、rollback。緊急時は危険版の新規起動を停止し、export経路は安全な範囲で提供する。

### 29.15 ADRとレビュー追跡

ADR-033 Agent/Execution資格情報境界、034 正規認証とegress、035 独立検証証跡、036 originと接続権限、037 module保存manifest、038 リリース段階、039 計画schema、040 inspectと競合復旧、041 ドメイン単位構成、042 evidence graph、043 UI責務分離、044 onboarding/承認、045 期限付き共有、046 quota/retention、047 Python時間境界、048 依存更新。既存ADR-001〜032は維持し関連ADRと相互参照する。追加ADRは候補であり承認済みではない。

レビュー対応表：01→SEC-01、02→SEC-02、03→SEC-03、04→SEC-04、05→PER-01、06→REL-01/ST-05/UX-04、07→PLAN-01、08→CLI-01、09→ARC-05、10→AN-08/09、11→DS-05、12→UX-06/DB-14、13→SHARE-01、14→OPS-03/04/PY-01/FE-05。全旧要求IDを維持。実機・独立レビュー未実施。計画構造の検証結果は同梱reportを参照する。

### 29.16 v0.9計画の構造検査結果

要求102件（旧83件を保持、新規19件）、Epic 44件（旧39件を保持、新規E40〜E44）、Sub-issue 108件（旧表に明示された59 IDを全保持）、依存辺313件、受入試験定義210件。R0/R1/R2/R3/R4/R5のIssue数は12/31/34/18/3/10。Python標準ライブラリのみのvalidate-plan.pyで構造検査PASS。全試験はnot_run。R4までの最長依存鎖は24ノード（工数を加味したクリティカルパスではない）。意味上の網羅性・外部仕様・実機・独立レビューは未検証。

配布：katastudio-design-v0.10.md単体、および同文書とplanning/一式を含むkatastudio-v0.10-agent-package.zip。


## 30. v0.10 正式名称・配布識別子（規範）

2026-12-09：ユーザー決定により正式名称を **KataStudio** とする。技術・安全性・既存要求ID・Epic/Sub-issue ID・依存DAG・リリース条件はv0.9から変更しない。

| 対象 | 名称 |
|---|---|
| プロダクト・画面表示 | KataStudio |
| GitHubリポジトリ名 | `katastudio`（owner未指定） |
| CLIの公開コマンド | `kata` |
| フレームワーク配布名候補 | `@katastudio/framework` |
| CLI配布名候補 | `@katastudio/cli` |
| 解析器配布名候補 | `@katastudio/analyzer` |
| レジストリ配布名候補 | `@katastudio/registry` |
| タグライン | Build. Understand. Evolve. |
| ビジョン | Software Engineering for Everyone. |

Kataは型安全性と、設計・実装・検証を支える再現可能な「型」の両方を表す。初心者に型の知識を要求せず、開発を通じて理解を深める。

CLIは `kata init`、`kata add auth`、`kata generate domain booking`、`kata inspect --json`、`kata check --json`、`kata graph --json` を正規の呼出名とする。従来の仮コマンド名 `studio` は新規生成物の公開コマンドとして使用しない。既存の内部パス（`apps/studio-web`、`packages/studio-ui`、`.studio/modules.lock.json`）、Skill ID、接続用途識別子は互換性と変更範囲の限定のため維持する。上流engineering-video-skillsは改変しない。例示ドメインは予約・取得済みを意味しない。

E03のリポジトリ初期化、E32のCLI実装、E34/E37のClaude Code連携、E38/E39のUI・テンプレート統合にこの命名規範を適用する。既存受入試験のCLI呼出名も `kata` に統一する。CLIのbin登録、CLAUDE.md、固有Skills、Hooks、README、CI、UIに旧仮称が利用者向けに残らないことを検証する。npm scope・CLI名・GitHub名・商標の利用可能性は未確認であり、配布・公開前に確認する。衝突時は無断で別名へ変更せずADRとユーザー承認を得る。今回リポジトリ作成・npm公開・商標調査は行わない。

GitHub description案: An open-source AI-native software engineering platform for building, understanding, and evolving production-ready applications. OSS公開とライセンス確定を前提とする紹介文であり、現時点の実装済み機能を表さない。

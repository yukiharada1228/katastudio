# 脅威モデル（ローカル実行版）

- 作成: E40-08（#52）、2026-12-09
- 対象: ローカル実行版のKataStudio（ADR-050）。利用者が自分のPCにKataStudioを導入し、自分で導入・ログインしたClaude Codeを使う形。
- 方法: 信頼境界ごとにSTRIDE（S=なりすまし、T=改竄、R=否認、I=情報漏えい、D=サービス妨害、E=権限昇格）で脅威を挙げ、対策Issue・検証Issueを対応付けた。対策Issueが無いものは「未対策」と明記した。
- 位置づけ: 設計時点の脅威モデル。実装はまだ無く、対策の有効性は各Issueの負例試験で確かめる。リスクIDは `planning/risks.json` と相互参照する。
- 表の内部IDは `tests/docs/threat-model.test.ts` が `planning/issues.json` と照合する（実在し、対象外〔deferred〕でないこと）。

## 1. 前提と出典

| ID | 事実 | 出典（2026-12-09取得） |
|---|---|---|
| F-1 | Cookieはポートで分離されない（同じホスト名の別ポートのサイトがCookieを読み書きできる）。RFCは、互いに信頼しないサービスを同じホストの別ポートで動かしてCookieを使うべきでないとしている | RFC 6265 §8.5 https://www.rfc-editor.org/rfc/rfc6265#section-8.5 |
| F-2 | Claude Codeのサンドボックスは既定で無効。有効にすると、書込みは作業フォルダ等に限られ、ネットワークは許可したドメインだけになる。読取りは「`~/.ssh` などの資格情報ファイルを含むマシンの大部分」が対象のまま | https://code.claude.com/docs/en/sandboxing |
| F-3 | サンドボックスの対象はシェルコマンド（Bash等）とその子プロセスだけ。組み込みのファイル・Webツール、command hooks、ローカルMCPサーバ等は利用者の全権限で動く。macOS・Linux・WSL2で動作し、ネイティブのWindowsやサンドボックスを起動できない場合は、`sandbox.failIfUnavailable` を設定しない限りサンドボックスなしでコマンドを実行する | https://code.claude.com/docs/en/sandboxing |
| F-4 | 信頼していないフォルダで起動するとworkspace trustの確認が出る（`-p` では出ない）。ただし親フォルダを信頼済みの場合、その下のリポジトリのhooks・`env`・`apiKeyHelper` 等は確認なしで使われる。プロジェクトの設定は利用者の設定より優先され得る | https://code.claude.com/docs/en/security 、https://code.claude.com/docs/en/permissions （"What runs before you trust a folder"） |
| F-5 | 「提案されたコードとコマンドの安全性を、承認前に確認する責任は利用者にある」。信頼できない内容の処理には仮想マシンの利用が推奨されている。対話セッションでは、利用者の代わりに分類器が操作を承認するAuto modeもある | https://code.claude.com/docs/en/security |
| F-6 | Claudeの資格情報は、macOSではKeychain（書込みに失敗した場合は `~/.claude/.credentials.json`、mode 0600）、Linuxでは `~/.claude/.credentials.json`（mode 0600）、Windowsでは `%USERPROFILE%\.claude\.credentials.json` に保存される（`CLAUDE_CONFIG_DIR` で変更可） | https://code.claude.com/docs/en/authentication |
| F-7 | WebSocketのハンドシェイクにはCORSが適用されない。特定のサイトからの接続だけを受けるサーバは、Originヘッダを検証すべきとされている | RFC 6455 §10.2 https://www.rfc-editor.org/rfc/rfc6455#section-10.2 |

設計上の前提（ADR-050、E19-01）:
- Studioのローカルサーバは127.0.0.1だけで待ち受け、Studioは常に `http://127.0.0.1:<port>` で開く。Previewは `localhost:<別port>` で開き、ホスト名を変えることで、ポート番号が同じでもStudioと別originになる。
- 起動URLのトークンは一度だけ使え、Studio origin内のセッションに交換した後は無効にする。Hostヘッダ検査とOrigin検査を全経路に適用する。StudioはiframeへのEmbeddingを拒否する。
- Studioは自分から外部へ送信しない（テレメトリ・クラッシュ報告・自動更新を持たない。更新は利用者がnpmで行う）。利用者の操作による依存のinstall（npm registryへの通信）は除く。
- Claude Codeを同梱・自動起動せず、資格情報を読まない。
- ブラウザのPrivate/Local Network Access（他サイトからlocalhostへの要求を制限する仕組み）には依拠しない（ブラウザや版により有無が異なるため）。

## 2. 信頼境界とデータフロー

```text
 [他のWebサイト（悪意あり得る）]        [npm registry・上流Skills]
          │ B1                                   │ B5
          ▼                                      ▼
 ┌─ 利用者のPC ─────────────────────────────────────────────┐
 │  ブラウザ                                                  │
 │   ├─ Studio画面（127.0.0.1:<port>） ──B2── Preview（localhost:<別port>、生成アプリ）
 │   │      │ トークン付きAPI・WebSocket                       │
 │   ▼      ▼                                                 │
 │  Studioのローカルサーバ ──B3── プロジェクトのファイル・devサーバ・kata・Analyzer
 │      │ 端末（PTY）                                          │
 │      ▼                                                     │
 │  利用者のシェル ── 利用者が起動したClaude Code ──B4── PCの全体（ファイル・ネットワーク）
 │                         └─ Anthropicへ直接通信（Studioは中継しない）
 │  保存データ（B6）: Git・ローカルbackup・ログ・Studio管理DB（SQLite）
 └────────────────────────────────────────────────────────────┘
```

| 境界 | 内容 |
|---|---|
| B1 | 他のWebサイト → Studioのローカルサーバ（ブラウザ経由。CSRF、DNS rebinding、WebSocket） |
| B2 | Studio画面 ↔ Preview（生成アプリ。Claude Codeが書いたコードがブラウザで動く） |
| B3 | Studioのローカルサーバ → プロジェクト（ファイル操作、子プロセスの起動、解析） |
| B4 | Claude Code → PC（利用者が起動。Studioの管理外） |
| B5 | 外部の配布物 → PC（KataStudio自身のパッケージ、公式モジュール、Skills、プロジェクトの依存） |
| B6 | 保存データ（Git、backup、ログ、管理DB）への秘密の混入・改竄 |

資産: (A1) Claudeの資格情報（Studioは読まない。F-6）、(A2) 利用者のソース・ローカルDB・backup、(A3) Studioの起動トークン、(A4) PC上のシェル権限、(A5) プロジェクト内の秘密（`.env` 等）、(A6) 検証結果の正しさ（「検証済み」表示）。

## 3. 境界ごとの脅威

| ID | 境界 | STRIDE | 脅威 | 対策Issue | 検証Issue | リスク | 状態 |
|---|---|---|---|---|---|---|---|
| T-01 | B1 | E | 悪意あるサイトが `fetch`・フォーム送信でStudioのAPIを呼び、ファイル操作や端末への入力を行う（CSRF） | E19-01 | E19-04, E40-03 | RISK-027 | 設計済み・未実装 |
| T-02 | B1 | S | DNS rebindingで他サイトのoriginから127.0.0.1のStudioへ到達する | E19-01 | E19-04, E40-03 | RISK-027 | 設計済み・未実装 |
| T-03 | B1 | E | 他サイトがStudioのPTY用WebSocketに接続し、シェルを操作する（Cross-Site WebSocket Hijacking。F-7） | E19-01 | E19-04 | RISK-027 | 設計済み・未実装 |
| T-04 | B1 | I | 起動トークンが、URL・ブラウザ履歴（同期を含む）・Referer・ログ・プロセス引数（ブラウザを開くコマンド）・Previewへ漏れる | E19-01 | E19-04, E23-02 | RISK-027 | 設計済み・未実装（一度だけ使えるトークン） |
| T-05 | B1 | S | 同じPCの別ユーザー・別プロセスが127.0.0.1のポートへ接続する。LAN側へbindしてしまう | E19-01 | E19-04 | RISK-027 | 設計済み・未実装 |
| T-06 | B2 | E | Previewの生成アプリが、Cookie・トークンを使ってStudioのAPIを呼ぶ（F-1） | E19-01, E19-02 | E40-03, E19-04 | RISK-027 | 設計済み・未実装（Studioは127.0.0.1、Previewはlocalhostで別origin。Cookieに依存しない） |
| T-07 | B2 | T | Studio画面が、プロジェクト由来の文字列（コード中の名前・コメント・エラー文）を表示する際のXSS | E20-07 | E20-07, E23-02 | RISK-028 | 設計済み・未実装 |
| T-08 | B2 | S | 他のプロセスが先にPreviewのポートを取り、Studioが偽のPreviewを表示する（ポートの横取り） | E19-02, E06-02 | E40-03 | RISK-027 | 設計済み・未実装 |
| T-09 | B3 | T | StudioのAPIのファイル操作で、`../` やsymlinkによりプロジェクト外のファイルを読み書きする（パストラバーサル） | E04-03 | E23-02 | RISK-028 | 設計済み・未実装（E04-03へ注記を追加した） |
| T-10 | B3 | E | 信頼していないプロジェクト（他人から受け取ったリポジトリ）を開くと、Studioがdevサーバ・`kata check`・テストを起動し、そのプロジェクトのコードが利用者の権限で動く | E30-02 | — | RISK-029 | **未対策**（E30-02へ、実行前の確認を注記した。担当の確定と検証Issueは未定） |
| T-11 | B3 | D | Analyzerが巨大・悪意あるファイル（深いネスト、巨大な行）で止まる・メモリを使い切る | E17-01 | E17-01 | — | 設計済み・未実装（上限・読み取り専用の実行） |
| T-12 | B3 | D | backupの復元・取込みでのZIP bomb、展開先の逸脱 | E41-02 | E41-02 | — | 設計済み・未実装（E41-02へ注記を追加した） |
| T-13 | B3 | E | 端末の制御シーケンス（OSC 52のクリップボード書込み、リンク偽装等）による操作。Studioが端末へ挿入する文字列（例文、ファイル名）によるコマンドの注入 | E19-03 | E19-03 | — | 設計済み・未実装（bracketed paste、挿入文字列のエスケープ） |
| T-14 | B4 | E | Claude Codeが生成・実行するコードが、利用者の権限でPCのファイル・ネットワークに触れる。サンドボックスは既定で無効で、有効でも読取りは広い（F-2、F-3） | E06-03, E40-01 | E40-01 | RISK-028 | 一部対策（推奨設定でサンドボックスを有効にする案。残余は、利用者またはAuto modeの承認に依拠する〔F-5〕。E42-02で案内する） |
| T-15 | B4 | I | 生成アプリやdevサーバ（サンドボックスの外）がClaudeの資格情報ファイル（F-6）や `~/.ssh` を読む | E06-03, E42-02 | E40-01 | RISK-028 | 受容予定（ローカル実行ではOSの利用者権限が境界。Studioは扱いを増やさない。E40-06で残余を受容するか判断） |
| T-16 | B4 | E | プロジェクトの `.claude/settings.json` のhooks・`env`・MCP設定が、Claude Codeの起動時にコマンドを実行する。親フォルダを信頼済みだと確認なしで実行され、プロジェクトの設定は利用者の設定より優先され得る（F-3、F-4） | E06-03, E30-02 | E37-01 | RISK-029 | **一部未対策**（信頼していないプロジェクトでは、E06-03の推奨設定も攻撃者が書き換え得る。プロジェクトを信頼済みフォルダの下に置かない案内と、T-10の確認で扱う） |
| T-17 | B4 | S | プロンプトインジェクション（依存パッケージのREADME、Webページ、Skills中の指示）でClaude Codeが意図しない操作をする | E12-03, E42-02 | — | RISK-028 | 一部対策（Skillsの改竄検査。残余はClaude Codeの承認の仕組みに依拠〔F-5〕。検証Issueなし） |
| T-18 | B5 | T | KataStudioのnpmパッケージ（Studio本体・kata CLI）の改竄・なりすまし（typosquatting、乗っ取り） | E32-13, E03-04 | E44-02 | RISK-030 | 設計済み・未実装（E32-13へStudio本体の配布方式を注記した。E44-02は公開判定での確認） |
| T-19 | B5 | T | 公式モジュールの配置物の改竄 | E32-01, E32-03 | E32-09 | RISK-030 | 設計済み・未実装（manifestとlockのhash） |
| T-20 | B5 | T | 上流Skillsの改竄・悪意ある指示の混入 | E12-01, E12-03, E12-05 | E12-03 | RISK-030 | 設計済み・未実装（固定commit、hash、更新は承認つき） |
| T-21 | B5 | E | プロジェクトの依存パッケージのinstall scriptが任意コードを実行する | E30-02, E03-04 | E30-05 | RISK-030 | 設計済み・未実装（E30-02へinstall scriptの扱いを注記した。E03-04はKataStudio自身のCI） |
| T-22 | B6 | I | ログ・操作記録・backup・Gitチェックポイントに秘密（`.env`、トークン、端末に表示されたログインコード）が混入する | E21-03, E37-06, E41-01, E08-03 | E41-02, E23-02 | RISK-028 | 設計済み・未実装（Studioは端末の内容を記録しない） |
| T-23 | B6 | T | Claude Codeや利用者が検査設定を書き換えて、「検証済み」表示を偽装する | E36-03, E37-03 | E36-03 | — | 設計済み・未実装（Studio側に固定した検査器とrevision照合） |
| T-24 | B6 | R | 誰が（AIか利用者か）どの操作をしたかが分からない | E37-06, E08-03 | E37-06 | — | 設計済み・未実装（単一利用者のため否認の重要度は低い） |
| T-25 | 全体 | I | Studio自身が外部へデータを送る（テレメトリ、クラッシュ報告、更新確認） | E19-01 | E19-01 | — | 設計済み・未実装（送信しない。利用者の操作による依存のinstallは除く） |
| T-26 | B2 | E | Previewやdevサーバが、localhostの各originにService Worker・localStorage・IndexedDBを残し、後で同じoriginで開いた別のプロジェクトやStudioのページを乗っ取る・読む（Studioに対しては起動トークンを盗み、端末を操作できる） | E19-01, E30-02 | E40-03, E19-04 | RISK-027 | 設計済み・未実装（Studioは127.0.0.1、Previewはlocalhostで別origin。一度だけ使えるトークン。プロジェクト間で残るPreview側のデータの扱いはE40-03で実測する） |
| T-27 | B4 | E | ネイティブのWindowsや、サンドボックスを起動できない環境では、Claude Codeがサンドボックスなしでコマンドを実行する（F-3） | E06-03 | E40-01 | RISK-028 | **未決定**（対応OSをmacOS・Linux・WSL2に限るか、推奨設定で `sandbox.failIfUnavailable` を有効にするか。E06-03へ注記した） |
| T-28 | B1 | I | 悪意あるサイトやDNS rebindingが、生成アプリのdevサーバ（Vite等）からソースやファイルを読む。devサーバが `--host` でLANへ公開される | E09-04 | E19-04 | RISK-027 | 設計済み・未実装（E09-04へ、127.0.0.1へのbind、Hostの許可リスト、CORSを注記した） |
| T-29 | B1 | S | 他のプロセスがStudioのポート（または ::1 側）を先に取り、起動URLのトークンを受け取る・偽のStudioを表示する | E19-01 | E19-04 | RISK-027 | 設計済み・未実装（Studioが自分でbindしてから127.0.0.1のURLを開く。localhost・::1を使わない） |
| T-30 | B1 | T | 他のページがStudioをiframeに埋め込む（クリックジャッキング）、window.opener・postMessage・トップレベルの遷移でStudioを操作する | E19-01 | E19-04 | RISK-027 | 設計済み・未実装（CSP frame-ancestors 'none'、Cross-Origin-Opener-Policy、postMessageを受け付けない） |
| T-31 | B6 | I | 同じPCの別ユーザーが、Studioのデータ（管理DB・ログ・backup）を読む | E26-01, E41-01 | E23-02 | — | 設計済み・未実装（E26-01へ、利用者本人だけが読み書きできる権限を注記した） |
| T-32 | B3 | D | Studioの終了後もdevサーバ等の子プロセスが残り、ポートを開いたままになる | E06-02 | E06-02 | — | 設計済み・未実装（E06-02へ注記した） |

## 4. 設計書§8の脅威の分類

| §8の脅威 | 分類 | 対応 |
|---|---|---|
| 悪意ある生成コード | ローカル版に残る | T-14、T-15 |
| 任意コマンド | ローカル版に残る | T-03、T-10、T-14、T-16 |
| 依存パッケージ | ローカル版に残る | T-21 |
| XSS | ローカル版に残る | T-07 |
| CSRF | ローカル版に残る | T-01 |
| SSRF | 縮小して残る（Studioは任意のホストを中継しない） | E19-02（固定のサービス種別だけを扱う）、T-02 |
| ポートの横取り | ローカル版に残る | T-08 |
| テナント間アクセス | 対象外（利用者は1人。ADR-050） | — |
| credential exfiltration | 形を変えて残る（Studioは扱わないが、PC上のコードは読める） | T-15 |
| パストラバーサル | ローカル版に残る | T-09 |
| ZIP bomb | ローカル版に残る | T-12 |
| 予算DoS | 対象外（運営者の費用が無い） | — |
| ログへの秘密混入 | ローカル版に残る | T-22 |

ホスト提供専用で対象外になった主な脅威: マルチテナントの越境（TENANT-01）、Googleログイン・セッション・接続チケット（AUTH-01〜04）、egressと管理・メタデータ網への到達、private snapshot（R2）、運営者の内部不正、Sandboxからの逃避、費用の枯渇。根拠はADR-050と `docs/planning/fallback-analysis.md`。対応していた対象外のIssue（E05、E07、E22、E31等）は、この表の対策として挙げない。

## 5. 未対策・判断が必要な項目

| 項目 | 内容 | 提案 |
|---|---|---|
| T-10、T-16 | 信頼していないプロジェクトを開いたときに、そのコードやClaude Codeのプロジェクト設定が実行される。担当の確定と検証Issueが無い | E30-02へ注記した「実行前の確認」を担当として確定し、検証をE19-04かE42-05に含めるかを人間が決める。プロジェクトを信頼済みの親フォルダの下に置かないよう案内する（E42-02） |
| T-15 | PC上のコードがClaudeの資格情報を読めることの残余 | E40-06でローカル版の残余リスクとして受容するかを決める（ホスト版で「受容しない」とした条件は、ローカル版ではOSの利用者権限が境界になるため成立しない） |
| T-27 | ネイティブのWindowsでの扱い | E06-03・E40-06で、対応OSと `sandbox.failIfUnavailable` の扱いを決める |
| T-17 | プロンプトインジェクションの検証Issueが無い | Claude Codeの承認の仕組みに依拠する残余として、E40-06で受容するかを決める |

## 6. リスク台帳への追加

`planning/risks.json` に次を追加した: RISK-027（localhostのサーバへのブラウザ経由の攻撃）、RISK-028（生成コード・プロジェクト由来のデータによる被害）、RISK-029（信頼していないプロジェクト・設定によるコード実行。T-10の担当は未確定）、RISK-030（配布物・依存の供給網）。

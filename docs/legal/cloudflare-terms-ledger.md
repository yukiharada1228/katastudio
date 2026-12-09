# Cloudflare 利用条件の台帳

- Issue: E01-07（#48）
- 取得日: 全行とも2026-12-09（全URLが同日にHTTP 200で到達できることを確認）
- 資料: Self-Serve Subscription Agreement（https://www.cloudflare.com/terms/ 、ページに版日付の表示なし。https://www.cloudflare.com/legal/terms/ も同じ契約を指す）、Service-Specific Terms — Developer Platform（https://www.cloudflare.com/service-specific-terms-developer-platform/ 、Last updated: September 28, 2026）、Sandbox SDK のドキュメント（https://developers.cloudflare.com/sandbox/ ）
- 位置づけ: Cloudflare上で、第三者（KataStudioの利用者）の任意のコードを実行するマルチテナントサービスを提供することに関する条項と、KataStudioへの影響を記録する。**法的結論ではない。**
- 状態の凡例: **確認済み**＝原文で条件が明確で、KataStudioの設計方針がそれに沿っている（Cloudflareが認めたという意味ではない）／**グレー**＝KataStudioの構成に当てはまるか不明／**未確認**＝原文を確認できていない。

## 1. ベータ機能

| ID | 原文（抜粋） | URL | KataStudioへの影響 | 状態 |
|---|---|---|---|---|
| CF-1 | "From time to time, we may make non-production Services ("Beta Services") that are under development available to you. … Beta Services are intended for testing purposes only, and may be subject to additional terms that will be presented to you at the time of sign-up or first use. Cloudflare is not obligated to provide you with support for the Beta Services or correct any bugs, defects, or errors in the Beta Services. … We may discontinue, suspend, or remove Beta Services (including any of Customer Content stored as part of the Beta Services) or your access thereto at …" | https://www.cloudflare.com/terms/ （§5 Beta Services） | ベータ機能は「試験目的」とされ、保存した内容ごと予告なく停止・削除され得る | 確認済み（条項） |
| CF-2 | Sandbox SDKのドキュメント: "A sandbox container uses the Durable Object scheduling policy, which is in public beta." 、ガイド「Save and restore a workspace」「Save a sandbox automatically」に Beta の表示 | https://developers.cloudflare.com/sandbox/ | KataStudioの実行基盤（Sandbox）が前提とするスケジューリング方式がpublic beta。workspaceの保存・自動保存の機能もBeta。**これらに依存したまま第三者へ提供することが「試験目的」の範囲を超えるか**が問題になる。保存・復元はBeta機能に依存しない方式（自前のR2保存、E08-04）を優先する | グレー |

## 2. 第三者への提供・再販

| ID | 原文（抜粋） | URL | KataStudioへの影響 | 状態 |
|---|---|---|---|---|
| CF-3 | "Unless otherwise expressly permitted in writing by Cloudflare, you will not and you have no right to: (a) rent, lease, loan, export, or sell access to the Services to any third party, or sign up for the Services on behalf of a third party" | https://www.cloudflare.com/terms/ （§2.2.1） | KataStudioは自社のサービス（Internet Properties）を利用者に提供するもので、Cloudflareのサービスそのものへのアクセスを販売するものではない、という整理になる。ただし利用者ごとにコンテナ（計算資源）を割り当てて任意のコードを実行させる形が「access to the Services」の提供に当たるかは、文面からは判断できない。現時点では利用者から料金を取らない | グレー |
| CF-4 | "Notwithstanding anything to the contrary in the Agreement, you may use Workers for Platforms to make available certain Workers functionality for use by your End Users on your Internet Properties, provided that such use by your End Users complies with the requirements and restrictions set forth in the Agreement." | https://www.cloudflare.com/service-specific-terms-developer-platform/ | 利用者にWorkersの機能を使わせることは、Workers for Platformsについては明示的に認められている。Containers・Sandboxについて同様の明示は見当たらない | 確認済み（Workers for Platforms）／グレー（Containers） |
| CF-5 | "(j) use the Services to provide a virtual private network or other similar proxy services." | https://www.cloudflare.com/terms/ （§2.2.1） | KataStudioのPreview中継は、利用者自身のSandbox内のアプリへの固定の中継で、汎用のプロキシではない。一方、利用者のコードが外部への通信を中継する（プロキシとして使われる）ことは、egressの制限（E07-02）と悪用対策（E07-03）で防ぐ必要がある | 確認済み（設計で遵守） |

## 3. 利用者の行為への責任と悪用

| ID | 原文（抜粋） | URL | KataStudioへの影響 | 状態 |
|---|---|---|---|---|
| CF-6 | "You acknowledge and agree that you are solely responsible for the acts of your End Users. Cloudflare may, but is not obligated to, limit or suspend your or your End Users access to any Developer Platform services or functionality made available to End Users via a Developer Platform service for any suspected violations of the Agreement. While we generally try to provide notice of such actions, we reserve the right to take action without notice." | https://www.cloudflare.com/service-specific-terms-developer-platform/ | **利用者の違反行為の責任はKataStudio（アカウントの持ち主）が負い、Cloudflareは予告なく利用を制限・停止できる。現在のアカウントには他プロジェクト（VideoQ）の本番資源があるため、KataStudioの利用者の悪用によりアカウントが制限されると、VideoQにも影響し得る** | 確認済み（条項）／要対応 |
| CF-7 | "You represent and warrant that (i) your Customer Content and Internet Properties associated with your use of the Developer Platform are free from and do not disseminate any viruses, adware, spyware, worms, crypto-mining software or other malicious code; (ii) you will not use the Services to engage in any volumetric attacks or in any other activities to intentionally harm another party's rights" | 同上 | 利用者が暗号通貨のマイニングやマルウェアを実行しないよう、資源制限・検知・停止の仕組み（E07-03、E22-04）と利用規約（E01-06）が必要 | 確認済み（対策は未実施） |
| CF-8 | "You agree not to, and not to allow third parties to use the Services to: (a) falsely imply any sponsorship or association with Cloudflare; (b) post, transmit, store or link to any files, materials, data, text, audio, video, images or other content that infringe on any person's intellectual property rights or that are otherwise unlawful; (c) distribute viruses, worms, time bombs, Trojan horses, or other malicious code, files, scripts, software agents and programs; (d) facilitate phishing, spamming, or other technical abuse; or (e) engage in any activities that are illegal, including disseminating, promoting or facilitating child sexual exploitation and abuse or human trafficking." | https://www.cloudflare.com/terms/ （§2.7 Acceptable Use） | Previewで公開される利用者のアプリ（MVP共有を含む）が、フィッシング・違法コンテンツ・マルウェア配布に使われないよう、利用規約・通報窓口・停止手順が必要。Cloudflareとの提携を示唆する表示をしない | 確認済み（対策は未実施） |
| CF-9 | "Cloudflare may temporarily limit your storage and/or the number of requests you can make or receive using the Developer Platform if processing such requests would put an undue burden on the Cloudflare network …" | https://www.cloudflare.com/service-specific-terms-developer-platform/ | 負荷試験（E31-04）や多数の同時稼働で制限され得る | 確認済み |
| CF-10 | "You acknowledge that you are solely responsible for your Customer Content, including … (ii) maintaining licenses and adhering to the license terms of any third-party software that may be incorporated into your Customer Content." | 同上 | 第三者ソフトウェアのライセンス管理はKataStudioの責任（`docs/legal/third-party-licenses.md`） | 確認済み |

## 4. まとめ（E01-03・E03-03・E44-02 等への引継ぎ）

| ID | 判断が必要なこと | 引継ぎ先 |
|---|---|---|
| CF-2 | public betaの機能（Durable Objectのスケジューリング方式）に依存したまま第三者へ提供するか、GAを待つか、Cloudflareに確認するか | E02-05（ADR-002）、公開判定 E44-02 |
| CF-3、CF-4 | 利用者ごとのコンテナで任意コードを実行させる形が「access to the Services」の提供に当たらないか。必要ならCloudflareに確認する | 公開判定 E44-02 |
| CF-6 | 利用者の悪用でアカウントが制限される危険が、同じアカウントのVideoQに及ぶ。第三者に提供する前に、KataStudio専用のアカウントへ分けるか | E03-03（判断）、公開判定 E44-02 |
| CF-7、CF-8 | 悪用（マイニング、マルウェア、フィッシング、違法コンテンツ）の防止・検知・通報対応 | E07-03、E22-04、E01-06、E43（共有） |

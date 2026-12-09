# 検証用ドメインの構成（E02-06）

- Issue: E02-06（#49）
- 決定日: 2026-12-09（所有者の発言: 「まだないからcloudflare workersで勝手についてくるやつで一旦やろう」）
- 結論: **条件付き**。R0の検証は Cloudflare の `workers.dev` サブドメインで行う。独自ドメインは未取得。

## 1. 構成

| 用途 | 公開URL（形式） |
|---|---|
| Studio（管理API含む） | `katastudio-spike-studio.<アカウントのサブドメイン>.workers.dev` |
| Preview | `katastudio-spike-preview.<アカウントのサブドメイン>.workers.dev` |
| IDE | `katastudio-spike-ide.<アカウントのサブドメイン>.workers.dev` |

DNS・証明書の設定は不要（Cloudflareが自動で提供する）。

## 2. この構成で検証できないこと（重要）

`workers.dev` は Public Suffix List に登録されている（2026-12-09、publicsuffix.org のリストで確認）。そのため登録可能ドメイン（eTLD+1）は `<アカウントのサブドメイン>.workers.dev` となり、**同じアカウントのWorkerは全て同じsite**になる。

- 3つの用途は別origin（スキーム・ホスト・ポートが異なる）にはなるが、**別siteにはならない**。設計書§29.4は「可能な限り別site」を求めており、SameSite Cookieによる分離、第三者Cookie扱い（Partitioned Cookie）、site単位のブラウザ分離は、この構成では本番と同じ条件で検証できない。
- プロジェクトごとのワイルドカードサブドメイン（`<project>.preview.…`）は作れない。
- したがって、E40-03（origin分離・接続チケットのSpike）のうち **site分離に依存する負例は、独自ドメインを確保するまで未検証**として残す。origin単位の負例（Cookieのhost-only、CORS、postMessage、WSのOrigin検査、チケットの束縛）はこの構成で検証できる。

## 3. 今後

- 実利用者を扱う段階（R3の認可proxyの本統合、E19-01）の前に、3つの別registrable domainを確保する。この時点で E02-06 を再度開き、ドメイン・DNS・証明書の構成を記録する。
- 代替: `pages.dev` も Public Suffix List に登録されているため、用途の一部を Pages に置けば `workers.dev` と別siteになる。必要になれば E40-03 で比較する。

# 検証用ドメインの構成（E02-06）

> **2026-12-09改訂（ADR-050）**: ホスト提供を行わないため、Studio／Preview／IDE用のドメインは不要になった（E02-07は対象外）。ローカルではStudioとPreviewを別のホスト名・ポートで分ける（E40-03）。

- Issue: E02-06（#49）
- 決定日: 2026-12-09（所有者の発言: 「まだないからcloudflare workersで勝手についてくるやつで一旦やろう」）
- 結論: **条件付き**。R0の検証は Cloudflare が自動で付与するドメイン（`workers.dev`、site分離の検証には `pages.dev`）で行う。独自ドメインは未取得で、実利用者を扱う前に確保する（E02-07）。

## 1. 構成

| 用途 | 公開URL（形式） |
|---|---|
| Studio（管理API含む） | `katastudio-spike-studio.<アカウントのサブドメイン>.workers.dev` |
| Preview | `katastudio-spike-preview.pages.dev`（Pagesプロジェクト。Functionsで中継） |
| IDE | `katastudio-spike-ide.pages.dev`（同上） |

DNS・証明書の設定は不要（Cloudflareが自動で提供する）。

## 2. この構成で検証できないこと（重要）

`workers.dev` は Public Suffix List に登録されている（https://publicsuffix.org/list/public_suffix_list.dat 、2026-12-09取得、12869行目に `workers.dev` の単独行。`*.workers.dev` の行は無い）。そのため登録可能ドメイン（eTLD+1）は `<アカウントのサブドメイン>.workers.dev` となり、**同じアカウントのWorkerは全て同じsite**になる。

- 3つの用途は別origin（ホストが異なる）にはなるが、**別siteにはならない**。設計書§29.4は「可能な限り別site」を求めており、SameSite Cookieによる分離、第三者Cookie扱い（Partitioned Cookie）、site単位のブラウザ分離は、この構成では本番と同じ条件で検証できない。
- プロジェクトごとのワイルドカードサブドメイン（`<project>.preview.…`）は作れない。
- さらに、Previewで動く任意のコードが `Domain=<アカウントのサブドメイン>.workers.dev` のCookieを設定すると、**同じアカウントの workers.dev 上で動く他のWorker（他プロジェクトを含む）にもそのCookieが届く**（cookie tossing）。このアカウントには他プロジェクトの資源があるため、Previewを workers.dev に置く検証は、E03-05で決める専用アカウントで行う。

## 3. site分離の検証方法（R0）

`pages.dev` も Public Suffix List に登録されている（同リスト12867行目）。Pagesの公開URLは `<プロジェクト>.pages.dev` で、登録可能ドメインがプロジェクトごとに異なるため、**Pagesプロジェクトを用途ごとに3つ作れば、3つの別siteになる**。E40-03 では、Studio・Preview・IDE の入口をそれぞれ別の Pages プロジェクト（Functions で Worker へ中継）に置いて site 分離の負例を検証する。Pages Functions での WebSocket 中継が成立するかは E40-03 で確かめ、成立しない場合は site 分離の負例を独自ドメインの確保後（E02-07）に回す。

## 4. 共通の規則

- Spike の公開URLは誰でも開けるため、入口で検証用トークン（またはCloudflare Access）を要求し、運営者以外を拒否する。
- 資源名は `katastudio-spike-` で始める（docs/operations/prerequisites.md）。

## 5. 今後

- 実利用者を扱う段階（R3の認可proxyの本統合、E19-01）の前に、3つの別registrable domainを確保する（E02-07）。

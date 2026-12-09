---
name: lexical-search-ranking-diagnosis
description: TF-IDF・BM25・Lucene/Elasticsearchの検索順位を説明・改善するとき、語の分割、文書頻度、頻度の飽和、フィールド長、boostとqueryの組立を切り分ける。
---

# 語の頻度と長さから検索順位を診断する

DRAFT: [確認記録1](references/nsEbfO3U2pY.md)・[確認記録2](references/_HSOX0oh2ns.md)・[確認記録3](references/V7WVdlUSOco.md)を根拠とする非公式Skill。原資料との照合・再現性と実務の確認事項は独自補足。実データでの品質検証は未実施。

## 検索対象と候補条件を固定する

再現するquery、期待する上位文書と実際の上位文書、index・mapping・analyzer・similarity・製品バージョンを確認する。文字列をどのtokenへ分割したかを索引側とquery側で調べ、日本語の分割、正規化、同義語やstopwordの影響を確認する。OR/AND、phrase、minimum_should_match、filterなどで候補にならない問題と、候補内の順位の問題を分ける。

## 同じTF/IDFという記号の中身を確認する

生の語の出現回数f(t,d)、文書内割合f/|d|、sqrt(f)、log変換は異なるTF。df(t)はその語を含む文書数であり、コーパス内の延べ出現回数ではない。単純なIDF=log(N/df)と、平滑化や+1を含むIDFを混ぜない。Nはフィールドに値がある文書を数えるなど実装の定義を確認し、欠損・空文書・未出現語の扱いも残す。

IDFの−log(df/N)は一様に文書を選ぶ経験分布での自己情報量という解釈ができるが、語の意味や検索意図の重要度そのものではない。逆頻度をlogへ変えると語ごとの重みの比が変わるので、和の順位が必ず同じになるとはしない。文書ベクトルのcosineによる正規化と、長さで割るTFも区別する。

## BM25の飽和と長さ補正を分ける

概念式の語寄与はIDF×f(k1+1)/(f+k1(1−b+b|d|/avgdl))。ここでfは通常の出現回数、|d|とavgdlは対象フィールドのtoken長とその平均。対象エンジンの実装式・normの符号化・重複tokenの扱いを別に確認し、定数因子を含む絶対scoreの一致までこの式だけで保証しない。

k1>0ならfの増加による寄与は飽和し、同じfで他条件一定なら長いフィールドの寄与は小さくなる。b=0は長さ補正なし。k1=0は出現した語の有無による寄与となり、f=0の0/0を直接計算しない。bとk1の効果を一つずつ試し、パラメータの既定値を最適値とはしない。

動画のsqrt(f)、idf²、coord、queryNormを含むLuceneの式はClassic系の歴史的な説明であり、BM25の式へ継ぎ足さない。queryNormの存在だけで異なるqueryのscoreが校正された確率や共通の関連度尺度になるとはしない。異なるquery・indexのscoreを単一の閾値で比較する前に妥当性を評価する。

## 説明結果と関連度で仮説を確かめる

Elasticsearchなら同じqueryと文書IDで`_explain`等を使い、term頻度、df/N、field長、boost、Booleanや複数fieldの加算がどう寄与したかを比較する。タイトルboostなどのquery側の重みと索引時のnormを分ける。scoreの数字を推測で補わず、観測した説明を残す。

調整前後は固定した代表queryと関連度判定で上位結果を比較する。1件の見栄えに合わせて希少語や短文を過剰に優遇しない。必要なら順位指標と遅延を測り、queryの種類別の失敗も示す。成果物は再現条件、tokenと統計、scoreの分解、変更仮説、比較結果と限界にする。

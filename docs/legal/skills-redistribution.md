# engineering-video-skills の再配布条件

- Issue: E01-08（#58）
- 作成日: 2026-12-09
- 位置づけ: KataStudioの生成アプリに、engineering-video-skills の全Skill（講演要約 `references/` を含む）を同梱するための条件と、その根拠となる検査の結果を記録する。**法的結論ではない。** 残るリスクは第5節に記載した。

## 1. 決定

| 項目 | 内容 |
|---|---|
| 固定commit | `yukiharada1228/engineering-video-skills@454e0d9ff50cc13487eed95929847ced25713acc`（2026-12-03） |
| 配布範囲 | `skills/` 配下の全118 Skill（SKILL.md 118、references 191、`agents/openai.yaml` 10）を無改変で同梱する。DRAFT表示のSkillも含め全件を既定配置する |
| 同梱しないもの | 元動画・字幕・抽出画像・`local/raw`（Git管理外）、`sources/`、上流の検証スクリプト |
| 同梱する表示物 | 上流の `LICENSE`（MIT＋第三者資料に関する追記）全文と、第4節の通知文（`NOTICE.md`） |
| 承認者・承認日 | リポジトリ所有者（上流リポジトリの権利者と同一）。2026-12-09、所有者が本文書の確定版（第1節・第4節の条件）を承認（PR #273 のコメントに記録） |

経緯（2026-12-09の所有者の発言）: 講演要約の再配布について「なるほどその視点はなかった。でも使いたい」「あなたが全部やってください」。これらは本文書の条件を書く前の発言であるため、条件そのものの承認は PR #273 で別途得る。DRAFT全件の既定配置は、当初の要求「engineering-video-skillsの全Skillを搭載する。Skillを選別して一部のみ導入する構成にはしない」に基づく提案であり、同じく PR #273 で承認を得る。

2026-12-09時点で、上流のmainは固定commitと同じ（`git ls-remote` で `refs/heads/main` が `454e0d9` であることを確認）。更新版を採用する場合は、第3節の検査を再実行してから固定commitを上げる（Issue E12-05）。

## 2. 論点

上流の `LICENSE` は、MITの末尾に「このライセンスはリポジトリ内の原著部分にのみ適用され、参照した動画・字幕・スライド・書籍・商標その他の第三者資料は各権利者の権利に従う」と追記している。`references/` は講演動画ごとに、作者が自分の言葉で書いた要約、動画への時刻リンク、登壇者名・チャンネル名を含む。

一般論として、著作権が保護するのは表現であり、内容（アイデア・事実）、登壇者名、動画へのリンクは保護の対象にならない。したがって、再配布のリスクは「字幕やスライドの表現を逐語またはそれに近い形で書き写している部分」に集中する。これを機械的に検査した（第3節）。

## 3. 検査の結果

### 3.1 字幕との逐語一致の検査

- 方法: `scripts/legal/caption_overlap.py`（読み取りのみ）で、各 `references/<動画ID>.md` と、作者の手元にある同じ動画の字幕 `local/raw/<動画ID>/transcript.txt` を比較した。NFKC正規化・空白と記号の除去・リンク先URLの除去の後、両者に共通する連続文字列のうち、より長い一致に含まれないもの（極大一致）を抽出した。負例（字幕の文を句読点・太字・リンク・全角を混ぜてreferencesに含めた仮データ）で、24〜62文字の一致を検出できることを確認した。
- 対象: references 191件すべて（対応する字幕が全件存在した）、要約の本文は正規化後で計142,005文字。**SKILL.md 118件、参照している論文・書籍・スライドの本文は検査の対象外**（第5節）。
- 実行: `python3 -I scripts/legal/caption_overlap.py <engineering-video-skills@454e0d9のcheckout> report.json <最小長>`。一致があると終了コード1を返す（人が内容を確認する合図であり、侵害の判定ではない）。

| 最小一致長 | 一致の件数 | 該当するreferences |
|---|---|---|
| 20文字以上 | **0** | 0件 |
| 15文字以上 | 3（最長16文字） | 3件 |
| 10文字以上 | 96 | 54件 |

- 15文字以上の一致は「ブラックショールズ方程式の導出」「ブラックショールズ方程式の解法」「マルチブランドのデザインシステム」で、いずれも講演の題名・用語である。
- 12文字以上の一致は、上記のほか「条件付き確率とベイズの定理」「方策改善と方策評価の繰り返し」「境界づけられたコンテキスト」「OIDCフェデレーション」「Wasserstein GAN」「生成モデルに潜入第13回」等で、題名・回の名称・専門用語・短い語句に限られた。
- 結果: 字幕との20文字以上の逐語一致は0件だった。

### 3.2 講演主催者の公開規定の確認

出典のチャンネルは17（AIcia Solid Projectが161件と大半。ほかは各1〜3件）。主催者の公式サイトで、講演動画・資料の二次利用・要約・引用・転載に関する公開規定を調べた（2026-12-09）。

- 講演動画やスライドの第三者による要約・引用を直接扱う規定は、どの主催者でも見つからなかった。CCライセンスの表示も無かった。
- 企業の利用規約には、自社サイト・サービスのコンテンツの「複製・転載・私的使用の範囲を超える利用」を制限するものがある（AWS、Qiita、TECH PLAY、LINEヤフー共通利用規約、NewsPicks）。これらがYouTube上の講演動画の要約に及ぶかは文面からは不明で、逐語でない要約や時刻リンクを名指しで禁じた文言は無かった。AWSとNewsPicksには商用目的の利用の制限があり、MITでの再配布との関係は文面だけでは判断できない。これらの規約を持つ主催者の動画に対応するreferencesは8件（AWS 4件〔うち1本の動画を2つのSkillが参照〕、Qiita・TECH PLAY・NewsPicks・Tech-Verse 各1件）: `functional-domain-modeling/references/w0oLNoGsGLc.md`、`functional-domain-modeling/references/izV1h6o3hgQ.md`、`presentation-story-rehearsal/references/cbmThPKfwpM.md`、`microservice-migration/references/XZ1uOKIYCD0.md`、`event-storming-workshop/references/XZ1uOKIYCD0.md`、`quality-and-delivery/references/-yPPfe13bb0.md`、`sqs-lambda-processing/references/hT7Se0oFEkU.md`、`multibrand-system-integration/references/JN4kGYbQMJ8.md`。
- 個人チャンネル8件、TSKaigi、Redmine Japan では、再利用の条件に関する公開規定は見つからなかった。
- YouTube利用規約は、動画そのもののダウンロード・複製・配信を許可なく行うことを禁じている。要約の作成やリンクについての記載は無い。KataStudioは動画・字幕を配布しない。
- 未確認: 各チャンネルのYouTube概要欄、AWS Summit等の個別セッションページの注記。
- 参照した規約（2026-12-09取得）: https://aws.amazon.com/terms/ 、https://qiita.com/terms 、https://techplay.jp/terms_of_use 、https://www.lycorp.co.jp/ja/company/terms/index.html 、https://newspicks.com/policy/user-agreement-ja/ 、https://findy-code.io/terms 、https://corp.lapras.com/terms_of_service/ 、https://2026.tskaigi.org/code-of-conduct 、https://redmine-japan.org/vol-5/anti-harassment/ 、https://www.youtube.com/t/terms

## 4. 同梱する通知文（生成アプリの `.claude/skills/NOTICE.md`）

```markdown
# engineering-video-skills について

このディレクトリの上流Skillは yukiharada1228/engineering-video-skills
（commit 454e0d9ff50cc13487eed95929847ced25713acc）を無改変で同梱したものです。
ライセンスは同梱の LICENSE（MIT。参照した動画・字幕・スライド等の第三者資料は対象外）に従います。

references/ の各ファイルは、公開されている講演動画を作者が要約し、独自の補足を加えたもので、
動画・字幕・スライドは含みません。各ファイルに出典（動画のURL・時刻、チャンネル名、登壇者名）を記載しています。
動画・字幕・スライド等の権利は、各権利者に帰属します。
要約は登壇者・主催者とは無関係に作成したもので、登壇者・主催者が関与・推奨したものではありません。
要約の誤りは作者の責任です。

権利者の方から掲載の取りやめ等のご連絡をいただいた場合は、該当する要約を速やかに削除します。
連絡先: https://github.com/yukiharada1228/engineering-video-skills/issues
```

## 5. 残るリスクと対応

| リスク | 対応 |
|---|---|
| スライドの文章との一致は検査していない（字幕のみ。スライドは画像で、文字認識をしていない） | 要約は字幕で一致が無かったことから同じ書き方と推定されるが、未検証として残す。必要になれば画像の文字認識で同じ検査を行う |
| 一部の企業規約（AWS、NewsPicks等）の「複製・商用利用の制限」が要約に及ぶ解釈の余地 | 該当は計6件程度。権利者から申し出があれば削除する（第4節の通知文） |
| 上流の更新で新しい要約が追加される | 固定commitを上げる前に第3.1節の検査を再実行し、20文字以上の一致が0件であることを確認する（Issue E12-05に追加） |
| 字幕は自動字幕で誤認識を含むため、誤認識部分と一致する書き写しは検出できるが、言い換えに近い翻案は検出できない | 機械検査の限界として記録する。法的評価はしていない |
| SKILL.md 118件と、referencesが参照する論文・書籍（数式・アルゴリズム・図表の転記、英語論文の翻訳を含み得る）は検査していない。試行では、SKILL.mdと字幕の間で空白を除いた英語の専門用語（26文字）が一致した | 数式・アルゴリズムの記述は一般に表現の幅が狭い事実の記述だが、未検証として残す。E12-05の再検査では、一致が報告されたら人が確認し、題名・専門用語以外の書き写しがある場合に固定commitの更新を止める |
| 登壇者名・チャンネル名の記載（著作権ではなく、個人情報・パブリシティの観点） | 公開情報である出典表示として記載する。本人から削除の申し出があれば、該当箇所を削除する（第4節の窓口） |
| 削除しても、配布済みの生成アプリ内のコピーには届かない | 上流から削除し、新規の生成アプリへの配布を止める。既存プロジェクトへはSkills更新（E12-05、利用者の承認つき）で反映する |

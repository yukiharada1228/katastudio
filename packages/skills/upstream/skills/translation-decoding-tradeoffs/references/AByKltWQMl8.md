# 翻訳の品質とデコードの負担を評価する

AIcia Solid Project、Deep Learning第26回。[動画](https://www.youtube.com/watch?v=AByKltWQMl8)。2026-11-30、取得済み字幕0〜2568秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の用語や数式には誤認識がある。

[131秒](https://www.youtube.com/watch?v=AByKltWQMl8&t=131s)から速度、未知語、訳し漏れを実用化の課題とし、[273秒](https://www.youtube.com/watch?v=AByKltWQMl8&t=273s)から8層ずつのLSTM、最下層の双方向encoderと残差接続、Attentionの構成を紹介する。

[794秒](https://www.youtube.com/watch?v=AByKltWQMl8&t=794s)からAttention、[1074秒](https://www.youtube.com/watch?v=AByKltWQMl8&t=1074s)からdecoder下層を使う並列化上の理由。[1170秒](https://www.youtube.com/watch?v=AByKltWQMl8&t=1170s)からbeam search、[1346秒](https://www.youtube.com/watch?v=AByKltWQMl8&t=1346s)から累積確率と長さ補正、[1504秒](https://www.youtube.com/watch?v=AByKltWQMl8&t=1504s)からcoverage penaltyを説明する。細かい式は自動字幕から確定せず原論文を用いる。

[1866秒](https://www.youtube.com/watch?v=AByKltWQMl8&t=1866s)から並列化・低精度計算、[2067秒](https://www.youtube.com/watch?v=AByKltWQMl8&t=2067s)からwordpieceと文字対応、[2238秒](https://www.youtube.com/watch?v=AByKltWQMl8&t=2238s)から尤度学習と報酬による調整、[2387秒](https://www.youtube.com/watch?v=AByKltWQMl8&t=2387s)から人手評価を説明する。末尾の現在のGoogle翻訳についての推測は現在の製品情報として採用しない。

独自補足・訂正: [原論文](https://arxiv.org/html/1609.08144v2)と照合し、長さ補正はlp(Y)=((5+|Y|)/6)^alpha、coverageはbeta sum_t log(min(sum_i a_it,1))とする。beam探索は近似探索。単語間の相関の説明だけから長さ正規化の必要な強さを導かない。BLEUは単一参照でも定義できる。論文では報酬による自動指標改善が人手評価に反映されなかったことも述べており、強化学習を製品品質の必須条件にしない。padding、数値安定性、遅延と品質の比較は実務向け補足。モデル実行は未実施。

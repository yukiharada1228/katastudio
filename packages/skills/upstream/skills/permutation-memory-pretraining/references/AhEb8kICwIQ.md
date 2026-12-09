# 順序を変える事前学習と系列メモリを整理する：出典 AhEb8kICwIQ

AIcia Solid Project [動画](https://www.youtube.com/watch?v=AhEb8kICwIQ)。2026-11-30、取得済み字幕0〜1424秒を全文精読。音声付き全編視聴・図の全行照合・モデル実行は未実施。自動字幕の誤認識と独自補足を区別する。

[111秒](https://www.youtube.com/watch?v=AhEb8kICwIQ&t=111s)からTransformer-XL、[192秒](https://www.youtube.com/watch?v=AhEb8kICwIQ&t=192s)からsegment分割と過去状態の再利用を説明する。[532秒](https://www.youtube.com/watch?v=AhEb8kICwIQ&t=532s)以降、一部は実装を調べた説明であると断る。

[579秒](https://www.youtube.com/watch?v=AhEb8kICwIQ&t=579s)からBERTのMASKと複数予測位置の問題を対比。[724秒](https://www.youtube.com/watch?v=AhEb8kICwIQ&t=724s)から条件付き確率の因子分解、[888秒](https://www.youtube.com/watch?v=AhEb8kICwIQ&t=888s)から順序を変えた予測を説明する。[1237秒](https://www.youtube.com/watch?v=AhEb8kICwIQ&t=1237s)以降のmaskをdropoutにたとえる議論は講師の考察として区別する。

独自補足: [原論文](https://arxiv.org/html/1906.08237v2)で、token順序ではなく因子分解の順序を変える点、位置は知って内容を隠すquery streamを確認。長さの例を保持の保証には使わない。mask置換とAttention maskを区別する。前後編で同じSkillへ統合。

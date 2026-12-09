# 二項・多項モデルの最尤推定と少数標本

AIcia Solid Project [動画](https://www.youtube.com/watch?v=5iSZqYh9wOs)。2026-11-30、取得済み字幕0〜1049秒を全文精読。音声付き全編視聴・図の全行照合は未実施。自動字幕の数式・用語の誤認識は逐語引用しない。

[145秒](https://www.youtube.com/watch?v=5iSZqYh9wOs&t=145s)から観測からパラメータを考える推定、[228秒](https://www.youtube.com/watch?v=5iSZqYh9wOs&t=228s)から二項確率、[337秒](https://www.youtube.com/watch?v=5iSZqYh9wOs&t=337s)から観測を固定した尤度、[413秒](https://www.youtube.com/watch?v=5iSZqYh9wOs&t=413s)から最大化するパラメータを推定値として選ぶことを説明する。

[596秒](https://www.youtube.com/watch?v=5iSZqYh9wOs&t=596s)から対数尤度でコインのk/n、[711秒](https://www.youtube.com/watch?v=5iSZqYh9wOs&t=711s)からサイコロの多項モデル、[791秒](https://www.youtube.com/watch?v=5iSZqYh9wOs&t=791s)から確率の合計1の制約を扱う。[887秒](https://www.youtube.com/watch?v=5iSZqYh9wOs&t=887s)以降、10回の出目で未出現の目のMLEが0になる例を示し、次回のベイズ推定へつなぐ。

独自補足: 尤度最大化は真の値に一致する保証ではない。境界k=0,nや未観測のカテゴリでは、微分0の内点だけを探す導出では不十分。n=0の識別不能も区別した。MLE単独の0という点推定と、その事象が実際に不可能という断定は別。少数標本の不確かさはベイズ推定以外の方法でも扱え、ベイズを使えば自動的に正しくなるわけではない。

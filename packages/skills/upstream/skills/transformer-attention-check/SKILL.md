---
name: transformer-attention-check
description: Transformerの設計・説明・実装レビューで、Q/K/Vの由来と形状、headの結合、位置情報、causal maskとpadding、並列化と系列長のコストを確認する。
---

# TransformerのAttentionとマスクを点検する

DRAFT: [確認記録](references/50XvMaWhiTY.md)、[確認記録](references/FFoLqib6u-0.md)を根拠にした非公式Skill。原論文との照合・実務手順は独自補足。モデルの実行検証は未実施。

## 計算と形状を追う

入力位置を行、特徴を列とするなら、QはLq×dk、KはLk×dk、VはLk×dv。score=QK^T/sqrt(dk) はLq×Lk、key位置に沿うsoftmaxの結果をVに掛けるとLq×dvになる。batchとheadの軸は別に記録する。Qの行数をbatchサイズと混同しない。

内積は向きに加えてノルムにも依存するスコア。cosine類似度や辞書の完全一致ではない。sqrt(dk)の補正は典型的な成分の仮定の下でscoreの分散増大とsoftmaxの飽和を抑えるものであり、単位長への正規化ではない。

headごとに異なる学習可能な射影を掛け、Attention結果を特徴方向へ連結して出力射影する。射影は一般の線形変換で、回転や既存の座標の単純な切り分けに限定されない。head数と次元の制約を確認し、元論文の8 headや6層を全モデルの必須条件にしない。

## 情報源と参照可能範囲を分ける

self-attentionではQ/K/Vの元系列が同じでも各射影は別。cross-attentionではQはdecoder側、K/Vはencoder側の同じ位置対応を持つ系列から作る。self-attentionが自分にしか注目できないとはしない。

順序を与える位置情報の方式と長さ上限を明記する。位置ごとに同じFFNを適用する処理と、位置間の情報を混ぜるAttentionを区別する。残差とLayerNormの順序は対象実装で確認し、原論文の配置を現行モデル全体へ強制しない。

decoderの学習では入力を正解から一つずらし、causal maskで未来のkeyを参照させない。padding maskと併用して正規化前に適用する。全maskの行や空系列の扱い、maskの真偽の意味とbroadcastを確認する。APIによってmaskの意味が異なるため、採用ライブラリの現在の仕様を調べてから実装する。

## 並列化の範囲を検証する

teacher forcingでの学習時は各位置を並列計算できても、自己回帰生成の次tokenは既生成tokenに依存する。通常の全結合Attentionではscore行列が系列長の積になり、self-attentionでは二乗規模となる。長さ、batch、dtype、利用する実装でメモリと遅延を測り、常にRNNより速いとは断定しない。

簡単な手計算例でshape・重みの和・contextを確認し、dropoutを止めた状態で未来tokenを変更しても過去位置の出力が変わらないか確かめる。paddingの追加が有効位置の結果に影響しないことも確認する。式の説明と実行済みの検証を分けて報告する。

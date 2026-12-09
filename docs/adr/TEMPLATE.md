# ADRの書き方と状態遷移

このファイルは手で書いたテンプレートで、`planning/tools/gen_docs.py` の生成対象ではない（`docs/adr/ADR-*.md` と `docs/adr/README.md` は生成物なので手で編集しない）。

## 書く場所

ADRの正本は `planning/src/adrs.txt` の1ブロックである。編集後に再生成する（`planning/src/README.md`）。

```sh
python3 -I planning/src/build.py .
python3 planning/tools/gen_docs.py
python3 planning/validate-plan.py --write
```

行の意味は `planning/src/build.py` の `parse_adrs` による。`CTX`・`REC`・`HUM` は複数行を連結し、`OPT`・`CRIT`・`RISK`・`VER`・`FIND` は1行1項目、`OWN`・`REQ`・`REL` はカンマ区切り。

```text
# ADR-0XX | <タイトル>
STATUS proposed
CTX <背景。何を決める必要があるか>
OPT A: <選択肢>
OPT B: <選択肢>
CRIT <判断基準>
REC <推奨案>
RISK <リスク>
VER <検証方法（担当Issue、負例試験など）>
OWN <決定を担当するIssue ID（カンマ区切り）>
REQ <関連要求ID>
REL <関連ADR>
HUM <必要な承認。決定後は承認者・承認日・根拠>
FIND <調査で確認した事実（一次資料のURLと取得日、またはcommit SHA）>
DEC <決定内容（accepted 以降）>
```

## 状態

| 状態 | 意味 | 遷移の条件 |
|---|---|---|
| `proposed` | 候補。承認されていない | 新規ADRの既定値（`STATUS` を省略すると proposed） |
| `accepted` | 決定済み | 担当Issue（`OWN`）のPRで `STATUS accepted`、`DEC`、`HUM` に承認者・承認日を記録し、merge された |
| `superseded` | 後のADRで置き換えられた | 置き換えるADRを新規に作り、その `REL` に旧ADRを入れる。旧ADRは `STATUS superseded` とし、`DEC` の末尾に「<新ADR>で置き換え（日付）」を追記する。旧ADRは削除しない |
| `deferred` | 対象外（ADR-050） | `build.py` が、担当Issueが全て対象外の proposed ADR に自動で付ける。手で付けない |

- 未承認（proposed）のADRに依存する判断を実装で先取りしない。
- 決定の内容を後で改める場合は、ADR-001 のように `DEC` に「改訂」と改訂前の決定を残すか、新しいADRで置き換える（superseded）。
- `planning/validate-plan.py` はADRの状態の値を検査しない（`planning/validate-plan.py` @ a56c32f）。上の4つ以外を使わない。

## 承認の記録

誰が承認するかは `docs/planning/delegation.md`（2026-12-09の所有者の決定）による。Issue本文の「人間の承認を得て accepted にする」との優先順位は `docs/development/autonomous-workflow.md` §1 による。

- 所有者に残す判断（段階判定、公開、費用、名称、規約・ライセンスの解釈、提供形態など）: `HUM` に「承認者: 所有者（YYYY-MM-DD）。発言の記録: 「…」」の形で、所有者の発言を引用して記録する（例: `planning/src/adrs.txt` の ADR-001、ADR-049、ADR-050）。AIが作成・レビューしただけでは accepted にしない。
- 委任された技術的な判断: 実装担当が検証結果と一次資料に基づいて決め、`HUM` に「技術方針の判断の委任（docs/planning/delegation.md、2026-12-09）に基づき <担当Issue> で決定。所有者へ報告: <PR番号>」と記録する。実装者と別の担当によるレビューは省略しない。所有者はいつでも覆せる。
- Issueを閉じる際は結論ラベル（`outcome:go`／`outcome:conditional`／`outcome:no-go`）を付け、`planning/src/status.json` に同じ `outcome` を記録する（`docs/development/autonomous-workflow.md` §7）。

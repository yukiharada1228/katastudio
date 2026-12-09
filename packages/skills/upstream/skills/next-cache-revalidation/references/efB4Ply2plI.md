# Next.jsのキャッシュとSWR

[元動画](https://www.youtube.com/watch?v=efB4Ply2plI&t=0s)。2026-11-29に日本語自動字幕全文（0〜377秒）を精読。動画本体・字幕はローカル取得済み。音声付き全編視聴・紹介コードの実行は未実施。

- [38秒](https://www.youtube.com/watch?v=efB4Ply2plI&t=38s): revalidationの動機。
- [72秒](https://www.youtube.com/watch?v=efB4Ply2plI&t=72s): パスによるキャッシュ無効化。
- [95秒](https://www.youtube.com/watch?v=efB4Ply2plI&t=95s): タグによる無効化とprofileの説明。
- [132秒](https://www.youtube.com/watch?v=efB4Ply2plI&t=132s): updateTagを楽観的更新として説明する箇所。
- [159秒](https://www.youtube.com/watch?v=efB4Ply2plI&t=159s): 第2引数に値を渡すという例。
- [189秒](https://www.youtube.com/watch?v=efB4Ply2plI&t=189s): Server Actionと更新後の再取得。
- [228秒](https://www.youtube.com/watch?v=efB4Ply2plI&t=228s): router.refreshへの言及。
- [252秒](https://www.youtube.com/watch?v=efB4Ply2plI&t=252s): クライアント側キャッシュを分けて考える。
- [277秒](https://www.youtube.com/watch?v=efB4Ply2plI&t=277s): フォーカス時の再取得。
- [296秒](https://www.youtube.com/watch?v=efB4Ply2plI&t=296s): ポーリングとRSC payloadの処理負荷。

## 適用限界・独自補足

159秒と167秒の画像を確認。画面に updateTag の第2引数へ通知設定オブジェクトを渡す例があるが、2026-11-29確認の公式APIはupdateTag(tag: string)であり、その例は採用しない。タグの指定はHTTPヘッダーではなくNextのfetchオプション等。再取得のタイミングはAPI・呼出元・profileごとに異なる。1秒や5秒を一律のSWR採用基準にはせず、必要な鮮度と実測負荷から選ぶ。

[updateTag公式](https://nextjs.org/docs/app/api-reference/functions/updateTag)はServer Action内でタグを即時失効させ、次の取得で新しいデータを待つ仕組み。新値を直接代入するAPIではない。[revalidateTag公式](https://nextjs.org/docs/app/api-reference/functions/revalidateTag)のmaxは古い値を返しつつ裏で再検証する方針。[revalidatePath公式](https://nextjs.org/docs/app/api-reference/functions/revalidatePath)は指定パスが対象で、全パス上の同じデータを一括で置き換える意味ではない。[router.refresh公式](https://nextjs.org/docs/app/api-reference/functions/use-router)はサーバーキャッシュ自体を失効させず、影響を受けないクライアント状態を保持してpayloadを統合する。

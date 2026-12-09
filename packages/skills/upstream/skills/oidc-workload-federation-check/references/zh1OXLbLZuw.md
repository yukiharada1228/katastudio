# OIDCフェデレーションと長期キーからの移行

ムーザルちゃんねる・ざる「APIキーではない選択、漏洩と管理地獄を終わらせるOIDCフェデレーション」。[元動画](https://www.youtube.com/watch?v=zh1OXLbLZuw)。2026-12-02、字幕1〜911秒・419行を全文精読。動画本体・日本語自動字幕・メタデータを取得し、ffprobeの915.014秒と登録尺915秒を照合。音声付き全編視聴・代表映像や全図表の照合は未実施。字幕の逐語記録ではなく独自に整理した。

[85秒](https://www.youtube.com/watch?v=zh1OXLbLZuw&t=85s)からアプリとCIの利用場面。[124秒](https://www.youtube.com/watch?v=zh1OXLbLZuw&t=124s)から共有されたキーとコピーの問題。[203秒](https://www.youtube.com/watch?v=zh1OXLbLZuw&t=203s)からローテーション・放置・ログ・流出経路の課題。[305秒](https://www.youtube.com/watch?v=zh1OXLbLZuw&t=305s)から身元を使う発想。[350秒](https://www.youtube.com/watch?v=zh1OXLbLZuw&t=350s)から実行環境とJWTの流れ。[440秒](https://www.youtube.com/watch?v=zh1OXLbLZuw&t=440s)からiss/sub/aud/exp。[489秒](https://www.youtube.com/watch?v=zh1OXLbLZuw&t=489s)から署名と公開鍵。[509秒](https://www.youtube.com/watch?v=zh1OXLbLZuw&t=509s)から交換先の検査。[570秒](https://www.youtube.com/watch?v=zh1OXLbLZuw&t=570s)から利点と短い期限。[620秒](https://www.youtube.com/watch?v=zh1OXLbLZuw&t=620s)からJWTそのものも漏洩させない注意。[635秒](https://www.youtube.com/watch?v=zh1OXLbLZuw&t=635s)からサービス別の名称。[679秒](https://www.youtube.com/watch?v=zh1OXLbLZuw&t=679s)から両側の対応の必要性。[727秒](https://www.youtube.com/watch?v=zh1OXLbLZuw&t=727s)から残るキーの暗号化。[756秒](https://www.youtube.com/watch?v=zh1OXLbLZuw&t=756s)から平文ファイルを避ける渡し方。[812秒](https://www.youtube.com/watch?v=zh1OXLbLZuw&t=812s)からまとめ。

## 採用した内容と独自補足

共有する長期キーの配布を減らし、実行基盤が発行する証明を受け入れ側で検査する流れと、両側の対応が必要な点を中心にSkillへ整理した。字幕の「ジョット」は文脈からJWTとして扱った。OIDCの人のログイン一般ではなく、CIやサービスのworkloadを対象にした。

動画のAWSの「三つの検査」は入門的な整理として扱い、署名だけでなくissuer・audience・subjectと時間の検証、信頼条件とリソース権限の分離を独自に補った。GitHubからのOIDC JWT、STSへの交換、AWSのアクセスキーID・シークレット・セッショントークンによるAPI呼び出しを区別し、全てのAPIへ同じJWTを直接送るとはしない。

「管理するものは実質ない」「漏れても傷が浅い」は無条件の保証にはしない。配布する長期キーは減っても、信頼ポリシー・権限・実行コード・発行元の鍵更新・監査が残る。短命トークンもbearerとして有効な間に再利用され得る。元のOIDCトークンと交換済みセッションの有効期限・失効は別であり、全て5分〜1時間とは一般化しない。動画内でも620秒から漏洩対策の必要性が述べられている。

サービスの対応表や呼称は時点・製品・プラン・発行元に依存するため、全サービスの現在の対応可否を確認済みとはしない。特にクラウド間なら当然どの方向も可能という前提にはせず、組み合わせを調べる手順へ置き換えた。特定のAIサービス、Cloudflare、Stripe、Slack等の対応状況はこのSkillの普遍的な判定表として採用していない。

残るキーの暗号化は復号鍵の管理を含めて考え、プロセスへ注入すれば平文が全く存在しなくなるとはしない。平文ファイルの保存を避けることで減らせる経路と、メモリ・環境変数等からの漏洩を区別する。実サービスのキーを取得・表示・変更する作業は行っていない。

## 一次資料で確認した補足

- [GitHub: OIDC in AWS](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-aws): provider、audとsubの信頼条件、environmentの保護、immutable IDを含むsubjectの形式、id-token: writeと交換actionの役割を該当本文で確認。動画のリポジトリ名の例をそのまま実環境へ使わない。
- [AWS: AssumeRoleWithWebIdentity](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRoleWithWebIdentity.html): 長期認証情報なしの交換、返される三つの一時認証情報、ロールとセッションの権限、セッション期間の該当本文を確認。現行仕様の期間は既定1時間、指定可能な範囲はロールの上限内で15分〜最大12時間。OIDC JWTの期限と同じとみなさない。
- [RFC 8725](https://www.rfc-editor.org/rfc/rfc8725.html): §3.1の許可アルゴリズム、§3.8のissuerと鍵の結び付けの該当本文を確認。decodeだけで検証としないこと、トークンが任意に指定する鍵を信頼しないことを補った。

独自に合成JWTを使って署名・claimの許可と拒否、有効なbearerの再利用をローカル検算する。GitHubやAWSへの実認証、IAM設定・クラウド構成の変更、本番でのキー移行は未実施。

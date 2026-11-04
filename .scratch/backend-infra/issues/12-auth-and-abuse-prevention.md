# 認証と匿名投稿の守り

Type: grilling
Status: resolved
Blocked by: 01, 03, 04, 07

## Question

ADR 0005・0006 で決めた層を、Go とインフラの具体的な形に落とす。

- JWT の検証ミドルウェアと、`openapi.yaml` の `security` との対応
- `is_anonymous` での権限の分け方（画像・いいねはログインしたユーザーだけ）
- CloudFront が付ける秘密のヘッダーと、それを確かめるミドルウェア（dev には WAF がない点も含む。定額制 Free プランでオリジンの `custom_header` が使えるかは未確認で、代わりに WAF の Header Insertion がある。「AWS 構成の調査」より）
- 利用者の IP アドレスをどのヘッダーから取るか（実機での確認は縦切り 1 の完了条件にする）
- 投稿数の制限の具体的な数値（`app.post_logs` で数える。[IP 単位のカウンタと匿名ユーザーの掃除](../../data-model/issues/11-ip-counter-and-anonymous-cleanup.md)）と、API Gateway のスロットリング・予約済み同時実行数の値
- Turnstile のトークンをどこで検証するか

補足（「[エンドポイントの一覧](07-endpoint-list.md)」から）：投稿数の制限の対象は `POST /seat-reports` だけ。presigned POST の発行・いいね・編集はスロットリングで守る。公開の GET は JWT が付いていても無視する。`GET /health` は認証なし。

## Resolution（2026-10-26）

### 全体像

```
利用者 ─▶ CloudFront ─▶ WAF（prod のみ）─▶ API Gateway ─▶ Lambda（Go）
           │ X-Origin-Verify を付ける        │ スロットリング     ├ 1. 秘密のヘッダーの照合（違えば 403）
           └ IP 単位のレート制限（WAF）                            ├ 2. IP の取り出し（CloudFront-Viewer-Address）
                                                                   ├ 3. JWT の検証（security のあるルートだけ）
                                                                   └ 4. service：匿名の可否・投稿数の制限
匿名サインイン：ブラウザ ─（Turnstile のトークン）─▶ Supabase Auth が検証
```

### 決めたこと

- **秘密のヘッダー**：dev・prod とも CloudFront のオリジン設定の `custom_header` で `X-Origin-Verify` を付ける。prod の定額制 Free プランで `custom_header` が使えなければ WAF の Header Insertion（名前に `x-amzn-waf-` が付く）に切り替えられるよう、**ヘッダー名と値は環境変数**で渡す。Go ではミドルウェアの最初（JWT より前）で `crypto/subtle` で比べ、違えば本文なしの 403。Lambda の上で値が空なら起動時に失敗させる（設定漏れで素通りにしない）。ローカルでは照合しない。`GET /health` も対象（cron も CloudFront 経由）。
- **`execute-api` は無効にしない**。`execute-api` の URL をそのまま CloudFront のオリジンにする。無効にしてもオリジン用のドメインへの直接アクセスは API Gateway に届いて課金されるので費用は変わらず、弾く役目は秘密のヘッダーが担う。オリジン用のカスタムドメインと東京の証明書が要らなくなる。ADR 0005 を書き直した。
- **IP**：Lambda では、秘密のヘッダーを確かめたあとで `CloudFront-Viewer-Address` の最後の `:` より前を `netip.ParseAddr` で読む。ローカルは `RemoteAddr`。`X-Forwarded-For` と `sourceIp` は使わない。**IPv4 はそのまま、IPv6 は `/64` に丸めて**から HMAC にする（IPv6 は 1 台で `/64` の中の末尾をいくらでも変えられるため）。取れなかったら投稿は 500 にしてログに残す（設定の誤りなので）。値の正確な形（IPv6 の括弧など）は縦切り 1 の実機で確かめる。
- **JWT**：nethttp-middleware の `AuthenticationFunc`（`openapi.yaml` で `security` が付いたルートでだけ呼ばれる）で検証する。`security` のないルートは `Authorization` を無視する。golang-jwt v5 + keyfunc v3 で **ES256 だけ許可**し、`iss`（その環境の Supabase の URL）・`aud = "authenticated"`・`exp` を確かめ、`sub` と `is_anonymous` を context に入れる。失敗は 401（`urn:sekirepo:problem:unauthorized`）。JWKS は `RefreshInterval` を 10 分にし、知らない `kid` は取り直す（keyfunc の既定）。Lambda の凍結で 10 分を超えうるのは許容し、ADR 0006 に追記した。
- **匿名ユーザーの権限**：画像・いいね・プロフィールの変更・退会は、service の先頭で `is_anonymous` を見て、匿名なら 403（`urn:sekirepo:problem:forbidden`）。フロントはこれを見て本登録に誘う。
- **掃除で消えた匿名ユーザーの JWT**：期限内の JWT で書き込むとプロフィールがなく外部キー違反になる。service でこれを **401** に変え、フロントは匿名サインインをやり直す。ミドルウェアで毎回ユーザーの存在を DB に問い合わせることはしない。
- **Turnstile は Supabase Auth だけが検証し、Go では検証しない**。匿名の JWT を発行する時点で 1 回かかれば足り、投稿の量は投稿数の制限で抑える。Lambda に Turnstile の秘密鍵は持たせない。
- **投稿数の制限**（`POST /seat-reports`、`app.post_logs` で数える）：時間枠は **24 時間の 1 本だけ**（短い時間の連打はスロットリングと WAF で止める）。**匿名ユーザー 5 件・本登録ユーザー 20 件**。**IP 単位（30 件）は匿名ユーザーの投稿だけを数える**。IP 単位の制限の目的は「匿名ユーザーを作り直してユーザー単位の制限をすり抜ける」のを止めることで、本登録はアカウントを作る手間があり作り直しが起きにくい。終演直後に同じ会場から携帯回線（CGNAT で 1 つの IPv4 を多数で共有）で一斉に投稿されると、全員を IP で数える案では正規の利用者が巻き込まれるので取らなかった。巻き込まれるのは匿名の人だけになり、本登録への誘導にもなる。IP の上限を上げる案（100 件など）は、荒らしが 1 つの IP から投稿できる量が増えるので取らなかった。
- **本登録のユーザーの投稿では `app.post_logs.ip_hash` を入れない（null）**。`post_logs` は匿名かどうかを持たず、`sekirepo_api` は `auth` を読めない（ADR 0008）ので、IP で数えれば自然に匿名の投稿だけが数えられる。本登録の人の IP は記録すらしない。`is_anonymous` の列を足す案は、要らない IP を全員分残すので取らなかった。`ip_hash` を null 可にし、check を「null か 32 バイト」に変えるマイグレーションは、縦切り「匿名での投稿」で足す（今のマイグレーションは dev に反映済みなので書き換えない）。超えたら 429（`urn:sekirepo:problem:rate-limited`）と `Retry-After`（最も古い記録が 24 時間を過ぎるまでの秒数）。値は Go の定数（変えるときはデプロイ）。
- **WAF（prod だけ）は 4 ルール**：`AWSManagedRulesCommonRuleSet`・`AWSManagedRulesAmazonIpReputationList`・`AWSManagedRulesKnownBadInputsRuleSet` と、**IP 単位で 5 分間に 500 リクエスト**のレート制限（ブロック）。5 個目は空けておく。`CommonRuleSet` は本文 8KB 超を止めるので、座席レポの本文は 8KB に収める（`openapi.yaml` のコメントの最大長で保証する）。dev は WAF なしで、投稿数の制限とスロットリングだけで守る。
- **Lambda の同時実行数**：このアカウントの上限は **10**（`aws lambda get-account-settings` の `ConcurrentExecutions`）。予約済み同時実行数は「予約しない分を 100 残す」決まりで設定できない。**上限の引き上げは申請せず、10 を費用の上限の層とみなす**（ADR 0005 の第 5 層を読み替えた）。API と画像変換で 10 を取り合うが、S3 イベントは Lambda が非同期で再試行するので許容。10 でもプーラーのクライアント上限 200 は超えない。
- **API Gateway のスロットリング**（利用者ごとではなく全員の合計）：ステージの既定を **毎秒 20・バースト 40**、書き込み系のルート（`POST`・`PUT`・`DELETE`）を **毎秒 5・バースト 10**。

### 書いたもの

- このチケット。
- [ADR 0005](../../../docs/adr/0005-anonymous-sign-in-and-cloudfront-in-front-of-api.md)：第 5 層（アカウントの同時実行数の上限）、`execute-api` を無効にしないこと、IP のヘッダー。
- [ADR 0006](../../../docs/adr/0006-verify-jwt-in-go-middleware.md)：JWKS の更新と Lambda の凍結。

### 縦切り 1 で確かめる（完了条件）

- prod の Free プランでオリジンの `custom_header` が使えるか（使えなければ WAF の Header Insertion に切り替え、環境変数のヘッダー名を変える）。
- `CloudFront-Viewer-Address` が `AllViewerExceptHostHeader` で届くか、値の形（IPv6）。
- Vercel からの ISR のリクエストが WAF の `CommonRuleSet`（`User-Agent` なしなど）とレート制限で止められないか。

### 申し送り

- [秘密情報と設定値の置き場所](15-secrets-and-config.md)へ：Lambda に渡すのは、秘密のヘッダーの名前と値（CloudFront の `custom_header` にも同じ値を渡す）、IP の HMAC の鍵、JWKS の URL と `iss`。Turnstile の秘密鍵は Lambda には要らない（Supabase Auth の設定にだけ要る）。
- [DNS の移行と証明書の計画](17-dns-and-certificates.md)へ：`execute-api` は無効にしないので、オリジン用のカスタムドメインと東京の証明書は要らない。
- [Supabase の設定の分け方と Auth の設定](14-supabase-config-and-auth.md)へ：CAPTCHA を有効にすると、匿名サインインに加えてメールとパスワードのログイン・登録・パスワードの再設定にもトークンが要る（フロントのマップにも）。また、匿名サインインの IP ごとの上限（既定で 1 時間 30 回）は、終演後に携帯回線の共有 IP からの初めての匿名ユーザーが集まると先に当たる。上げるかどうかと、変えられるかを確かめる。
- [Terraform の構成](16-terraform-layout.md)へ：WAF の 4 ルール（us-east-1）、API Gateway のステージとルートのスロットリング、Lambda に予約済み同時実行数を付けないこと。
- [監視とログ](18-monitoring-and-logs.md)へ：秘密のヘッダーの不一致（403）と投稿数の制限（429）はログに出すか、通知するかを決める。
- [Go のテスト戦略](19-go-test-strategy.md)へ：書き込み系のルートに `security` が付いているかのテスト（ADR 0006）、秘密のヘッダーと JWT のミドルウェア、投稿数の制限の境目（本登録のユーザーは IP で数えないことを含む）のテスト。
- 縦切り「匿名での投稿」へ：`app.post_logs.ip_hash` を null 可にするマイグレーション（check は「null か 32 バイト」）と pgTAP のテストの更新。
- フロントエンドのマップへ：403 の `forbidden` で本登録に誘う、401 で匿名サインインをやり直す、429 の `Retry-After` を表示する。

# DNS の移行と証明書の計画

Type: grilling
Status: resolved
Blocked by: 16

## Question

お名前.com から Cloudflare への DNS の移行と、証明書の計画を決める。

- 今あるレコード（Vercel の A と CNAME、ImprovMX の MX、SPF と Google の TXT）の移し方と、切り替えの順番（止まらないように）
- CAA レコードを置くか（ACM の `amazon.com`、Vercel 用など）
- ACM（us-east-1）の証明書の分け方（`api`・`img`・`api-dev`・`img-dev`）と、DNS 検証のレコードを Terraform で作る流れ
- `execute-api` を無効にする場合の、API Gateway のオリジン用のカスタムドメインと東京（ap-northeast-1）の証明書（「AWS 構成の調査」で判明）
- Cloudflare のプロキシ（オレンジの雲）をオフにするレコード

前提：[ドメインと DNS の構成](../../seki-repo-replace/issues/05-domain-dns.md)。

補足（「[認証と匿名投稿の守り](12-auth-and-abuse-prevention.md)」から）：`execute-api` は無効にしないと決まったので、オリジン用のカスタムドメインと東京（ap-northeast-1）の証明書は要らない。上の該当の項目は検討しなくてよい。

補足（「[Supabase の設定の分け方と Auth の設定](14-supabase-config-and-auth.md)」から）：prod の Auth のメールは Resend（`no-reply@sekirepo.com`）で送る。Resend の認証用レコード（サブドメインの MX と TXT、`resend._domainkey` の DKIM）を、移行するレコードに加える。ルートの ImprovMX の MX と SPF とぶつからないかを確かめる。

補足（「[Terraform の構成](16-terraform-layout.md)」から）：ゾーンと環境に関係ないレコード（Vercel・ImprovMX・Resend）は `infrastructure/dns/` のルートで管理する。`api`・`img`・`api-dev`・`img-dev` の ACM 証明書（us-east-1）・DNS 検証のレコード・CNAME は、`cdn` モジュールが各環境のルートで作る。Cloudflare の API トークンは「`sekirepo.com` のゾーンの DNS の編集だけ」で、手元ではキーチェーンから `CLOUDFLARE_API_TOKEN` に渡す。

## Resolution（2026-11-02）

### 今のレコード（2026-11-02 に dig で確認）

TTL はどれも 3600 秒。CAA はなく、DNSSEC もオフ（`.com` に DS がない）。

| 名前 | 種類 | 値 | 用途 |
|---|---|---|---|
| `sekirepo.com` | A | `216.198.79.1` | Vercel（www への転送） |
| `www` | CNAME | `4920803510bdddf8.vercel-dns-017.com` | Vercel |
| `sekirepo.com` | MX | `10 mx1.improvmx.com`・`20 mx2.improvmx.com` | ImprovMX（メールの転送） |
| `sekirepo.com` | TXT | `v=spf1 include:spf.improvmx.com ~all` | SPF |
| `sekirepo.com` | TXT | `google-site-verification=k5UlzInLIQWJ0CLcPql5IkGr2jBdk99d3rbW3Tw-n3A` | Search Console |
| `_dmarc` | TXT | `v=DMARC1; p=none;` | DMARC（「ドメインと DNS の構成」の一覧から漏れていた） |

### 決めたこと

- **ゾーン**：Cloudflare の管理画面で手で作る。トークンの権限（このゾーンの DNS の編集だけ）ではゾーンを作れないため。`infrastructure/dns/` は `zone_id`（秘密ではない）を変数で受ける。管理画面がゾーンを足すときに自動でコピーしたレコードは、NS を切り替える前に消し、Terraform で作り直す（切り替え前は誰も Cloudflare に問い合わせないので影響はなく、`import` より単純）。
- **`dns/` で作るレコード**：上の表の 7 件をそのまま。どれも `proxied = false`、TTL は自動。DMARC は `p=none` のまま。
- **切り替えの順番（縦切り 1 の最初の作業）**：
  1. Cloudflare でゾーンを作り、自動でコピーされたレコードを消す
  2. `dns/` を apply する
  3. `dig @<Cloudflare の NS> sekirepo.com <種類>` で、全件が今の答えと同じか確かめる
  4. お名前.com でネームサーバーを Cloudflare の 2 つに切り替える
  5. お名前.com 側のレコードは 2 日以上残す（`.com` の NS 情報のキャッシュが最大 2 日のため）。その後は消してもよい
  - 新旧どちらに問い合わせても同じ答えが返るので、サイトもメールも止まらない。本番の API やフロントの切り替えとは関係がなく、間が 1 か月以上空いてもよい。切り替えたあとは Cloudflare（Terraform）だけを直す。
- **証明書**：ホスト名（`api`・`img`・`api-dev`・`img-dev`）ごとに 1 枚、us-east-1 で `cdn` モジュールが作る。流れは `aws_acm_certificate` → `cloudflare_dns_record`（検証用の CNAME、`proxied = false`）→ `aws_acm_certificate_validation` → CloudFront。検証用の CNAME は自動更新に使うので消さない。東京の証明書は作らない（`execute-api` を無効にしないため）。
- **CAA**：置かない。誤発行の心配より、Vercel の認証局が変わったときに www の証明書の更新が黙って止まる心配のほうが大きい。あとから足せる。
- **DNSSEC**：NS の切り替えが落ち着いてから、Cloudflare の管理画面で有効にし、お名前.com に DS を手で登録する。トークンの権限では Terraform から有効にできず、一度だけの作業なので手で行う。手順は `infrastructure/README.md` に書く。
- **prod の Auth のメールは Amazon SES に変える**（「Supabase の設定の分け方と Auth の設定」の Resend を改める）。外部のアカウントを増やさず、Terraform で AWS のほかのリソースと一緒に管理できるため。費用は 1,000 通あたり $0.10 で固定費はない（https://aws.amazon.com/ses/pricing/ 、2026-11-02 確認）。
  - **本番利用の審査**：新しいアカウントは東京リージョンでもサンドボックス（確認済みの宛先だけ・1 日 200 通）から始まる。縦切り 1 でドメインの認証が済んだらすぐ、トランザクションのメール・サイトの URL `https://www.sekirepo.com` で申請する（返事は 96 時間以内、追加の質問が来ることもある。https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html ）。通る割合は公開されていない。**落ちたら Resend（Free）に戻す**。そのときは DNS のレコードと SMTP の設定を変えるだけで、アプリのコードは変わらない。
  - **置き場所**：`environments/prod` のルートに直接書く（モジュールにしない）。ドメインの認証（`aws_sesv2_email_identity`、東京）・DKIM の CNAME 3 件（Cloudflare）・SMTP 用の IAM ユーザーと権限（`no-reply@sekirepo.com` からの送信だけ）。
  - **SMTP の認証情報**：IAM ユーザーと権限は Terraform で作り、アクセスキーは CLI で手で発行して、AWS の公開する手順で SMTP のパスワードに変換し、`supabase/.env` に置く。`aws_iam_access_key` の `ses_smtp_password_v4` は使わない（パスワードが state に平文で残るため）。このアクセスキーは送信専用のユーザーのもので、作業用の認証（アクセスキーは使わない）とは別。
  - **DNS**：DKIM の CNAME 3 件だけ。MAIL FROM ドメイン（`send` の MX と SPF）は入れない。DKIM が合っていれば DMARC は通り、送る量も少ないため。届きにくければあとから足す。ルートの ImprovMX の MX と SPF には触れない。
  - **バウンスと苦情**：SES のアカウント単位の抑制リスト（新しいアカウントでは最初からオン）に任せる。送るのは本人が操作したときの確認メールだけで、宛先のリストを持たないため。
- **ADR**：書かない。どれもあとから変えられる（SES と Resend の行き来も、DNS と SMTP の設定だけで済む）。

### 申し送り

- [監視とログ](18-monitoring-and-logs.md)へ：SES のバウンス率と苦情率（高くなるとアカウントが審査に戻される。しきい値は確認が必要）を見張るか。
- [Supabase の設定の分け方と Auth の設定](14-supabase-config-and-auth.md)：prod のメールを SES の SMTP（`email-smtp.ap-northeast-1.amazonaws.com`）に改めた（チケットに改訂を追記済み）。
- 縦切り 1 へ：上の切り替えの順番、SES のドメインの認証と本番利用の申請、DNSSEC の有効化。

補足（フロントエンドのマップの「[ホスティングの決定](../../frontend/issues/03-hosting-decision.md)」から）（2026-11-09 取り消し：Workers Free の CPU 時間に収まらなかったので、フロントエンドのマップの「[ホスティングの決め直し](../../frontend/issues/11-hosting-redecision.md)」で決め直す）：フロントは Cloudflare Workers に載せる。新しいフロントに切り替える日に、`dns/` から `www` の CNAME（Vercel）とルートの A（Vercel）を消す。`www` は Worker のカスタムドメイン（Wrangler が DNS レコードと証明書を自動で作る）。ルートは、プロキシをオンにしたダミーの A（`192.0.2.1`）と Cloudflare の Redirect Rule で `https://www.sekirepo.com/...` へ 301。dev のフロントは `www-dev.sekirepo.com`（同じく Worker のカスタムドメイン）。CAA を置かない理由（Vercel の認証局）は、切り替えたあとはなくなる。

補足（フロントエンドのマップの「[ホスティングの決め直し](../../frontend/issues/11-hosting-redecision.md)」から）：フロントは Netlify Free に載せる（条件付き。「[Netlify Free の試作](../../frontend/issues/12-netlify-prototype.md)」で確かめる）。DNS は Cloudflare のまま。新しいフロントに切り替える日に、`dns/` の `www` の CNAME の行き先を Netlify のサイトに変え、ルートの A（Vercel）を消す。ルートは上の補足のとおり、ダミーの A（`192.0.2.1`、プロキシをオン）と Redirect Rule で `https://www.sekirepo.com/...` へ 301。dev のフロントは `www-dev.sekirepo.com`（`develop` のブランチデプロイ）。`www` と `www-dev` はプロキシをオフにする見込み（試作で確かめる）。証明書は Netlify が発行する。

補足（フロントエンドのマップの「[Netlify Free の試作](../../frontend/issues/12-netlify-prototype.md)」から）：Netlify Free で確定。`www-dev` のレコードは作らない（DNS が Cloudflare にあると、ブランチデプロイに好きな名前を付けられないため。dev は `develop--<サイト名>.netlify.app`）。`www` の CNAME は Netlify のサイト（`<サイト名>.netlify.app`）へ、Cloudflare のプロキシはオフ（Netlify の推奨。オンだと証明書を出せない）。

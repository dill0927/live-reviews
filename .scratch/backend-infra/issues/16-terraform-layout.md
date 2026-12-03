# Terraform の構成

Type: grilling
Status: resolved
Blocked by: 03

## Question

`infrastructure/` の構成を決める。

- bootstrap（state 用のバケット、OIDC ロールの置き場所）と `environments/dev`・`prod` の分け方、モジュールの単位（API・画像・DNS など）
- プロバイダー（AWS の東京と us-east-1、Cloudflare）のバージョンの固定と、Cloudflare の API トークンの渡し方
- Lambda のデプロイの仕方（Go のビルドと zip、Terraform との境目）
- CloudFront 定額制 Free プランの扱い（Terraform で書けない場合）
- 予算アラートを Terraform に入れるか

前提：[環境と Terraform state の戦略](../../seki-repo-replace/issues/09-environments-terraform-state.md)。

補足（「[Go のディレクトリとレイヤー構成](11-go-layout.md)」から）：API の Lambda には Lambda Web Adapter の arm64 のレイヤーを付ける。レイヤーの ARN の版をどう固定し、どう更新するかも決める。

補足（「[認証と匿名投稿の守り](12-auth-and-abuse-prevention.md)」から）：WAF（prod・us-east-1）はマネージドルール 3 つ＋IP 単位で 5 分間に 500 のレート制限。API Gateway のスロットリングはステージの既定が毎秒 20・バースト 40、書き込み系のルートが毎秒 5・バースト 10。Lambda に予約済み同時実行数は付けない（アカウントの上限が 10 で設定できない）。

補足（「[画像のアップロードと変換の詳細](13-image-upload-details.md)」から）：環境ごとに S3 のバケットを 2 つ作る。アップロード用（非公開・1 日で消すルール・`ObjectCreated` を画像変換の Lambda に送るイベント）と配信用（OAC のバケットポリシー・`state=pending` のタグを 1 日で消すルール）。画像変換の Lambda はアップロード用の読み取りと削除、配信用の書き込みとタグ付け。API の Lambda は presigned POST の発行、配信用の `HeadObject`・タグの削除・オブジェクトの削除。

補足（「[秘密情報と設定値の置き場所](15-secrets-and-config.md)」から）：秘密は Parameter Store の `/sekirepo/<環境>/<環境変数名>`。`IP_HASH_KEY` は ephemeral の `random_password` を `value_wo` で、`ORIGIN_VERIFY_VALUE` は `random_password` を CloudFront の `custom_header` と共有、`DATABASE_URL` は手で入れるので Terraform では作らない。API の実行ロールに `ssm:GetParametersByPath`（その環境のパスだけ）、環境変数に `SSM_PATH` と `secrets_version`（入れ替えのたびに上げる）。random プロバイダーは 3.7.0 以上。入れ替えの手順を `infrastructure/README.md` に書く。

## Resolution（2026-11-02）

### 全体像

```
infrastructure/
├── bootstrap/          # state のバケット（＋CI の OIDC。詳細は CI/CD のマップ）
├── dns/                # Cloudflare のゾーンと、環境に関係ないレコード（Vercel・ImprovMX・Resend）
├── modules/
│   ├── api/            # API の Lambda・API Gateway・実行ロール・ロググループ・Parameter Store
│   ├── images/         # バケット 2 つ・画像変換の Lambda・S3 イベント
│   └── cdn/            # CloudFront 1 つ＋ACM（us-east-1）＋DNS 検証＋Cloudflare の CNAME
│                       #   （WAF と定額プランは変数でオン・オフ）
└── environments/
    ├── dev/            # api・images を 1 つずつ、cdn を 2 回（api-dev・img-dev）
    └── prod/           # 同じ形で、cdn に WAF と定額プランをオン
```

### 決めたこと

- **ルートは 4 種類**：`bootstrap/`・`dns/`・`environments/dev/`・`environments/prod/`。`dns/` を環境から分けるのは、Vercel・MX・Resend のレコードがどの環境にも属さず、dev を destroy したときに巻き込まないため。
- **モジュールは `api`・`images`・`cdn` の 3 つ**。`cdn` は「CloudFront を 1 台立てる」単位で、証明書・DNS 検証・CNAME がいつもセットになり、api と img × 2 環境で 4 回使う。監視（アラームや SNS）をどこに置くかは「監視とログ」で決める。
- **バージョンの固定**：Terraform は `required_version = "~> 1.17"`。プロバイダーは `aws ~> 6.70`（定額プランに 6.69 以上）、`random ~> 3.7`、`archive`、`cloudflare` は 5 系を `~>` で書く（Cloudflare の最新版は縦切り 1 で確かめる）。`.terraform.lock.hcl` はコミットし、`terraform providers lock -platform=darwin_arm64 -platform=linux_amd64` で Mac と CI の両方のハッシュを入れる。
- **Cloudflare の API トークン**：権限は「`sekirepo.com` のゾーンの DNS の編集だけ」。手元では macOS のキーチェーンに入れ、使うときに `export CLOUDFLARE_API_TOKEN=$(security find-generic-password -s cloudflare-sekirepo -w)` で渡す。コードにも tfvars にもファイルにも書かない。CI 用には別のトークンを発行する。
  - 検討した案：`.env`（gitignore）は平文のファイルが残る。パスワードマネージャーの CLI（`op run` など。秘密を保管庫に置き、コマンドの実行中だけ環境変数に入れる、チームで一般的な形）は外部サービスが要るので、今回は取らなかった。チームでは「apply は CI だけが行い、トークンは CI のシークレットにだけ置く」形に寄せるのが前提。
- **Lambda は Terraform がデプロイまで行う**。`make build` で `GOOS=linux GOARCH=arm64 CGO_ENABLED=0 go build -trimpath -buildvcs=false -tags lambda.norpc -o bootstrap` を作り、`archive_file` で zip にし、`code_sha256 = output_base64sha256` で変更を検知する。ローカルと CI のビルドが一致する保証はない（未確認）ので、apply を打つ場所は CI/CD のマップで 1 か所にまとめる。差分が出続けるなら、Terraform は入れ物だけを作り（`ignore_changes`）、コードは `update-function-code` で流す形に移る。
- **Lambda Web Adapter のレイヤー**は、`modules/api` の `locals` に ARN を版まで直書きする。更新は GitHub のリリースを見て手で上げ、dev → prod の順に反映する。公式の ARN（アカウント ID と最新の版）は縦切り 1 で確かめる。
- **予算アラートは Terraform に入れない**（管理画面で作ったまま）。アカウントに 1 つで変えないうえ、通知先のメールアドレスがリポジトリに載ってしまうため。
- **dev と prod の違いは `cdn` の変数で表す**：`waf`（prod は `{ rate_limit = 500 }`、dev は `null`）と `flat_rate_plan`（prod は `true`）。スロットリングなどの値は tfvars。CloudFront に結びつくもの（ACM の証明書・`scope = "CLOUDFRONT"` の WAF・`aws_pricingplanmanager_subscription`）は us-east-1 のプロバイダー（`alias = "us_east_1"`）で作る。CloudFront の設定の窓口が us-east-1 にまとまっているため。このアカウントで定額プランに加入できるかは縦切り 1 の完了条件にし、できなければそのとき管理画面での加入か従量課金かを決める。プランに入っている間はディストリビューションを消せないので、destroy は「解約 → 削除」の順。
- **state**：バケットは `sekirepo-tfstate-<アカウント ID>`。キーは `bootstrap/`・`dns/`・`dev/`・`prod/` の下の `terraform.tfstate`。backend には変数が使えないので、各ルートの `backend.tf` に直接書く。プロファイル名は書かず `AWS_PROFILE=sekirepo` で渡す。
- **名前とタグ**：リソース名は `sekirepo-${var.env}-<役割>`（例：`sekirepo-prod-api`）。プロバイダーの `default_tags` で `Project = sekirepo`・`Environment`・`ManagedBy = terraform` を付け、Cost Explorer で環境ごとに費用を見られるようにする。

ADR は書かない（どれもあとから変えられ、トレードオフも小さい）。

### 書いたもの

- このチケット。

### 申し送り

- [DNS の移行と証明書の計画](17-dns-and-certificates.md)へ：環境に関係ないレコード（Vercel・ImprovMX・Resend）とゾーンは `infrastructure/dns/` のルートで管理する。`api`・`img`・`api-dev`・`img-dev` の証明書・DNS 検証のレコード・CNAME は `cdn` モジュールが環境のルートで作る。Cloudflare のトークンは「このゾーンの DNS の編集だけ」。
- [監視とログ](18-monitoring-and-logs.md)へ：アラームや SNS をどのモジュール（またはルート）に置くか。SNS のメールの通知先も、予算アラートと同じく、アドレスがリポジトリに載る問題がある。
- CI/CD のマップへ：apply を打つ場所を 1 か所にする（Lambda の zip の差分のため）。CI 用の Cloudflare のトークンは手元のものと別に発行する。ロックファイルには linux_amd64 のハッシュを入れてある。

補足（「[DNS の移行と証明書の計画](17-dns-and-certificates.md)」から）：Cloudflare のゾーンは管理画面で手で作り、`dns/` は `zone_id` を変数で受けてレコードだけを作る。prod のメールは Resend から Amazon SES に改めたので、`dns/` に Resend のレコードは入れない。SES のドメインの認証・DKIM の CNAME 3 件・SMTP 用の IAM ユーザーは `environments/prod` のルートに直接書く。

補足（フロントエンドのマップの「[ホスティングの決定](../../frontend/issues/03-hosting-decision.md)」から）（2026-11-09 取り消し：Workers Free の CPU 時間に収まらなかったので、フロントエンドのマップの「[ホスティングの決め直し](../../frontend/issues/11-hosting-redecision.md)」で決め直す）：フロントは Cloudflare Workers に載せる。Worker 本体・カスタムドメイン・Durable Objects は Wrangler（`frontend/wrangler.jsonc`）が持ち、Terraform は触らない。Terraform は `environments/dev`・`prod` のルートに直接、ISR のキャッシュの R2 バケット（`sekirepo-<env>-web-cache`）を作る。オンデマンド再検証を使うなら D1 も足す。Terraform 用の Cloudflare のトークンに R2（と D1）の編集権限を足す。Redirect Rule（ルートから www への 301）は `dns/` に置く。

補足（フロントエンドのマップの「[ホスティングの決め直し](../../frontend/issues/11-hosting-redecision.md)」から）：フロントは Netlify Free に載せる（条件付き）。上の補足の R2・D1 と、Cloudflare のトークンへの R2・D1 の権限の追加はなくなった。Terraform が持つのは、`dns/` の `www`・`www-dev` の CNAME（Netlify 向け）と Redirect Rule だけ。Netlify のサイトは画面で一度だけ作り、ビルドの設定は `frontend/netlify.toml` に置く。

補足（フロントエンドのマップの「[Netlify Free の試作](../../frontend/issues/12-netlify-prototype.md)」から）：Netlify Free で確定。`dns/` に `www-dev` の CNAME は作らない。Terraform が持つのは `www` の CNAME（プロキシはオフ）と Redirect Rule だけ。

# AWS 構成（CloudFront 定額制 Free プラン・API の前段・認証・Lambda のデプロイ・ログ・秘密情報・予算）調査

- 調査日: 2026-10-26
- 前提構成: メインリージョンは東京（ap-northeast-1）、CloudFront 用の ACM 証明書は us-east-1。固定費のかかるリソースは使わない。環境は dev と prod の 2 つ（docs/adr/0005、`.scratch/seki-repo-replace/issues/09-environments-terraform-state.md`）。API は Go の Lambda 1 つ（Event Functions・On-Demand・arm64、docs/adr/0004）を API Gateway HTTP API で公開し、prod の `api.sekirepo.com` の前に CloudFront の定額制 Free プランを置く（docs/adr/0005）。dev の CloudFront は従量課金。DNS は Cloudflare、Terraform は S3 backend（`use_lockfile = true`）
- 根拠: 一次情報（AWS 公式ドキュメント、AWS の料金ページ、AWS Price List API の東京リージョンの価格ファイル、AWS What's New、Terraform AWS プロバイダーの公式ドキュメントと CHANGELOG（GitHub の `v6.70.0` タグ）、Terraform 本体の CHANGELOG と GitHub の Issue / PR）。AWS のドキュメントには更新日の表記がないページが多く、その場合は閲覧日（2026-10-26）を確認日とする。AWS re:Post の記事は参考扱いとし、その旨を書いた。確認できなかった点は「**未確認**」と書いた
- 価格は特記がなければ東京リージョンの USD。出典の Price List API のファイルは `https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/<サービス>/current/ap-northeast-1/index.json`（以下「Price List（東京）」と書く。各ファイルの `publicationDate` を併記）

## 要約

1. **CloudFront 定額制 Free プランは Terraform で加入できる**。AWS 側は 2026-09-03 に API（PricingPlanManager）と IaC での加入に対応し、Terraform AWS プロバイダーは **v6.69.0（2026-10-14）で `aws_pricingplanmanager_subscription` を追加**した。加入には「ディストリビューション 1 つ + WAF の Web ACL 1 つ」が必要。Free プランは 1 アカウント 3 つまで、月 100 万リクエスト・100GB、超過料金なし。WAF のルールは 5 個まで（AWS マネージドルールも 1 個と数える）、IP 単位のレート制限あり。ただし Free では**自作のキャッシュポリシー・オリジンリクエストポリシー・レスポンスヘッダーポリシーが使えず**（マネージドのものだけ）、キャッシュビヘイビアは 5 個まで。
2. **`execute-api` を無効にすると、CloudFront のオリジンには API Gateway のカスタムドメインを使うことになる**。HTTP API のカスタムドメインは REGIONAL だけで、証明書はそのリージョン（東京）の ACM が必要。CloudFront 側の `api.sekirepo.com`（us-east-1 の証明書）とは別に、オリジン用のホスト名と東京の証明書をもう 1 つ用意する形が、公式の記述から組み立てられる構成（具体的な Host ヘッダーの扱いは**実機で確認**が必要）。
3. **利用者の IP は `CloudFront-Viewer-Address` から取るのが安全**。CloudFront が TCP 接続から決めた値で、`IP:ポート` の形。マネージドの `AllViewerExceptHostHeader` は「ビューワーの位置のヘッダー」を含むとされている。`X-Forwarded-For` は利用者が送った値の末尾に CloudFront が IP を足す仕様で、先頭は偽装できる。HTTP API の `sourceIp` は CloudFront 経由だと CloudFront の IP になる見込み（**未確認**）。
4. **普段の作業の認証は `aws login` で足りる**。CLI v2.32.0 以上、最大 12 時間、長期のアクセスキー不要。Terraform は AWS プロバイダー 6.23.0 以上（メンテナーのコメント）と、S3 backend は **Terraform 1.15.0 以上**で対応。ただし `source_profile` を使ったロールの引き受けは Terraform では動かない既知の問題が残っている。IAM Identity Center は無料だが、AWS アカウントへのアクセスに使うには AWS Organizations の管理アカウントでの有効化が必要（単独アカウントのインスタンスではアカウントにログインできない）。
5. **Lambda（Go・arm64・`provided.al2023`）**は `GOOS=linux GOARCH=arm64 CGO_ENABLED=0 go build -tags lambda.norpc -o bootstrap` でビルドし、`bootstrap` を zip のルートに置く。Terraform では `archive_file` で zip を作り、`code_sha256 = data.archive_file.x.output_base64sha256` で変更を検知するのが公式の例。
6. **CloudWatch Logs**は東京で取り込み $0.76/GB（Lambda のログは段階料金で最初の 10TB が $0.76/GB）、保存 $0.033/GB-月。無料枠は「取り込み・保存・Logs Insights のスキャンで合わせて月 5GB」、アラーム 10 個、カスタムメトリクス 10 個。ロググループは**既定で無期限保存**なので、Terraform で `aws_cloudwatch_log_group` を作って `retention_in_days` を指定する。エラー通知は「Lambda 標準の `Errors` メトリクスにアラーム → SNS のメール（月 1,000 通まで無料）」が最も安い。
7. **秘密情報**: SSM Parameter Store の標準パラメータは無料（標準スループット）。Secrets Manager は 1 シークレット $0.40/月。Lambda の環境変数は無料（AWS マネージドキーで暗号化）だが、AWS 自身が DB 認証情報は環境変数でなく Secrets Manager を勧めている。Terraform の `aws_ssm_parameter` は `value_wo`（Terraform 1.11 以上）を使えば値が state に残らない。
8. **AWS Budgets** は予算の監視と通知が無料。アクション付きの予算は 2 つまで無料、レポート配信は 1 回 $0.01。Terraform の `aws_budgets_budget` でメールの通知先を直接書ける。

---

## 1. CloudFront の定額制 Free プラン

### 1.1 どうやって加入するか（Terraform で書けるか）

- **AWS 側**: 2026-09-03 の What's New「Amazon CloudFront announces API support for flat-rate pricing plans」で、それまでコンソールだけだった加入・アップグレード・ダウングレード・解約を、AWS CLI・SDK・CloudFormation・CDK・PricingPlanManager API でできるようになった。API の利用に追加料金はない。
  出典: https://aws.amazon.com/about-aws/whats-new/2026/09/cloudfront-flat-rate-pricing-plans-api/ （Posted: 2026-09-03）
- **PricingPlanManager**（定額制プランの加入を管理するサービス）のエンドポイントは us-east-1 だけ。CLI は `aws pricing-plan-manager create-subscription --plan-family CloudFront --plan-tier FREE --resource-arns <ディストリビューションの ARN> <Web ACL の ARN>`。Free プランは承認なしですぐ有効になり、`--approval-mode MANUAL` を指定すると拒否される。
  出典: https://docs.aws.amazon.com/PricingPlanManager/latest/UserGuide/getting-started-pricingplanmanager-api.html
- **Terraform**: AWS プロバイダーの **v6.69.0（2026-10-14）**で `aws_pricingplanmanager_subscription` が追加された（PR #49235、2026-10-09 マージ。コンソールでしか加入できないという Issue #45450 もこれでクローズ）。現時点の最新は v6.70.0（2026-10-21）。
  出典: https://github.com/hashicorp/terraform-provider-aws/blob/v6.70.0/CHANGELOG.md （6.69.0 の FEATURES）、https://github.com/hashicorp/terraform-provider-aws/pull/49235
- 書き方（プロバイダーのドキュメントの例を Free に置き換えたもの）:

  ```hcl
  resource "aws_pricingplanmanager_subscription" "api" {
    plan_family = "CloudFront"
    plan_tier   = "FREE"
    resource_arns = [
      aws_cloudfront_distribution.api.arn,
      aws_wafv2_web_acl.api.arn,
    ]
  }
  ```

  - `resource_arns` には「CloudFront のディストリビューションちょうど 1 つ」と「WAF の Web ACL ちょうど 1 つ」が必須。Route 53 のホストゾーンも任意で含められる。
  - `destroy` すると解約になる。**Free プランの解約はすぐ反映される**（有料プランは月末まで残る）。
  - プランに入っている間は、ディストリビューションの削除と Web ACL の取り外し・差し替えが CloudFront にブロックされる。Terraform では subscription がディストリビューションに依存するので、destroy の順番は「解約 → ディストリビューションの削除」になる（依存関係から言えること）。
  - レガシーのキャッシュ設定（`forwarded_values`）を使っているディストリビューションは加入できない（`ValidationException`）。
  - 出典: https://github.com/hashicorp/terraform-provider-aws/blob/v6.70.0/website/docs/r/pricingplanmanager_subscription.html.markdown
- Web ACL は `CLOUDFRONT` スコープ（us-east-1）で、**加入より前に作っておく**必要がある（API が自動で作ることはない）。手順は「Web ACL → ディストリビューション（Web ACL を参照）→ 加入」。
  出典: https://docs.aws.amazon.com/PricingPlanManager/latest/UserGuide/getting-started-pricingplanmanager-api.html
- 加入のための IAM 権限は `pricingplanmanager:CreateSubscription` など。Free は承認の権限（`ApprovePaidSubscription`）なしで有効になる（同上）。
- 実機で確認すべき点: このアカウントが「AWS Free Tier を使用中」に当たらず加入できるか（**未確認**。既存の調査 `docs/research/anonymous-abuse-prevention.md` 3.4 と同じ論点）。加入できない場合、`create-subscription` がどのエラーを返すかも**未確認**。

### 1.2 1 アカウントで使える数と、使用量

| 項目 | Free プラン |
|---|---|
| 料金 | $0/月、超過料金なし |
| 1 アカウントあたり | Free は **3 つまで**（全プランで 100 まで）。引き上げ不可 |
| 1 プランあたり | ディストリビューション 1 つ、apex ドメイン 1 つ |
| 月の使用量の目安 | リクエスト 100 万、データ転送 100GB |
| 超えたとき | 課金はされない。1 回目の急増（目安の 3 倍まで）はその月は影響なし。2〜3 か月以上続けて大きく超えると、配信が調整される（遠いエッジから配信されるなど） |
| 使用量に数えないもの | WAF でブロックしたリクエストと、ブロックした DDoS |
| 通知 | 50%・80%・100% に達するとメールが届く |

出典: https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/flat-rate-pricing-plan.html

- dev と prod の決定（prod の画像用と API 用で 2 つ使い、dev は従量課金）は、3 つの上限に収まる。
- 「apex ドメイン 1 つ」は `sekirepo.com` を指すので、`api.sekirepo.com` と `img.sekirepo.com` は別のプランでも同じ apex に属する。プランごとに 1 つという意味で、問題にならない見込み（ドキュメントは「each plan covers one CloudFront distribution with up to one apex (root) domain」とだけ書いている。複数のプランが同じ apex を使えるかの明記はなく、**未確認**）。

### 1.3 WAF とキャッシュまわりで Free プランに含まれるもの・含まれないもの

| 機能 | Free | 補足 |
|---|---|---|
| WAF（Web ACL）の料金 | 含まれる | Web ACL、カスタムルール、AWS マネージドルール、Web ACL のリクエスト料金はプランに含まれる |
| WAF のルール数 | **5 個** | 「custom rules and AWS Managed Rules」を合わせた数 |
| IP 単位のレート制限 | あり | |
| 国・地域でのブロック | あり | |
| WAF が通したリクエストへのヘッダー追加（Header Insertion） | あり | |
| ヘッダーの値で判定するルール | **なし**（Pro 以上） | |
| 正規表現のルール | なし（Business 以上） | |
| CAPTCHA | なし（Pro 以上） | |
| Bot Control | なし（Business 以上） | |
| WAF の検査対象のボディ | 16KB まで | |
| アクセスログ・WAF のログ | **なし**（Pro 以上） | Free ではログが取れない |
| Rule Groups（自作のルールグループ） | 使えない（全プラン） | 個別のルールで書く |
| マネージドのキャッシュポリシー（既定のキャッシュ） | あり | |
| **自作のキャッシュポリシー** | **なし**（Business 以上） | |
| マネージドのオリジンリクエストポリシー | あり | `AllViewerExceptHostHeader` など |
| **自作のオリジンリクエストポリシー** | **なし**（Business 以上） | |
| マネージドのレスポンスヘッダーポリシー | あり | |
| 自作のレスポンスヘッダーポリシー | なし（Business 以上） | |
| キャッシュビヘイビアの数 | **5** | |
| OAC（S3 を非公開にして CloudFront だけに見せる） | あり | 画像配信で使う |
| CloudFront Functions | あり | Lambda@Edge も使えるが従量課金 |
| 無料の TLS 証明書（ACM） | あり | |

出典: https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/flat-rate-pricing-plan.html （Features by pricing plan tier、Unsupported features）

- WAF のルールの例: PricingPlanManager のガイドは、コンソールのワンクリック保護に相当するものとして `AWSManagedRulesCommonRuleSet`・`AWSManagedRulesAmazonIpReputationList`・`AWSManagedRulesKnownBadInputsRuleSet` の 3 つを入れる例を載せている。これに IP 単位のレート制限を足すと 4 個で、5 個に収まる。
  出典: https://docs.aws.amazon.com/PricingPlanManager/latest/UserGuide/getting-started-pricingplanmanager-api.html
- レート制限（rate-based rule）の設定値: 評価する期間は 60・120・300（既定）・600 秒から選ぶ。上限の最小値は 10。正確に上限ちょうどで止まる保証はない。集計のキーに「ヘッダーの IP（例: `X-Forwarded-For`）」も選べるが、CloudFront で受けるなら接続元の IP（＝利用者）で集計すればよい。
  出典: https://docs.aws.amazon.com/waf/latest/developerguide/waf-rule-statement-type-rate-based-high-level-settings.html
  - Free プランの機能表は「5 分あたりのリクエスト数」と書いている。評価期間を 5 分以外にできるかは**未確認**。
- Terraform: Web ACL は `aws_wafv2_web_acl`（`scope = "CLOUDFRONT"`、us-east-1 のプロバイダーで作る）、ディストリビューションには `web_acl_id = aws_wafv2_web_acl.x.arn` で関連付ける。
  出典: https://github.com/hashicorp/terraform-provider-aws/blob/v6.70.0/website/docs/r/cloudfront_distribution.html.markdown （`web_acl_id`）
- **注意（ADR 0005 との関係）**: 「CloudFront から秘密のヘッダーを送る」は、ディストリビューションのオリジンの設定（`origin` の `custom_header`）で書く。これはオリジンリクエストポリシーとは別の設定だが、Free プランで使えるかは機能表にも非対応機能の一覧にも書かれておらず、**未確認**。使えなかった場合の代わりに、Free に含まれる WAF の Header Insertion（WAF を通ったリクエストにヘッダーを足す。ヘッダー名には `x-amzn-waf-` が前に付く）がある（Header Insertion のヘッダー名の付き方は WAF の一般仕様。Free プランで同じかは**未確認**）。

### 1.4 料金面のおまけ

- プランには、そのディストリビューションの CloudFront 料金、WAF、アクセスログと WAF ログの CloudWatch Logs 取り込み（Free はログ自体がない）、プランに付けた Route 53 のホストゾーン（月額料金・レコード・クエリ。Free はレコード 50 個まで、ALIAS 以外のクエリは月 100 万まで）が含まれる。
- S3 Standard のストレージ料金を相殺するクレジットが Free でも月 5GB 分付く（CloudFront のオリジンかどうかに関係なく、アカウント全体に効く）。
- API Gateway や S3 から CloudFront へのデータ転送は無料。
- 出典: https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/flat-rate-pricing-plan.html
- DNS は Cloudflare に決まっているが、「Route 53 のホストゾーンをプランに付ければ月 $0.50 がプランに含まれる」という選択肢がある、ということは事実として記録しておく（ホストゾーンは、プランのディストリビューションのドメインを含み、同じアカウントにあることが条件。超過したときは従量課金に戻される場合がある）。

---

## 2. CloudFront → API Gateway HTTP API の構成

### 2.1 `execute-api` エンドポイントを無効にする方法

- HTTP API は、既定の `https://{api_id}.execute-api.{region}.amazonaws.com` を無効にできる。目的は「**カスタムドメイン経由でしか呼べないようにする**」こと。無効にするとすべてのステージに効く。自動デプロイが有効なら再デプロイは不要。
  - CLI: `aws apigatewayv2 update-api --api-id <id> --disable-execute-api-endpoint`
  - 出典: https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-disable-default-endpoint.html
- Terraform: `aws_apigatewayv2_api` の `disable_execute_api_endpoint = true`。
  出典: https://github.com/hashicorp/terraform-provider-aws/blob/v6.70.0/website/docs/r/apigatewayv2_api.html.markdown
- つまり、`execute-api` を無効にすると **CloudFront のオリジンにも `execute-api` のホスト名は使えなくなり、API Gateway のカスタムドメインをオリジンにする必要がある**（上の仕様から言えること）。

### 2.2 オリジンにカスタムドメインを使う場合の形

- HTTP API のカスタムドメイン（`aws_apigatewayv2_domain_name`）は `endpoint_type = "REGIONAL"` だけ。証明書は ACM のもの（`certificate_arn`）を指定する。
  出典: https://github.com/hashicorp/terraform-provider-aws/blob/v6.70.0/website/docs/r/apigatewayv2_domain_name.html.markdown
  - リージョンのエンドポイントなので、証明書は API と同じリージョン（東京）の ACM で発行する必要がある（API Gateway の一般仕様。今回この点の一次情報のページは開いておらず、**要確認**）。
- マネージドのオリジンリクエストポリシー `AllViewerExceptHostHeader`（ID `b689b0a8-53d0-40ab-baf2-68738e2966ac`）は「API Gateway・Lambda 関数 URL・Lambda Web Function のオリジン向け」と明記されている。利用者の `Host` ヘッダーを送らず、**オリジンのドメイン名を `Host` に入れて**送る。それ以外のヘッダー・Cookie・クエリ文字列はすべて送る。
  出典: https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/using-managed-origin-request-policies.html
- 以上から、Free プラン（自作のオリジンリクエストポリシーが使えない）で `execute-api` を無効にする構成は次の形になる（公式の記述を組み合わせた推論。**実機で確認**が必要）:

  ```text
  利用者 ──https──▶ api.sekirepo.com（CloudFront。証明書は us-east-1）
                         │ オリジン: <オリジン用のホスト名>（例: api-origin.sekirepo.com）
                         │ Host: <オリジン用のホスト名>（AllViewerExceptHostHeader が入れる）
                         ▼
                   API Gateway のカスタムドメイン <オリジン用のホスト名>（REGIONAL。証明書は東京）
                         │ Cloudflare の CNAME で d-xxxx.execute-api.ap-northeast-1.amazonaws.com を指す
                         ▼
                   HTTP API（execute-api は無効）→ Lambda
  ```

  - オリジン用のホスト名を、API Gateway が割り当てる `d-xxxx.execute-api...` そのものにすると、`Host` がカスタムドメイン名と一致しないので 403 になると考えられる（**未確認**）。
  - 参考（re:Post の Knowledge Center。今回は本文を取得できず、検索結果の要約だけを確認）: 「CloudFront 以外からのアクセスを止めるには、API Gateway の実行 URL を無効にし、カスタムドメインを作って、その API Gateway のターゲットドメイン名を CloudFront のオリジンにする」と書かれている。この記事は Host ヘッダーを転送する設定を前提にしているので、Free プランのマネージドポリシーだけで同じことができるかは**未確認**。
    出典: https://repost.aws/knowledge-center/api-gateway-cloudfront-distribution
  - 別の形として「API Gateway のカスタムドメインも `api.sekirepo.com` にして、マネージドの `AllViewer`（Host を含めてすべて送る）を使う」もありうる。この場合、オリジンには `d-xxxx...` を指定し、TLS の検証は Host（`api.sekirepo.com`）で行われる想定だが、CloudFront が Host を転送したときの証明書の検証の仕様は今回確認しておらず、**未確認**。
- 費用: HTTP API のカスタムドメインの追加料金や ACM の公開証明書の料金は、今回の一次情報の範囲では確認していない（ACM の公開証明書は無料という理解が一般的だが、**要確認**）。
- 補足: `execute-api` を無効にしても防げるのは `execute-api` 経由の直接アクセスだけで、オリジン用のホスト名に直接来るリクエストは届く。ADR 0005 の「秘密のヘッダーを Lambda で確かめる」はこのために必要（1.3 の注意も参照）。HTTP API はリソースポリシーに対応していない（`docs/research/anonymous-abuse-prevention.md` 3.5）。
- API Gateway HTTP API の料金（Price List（東京）、2026-10-13）: 最初の 3 億リクエストまで **$1.29/100 万リクエスト**。このアカウントは従来型で 12 か月の無料枠が終わっているので、最初から課金される（`.scratch/seki-repo-replace/issues/01-aws-account-free-tier.md`）。

### 2.3 Free プランで API 用のディストリビューションを作るときの設定

- キャッシュ: 自作のキャッシュポリシーは使えないので、マネージドの `CachingDisabled` などを使う（Free の「Default caching rules」）。マネージドのキャッシュポリシーの一覧は今回開いておらず、名前と ID は**要確認**。
- オリジンリクエスト: `AllViewerExceptHostHeader`（2.2）。
- レガシーの `forwarded_values` は使わない（加入できなくなる。1.1）。
- 出典: https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/flat-rate-pricing-plan.html

---

## 3. CloudFront 経由で Lambda に届く、利用者の IP アドレス

### 3.1 候補になるヘッダーと仕様

| 取り出し元 | 中身 | 偽装 |
|---|---|---|
| `CloudFront-Viewer-Address` | 利用者の IP とポート（例: `198.51.100.10:46532`）。CloudFront が付ける。オリジンリクエストポリシーで追加でき、キャッシュポリシーには入れられない | CloudFront が自分で決めた値。利用者が同名のヘッダーを送ったときに上書きされるかの明記はなく**未確認**（CloudFront が付けるヘッダーなので上書きされる見込み） |
| `X-Forwarded-For` | 利用者が送った値があればその**末尾に**、CloudFront が TCP 接続から得た IP を足す。API Gateway なども、さらに末尾に自分が受けた接続元（CloudFront のエッジ）の IP を足すことがある | **先頭側は利用者が自由に書ける**。使うなら「末尾から何番目」を固定で数える必要がある |
| HTTP API の `requestContext.http.sourceIp`（payload format 2.0） | API Gateway が受けた接続元の IP | CloudFront 経由のときは CloudFront のエッジの IP になる見込み（**未確認**） |

出典:
- `CloudFront-Viewer-Address`: https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/adding-cloudfront-headers.html
- `X-Forwarded-For`: https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/RequestAndResponseBehaviorCustomOrigin.html （Client IP addresses）
- `sourceIp`: https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-develop-integrations-lambda.html

- 例（`X-Forwarded-For`）: 利用者が `X-Forwarded-For: 192.0.2.4,192.0.2.3` を付けて送り、CloudFront が見た接続元が `192.0.2.2` なら、オリジンには `X-Forwarded-For: 192.0.2.4,192.0.2.3,192.0.2.2` が届く。`192.0.2.4` を信じると偽装される。
- `X-Forwarded-For` には IPv4 と IPv6 の両方が入る。IPv6 は標準の IP のパーサーで読むよう書かれている（同上）。
- `AllViewerExceptHostHeader` は「HTTP のプロトコル・バージョン、TLS のバージョン、デバイスの種類、**ビューワーの位置**の CloudFront ヘッダー」を含むと書かれている。`CloudFront-Viewer-Address` はドキュメント上「Viewer location headers」の 1 つに分類されているので、このポリシーで届く見込み。ただしポリシーの説明はヘッダー名を列挙していないので、**実機で確認**が必要（`AllViewerAndCloudFrontHeaders-2022-06` は `CloudFront-Viewer-Address` を名前で列挙している）。
  出典: https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/using-managed-origin-request-policies.html
- HTTP API の payload format 2.0 では、ヘッダー名は**すべて小文字**になり、同じ名前のヘッダーはカンマでつながる。Go では `cloudfront-viewer-address` で読む（アダプタで `http.Request` に変換したあとは `Header.Get` が大文字小文字を区別しないので、どちらでもよい）。
  出典: https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-develop-integrations-lambda.html

### 3.2 偽装されない取り出し方（事実から言えること）

1. まず秘密のヘッダー（ADR 0005）を確かめ、CloudFront を通ったリクエストだけを受け付ける。こうしないと、オリジン用のホスト名に直接来たリクエストが `CloudFront-Viewer-Address` を自由に書ける。
2. IP は `CloudFront-Viewer-Address` から取り、末尾の `:ポート` を外す。IPv6 のとき括弧が付くかなど値の正確な形は**未確認**なので、「最後の `:` より前」を取り、`net/netip` の `ParseAddr` で検証する、などを実機の値で決める。
3. `X-Forwarded-For` の先頭や `sourceIp` は使わない。
4. dev も従量課金の CloudFront を前に置くので、取り出し方は dev と prod で同じにできる（dev のディストリビューションでも同じオリジンリクエストポリシーを使う前提）。ローカル（`go run`）では CloudFront がないので、ローカル用の取り出し方（接続元の IP）に切り替える仕組みが要る。

---

## 4. 普段の作業の AWS 認証

### 4.1 比較

| | `aws login` | IAM Identity Center | IAM ユーザーのアクセスキー |
|---|---|---|---|
| 何か | コンソールにログインするのと同じ認証（ルート・IAM ユーザー・フェデレーション）から、CLI 用の一時的な認証情報を作る | AWS の SSO サービス。ユーザーを作り、「権限セット」で AWS アカウントにログインさせる | 長期の固定のキー |
| 費用 | 無料（料金の記述なし。認証機能のため） | 「no extra charge」 | 無料 |
| 前提 | AWS CLI **2.32.0 以上**。IAM ユーザーなら `SignInLocalDevelopmentAccess` 管理ポリシーが必要（ルートは不要） | AWS アカウントへのアクセスに使うには、**AWS Organizations の管理アカウントで有効にした「組織インスタンス」**が必要。単独のアカウントで有効にする「アカウントインスタンス」では、AWS アカウントへのシングルサインオンも権限セットも使えない | なし |
| 有効期間 | CLI と SDK が 15 分ごとに自動で更新し、最長 12 時間（IAM のセッション時間の上限まで） | 権限セットのセッション時間による（今回は未調査） | 無期限（漏れたら終わり） |
| 保存場所 | `~/.aws/login/cache` | `~/.aws/sso/cache`（今回は未調査） | `~/.aws/credentials` |

出典:
- `aws login`: https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sign-in.html
- Identity Center のインスタンス: https://docs.aws.amazon.com/singlesignon/latest/userguide/identity-center-instances.html
- Identity Center の料金と Organizations: https://aws.amazon.com/iam/identity-center/faqs/

- 新しい用語の補足:
  - **AWS Organizations**: 複数の AWS アカウントをまとめて管理する無料のサービス。今のアカウントで Organizations を有効にすると、このアカウントが「管理アカウント」になる。
  - **権限セット**: Identity Center で「このユーザーにはこのアカウントでこの権限」を決めるテンプレート。中身は IAM ロールとして各アカウントに作られる。

### 4.2 Terraform・AWS CLI からの使い方

- `aws login --profile <名前>` を実行すると、`~/.aws/config` に次のようなプロファイルができる。

  ```ini
  [profile sekirepo]
  login_session = arn:aws:iam::<アカウントID>:user/<ユーザー名>
  region = ap-northeast-1
  ```

  以後は `--profile` か `AWS_PROFILE` で使う。古い SDK やツール向けには、`credential_process = aws configure export-credentials --profile <名前> --format process` を書いた別のプロファイルを用意する回避策がある。
  出典: https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sign-in.html
- **Terraform AWS プロバイダー**: 「`aws login` の認証情報を直接使いたい」という Issue に対し、メンテナーが「**v6.23.0 以上**で動いている」と回答している（2025-12-04）。CHANGELOG にはこの項目の明記はない。
  出典: https://github.com/hashicorp/terraform-provider-aws/issues/45316
- **Terraform の S3 backend**（state の保存先。Terraform 本体に組み込み）: 当初は `aws login` の認証情報を読めず `terraform init` が失敗した。**Terraform 1.15.0（2026-04-29）**で「backend/s3: Support authentication via `aws login`」が入った。
  出典: https://github.com/hashicorp/terraform/blob/v1.15/CHANGELOG.md 、https://github.com/hashicorp/terraform/issues/37976
- **既知の問題（2026-10-26 時点で Open）**: `login_session` のプロファイルを `source_profile` にして別のロールを引き受けるプロファイル（ロールの連鎖）は、AWS CLI では動くが、Terraform のプロバイダーと S3 backend では `failed to load assume role` で失敗する。回避策は `credential_process` を使うプロファイルにすること。
  出典: https://github.com/hashicorp/terraform-provider-aws/issues/45817
- IAM Identity Center の場合は `aws configure sso` でプロファイルを作り、`aws sso login` でログインする（CLI の手順は https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sso.html 。今回は本文を開いていない）。Terraform プロバイダーは SSO の認証情報に以前から対応している（Issue #45316 の本文で「#10851 の解決後、AWS SSO の認証情報に対応している」と言及）。
- 現状（`.scratch/seki-repo-replace/issues/01-aws-account-free-tier.md`）: ルートユーザーの `aws login` だけで点検しており、IAM ユーザーは 0 人。ルートユーザーで日常の作業をするのは AWS のベストプラクティスに反する（IAM のベストプラクティスのページは今回開いておらず、出典は**未確認**）。`aws login` を続けるなら、管理用の IAM ユーザー（`SignInLocalDevelopmentAccess` を付ける）を作って、そのユーザーで `aws login` する形になる。

---

## 5. Terraform での Lambda（Go・arm64・`provided.al2023`）のデプロイ

### 5.1 zip の作り方

- Go は OS だけのランタイム（`provided` ファミリー）を使う。実行ファイルの名前は **`bootstrap`** にし、zip の**ルート**に置く。ハンドラー名は何でもよい。
- arm64 向けのビルド:

  ```sh
  GOOS=linux GOARCH=arm64 CGO_ENABLED=0 go build -tags lambda.norpc -o bootstrap main.go
  zip function.zip bootstrap
  ```

  - `lambda.norpc` タグは、廃止された Go 1.x ランタイム用の RPC 部分を外してサイズを減らす（任意）。
  - `CGO_ENABLED=0` は、Lambda とビルドする機械で C ライブラリの版が違っても動くようにする（任意だが付けるのが無難）。
- zip の上限は展開後 250MB。直接アップロードは 50MB まで（それより大きいときは S3 経由）。
- Lambda は実行ファイルに 755 のパーミッションが必要。
- 出典: https://docs.aws.amazon.com/lambda/latest/dg/golang-package.html

### 5.2 Terraform での書き方とコードの更新の検知

- `aws_lambda_function` の公式の例は、`archive_file` データソースで zip を作り、`code_sha256` に zip の SHA-256（Base64）を渡す形。

  ```hcl
  data "archive_file" "api" {
    type        = "zip"
    source_file = "${path.module}/build/api/bootstrap"
    output_path = "${path.module}/build/api/function.zip"
  }

  resource "aws_lambda_function" "api" {
    function_name = "..."
    role          = aws_iam_role.api.arn
    runtime       = "provided.al2023"
    handler       = "bootstrap"
    architectures = ["arm64"]
    filename      = data.archive_file.api.output_path
    code_sha256   = data.archive_file.api.output_base64sha256
  }
  ```

- 更新の検知に使える引数は 2 つ:
  - `code_sha256`: zip の SHA-256 を Base64 にしたもの。Lambda が返す `CodeSha256` と同じ計算方法なので、**Terraform の外でコードが変わった場合も差分として検知できる**。
  - `source_code_hash`: プロバイダーの中だけで比べる任意のハッシュ。Terraform の外での変更は検知しない。
- `architectures` の既定は `["x86_64"]`。arm64 は明示する。
- 出典: https://github.com/hashicorp/terraform-provider-aws/blob/v6.70.0/website/docs/r/lambda_function.html.markdown
- 注意（事実から言えること）: Go のビルドは同じソースでも、ビルドする環境やフラグ（`-trimpath`、`-buildvcs` など）でバイナリが変わりうる。zip のハッシュで検知する方式だと、CI とローカルでビルドすると毎回差分が出る可能性がある。`-trimpath` や `-buildvcs=false` を付けて再現性を上げる、ビルドを CI に一本化する、などを決めておく（どの組み合わせでバイナリが一致するかは**未確認**）。

---

## 6. CloudWatch Logs の料金・保持期間・エラー通知

### 6.1 料金と無料枠

| 項目 | 東京の料金 | 出典 |
|---|---|---|
| ログの取り込み（Standard クラス、Lambda 以外の自前のログ） | $0.76/GB | Price List（東京、2026-10-07） |
| Lambda のログの取り込み（vended logs の段階料金） | 最初の 10TB は $0.76/GB、以降 $0.38 → $0.152 → $0.076 | 同上、What's New（2025-05-01） |
| ログの保存 | $0.033/GB-月 | 同上 |
| Logs Insights のスキャン | $0.0076/GB | 同上 |
| 標準のアラーム | $0.10/アラームのメトリクス/月 | 同上 |
| カスタムメトリクス | 最初の 1 万個は $0.30/メトリクス/月 | 同上 |

- **無料枠（Always Free）**: ログは「取り込み・アーカイブ保存・Logs Insights のスキャン」を**合わせて月 5GB**、カスタムメトリクス 10 個、アラーム 10 個、ダッシュボード 3 個、Live Tail 1,800 分。
  出典: https://aws.amazon.com/cloudwatch/pricing/
- 2025-05-01 から、Lambda のログは段階料金になり、送り先に S3 と Data Firehose も選べるようになった。
  出典: https://aws.amazon.com/about-aws/whats-new/2025/05/amazon-cloudwatch-tiered-pricing-additional-destinations-aws-lambda-logs/

### 6.2 保持期間の設定

- CloudWatch Logs のロググループは、**既定では無期限に保存される**（コンソールの表示は「Never Expire」）。保持期間を過ぎたログは通常 72 時間以内に削除され、削除待ちの間も保存料金には数えない。
  出典: https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/Working-with-log-groups-and-streams.html
- Terraform: `aws_cloudwatch_log_group` の `retention_in_days`（0 は無期限）。Lambda のロググループは、Lambda が自動で作る前に Terraform で `/aws/lambda/<関数名>` を作っておくか、`aws_lambda_function` の `logging_config` で自分で作ったロググループを指定する（プロバイダーのドキュメントの例は、`logging_config` と `depends_on = [aws_cloudwatch_log_group.example]` を組み合わせている）。
  出典: https://github.com/hashicorp/terraform-provider-aws/blob/v6.70.0/website/docs/r/cloudwatch_log_group.html.markdown 、https://github.com/hashicorp/terraform-provider-aws/blob/v6.70.0/website/docs/r/lambda_function.html.markdown
- `log_group_class` は `STANDARD`・`INFREQUENT_ACCESS`・`DELIVERY` から選べる（`DELIVERY` は保持期間が 2 日に固定される）。各クラスで使える機能の違い（メトリクスフィルターが使えるかなど）は今回確認しておらず、**未確認**。

### 6.3 エラーを通知する安い方法

| 方法 | 仕組み | 費用（無料枠を除く） |
|---|---|---|
| A. Lambda の `Errors` メトリクスにアラーム | Lambda が標準で出すメトリクス（関数が失敗した回数）にアラームを付け、SNS に送る | アラーム 1 個 $0.10/月（無料枠 10 個に収まる）。メトリクス自体は AWS の標準メトリクス |
| B. メトリクスフィルター + アラーム | ログの中の `"level":"ERROR"` などを数えるメトリクスフィルターを作り、それにアラームを付ける | フィルターが作るメトリクスはカスタムメトリクス扱い（無料枠 10 個、超えると $0.30/月）＋アラーム |
| 通知先: SNS のメール | アラームの通知先に SNS のトピックを指定し、メールで購読する | 最初の 1,000 通/月は無料、以降 $2.00/10 万通（Price List（東京）、2026-09-15）。API リクエストは月 100 万まで無料 |

- Lambda のアダプタ（ADR 0004）は Go のパニックや 5xx を返しても、関数としては正常終了する場合がある。その場合 `Errors` メトリクスには数えられないので、アプリのエラーを拾うには B が要る（Lambda の `Errors` の定義は今回開いておらず、**要確認**）。
- メトリクスフィルターの料金をフィルター単位で取るという記述は、料金ページの今回読んだ範囲にはなかった（**未確認**）。
- Terraform: `aws_cloudwatch_log_metric_filter`、`aws_cloudwatch_metric_alarm`、`aws_sns_topic`、`aws_sns_topic_subscription`（`protocol = "email"`）。**メールの購読は受信者が確認リンクを押すまで保留**で、保留中のものは Terraform から削除できない（destroy しても state から消えるだけで AWS には残る。トピックを消せば購読も消える）。
  出典: https://github.com/hashicorp/terraform-provider-aws/blob/v6.70.0/website/docs/r/sns_topic_subscription.html.markdown

---

## 7. 秘密情報の置き場所

### 7.1 費用

| 置き場所 | 費用 | 制約 |
|---|---|---|
| SSM Parameter Store（標準パラメータ） | **無料**（保存も、標準スループットの API 呼び出しも） | 1 アカウント・1 リージョンに 1 万個まで、値は 4KB まで、パラメータポリシー（有効期限など）なし |
| SSM Parameter Store（アドバンスト） | $0.05/パラメータ/月、API 1 万回で $0.05 | 8KB まで。標準に戻せない |
| SSM Parameter Store（高スループット） | 標準・アドバンストとも API 1 万回で $0.05 | |
| Secrets Manager | $0.40/シークレット/月、API 1 万回で $0.05 | 自動ローテーションなどがある。新規アカウント向けの無料プラン（作成後 6 か月）はこのアカウントには当たらない（2024-12 作成） |
| Lambda の環境変数 | 無料。保存時は AWS マネージドキー（KMS）で必ず暗号化され、このキーの料金はかからない | 関数の設定を読める人には値が見える |

出典:
- Parameter Store の料金: https://aws.amazon.com/systems-manager/pricing/ 、Price List（東京、`AWSSystemsManager`、2026-10-08）
- Parameter Store の階層: https://docs.aws.amazon.com/systems-manager/latest/userguide/parameter-store-advanced-parameters.html
- Secrets Manager の料金: https://aws.amazon.com/secrets-manager/pricing/ 、Price List（東京、`AWSSecretsManager`、2026-09-11）
- Lambda の環境変数: https://docs.aws.amazon.com/lambda/latest/dg/configuration-envvars-encryption.html

- `SecureString`（KMS で暗号化したパラメータ）を AWS マネージドキー（`aws/ssm`）で使う場合の KMS の API 料金・無料枠は、今回確認しておらず**未確認**。
- Lambda のドキュメントは「DB のセキュリティを上げるため、DB の認証情報は環境変数でなく Secrets Manager に置くことを勧める」と書いている（同上）。Parameter Store のドキュメントも、ローテーション・アカウントをまたぐ共有・細かい監査が要る認証情報には Secrets Manager を勧めている（7.2 の出典）。

### 7.2 Lambda からの読み方

- **起動時に SDK で読む**: Go の AWS SDK v2 で `ssm:GetParameter`（`SecureString` なら `kms:Decrypt` も）を呼ぶ。Lambda の実行環境が使い回される間は、読み込んだ値をメモリに持っておける（一般的な Lambda の作り方。一次情報は未確認）。
- **AWS Parameters and Secrets Lambda Extension**（Lambda レイヤーとして足す公式の拡張）: 関数の中から `http://localhost:2773/systemsmanager/parameters/get?name=...&withDecryption=true` に、ヘッダー `X-Aws-Parameters-Secrets-Token`（関数のセッショントークン）を付けて GET する。拡張が値をキャッシュする（TTL は既定 300 秒、最大 300 秒）。arm64 版があり、東京の ARN は `arn:aws:lambda:ap-northeast-1:133490724326:layer:AWS-Parameters-and-Secrets-Lambda-Extension-Arm64:218`（2026-10-21 更新）。拡張自体の料金の記述はない。
  出典: https://docs.aws.amazon.com/systems-manager/latest/userguide/ps-integration-lambda-extensions.html
- **環境変数**: Terraform の `aws_lambda_function` の `environment` に書けば、関数からは `os.Getenv` で読める。

### 7.3 Terraform で値を書くときの注意

- `aws_ssm_parameter` の `value` を使うと、**`SecureString` の値も state に平文で残る**。`value_wo`（Write-Only。Terraform **1.11.0 以上**）を使えば state に保存されない。値を変えるときは `value_wo_version` を変える。
  出典: https://github.com/hashicorp/terraform-provider-aws/blob/v6.70.0/website/docs/r/ssm_parameter.html.markdown
- `aws_secretsmanager_secret_version` にも `secret_string_wo` がある（同じく Terraform 1.11.0 以上）。
  出典: https://github.com/hashicorp/terraform-provider-aws/blob/v6.70.0/website/docs/r/secretsmanager_secret_version.html.markdown
- Lambda の環境変数に Terraform で秘密を入れると、その値は state に入る（`aws_lambda_function` の `environment` に Write-Only 版があるかは今回確認しておらず、**未確認**）。state の S3 バケットは暗号化しているが、state を読める人には見える。

---

## 8. 予算アラート（AWS Budgets）

- 予算の監視と通知は**無料**（"You can monitor and receive notifications on your budgets free of charge."）。
- アクション付きの予算（超えたときに IAM ポリシーを付けるなど、自動で何かをする予算）は**最初の 2 つが無料**、以降 1 つ $0.10/日。
- Budget Reports（定期レポートの配信）は 1 回 $0.01。
- メール・SNS で通知したときの SNS 側の料金については料金ページに記述がない（メールの通知先を直接指定するなら SNS を使わない）。
- 出典: https://aws.amazon.com/aws-cost-management/aws-budgets/pricing/
- Terraform: `aws_budgets_budget` で `limit_amount`・`time_unit = "MONTHLY"` と `notification` ブロック（`notification_type` は `ACTUAL` / `FORECASTED`、`subscriber_email_addresses` にメールアドレスを直接書ける）を指定する。
  出典: https://github.com/hashicorp/terraform-provider-aws/blob/v6.70.0/website/docs/r/budgets_budget.html.markdown
- 「最初の AWS リソースを作る前に設定する」という方針（`.scratch/seki-repo-replace/issues/01-aws-account-free-tier.md`）なので、Terraform の bootstrap に含めるか、手で先に作るかを決める。

---

## 参考: 東京リージョンの主な単価（Price List、2026-10 時点）

| サービス | 項目 | 単価 | 無料枠 |
|---|---|---|---|
| Lambda（arm64） | リクエスト | $0.20/100 万 | 月 100 万リクエスト・40 万 GB 秒（Always Free） |
| Lambda（arm64） | 実行時間 | $0.0000133334/GB 秒（最初の 75 億 GB 秒） | 同上 |
| API Gateway HTTP API | リクエスト | $1.29/100 万（最初の 3 億） | このアカウントはなし |
| CloudWatch Logs | 取り込み / 保存 | $0.76/GB / $0.033/GB-月 | 合わせて月 5GB |
| SNS | メール | $2.00/10 万通 | 月 1,000 通 |
| Secrets Manager | シークレット | $0.40/月 | なし |
| SSM Parameter Store | 標準パラメータ | 無料 | — |

出典: Price List（東京）の `AWSLambda`（2026-10-22）、`AmazonApiGateway`（2026-10-13）、`AmazonCloudWatch`（2026-10-07）、`AmazonSNS`（2026-09-15）、`AWSSecretsManager`（2026-09-11）、`AWSSystemsManager`（2026-10-08）。Lambda の無料枠の行は `Global-Request`（Requests Free Tier - 1,000,000 Requests）。

---

## 設計判断への示唆（事実から言えること。決定は後の grilling で行う）

- **定額制 Free プランは Terraform に載せられる**ので、「加入だけ CLI で手作業」にする必要はない。必要なプロバイダーは 6.69.0 以上。ディストリビューション・Web ACL・subscription の 3 つをモジュールにまとめ、dev は subscription と Web ACL を作らない（`count` などで切り替える）形が考えられる。加入できるかどうか（アカウントの条件）は最初の apply で分かる。
- Free プランでは**自作のポリシーが使えない**ので、API 用のディストリビューションはマネージドの `CachingDisabled`（名前は要確認）と `AllViewerExceptHostHeader` の組み合わせが前提になる。秘密のヘッダーをオリジンの `custom_header` で付けられるかは、最初に確かめるべき点（使えなければ WAF の Header Insertion を検討）。
- `execute-api` を無効にするなら、**オリジン用のホスト名と東京の ACM 証明書がもう 1 つ要る**。DNS（Cloudflare）・証明書（`17-dns-and-certificates`）のチケットで、`api.sekirepo.com`（us-east-1）とオリジン用（ap-northeast-1）の 2 枚を扱う必要がある。無効にしない場合は、秘密のヘッダーだけで直接アクセスを弾くことになる。
- 利用者の IP は「秘密のヘッダーを確認 → `CloudFront-Viewer-Address` を読む」順にする。値の形（IPv6 を含む）と、`AllViewerExceptHostHeader` で本当に届くかは dev の実機で確認する。
- 作業の認証は、追加の仕組みなしで使える `aws login` が手軽。条件は「AWS CLI 2.32.0 以上・Terraform 1.15.0 以上・プロバイダー 6.23.0 以上」と「`source_profile` でのロールの連鎖を使わない」。Identity Center を使うには Organizations を有効にする必要があり、1 アカウントの個人開発では手間が増える。いずれにしてもルートユーザーでの日常作業はやめ、IAM ユーザー（またはロール）を用意することになる。
- Lambda は `archive_file` + `code_sha256` が公式の形。ビルドの再現性（`-trimpath`・`-buildvcs=false`）を決めておかないと、毎回差分が出る可能性がある。
- ログは**保持期間を必ず Terraform で指定**する（既定は無期限）。エラー通知は「`Errors` メトリクスのアラーム」と「メトリクスフィルター（アプリのエラー）」をそれぞれ 1〜2 個にすれば、アラーム 10 個・カスタムメトリクス 10 個の無料枠に収まる。通知は SNS のメール（月 1,000 通まで無料）。
- 秘密情報は、**SSM Parameter Store の標準パラメータ（無料）+ Terraform の `value_wo`** で、費用ゼロかつ state に値を残さない形にできる。Lambda からは起動時に SDK で読むか、公式の拡張を使う。Secrets Manager は 1 つ $0.40/月の固定費になる。
- 予算アラートは無料で、Terraform でメールの通知先を直接書ける。
- 実機で確認すべき**未確認**事項: このアカウントで定額制 Free プランに加入できるか / Free プランでオリジンの `custom_header` が使えるか / `AllViewerExceptHostHeader` で `CloudFront-Viewer-Address` が届くかとその値の形 / CloudFront 経由のときの `sourceIp` の値 / オリジン用のカスタムドメインに `AllViewerExceptHostHeader` でつながるか / 同じ apex の Free プランを複数作れるか / Free プランの rate-based rule の評価期間を変えられるか / `SecureString`（`aws/ssm`）の KMS の費用 / Lambda の `Errors` メトリクスにアダプタ経由の 5xx が数えられるか。

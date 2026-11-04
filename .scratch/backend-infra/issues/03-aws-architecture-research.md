# AWS 構成の調査

Type: research
Status: resolved（2026-10-26）
Blocked by:

## Question

インフラの判断に必要な AWS の事実を集める。前提：東京リージョン、ACM は us-east-1、固定費のかかるリソースは使わない、dev と prod の 2 環境（ADR 0005、[環境と Terraform state の戦略](../../seki-repo-replace/issues/09-environments-terraform-state.md)）。

- CloudFront の定額制 Free プラン：Terraform（AWS プロバイダー）で加入・設定できるか。できなければ CLI か管理画面か。1 アカウントで使える数、WAF の中身
- CloudFront → API Gateway HTTP API の構成：`execute-api` のエンドポイントを無効にする方法と、そのときのオリジンの指定（カスタムドメインを使うか）
- CloudFront 経由で Lambda に届く、利用者の IP アドレスが入るヘッダー（`CloudFront-Viewer-Address`、`X-Forwarded-For` など）と、偽装されない取り出し方
- 普段の作業の AWS 認証：IAM Identity Center と `aws login`（およびアクセスキー）の比較。費用、Terraform・AWS CLI からの使い方
- Terraform での Lambda（Go、arm64、`provided.al2023`）のデプロイの仕方（zip の作り方、コードの更新の検知）
- CloudWatch Logs の料金と無料枠、保持期間の設定、エラーを通知する安い方法（メトリクスフィルターとアラーム、SNS のメールなど）
- 秘密情報の置き場所：SSM Parameter Store（標準）、Secrets Manager、Lambda の環境変数の費用と、Lambda からの読み方
- 予算アラート（AWS Budgets）の無料の範囲

申し送り元：[匿名投稿の不正対策の決定](../../seki-repo-replace/issues/13-anonymous-abuse-prevention-decision.md)、[ドメインと DNS の構成](../../seki-repo-replace/issues/05-domain-dns.md)、[AWS アカウントと無料枠の条件の確認](../../seki-repo-replace/issues/01-aws-account-free-tier.md)

## Answer

調査結果：[AWS 構成の調査](../../../docs/research/aws-architecture.md)（2026-10-26、AWS 公式ドキュメント・料金・Price List API・What's New、Terraform AWS プロバイダーのドキュメントと CHANGELOG を根拠にした）

要約：定額制 Free プランは Terraform で加入できる（プロバイダー 6.69.0 以上）。ただし Free では自作のポリシーが使えず、`execute-api` を無効にするならオリジン用のカスタムドメインと東京の証明書がもう 1 つ要る。それ以外の論点は、無料か無料枠に収まる方法で組める。

- **CloudFront 定額制 Free プラン**：2026-09-03 に API と IaC での加入に対応し、Terraform は `aws_pricingplanmanager_subscription`（v6.69.0、2026-10-14）で加入できる（ディストリビューションと Web ACL を 1 つずつ指定し、destroy で解約）。1 アカウント 3 つまで、月 100 万リクエスト・100GB、超過料金なし。WAF のルールは 5 個まで（マネージドルールを含む）で、IP 単位のレート制限が使える。自作のキャッシュ・オリジンリクエスト・レスポンスヘッダーのポリシー、ヘッダーで判定する WAF ルール、ログは使えない。キャッシュビヘイビアは 5 個まで。
- **CloudFront → HTTP API**：`disable_execute_api_endpoint = true` で `execute-api` を無効にできる。無効にするとオリジンは API Gateway のカスタムドメイン（REGIONAL、東京の ACM）になり、マネージドの `AllViewerExceptHostHeader`（Host をオリジンのドメイン名にする）と組み合わせる形になる（Host の扱いは実機で確認）。オリジンの `custom_header`（秘密のヘッダー）が Free で使えるかは未確認で、代わりに WAF の Header Insertion がある。
- **利用者の IP**：`CloudFront-Viewer-Address`（`IP:ポート`、CloudFront が付ける）を、秘密のヘッダーを確かめたあとに読むのが安全。`X-Forwarded-For` は利用者の送った値の末尾に CloudFront が IP を足すので、先頭は偽装できる。`sourceIp` は CloudFront の IP になる見込み（未確認）。
- **作業の認証**：`aws login` は無料で、最長 12 時間。条件は CLI 2.32.0 以上・Terraform 1.15.0 以上（S3 backend）・プロバイダー 6.23.0 以上。`source_profile` でのロールの連鎖は Terraform では失敗する（Open の Issue）。Identity Center も無料だが、AWS アカウントへのログインに使うには Organizations の管理アカウントで有効にする必要がある。どちらでも、ルートでの日常作業をやめるには IAM ユーザー（またはロール）が要る。
- **Lambda のデプロイ**：`GOOS=linux GOARCH=arm64 CGO_ENABLED=0 go build -tags lambda.norpc -o bootstrap` で作った `bootstrap` を zip のルートに置く。Terraform では `archive_file` と `code_sha256 = output_base64sha256` を使う（Terraform の外での変更も検知できる）。ビルドの再現性を決めておかないと、毎回差分が出る可能性がある。
- **CloudWatch Logs**：東京の料金は取り込み $0.76/GB、保存 $0.033/GB-月。無料枠は取り込み・保存・スキャンを合わせて月 5GB、アラーム 10 個、カスタムメトリクス 10 個。既定は無期限保存なので、`retention_in_days` を Terraform で指定する。通知は「`Errors` メトリクスやメトリクスフィルターのアラーム → SNS のメール（月 1,000 通まで無料）」が最も安い。メールの購読は確認が済むまで Terraform から消せない。
- **秘密情報**：Parameter Store の標準パラメータは無料（1 万個・4KB まで）。Secrets Manager は 1 つ $0.40/月。Lambda の環境変数も無料だが、AWS は DB の認証情報には Secrets Manager を勧めている。`aws_ssm_parameter` の `value_wo`（Terraform 1.11 以上）を使えば、値が state に残らない。Lambda からは SDK で読むか、公式の拡張（arm64 版あり、キャッシュは最大 300 秒）で読む。
- **予算アラート**：AWS Budgets は監視と通知が無料（アクション付きの予算は 2 つまで無料、レポートは 1 回 $0.01）。`aws_budgets_budget` で通知先のメールを直接書ける。

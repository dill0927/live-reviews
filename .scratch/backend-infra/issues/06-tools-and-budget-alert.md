# ツールのインストールと予算アラート

Type: task（HITL）
Status: resolved
Blocked by:

## Question

試作と、以降のチケットの確認に必要な準備をする。

- Go（1.26 以上。「Go のライブラリの調査」より）・air・Terraform（1.15 以上。`aws login` を S3 backend で使う条件。「AWS 構成の調査」より）・AWS CLI（2.32.0 以上。同じく `aws login` の条件）をインストールし、バージョンを記録する
- AWS Budgets で予算アラートを作る（金額と通知先を決める）。試作で AWS にリソースを作る前に置く
- 予算アラートは、Terraform で管理し直すかどうかを「Terraform の構成」で決める。ここでは管理画面か CLI で作ってよい

申し送り元：[ローカル開発環境](../../seki-repo-replace/issues/12-local-dev-environment.md)、[AWS アカウントと無料枠の条件の確認](../../seki-repo-replace/issues/01-aws-account-free-tier.md)

## Answer

2026-10-26 に実施した。

- **ツール**：Go 1.27.3（Homebrew）、Terraform 1.17.0（`brew install hashicorp/tap/terraform`。Homebrew 本体からは外れている）、air v1.67.4（`go install github.com/air-verse/air@latest`。Homebrew の `air` は R のフォーマッターで別物）、AWS CLI 2.38.1（既存）。どれもバージョンの条件を満たす。`~/go/bin` を `~/.zshrc` の PATH に追加済み。
- **予算アラート**：管理画面で作成し、ルートの `aws login` と `aws budgets describe-*` で確認した。
  - 名前 `monthly-1usd`、COST、MONTHLY、固定額 $1.00（2026-10 から）
  - 通知：実績が 100% を超えたとき・予測が 100% を超えたとき。送り先はルートユーザーと同じ Gmail アドレス
  - 確認時点の実績は $0.00、予測は未算出（利用データがまだないため）。しばらくは実績の通知が頼り
  - Terraform で管理し直すかは「Terraform の構成」で決める
- **後続への申し送り**：プロファイル `sekirepo-root` にリージョンが設定されていないため、`aws login` は `--region ap-northeast-1` を付けないと失敗する（対話入力を求めるため）。プロファイルのリージョンの設定は「作業用の AWS 認証」で決める。zsh ではオプションを変数に入れても単語に分かれないので、`AWS_PROFILE`・`AWS_REGION` の環境変数で指定するとよい。

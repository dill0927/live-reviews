# 監視とログ

Type: grilling
Status: resolved
Blocked by: 03, 11

## Question

CloudWatch Logs の保持期間、エラーの通知先と通知の条件（Lambda のエラー、画像変換の失敗、5xx の急増など）、dev と prod での違いを決める。費用は無料枠の範囲に収める。
補足（「[Go のディレクトリとレイヤー構成](11-go-layout.md)」から）：Go は slog で JSON（`level` 付き）を出し、アクセスログは 1 リクエスト 1 行。Lambda のログ形式を JSON にすればレベルで絞り込める。Lambda Web Adapter 越しでリクエスト ID がログに付くかは、縦切り 1 で確かめる。

補足（「[認証と匿名投稿の守り](12-auth-and-abuse-prevention.md)」から）：秘密のヘッダーの不一致（403）と投稿数の制限（429）を、ログに出すか・通知するかを決める。

補足（「[画像のアップロードと変換の詳細](13-image-upload-details.md)」から）：画像変換の一時的な失敗（既定の再試行 2 回が尽きたもの）はアラームの対象にする。やり直しても直らない失敗（JPEG・PNG 以外、壊れている、5,000 万画素超え）は WARN のログで正常終了にするので、通知するかを決める。DLQ は作らない。

補足（「[秘密情報と設定値の置き場所](15-secrets-and-config.md)」から）：Parameter Store を読めないとき・必須の値が空のときは、API の Lambda が起動時に失敗して終了する。この初期化のエラーをアラームで拾えるかを決める。

補足（「[Terraform の構成](16-terraform-layout.md)」から）：モジュールは `api`・`images`・`cdn`。アラームや SNS をどのモジュール（またはルート）に置くかをここで決める。予算アラートは、通知先のメールアドレスがリポジトリに載るのを避けるため Terraform に入れなかった。SNS のメールの購読でも同じ問題があるので、アドレスの渡し方を決める。

補足（「[DNS の移行と証明書の計画](17-dns-and-certificates.md)」から）：prod の Auth のメールは Amazon SES（東京）で送る。バウンス率と苦情率が高くなるとアカウントが審査に戻されるので、これを見張るアラームを置くかを決める（しきい値は確認が必要）。

## Resolution（2026-11-02）

### 決めたこと

- **ログの保持期間**：prod 30 日・dev 7 日。Lambda のロググループ（`/aws/lambda/<関数名>`）は Terraform で作って `retention_in_days` を指定し、`logging_config` の `log_group` で結びつける（既定は無期限のため）。量は 1 リクエスト 1 行で約 0.5KB と少なく、無料枠（取り込み・保存・Logs Insights 合わせて月 5GB）に収まる見込みなので、期間は「何日前までさかのぼれれば十分か」で決めた。
- **ロググループのクラス**：Standard。Essentials（旧 Infrequent Access）では Live Tail とメトリクスフィルターが使えず、作ったあとにクラスを変えられない。量が少ないので料金の差はほぼない。
- **ログの形式とレベル**：Lambda の `log_format = "JSON"`。レベルの絞り込みは Go 側で行う。Terraform の `application_log_level`（prod は `INFO`、dev は `DEBUG`）を Lambda が `AWS_LAMBDA_LOG_LEVEL` で渡すので、Go はそれを読んで slog のレベルにする（ない場合＝ローカルは DEBUG）。Lambda が slog の大文字の `"INFO"` や `time` キーを正しく読むかは公式に書かれていないため、Lambda 側の絞り込みには頼らない。`system_log_level` は既定の INFO のまま（REPORT 行の `Max Memory Used` をメモリ設定の見直しに使う）。
- **API Gateway のアクセスログ**：出さない。Go のアクセスログ（1 リクエスト 1 行）とほぼ重なる。Go まで届かなかったもの（スロットリング）は `4xx`・`5xx` の回数として標準のメトリクスに残る。必要になったら prod だけ足す。
- **アラームは prod だけ**（5 個。無料枠はアカウント全体で 10 個）。dev は自分しか触らないので、ログだけにする。

  | # | メトリクス | 条件 | 拾うもの |
  |---|---|---|---|
  | 1 | API Gateway（HTTP API）の `5xx`（`ApiId`・`Stage`） | `Sum >= 1`／300 秒 | 利用者にエラーが見えたもの全部（Go の 500、Lambda の同時実行数の上限で拒否されたときの 500、落ちたときの 502） |
  | 2 | API の Lambda の `Errors` | `Sum >= 1`／300 秒 | 落ちた・タイムアウト・起動失敗（Parameter Store を読めないなど）。Go が 500 を返しただけなら数えない |
  | 3 | 画像変換の Lambda の `AsyncEventsDropped` | `Sum >= 1`／300 秒 | 再試行 2 回を使い切ってあきらめた画像。再試行で成功したものは数えない（`Errors` にしない理由） |
  | 4 | SES の `Reputation.BounceRate` | `>= 0.02`（2%） | 審査（5%）の手前。公式の FAQ で「2% 未満が望ましい」とされる値 |
  | 5 | SES の `Reputation.ComplaintRate` | `>= 0.0005`（0.05%） | 審査（0.1%）の手前 |

  - 1〜3 は `treat_missing_data = "notBreaching"`（アクセスがない時間はデータ点が出ないため。公式も「エラーのときだけデータが出るメトリクスには notBreaching」と勧めている）。4・5 は SES の手順どおり `ignore`。
  - 通知は ALARM になったときだけ（`ok_actions` は付けない）。条件が「5 分で 1 件」なので、OK はほぼ毎回 5 分後に届くだけになるため。
  - SES の率は期間で区切らず、AWS が決める「代表的な送信量」から計算される。送信数が少ないので 1 通で跳ねることがある。通知が来たら、宛先のアドレスや本文が迷惑メールに見えないかを確かめる。
- **通知しないもの**（ログに残すだけ）：画像の直らない失敗（WARN。フロントには `failed` が返る）、秘密のヘッダーの不一致の 403（WARN）、投稿数の制限の 429（アクセスログのステータスで足りるので別のログは出さない）。どれも仕組みが正しく働いた結果で、通知されてもやることがない。数は Logs Insights で数える。メトリクスフィルターは作らない。
- **Terraform の置き場所**：
  - SNS のトピックは `environments/prod` に直接書く（東京。アラームと同じリージョン）。
  - 1・2 は `modules/api`、3 は `modules/images` に置く。モジュールは `alarm_topic_arn`（既定 `null`）を受け取り、`null` ならアラームを作らない。prod だけがトピックの ARN を渡す。
  - 4・5 は SES と同じ `environments/prod` に直接書く。
- **通知先のメールアドレス**：SNS のメールの購読は Terraform で作らず、`aws sns subscribe` で 1 回だけ手で作る（宛先は予算アラートと同じアドレス）。アドレスがリポジトリにも state にも残らず、確認前の購読を Terraform から消せない癖も避けられる。手順は `infrastructure/README.md` に書く。
- **ADR**：書かない。どれもあとから簡単に変えられる。

### 根拠（2026-11-02 確認）

- Lambda のメトリクス（`Errors`・`AsyncEventsDropped`）：https://docs.aws.amazon.com/lambda/latest/dg/monitoring-metrics-types.html
- API Gateway が Lambda の呼び出しの拒否で 500、関数のエラーで 502 を返す：https://docs.aws.amazon.com/lambda/latest/dg/services-apigateway-errors.html
- HTTP API のメトリクス：https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-metrics.html
- SES の基準（バウンス 5% で審査・10% で停止の可能性、苦情 0.1% で審査・0.5% で停止の可能性、値は 0〜1）：https://docs.aws.amazon.com/ses/latest/dg/faqs-enforcement.html 、https://docs.aws.amazon.com/ses/latest/dg/reputationdashboard-cloudwatch-alarm.html
- `treat_missing_data`：https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/alarms-and-missing-data.html
- ロググループのクラス：https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CloudWatch_Logs_Log_Classes.html
- Lambda のログのレベル（Go・provided は `level` キーの JSON を読む、`AWS_LAMBDA_LOG_LEVEL`）：https://docs.aws.amazon.com/lambda/latest/dg/monitoring-cloudwatchlogs-log-level.html

### 縦切り 1 で確かめる（完了条件）

- 起動失敗が `Errors` に数えられるか（公式に明記がない）。dev で `SSM_PATH` をわざと間違えて、`Errors` が増えることを見る。数えられなければ、`INIT_REPORT` の失敗を拾う方法をそのとき決める。
- Lambda のログで、`AWS_LAMBDA_LOG_LEVEL` に合わせて DEBUG が消え、ERROR が残ること。
- Lambda Web Adapter 越しでリクエスト ID がログに付くか（「Go のディレクトリとレイヤー構成」からの持ち越し）。
- SES のメトリクスの名前空間（`AWS/SES` と思われるが公式の文字列は未確認）とディメンション。メールを一度も送っていないと名前空間が出ないので、SES の本番利用の申請のあとに確かめる。

# 秘密情報と設定値の置き場所

Type: grilling
Status: resolved
Blocked by: 03

## Question

API と画像変換の Lambda が使う秘密情報と設定値（DB の接続文字列と `sekirepo_api` のパスワード、IP をハッシュにする鍵、秘密のヘッダーの値、Turnstile の秘密鍵、Supabase の JWKS の URL など）を、どこに置き、どう渡し、どう入れ替えるかを決める。ローカルではどうするか、Terraform の state に秘密が残らないようにする方法も含む。

補足（「[エンドポイントの一覧](07-endpoint-list.md)」から）：退会（`DELETE /me`）で Go が Supabase Auth の管理 API を呼ぶので、その鍵が要る。

補足（「[認証と匿名投稿の守り](12-auth-and-abuse-prevention.md)」から）：Lambda に渡すのは、秘密のヘッダーの名前と値（CloudFront の `custom_header` にも同じ値）、IP の HMAC の鍵、JWKS の URL と `iss`。Turnstile の秘密鍵は Lambda には要らない（Supabase Auth の設定にだけ要る）。

補足（「[画像のアップロードと変換の詳細](13-image-upload-details.md)」から）：API の Lambda に渡す設定値に、バケット名 2 つ（アップロード用・配信用）と画像のドメイン（`img.sekirepo.com` など、レスポンスの `url` を組み立てる）が加わる。

補足（「[Supabase の設定の分け方と Auth の設定](14-supabase-config-and-auth.md)」から）：Supabase Auth の設定に使う秘密（Google と X の secret、Turnstile の秘密鍵、Resend の API キー）は `supabase/.env`（コミットしない）に置き、`config push` で送ると決まった。このチケットで扱うのは、Lambda に渡すもの（DB の接続文字列、HMAC の鍵、秘密のヘッダー、Supabase Auth の管理 API の鍵など）。

## Resolution（2026-11-02）

### 全体像

```
                    秘密（SecureString）                     秘密ではない値
Lambda（API） ◀── Parameter Store /sekirepo/<環境>/<環境変数名>   ◀── Terraform の environment
                   起動時に GetParametersByPath で 1 回読む          （ヘッダー名・JWKS・iss・バケット・画像ドメイン）
                   → 環境変数に入れ、あとはローカルと同じ処理

ローカル        ◀── backend/.env.local（コミットする。本物の秘密ではない）
```

### 決めたこと

- **秘密は Parameter Store の SecureString（標準・`aws/ssm` の鍵）に置く**。無料で、Terraform の `value_wo` を使えば state に残らない。Lambda の環境変数は、Terraform で書くと値が state に平文で残る（`aws_lambda_function` に write-only の引数はない）。Secrets Manager は 1 つ月 $0.40 で、4 つ × 2 環境で月 $1 の予算を超える。自動ローテーションはこの規模では要らないので取らなかった。AWS は DB の認証情報に Secrets Manager を勧めているが、あとから移すのは簡単なので ADR にはしない。
- **秘密ではない値は Lambda の環境変数**（Terraform の `environment`）。秘密のヘッダーの名前・JWKS の URL・`iss`・バケット名 2 つ・画像のドメイン。「state に入ってよい値だけが環境変数にある」と分ける。
- **秘密は 3 つ**：`DATABASE_URL`（接続文字列を丸ごと 1 つ。`postgresql://sekirepo_api.<ref>:<パスワード>@<プーラー>:6543/postgres`）、`IP_HASH_KEY`、`ORIGIN_VERIFY_VALUE`。退会の鍵は持たない（下記）。画像変換の Lambda に秘密はなく、配信用のバケット名などを環境変数で渡すだけ。
- **パラメーター名は `/sekirepo/<環境>/<環境変数名>`**（例：`/sekirepo/dev/DATABASE_URL`）。Go は環境変数 `SSM_PATH`（例：`/sekirepo/dev/`）があれば、起動時にその下を `GetParametersByPath`（`WithDecryption`、10 件ずつのページング）ですべて読み、名前の最後の部分をそのまま環境変数名として `os.Setenv` する。そのあとはローカルと同じく環境変数から設定を読む。対応表を持たないので、入れたのに読んでいないという食い違いが起きない。
- **読めなければ起動を失敗させる**。`SSM_PATH` があって読み出しが失敗したとき、必須の値が空のときはログに出して終了する（秘密のヘッダーの値が空なら起動時に失敗させる、と同じ方針）。
- **実行ロールの権限**は `ssm:GetParametersByPath` を `arn:aws:ssm:ap-northeast-1:<アカウント>:parameter/sekirepo/<環境>/*` にだけ（パスの許可は下の階層にも効くので、環境ごとに分ける）。`aws/ssm` の鍵はアカウント内の全員に `Decrypt` を許しているので、`kms:Decrypt` は要らない。復号には KMS のリクエスト料金がかかるが、無料枠（全リージョンで月 2 万回）に収まる（起動時に読むだけなので）。
- **値の入れ方**：
  - `DATABASE_URL`：パスワードをダッシュボードの SQL Editor で決め（`supabase/README.md` の手順）、自分で `aws ssm put-parameter --type SecureString` で入れる。Terraform では作らない（作ると値を Terraform に渡す必要が出る）。
  - `IP_HASH_KEY`：Terraform が ephemeral の `random_password` で作り、`aws_ssm_parameter` の `value_wo` で入れる。state にも残らず、誰も値を見ない。
  - `ORIGIN_VERIFY_VALUE`：Terraform が（ephemeral でない）`random_password` で作り、CloudFront の `custom_header` と Parameter Store の両方に入れる。CloudFront の設定に入るので state に残るのは避けられない。
  - 必要なバージョン：Terraform 1.11 以上、hashicorp/aws 5.87.0 以上（v6 なら可）、hashicorp/random 3.7.0 以上。
- **入れ替えの手順**：Lambda の環境変数に Terraform の変数 `secrets_version` を入れておき、入れ替えたら 1 上げて apply する（設定が変わると、次のリクエストから新しい実行環境で起動して読み直す）。手順は `infrastructure/README.md` に書く。
  - DB のパスワード：① 新しい接続文字列を `put-parameter --overwrite` → ② `alter role` → ③ すぐに `secrets_version` を上げて apply。② と ③ のあいだは新しい接続が失敗しうるが許容する。
  - `IP_HASH_KEY`・`ORIGIN_VERIFY_VALUE`：`value_wo_version`（ヘッダーは `random_password` の作り直し）と `secrets_version` を一緒に上げる。HMAC の鍵を変えると IP 単位の投稿数がその時点で 0 に戻るが許容する。
  - 起動時に 1 回読む方式にした理由：公式の拡張（Parameters and Secrets Lambda Extension）は 5 分で読み直すが、Lambda Web Adapter に加えてレイヤーがもう 1 つ増え、版の管理も増える。入れ替えは年に数回もないので、`secrets_version` の 1 手間で足りる。
- **ローカルは `backend/.env.local` をコミットする**（Makefile と air で読む）。値はローカルの Supabase 用（`sekirepo_api:local-only@127.0.0.1:54322`、ダミーの HMAC の鍵、ローカルの JWKS）で本物の秘密ではない。Makefile にもう `local-only` を書いているのと同じ扱い。`SSM_PATH` は書かない。**dev と prod の本物の秘密は手元のファイルに置かない**（AWS と Supabase のダッシュボードにだけ置く）。
- **退会（`DELETE /me`）は SQL の関数で消し、Supabase の secret key を持たない**。`app.delete_user(uuid)` を `security definer`（`postgres` の権限）で作り、`sekirepo_api` にはその実行だけを許可する。secret key（`sb_secret_...`）で管理 API を呼ぶ案は、全テーブルの RLS を飛び越える鍵を退会のためだけに Lambda に持たせることになるので取らなかった。管理 API の削除との違いは、Supabase の監査ログが残らないことだけ（管理 API もハード削除では行を消すだけで、セッションなどは cascade で消える）。前例として、`app.delete_stale_anonymous_users()` がもう SQL で `auth.users` を消している。発行済みのアクセストークンが `exp` まで使えるのはどちらでも同じ。ADR 0008 に追記した。

### 書いたもの

- このチケット。
- [ADR 0008](../../../docs/adr/0008-dedicated-api-role-with-rls-policy.md)：`app.delete_user` の例外。

### 申し送り

- [Terraform の構成](16-terraform-layout.md)へ：`aws_ssm_parameter`（`IP_HASH_KEY` は ephemeral の `random_password` と `value_wo`、`ORIGIN_VERIFY_VALUE` は `random_password` を CloudFront と共有）、`DATABASE_URL` は Terraform で作らない、実行ロールの `ssm:GetParametersByPath`（環境のパスだけ）、環境変数 `SSM_PATH` と `secrets_version`、random プロバイダーの版の固定。入れ替えの手順を `infrastructure/README.md` に書く。
- [監視とログ](18-monitoring-and-logs.md)へ：Parameter Store を読めずに起動に失敗したとき（初期化のエラー）をアラームで拾えるか。
- [Go のテスト戦略](19-go-test-strategy.md)へ：設定の読み込み（必須の値が空なら失敗する）と `app.delete_user` のテスト（pgTAP か Go か）。
- 退会を作る縦切りへ：`app.delete_user(uuid)` のマイグレーション（`security definer`・`search_path` の固定・`sekirepo_api` に `execute` だけ）。

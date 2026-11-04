# Supabase の運用の調査

Type: research
Status: resolved（2026-10-26）
Blocked by:

## Question

Supabase の設定と運用について、一次情報で事実を集める。

- `config.toml` を環境（ローカル・dev・prod）ごとに分ける方法（`[remotes]`、`env()` など）と、`supabase config push` で何が送られ、何が上書きされるか
- Supabase の Terraform プロバイダーで、dev と prod の Auth の設定（`site_url`、リダイレクト URL、Google と X、匿名サインイン、CAPTCHA）をどこまで書けるか。DB のスキーマを含めて全部を Terraform で管理する案の可否と注意
- 無料プランの一時停止を防ぐ定期アクセスが、利用規約・公式の案内のうえで問題ないか
- ローカル（`supabase start`）で Google と X のログインを試す方法（`config.toml` の OAuth 設定、コールバック URL）
- 匿名サインインと CAPTCHA（Cloudflare Turnstile）の連携。Supabase Auth 側で検証できる範囲と、Go の API で別に検証する必要があるか

申し送り元：[dev への反映と確認](../../data-model/issues/12-apply-to-dev.md)、[ローカル開発環境](../../seki-repo-replace/issues/12-local-dev-environment.md)、[データストアと認証基盤の選定](../../seki-repo-replace/issues/06-datastore-auth-selection.md)、[匿名投稿の不正対策の決定](../../seki-repo-replace/issues/13-anonymous-abuse-prevention-decision.md)

## Answer

設定は `config.toml` の `[remotes.*]` でも Terraform の `supabase_settings` でも dev / prod ごとに書け、Auth の必要な項目はどちらでも全部書ける。DB のスキーマを Terraform で持つ方法は公式には見つからなかった。匿名サインインの Turnstile は Supabase Auth がサーバー側で検証するので、JWT の発行時に Go で重ねて検証する必要はない。

- **config.toml の分け方**：`[remotes.dev]`・`[remotes.prod]` に `project_id`（ref）を書くと、その ref に push するときだけブロックのキーで上書きされる（ローカルの `project_id` は ref ではないので、ローカルではベースの値が使われる）。秘密の値は `env()` で `supabase/.env`・`.env.local`・環境変数から埋める。`config push` は「ファイルに書いてあり、リモートと値が違う項目」だけを、リソースごとに確認を取って送る。ひな形はほぼ全項目を書いているので、上書きしないとローカル用の値が dev に送られる。
- **Terraform（設定だけ）**：`supabase_settings` の `auth` に `site_url`・`uri_allow_list`・`external_google_*`・`external_x_*`・`external_anonymous_users_enabled`・`security_captcha_*` をすべて書ける。書いたキーだけを管理し、削除しても設定は戻らない。秘密の値が state に入り、ダッシュボードで変えても差分に出ない。公式の CI/CD の例は「マイグレーションは `db push`、設定は Terraform」。`supabase_project` を取り込むと `destroy` でプロジェクトが消える。
- **Terraform（DB も全部）**：Supabase のプロバイダーにも `cyrilgdn/postgresql` にもテーブルと RLS ポリシーのリソースがなく、今のマイグレーション・pgTAP・`db reset` の流れを置き換える方法は公式の情報からは見つからなかった。
- **一時停止を防ぐ定期アクセス**：公式ドキュメントは「API を呼んで活動を作る」ことを防ぐ方法として挙げ、目安は「毎日数回」。利用規約・AUP に禁止する条項は見つからなかったが、自動アクセスを明示的に許可する記述もない（断定はできない）。公開リポジトリなので、GitHub Actions の定期実行は 60 日動きがないと止まる。
- **ローカルの Google と X**：`[auth.external.google]`・`[auth.external.x]`（X は OAuth 2.0 の `x`）に書き、秘密の値は `env()`。コールバック URL は `http://127.0.0.1:54321/auth/v1/callback`（X は localhost ではなく 127.0.0.1 を求めている）。`[api] enabled = false` でも Auth の入口は動く。
- **匿名サインインと Turnstile**：CAPTCHA を有効にすると、匿名サインイン（`/signup`）にもトークンが必須になり、Auth が siteverify まで行う。トークンは 1 回しか使えないので、Go で同じトークンを検証し直すことはできない。refresh と、その後の投稿には CAPTCHA がかからないので、投稿ごとにかけたいなら Go で siteverify を呼ぶ。ローカルは Cloudflare のテスト用のキーで試せる。

調査：[docs/research/supabase-operations.md](../../../docs/research/supabase-operations.md)

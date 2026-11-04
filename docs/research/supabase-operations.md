# Supabase の運用（設定の分け方・Terraform・一時停止対策・ローカルの OAuth・匿名サインインと Turnstile）調査

- 調査日: 2026-10-26
- 前提構成: Supabase はローカル（`supabase start`）・dev（re-sekirepo-dev、`ekbitoqbsuguqtbujowx`）・prod（re-sekirepo）の 3 環境。`supabase/config.toml` は 1 つで、今はローカル用の値（`site_url = "http://127.0.0.1:3000"`、メール確認なしなど）が入っている。マイグレーションは `supabase db push` で反映し、`config push` はまだ一度もしていない（`.scratch/data-model/issues/12-apply-to-dev.md`）。ログインはメールとパスワード・Google・X、匿名投稿は匿名サインイン＋ Turnstile（docs/adr/0002、0005）。Data API は `[api] enabled = false`（docs/adr/0008）。手元の Supabase CLI は 2.121.0
- 根拠: 一次情報（supabase.com/docs、Supabase CLI v2.121.0 のソースと同梱ドキュメント、terraform-provider-supabase v1.11.0 のソースとドキュメント、Supabase Auth（`supabase/auth`）のソース、Supabase の利用規約・AUP、Cloudflare Turnstile の公式ドキュメント、X の開発者ドキュメント、GitHub Docs）。Supabase のドキュメントページには更新日の表記がないものが多く、閲覧日（2026-10-26）を確認日とする。確認できなかった点は「未確認」と書いた

> 補足: CLI 2.121.0 は TypeScript で書き直された新しい実装（リポジトリの `apps/cli`）が本体で、一部のコマンドは従来の Go 実装（`apps/cli-go`、Homebrew では `supabase-go` という別バイナリとして同梱）に処理を渡している。以下でソースを引くときは、どちらの実装かを書いた。

## 要約

1. **config.toml の環境分け**: `config.toml` の中に `[remotes.<名前>]` ブロックを書き、`project_id` に dev / prod の ref を入れると、そのプロジェクトへ `config push` するときだけ、ブロックに書いたキーが上書きされる。ローカル（`supabase start`）では上書きされず、ファイルの上の方（ベース）の値が使われる。秘密の値は `env(変数名)` で書き、`supabase/.env`・`supabase/.env.local`・シェルの環境変数から埋める。`config push` は「ファイルに書いてあり、かつリモートと値が違う項目」だけを、リソース（api・db・auth・storage）ごとに確認を取りながら送る。書いていない項目は送らない。ただし `supabase init` のひな形はほぼ全項目を書いているので、実際には「ほぼ全部を送る」ことになる。
2. **Terraform（設定だけ）**: 公式の Terraform プロバイダー（`supabase/supabase`、v1.11.0）の `supabase_settings` の `auth` に、`site_url`・`uri_allow_list`（リダイレクト URL）・Google（`external_google_*`）・X（`external_x_*`）・匿名サインイン（`external_anonymous_users_enabled`）・CAPTCHA（`security_captcha_enabled`／`_provider = "turnstile"`／`_secret`）をすべて書ける。書いたキーだけを管理し、書かないキーは触らない。Supabase 公式の CI/CD の例も「マイグレーションは `supabase db push`、設定は Terraform」と分けている。注意点は、秘密の値が Terraform の state に入ること、秘密の値をダッシュボードで変えても `plan` に差分が出ないこと、`supabase_settings` を消しても設定は元に戻らないこと。
3. **Terraform（DB も全部）**: Supabase のプロバイダーには、テーブル・RLS ポリシー・マイグレーションを扱うリソースがない。別のプロバイダー（`cyrilgdn/postgresql`）にもロール・スキーマ・grant・関数はあるが、テーブルと RLS ポリシーはない。今のマイグレーション（`app` スキーマのテーブル、RLS、pg_cron のジョブ、マスタの INSERT）と pgTAP のテスト、ローカルの `supabase db reset` の流れを Terraform だけで置き換える方法は、公式の情報からは見つからなかった。
4. **一時停止を防ぐ定期アクセス**: 公式ドキュメントは、一時停止を防ぐ方法として「API を呼んで十分な活動を作る」ことを挙げている。利用規約と AUP（利用ポリシー）に、定期アクセスや一時停止の回避を禁じる条項は見つからなかった。ただし「明示的に許可する」記述もない（**断定はできない**）。なお、このリポジトリは公開リポジトリなので、GitHub Actions の定期実行は 60 日間リポジトリに動きがないと自動で止まる。
5. **ローカルで Google と X**: `config.toml` に `[auth.external.google]`・`[auth.external.x]`（X は OAuth 2.0 の `x`。旧 `twitter` は将来廃止予定）を書き、秘密の値は `env()` で渡す。コールバック URL は既定で `http://127.0.0.1:54321/auth/v1/callback`。X は「localhost ではなく 127.0.0.1 を使う」と公式に書いており、この既定値と合う。`[api] enabled = false` でも、Auth の入口（Kong）は動く（CLI のソース）。
6. **匿名サインインと Turnstile**: Supabase Auth の CAPTCHA を有効にすると、匿名サインイン（`/signup` にメールも電話番号もなしで来たリクエスト）でも Turnstile のトークンが必須になる。トークンの検証（Cloudflare の siteverify の呼び出し）は Supabase Auth がサーバー側で行うので、匿名の JWT を発行する時点の検証は Go の API で重ねる必要はない。CAPTCHA がかかるのはサインインのときだけで、トークンの更新（refresh）や、そのあとの投稿にはかからない。投稿ごとに CAPTCHA をかけたい場合は、Go の API で siteverify を自分で呼ぶ必要がある。

---

## 1. config.toml を環境ごとに分ける方法と `config push`

### 1.1 `[remotes.<名前>]` ブロック

- 公式ドキュメントは、ブランチ（Supabase Branching）向けの機能として `[remotes]` を説明している。"For persistent branches that need specific settings, you can use the `[remotes]` block in your `config.toml`. Each remote configuration must reference an existing project ID." 例:

  ```toml
  [remotes.staging]
  project_id = "staging-project-ref"

  [remotes.staging.api]
  max_rows = 1000
  ```

  "All standard configuration options are available in the `[remotes]` block." とあり、`[remotes.feature-oauth.auth.external.google]` のように Auth の設定も上書きできる例がある。
  出典: https://supabase.com/docs/guides/deployment/branching/configuration
- ドキュメントの例はブランチの ref だけを扱っているが、CLI の実装は「ブロックの `project_id` が push 先の ref と一致したら上書きする」というだけで、ブランチかどうかは見ていない。**別々のプロジェクトとして作った dev と prod にも使える**。
  - TS 実装の `config push` の説明: "When a `[remotes.<name>]` block declares `project_id == <ref>`, `@supabase/config` merges that block's subtree over the base config at the raw (pre-decode) level — `mergeRemoteConfig` — so only the keys the block declares override the base. `Loading config override: [remotes.<name>]` prints to stderr. Two remotes sharing the target `project_id` abort"
    出典: https://github.com/supabase/cli/blob/v2.121.0/apps/cli/src/commands/config/push/SIDE_EFFECTS.md
  - Go 実装でも同じで、`remotes.<name>.project_id` が読み込み中の `ProjectId` と一致したときだけ `mergeRemoteConfig` を呼ぶ。
    出典: https://github.com/supabase/cli/blob/v2.121.0/apps/cli-go/pkg/config/config.go （`loadFromFile`）
- ローカルでは上書きされない: ローカルの `project_id`（このリポジトリでは `"live-reviews"`）は 20 文字の ref ではないので、どの `[remotes.*]` とも一致しない。つまり「ファイルの上の方（ベース）＝ローカル用の値、`[remotes.dev]`・`[remotes.prod]` ＝クラウド用の差分」という書き方ができる（ソースから読み取ったこと。`supabase start` で実際に確かめてはいない）。
- 具体例（このプロジェクトに当てはめた形。値は説明用）:

  ```toml
  [auth]
  site_url = "http://127.0.0.1:3000"          # ローカル用（ベース）

  [remotes.dev]
  project_id = "ekbitoqbsuguqtbujowx"

  [remotes.dev.auth]
  site_url = "https://dev.example.com"        # dev に push するときだけこの値
  enable_anonymous_sign_ins = true

  [remotes.dev.auth.email]
  enable_confirmations = true
  ```

- 既存のクラウドの設定を取り込む手段として `supabase config pull` がある。`--remote-label` で書き込む `[remotes.*]` ブロックの名前を指定でき、`--dry-run` で書き込まずに確認できる（`supabase config pull --help`、CLI 2.121.0）。

### 1.2 `env()` と `.env`

- 公式ドキュメント: "You can reference environment variables within the `config.toml` file using the `env()` function." 例は `secret = "env(GITHUB_SECRET)"`。".env をコミットしない" と注意している。
  出典: https://supabase.com/docs/guides/local-development/managing-config
- 読み込む `.env` の場所はドキュメントとソースで食い違う。ドキュメントは「プロジェクトのルートの `.env`」としているが、CLI 2.121.0 の設定読み込みの説明では `supabase/.env` と `supabase/.env.local` で、優先順位は「シェルの環境変数 ＞ `.env.local` ＞ `.env`」。環境変数が未設定か空なら、`env(名前)` は文字列のまま残る（空文字には置き換わらない）。数値や真偽値のキーにも `env()` を使え、型に合わせて変換される。
  出典: https://github.com/supabase/cli/blob/v2.121.0/packages/config/docs/cli-config-loading.md （"Env Loading and Precedence"、"Raw Config Loading"）
  → 置き場所はソースに合わせて `supabase/.env` にするのが確実。ルートの `.env` が読まれるかは**未確認**。
- 秘密の値は dotenvx で暗号化した `encrypted:` の形でも書け、`DOTENV_PRIVATE_KEY` で復号して送る（同 SIDE_EFFECTS.md、ブランチのドキュメント）。

### 1.3 `config push` で何が送られ、何が上書きされるか（CLI 2.121.0）

- `supabase config push --help` の説明: "Pushes the properties your local config.toml declares to the linked project or one of its branches. Properties the file does not declare are left unchanged; run `supabase config diff` to preview. Prompts for confirmation before writing each changed resource, showing the exact diff."
- 流れ（TS 実装の SIDE_EFFECTS.md より）:
  1. `GET /v2/projects/{ref}/config` でリモートの設定を 1 回だけ読む。
  2. `config.toml`（＋一致した `[remotes.*]`）と比べ、リソースごとに差分を出す。対象は `api`（`PATCH /v1/projects/{ref}/postgrest`）、`db.settings`、`db.network_restrictions`、`db.ssl_enforcement`、`auth`（`PATCH /v1/projects/{ref}/config/auth`）、`storage`。
  3. 差分のあるリソースごとに、変更点を表示して確認を取る。断ったリソースは送らない（終了コードは 0）。
  4. 送る本文は「変わった項目だけ」。ただし API の都合で一緒に送る必要があるもの（CAPTCHA の 3 項目、OAuth プロバイダーごとの項目、SMTP など）はまとめて送り、ファイルに書いていない仲間の項目にはリモートの今の値を入れる。
- "A property your file doesn't declare is never written." / "config push no longer resets undeclared properties to their defaults"。以前の版は書いていない項目を既定値に戻していたが、今は戻さない。
- `auth.enabled = false` や `storage.enabled = false` はローカルの Docker のサービスを止めるだけで、push の対象からは外れない（"`auth.enabled` only controls the local GoTrue Docker service, not this write"）。
- 空の値や、解決できなかった `env()` の秘密の値は送らない（`Note: 1 credential value was not pushed (empty or unresolved env reference): auth.captcha.secret` のように表示）。
- `db.major_version` や `db.pooler.*` などは Management API に項目がなく、送られない。
  出典: https://github.com/supabase/cli/blob/v2.121.0/apps/cli/src/commands/config/push/SIDE_EFFECTS.md 、 https://github.com/supabase/cli/blob/v2.121.0/apps/cli/docs/supabase/config/push.md
- このプロジェクトでの意味: 今の `config.toml` は `supabase init` のひな形どおりほぼ全項目を書いているので、`[remotes.dev]` で上書きしない限り、ローカル用の値（メール確認なし、`site_url = 127.0.0.1` など）がそのまま dev に送られる。12 のチケットで `config diff` に出た差分はこれに当たる。逆に、dev / prod で変えたい値を `[remotes.*]` に書いておけば、ベースをローカル用のまま残せる。
- `supabase config diff` は読み取りだけで、ローカルとリモートの差を表示する（"Read-only: never modifies local or remote configuration."）。

---

## 2. Terraform で管理する案

### 2.1 プロバイダーで書けるもの

- 公式プロバイダー `supabase/supabase` の最新は v1.11.0（2026-09-02）。リソースは `supabase_project`・`supabase_settings`・`supabase_branch`・`supabase_apikey`・`supabase_edge_function`・`supabase_edge_function_secrets`・`supabase_third_party_auth`、データソースは `supabase_apikeys`・`supabase_branch`・`supabase_pooler`・`supabase_network_bans`。
  出典: https://github.com/supabase/terraform-provider-supabase/tree/v1.11.0/docs
- `supabase_settings` は `api`・`auth`・`database`・`network`・`pooler`・`storage` を JSON 文字列で受け取り、`auth` は Management API の `updateV1AuthConfig` の本文そのもの。
  出典: https://github.com/supabase/terraform-provider-supabase/blob/v1.11.0/docs/resources/settings.md
- 認証のプロバイダーは `SUPABASE_ACCESS_TOKEN`（個人のアクセストークン）で設定する。
  出典: https://github.com/supabase/terraform-provider-supabase/blob/v1.11.0/docs/index.md

### 2.2 dev と prod の Auth の設定をどこまで書けるか

プロバイダーが使う API の型（`supabase/cli` の `pkg/v1.2.3`、`UpdateAuthConfigBody`）で、次のキーがあることを確かめた。

| 設定したいこと | `auth` の JSON のキー |
| --- | --- |
| サイトの URL | `site_url` |
| リダイレクトを許す URL | `uri_allow_list`（カンマ区切りの文字列） |
| Google | `external_google_enabled`・`external_google_client_id`・`external_google_secret`（ほかに `_skip_nonce_check` など） |
| X（OAuth 2.0） | `external_x_enabled`・`external_x_client_id`・`external_x_secret`（旧 OAuth 1.0a は `external_twitter_*`） |
| 匿名サインイン | `external_anonymous_users_enabled`、IP 単位の上限は `rate_limit_anonymous_users` |
| 手動リンク（本登録への引き継ぎに必要） | `security_manual_linking_enabled` |
| CAPTCHA | `security_captcha_enabled`・`security_captcha_provider`（`"hcaptcha"` か `"turnstile"`）・`security_captcha_secret` |

出典: https://github.com/supabase/cli/blob/pkg/v1.2.3/pkg/api/types.gen.go （`UpdateAuthConfigBody`）

具体例（説明用）:

```hcl
resource "supabase_settings" "dev" {
  project_ref = "ekbitoqbsuguqtbujowx"

  auth = jsonencode({
    site_url                         = "https://dev.example.com"
    uri_allow_list                   = "https://dev.example.com/**"
    external_anonymous_users_enabled = true
    security_captcha_enabled         = true
    security_captcha_provider        = "turnstile"
    security_captcha_secret          = var.turnstile_secret
    external_x_enabled               = true
    external_x_client_id             = var.x_client_id
    external_x_secret                = var.x_client_secret
  })
}
```

- Turnstile のウィジェット自体も、Cloudflare の公式プロバイダーの `cloudflare_turnstile_widget` で作れ、`secret`（Sensitive）と `sitekey` を属性として読める。そのまま `security_captcha_secret` に渡す書き方ができる。
  出典: https://github.com/cloudflare/terraform-provider-cloudflare/blob/main/docs/resources/turnstile_widget.md

### 2.3 「設定だけを Terraform」の注意点（事実）

- **書いたキーだけを管理する**: "You can declare any subset of fields to be managed by your TF module. The Supabase provider always performs a partial update" 。ソースでも、state を読み直すときに「設定ファイルに書いたキーだけ」を API の応答から拾っている（`pickConfig`）。
  出典: https://github.com/supabase/terraform-provider-supabase/blob/v1.11.0/docs/tutorial.md 、 https://github.com/supabase/terraform-provider-supabase/blob/v1.11.0/internal/provider/settings_resource.go
- **削除しても元に戻らない**: "Deletion is always a no-op."（ソースの `Delete` も "there is no API to delete / reset settings" で何もしない）。
- **既存プロジェクトにそのまま使える**: `supabase_settings` は `project_ref` に文字列を入れるだけでよく、`supabase_project` を Terraform に取り込む必要はない。公式のチュートリアルも `var.linked_project` を渡す形。
- **`supabase_project` を取り込むときの注意**: `supabase_project` を消す（`terraform destroy` など）と、プロバイダーは Management API でプロジェクトを削除する（ソースの `Delete` が `V1DeleteAProject` を呼ぶ）。また `database_password` は必須項目で、値が state と違うと DB のパスワードを変更する API を呼ぶ（`updateDatabasePassword`）。取り込み（import）は ID だけを state に入れるので、取り込んだ直後の `apply` でパスワードが書き換わる可能性がある（ソースからの推測で、実機では**未確認**）。`region` と `organization_id` は変更できない。
  出典: https://github.com/supabase/terraform-provider-supabase/blob/v1.11.0/internal/provider/project_resource.go
- **秘密の値の扱い**: `external_*_secret`・`security_captcha_secret` などは API がハッシュで返すので、プロバイダーは state の値をそのまま残す。"out-of-band changes will not appear in `terraform plan`"（ダッシュボードで変えても差分に出ない）。また `auth` の JSON は state に保存されるので、秘密の値も state に入る。Terraform の state には機密情報が平文で入りうるので、state の置き場所（S3 の暗号化など）を守る必要がある。
  出典: settings.md（上記）、https://developer.hashicorp.com/terraform/language/state/sensitive-data
- **ダッシュボードとの二重管理**: "making changes through both the dashboard and Terraform can introduce config drift. Resolve the drift by manually editing your `*.tf` files."（tutorial.md）
- **公式の分け方の例**: Supabase 公式の GitHub Actions の例（`supabase/supabase-action-example`）は、本番のワークフローで `supabase link` → `supabase db push`（マイグレーション）を行い、別のジョブで `supabase/remotes/*.tf` を `terraform apply`（設定）している。
  出典: https://github.com/supabase/supabase-action-example/blob/main/.github/workflows/production.yaml 、 https://github.com/supabase/supabase-action-example/blob/main/supabase/remotes/production.tf
- **ローカルは Terraform の対象外**: プロバイダーは Management API（クラウド）を呼ぶものなので、ローカル（`supabase start`）の設定は引き続き `config.toml` で書く。ローカル用の値を `config.toml`、dev / prod の値を Terraform、という二か所になる。

### 2.4 「DB のスキーマも含めて全部を Terraform」の可否と注意（事実）

- Supabase のプロバイダーには、SQL・テーブル・RLS ポリシー・マイグレーションを扱うリソースがない（2.1 の一覧のとおり）。公式の Terraform のページも、扱えるものを「プロジェクトの設定」と「プロジェクトとブランチの作成」としており、スキーマやマイグレーションには触れていない。
  出典: https://supabase.com/docs/guides/deployment/terraform
- 一般的な PostgreSQL 用のプロバイダー（`cyrilgdn/postgresql`、v1.27.0。Supabase 公式ではない）には、`postgresql_role`・`postgresql_schema`・`postgresql_grant`・`postgresql_default_privileges`・`postgresql_extension`・`postgresql_function` などはあるが、**テーブル・インデックス・RLS ポリシー・トリガーのリソースはない**。
  出典: https://github.com/cyrilgdn/terraform-provider-postgresql/tree/main/website/docs/r
- そのため、今のマイグレーション（`app` スキーマのテーブル、RLS の有効化と `sekirepo_api` 向けポリシー、pg_cron のジョブ登録、会場とアイドルのマスタの INSERT）を Terraform のリソースだけで書く方法は、公式の情報からは見つからなかった。外部コマンドで SQL を流す（`local-exec` など）形にすると、結局マイグレーションのファイルを Terraform から実行するだけになる。
- 失うもの（このリポジトリの今の流れとの比較）: ローカルの `supabase db reset`（マイグレーションから DB を作り直す）、`supabase test db`（pgTAP のテスト）、`supabase db push --dry-run`（流すマイグレーションの確認）は、どれも `supabase/migrations/*.sql` を前提にしている。
- 接続の問題: Terraform から DB に直接つなぐ場合、実行する場所（GitHub Actions など）から Supavisor か直接接続で Postgres に届く必要があり、`postgres` 相当の強い権限の資格情報を渡すことになる（ADR 0008 で避けた形）。

---

## 3. 無料プランの一時停止を防ぐ定期アクセス

### 3.1 公式の案内

- "A Free plan project is considered inactive if it does not receive sufficient user database activity over the past week." 一時停止を防ぐ方法として "Visit the project from the Supabase Dashboard to generate activity" と "Generate a sufficient amount of activity by making API calls to your project" を挙げ、"Typically a few user requests to the database each day over the previous week is enough to keep the project from being paused." としている。
- 停止後の復元期間は、本文では "there is a 1-year window"、見出しでは "90-day window" となっていて、ページ内で食い違っている。
- "Projects under a paid plan cannot be paused"。
  出典: https://supabase.com/docs/guides/platform/free-project-pausing
- 何をもって「十分な活動」とするか（ヘルスチェックの軽いクエリで足りるか）は書かれていない（**未確認**）。「毎日数回」が目安で、ADR 0002 の「週 1〜2 回」より少ない。

### 3.2 利用規約・AUP

- 利用規約（https://supabase.com/terms ）: 定期アクセス、自動アクセス、無料プランの制限の回避、利用量を人工的に増やすことを禁じる条項は見つからなかった。近い条項は "bypass or breach any security device or protection used by the Services"（2(c)(vii)）と、不正の疑いがあるときの停止（5(c)(iii)）。ページに更新日の表記はない。
- AUP（https://supabase.com/aup 、"Version 1 — June 1, 2026"）: 禁止されているのは「自動でアカウントを大量に作ること」（4.2）、「IP 単位のレート制限を回避するために使うこと」（3.3）、「大量のリクエストで相手を遅くすること」（3.2）など。一時停止の回避や定期アクセスに触れた条項は見つからなかった。
- まとめ: 規約・AUP に禁止する記述はなく、公式ドキュメントは API を呼んで活動を作ることを停止を防ぐ方法として挙げている。一方で「cron などの自動アクセスでよい」と明記した公式の記述も見つからなかったので、**許可されているとは断定できない**。

### 3.3 運用上の注意

- このリポジトリ（`dill0927/live-reviews`）は公開リポジトリ。GitHub Docs: "In a public repository, scheduled workflows are automatically disabled when no repository activity has occurred in 60 days." また "The `schedule` event can be delayed during periods of high loads"、"Scheduled workflows will only run on the default branch."
  出典: https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows
- DB の中の pg_cron では防げない（止まったプロジェクトでは Postgres が動いていない）。これは一次情報では確かめていないが、外から呼ぶ必要があるのは仕組み上明らか。

---

## 4. ローカル（`supabase start`）で Google と X のログインを試す方法

### 4.1 config.toml の書き方

- CLI 2.121.0 のひな形: "The full list of providers are: `apple`, `azure`, `bitbucket`, `discord`, `facebook`, `github`, `gitlab`, `google`, `keycloak`, `linkedin_oidc`, `notion`, `twitch`, `twitter`, `x`, `slack`, `spotify`, `workos`, `zoom`." 各プロバイダーのキーは `enabled`・`client_id`・`secret`・`redirect_uri`・`url`・`skip_nonce_check`・`email_optional`。
  出典: https://github.com/supabase/cli/blob/v2.121.0/apps/cli-go/pkg/config/templates/config.toml
- Google の公式手順（ローカル）:

  ```toml
  [auth.external.google]
  enabled = true
  client_id = "<client-id>"
  secret = "env(SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_SECRET)"
  skip_nonce_check = false
  ```

  ひな形のコメントでは `skip_nonce_check` は "Required for local sign in with Google auth." とされているが、Google のページは "when developing locally by setting `auth.external.<provider>.skip_nonce_check`" と、nonce の検査を外したい場合の設定として書いている。リダイレクト方式（`signInWithOAuth`）で必要かどうかは**未確認**。
  出典: https://supabase.com/docs/guides/auth/social-login/auth-google
- X は OAuth 2.0 の `x` を使う。"X / Twitter (OAuth 2.0)" が推奨で、旧 "Twitter (OAuth 1.0a)" は "will be deprecated in future releases"。フロントからは `signInWithOAuth({ provider: 'x' })`。メールアドレスを受け取るには X の開発者ポータルで "Request email from users" を有効にする。
  出典: https://supabase.com/docs/guides/auth/social-login/auth-twitter
- 書き方の例（`[auth.external.x]` のキーはひな形の共通形式から。値は説明用）:

  ```toml
  [auth.external.x]
  enabled = true
  client_id = "env(SUPABASE_AUTH_EXTERNAL_X_CLIENT_ID)"
  secret = "env(SUPABASE_AUTH_EXTERNAL_X_SECRET)"
  ```

### 4.2 コールバック URL

- コールバック URL ＝ Google や X がログイン後にユーザーを戻す先で、Supabase Auth の `/auth/v1/callback`。
- CLI は `redirect_uri` が空のとき、`<API の URL>/auth/v1/callback` を使う（TS 実装の `gotrue.service.ts`: `redirectUri = provider.redirectUri ... : \`${jwtIssuer}/callback\``、`jwtIssuer` の既定は `<apiUrl>/auth/v1`）。
  出典: https://github.com/supabase/cli/blob/v2.121.0/apps/cli/src/commands/start/services/gotrue.service.ts
- Google のページ: "For local development, use `http://127.0.0.1:54321/auth/v1/callback`."（Google Cloud の「承認済みのリダイレクト URI」に登録する。「承認済みの JavaScript 生成元」には `http://localhost:<port>` を足す）
- X のページは `http://localhost:54321/auth/v1/callback` と書いているが、X の開発者ドキュメントは "For local development, use http://127.0.0.1 (not localhost)"、"URLs must match exactly (including trailing slashes)"、"Maximum of 10 callback URLs per app" としている。CLI の既定（127.0.0.1）と X の指示が合うので、`http://127.0.0.1:54321/auth/v1/callback` を登録するのが筋。
  出典: https://docs.x.com/resources/fundamentals/developer-apps
- Google・X のアプリ（クライアント）をローカル用に分けるか、dev と共用してコールバック URL を複数登録するかは選べる（Google・X とも複数登録できる）。
- ログイン後にアプリへ戻す先（`redirectTo`）は、`site_url` か `additional_redirect_urls` に入っている必要がある（ひな形のコメント: "A list of *exact* URLs that auth providers are permitted to redirect to post authentication."）。今の `config.toml` は `site_url = "http://127.0.0.1:3000"`、`additional_redirect_urls = ["https://127.0.0.1:3000"]`。フロントを `localhost:3000` で開く場合はそちらも足す必要がある。

### 4.3 `[api] enabled = false` との関係

- CLI のサービス一覧で、Kong（54321 番ポートの入口）は `enabledGate: "none"`（常に起動）、PostgREST だけが `api.enabled` で止まる。Auth（GoTrue）は `auth.enabled` で決まる。つまり Data API を止めても、`http://127.0.0.1:54321/auth/v1/...` は使える。
  出典: https://github.com/supabase/cli/blob/v2.121.0/apps/cli/src/commands/start/start.services.ts

---

## 5. 匿名サインインと CAPTCHA（Cloudflare Turnstile）

### 5.1 Supabase Auth 側で検証できる範囲

- 公式ドキュメント: "It is strongly recommended to enable invisible CAPTCHA or Cloudflare Turnstile to prevent abuse for anonymous sign-ins." IP 単位の上限は既定で 1 時間 30 回。JWT には `is_anonymous` が入る。本登録への引き継ぎには手動リンクの有効化が必要。
  出典: https://supabase.com/docs/guides/auth/auth-anonymous
- CAPTCHA のページは対象を "your sign-in, sign-up, and password reset forms" と書いており、匿名サインインへの言及はない。
  出典: https://supabase.com/docs/guides/auth/auth-captcha
- ソース（`supabase/auth`、main の 2026-10-26 時点）で確かめたこと:
  - `/signup` のルート全体に `verifyCaptcha` がかかっており、メールも電話番号もない `/signup` が匿名サインイン（`SignupAnonymously`）になる。つまり **CAPTCHA を有効にすると匿名サインインにもトークンが必須**。ほかに `/recover`・`/resend`・`/magiclink`・`/otp`・`/token`・SSO にもかかる。
  - `/token` のうち `refresh_token`・`pkce`・`id_token` の grant は CAPTCHA を免除する（`isIgnoreCaptchaRoute`）。パスワードでのログイン（`password`）は免除されない。
  - トークンはリクエストの `gotrue_meta_security.captcha_token` で受け取り、空なら `captcha protection: request disallowed (no captcha_token found)` で拒否する。
  - 検証は Auth が `https://challenges.cloudflare.com/turnstile/v0/siteverify` に `secret`・`response`・`remoteip` を送って行い、応答の `success` だけを見る（`hostname` は受け取るが確かめていない）。
  - 匿名サインインは `enable_signup`（新規登録の許可）が無効だと拒否される。
  出典: https://github.com/supabase/auth/blob/master/internal/api/api.go 、 https://github.com/supabase/auth/blob/master/internal/api/middleware.go 、 https://github.com/supabase/auth/blob/master/internal/security/captcha.go 、 https://github.com/supabase/auth/blob/master/internal/api/anonymous.go
- フロントからの渡し方は `signUp` の例で `options: { captchaToken }`。`signInAnonymously` の例は公式ページにないが、supabase-js の `signInAnonymously` も `options.captchaToken` を受け取る（JS ライブラリ側は今回ソースで確かめておらず**未確認**）。

### 5.2 Turnstile 側の仕様

- "You must call the Siteverify API to complete your Turnstile implementation."（ウィジェットだけでは守れない）
- トークンは発行から 300 秒有効で、1 回しか使えない（2 回目は `timeout-or-duplicate`）。
- 応答には `hostname`・`action`・`cdata` が入り、"Validate the action and hostname when specified." と勧めている。
  出典: https://developers.cloudflare.com/turnstile/get-started/server-side-validation/
- テスト用のキー: サイトキー `1x00000000000000000000AA`（必ず通る・見える）、`1x00000000000000000000BB`（必ず通る・見えない）など。シークレット `1x0000000000000000000000000000000AA`（必ず通る）、`2x0000000000000000000000000000000AA`（必ず失敗）、`3x0000000000000000000000000000000AA`（使用済みエラー）。テスト用のキーは `localhost`・`127.0.0.1` でも動く。本番のサイトキーにはローカルのドメインを許可しないよう勧めている。
  出典: https://developers.cloudflare.com/turnstile/troubleshooting/testing/
- ローカルの `config.toml` では `[auth.captcha]`（`enabled`・`provider = "turnstile"`・`secret`）で設定でき、CLI は Auth のコンテナに `GOTRUE_SECURITY_CAPTCHA_*` として渡す（ひな形、`gotrue.service.ts`）。ローカルでも Auth が Cloudflare の siteverify を呼ぶので、インターネット接続が要る（ソースからの推論）。

### 5.3 Go の API で別に検証する必要があるか

- 匿名の JWT の発行時: Supabase Auth がサーバー側で siteverify まで行うので、**同じトークンを Go で検証し直す必要はない**（トークンは 1 回しか使えないので、Auth が使った後に Go で検証すると `timeout-or-duplicate` で失敗する）。
- 発行後: CAPTCHA はサインインのときだけで、トークンの更新（`refresh_token`）にはかからない。匿名ユーザーは一度 JWT を得れば、以後の投稿に CAPTCHA は要らない。投稿ごとに Turnstile をかけたい場合は、Go の API で siteverify を自分で呼ぶ実装が必要になる（Supabase Auth は API への投稿には関わらないため）。
- Supabase Auth は `hostname` を確かめていないので、Cloudflare が勧める hostname の確認まで行いたい場合も、自前の検証が必要になる。ウィジェット側の「許可するドメイン（Hostname Management）」で使えるドメインを絞ることはできる。

---

## 判断材料（事実から言えること。決定は 14 のチケットで行う）

- **設定の置き場所の選択肢と特徴**:
  - `config.toml` ＋ `[remotes.dev]`・`[remotes.prod]` ＋ `config push`: 道具が増えず、ローカルと dev / prod の差分が 1 ファイルで見える。push は差分を表示して確認を取るので、誤りに気づきやすい。dev / prod の秘密の値は push する人の手元（`supabase/.env`）か CI の環境変数に置く。
  - 設定だけ Terraform: 公式の CI/CD の例と同じ分け方（マイグレーションは CLI、設定は Terraform）。AWS 側を Terraform で書くなら、Turnstile のウィジェットの秘密の値を Cloudflare のプロバイダーから直接渡せる。ただし秘密の値が state に入り、ローカルの設定は `config.toml` に残るので二か所になる。`supabase_project` まで取り込むと、`destroy` でプロジェクトが消える・パスワードが書き換わる可能性がある。`supabase_settings` だけなら避けられる。
  - DB も全部 Terraform: テーブルと RLS ポリシーを書くリソースがなく、今のマイグレーションとテストの流れを捨てることになる。公式の情報からは実現する方法が見つからなかった。
  - 管理画面の手作業: 道具は要らないが、ローカルと dev / prod の差が記録に残らない。
- prod は今のフロントが Data API を使っているため、`[remotes.prod]` で `api` を上書きするか、切り替えまで prod には push しない、のどちらかが要る（ADR 0008 の Consequences）。
- 定期アクセスの頻度は、公式の目安「毎日数回」に合わせるかを検討する。公開リポジトリなので、60 日で止まる点の対策（手動で再有効化する、外部の cron を使うなど）も要る。
- 実機で確かめるべき**未確認**事項: ルートの `.env` が読まれるか、`supabase start` で `[remotes.*]` が適用されないこと、ヘルスチェックの軽いクエリで一時停止の判定上「活動」と数えられるか、ローカルの Google ログインで `skip_nonce_check` が要るか、`signInAnonymously` に `captchaToken` を渡す書き方、`supabase_project` を取り込んだ直後の `apply` の挙動。

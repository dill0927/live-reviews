# Supabase の設定の分け方と Auth の設定

Type: grilling
Status: resolved
Blocked by: 04

## Question

ローカル・dev・prod の Supabase の設定をどう管理するかを決める。選択肢は、`config.toml` と `config push`、設定だけを Terraform で管理、DB も含めて全部を Terraform、管理画面の手作業と手順書。データモデルのマップで `config push` を見送った問題を解く。

あわせて、匿名サインイン・Turnstile・Google と X のログイン（ローカルでの試し方を含む）の設定値と、反映のタイミング（縦切り「匿名での投稿」の前）を決める。定期アクセスの規約の確認結果もここで受け取る（cron 自体は CI/CD のマップで作る）。

補足（「[エンドポイントの一覧](07-endpoint-list.md)」から）：定期アクセスの cron は `GET /health`（DB に `select 1`）を叩けば DB に触れる。

補足（「[認証と匿名投稿の守り](12-auth-and-abuse-prevention.md)」から）：CAPTCHA を有効にすると、匿名サインインに加えてメールとパスワードのログイン・登録・パスワードの再設定にもトークンが要る。Go では Turnstile を検証しない。匿名サインインの IP ごとの上限（既定で 1 時間 30 回）は、終演後に携帯回線の共有 IP（CGNAT）からの初めての匿名ユーザーが集まると当たりうる。値を上げるか、設定で変えられるかを確かめる（Go の投稿数の制限は、IP では匿名の投稿だけを 24 時間 30 件まで数える）。

## Resolution（2026-11-02）

### 現状（`supabase config pull --dry-run` で確認）

- prod（re-sekirepo）：Google と X（旧方式の `twitter`）が有効。メール確認と TOTP の MFA はオン。匿名サインイン・CAPTCHA・カスタム SMTP はオフ。`site_url` は `https://sekirepo/`（誤り）。
- dev（re-sekirepo-dev）：メール確認と TOTP がオン、`site_url` は `http://localhost:3000`。
- Supabase の標準のメール送信は、チームのメンバーにしか届かず、1 時間 2 通まで。公式は本番向けではないとしている（https://supabase.com/docs/guides/auth/auth-smtp ）。

### 設定の管理

- `supabase/config.toml` 1 つで管理する。ベース（ファイルの上の方）に全環境の共通の値を書き、`[remotes.dev]`・`[remotes.prod]` には環境で違うもの（URL・client_id・秘密の値・SMTP）だけを書く。ローカルの `project_id` はどの `[remotes.*]` とも一致しないので、`supabase start` ではベースの値が使われる。
- Terraform（`supabase_settings`）は使わない。秘密の値が state に平文で入り、ローカルの設定と書く場所が 2 つになるため。DB のスキーマは Terraform で書けないので、今までどおり `supabase/migrations/`。
- ベースは、クラウドの今の値に合わせる：メール確認オン（ローカルは Mailpit で読む）、TOTP オン、`otp_length = 8`、`max_frequency = "1m0s"`、`storage.vector.enabled = false`。
- 秘密の値は `env()` で書き、コミットしない `supabase/.env` に置く（ルートの `.gitignore` の `.env*` で除外済み）。元の値は Chrome のパスワードマネージャーに保存する。変数の一覧は値を空にした `supabase/.env.example` としてコミットする。
- push は手元から、`supabase config diff` で差分を確かめてから `supabase config push --project-ref <ref>` で行う。
  - dev：縦切り「匿名での投稿」の前に push する。
  - prod：新しいフロントに切り替える日に、切り替えの手順の一部として push する。それまでは push しない（CAPTCHA でパスワードのログインにトークンが要り、`api.enabled = false` で Data API が止まり、X の方式が変わるので、旧フロントが壊れる）。

### Auth の設定値

| 項目 | ローカル（ベース） | dev | prod |
| --- | --- | --- | --- |
| 匿名サインイン（`enable_anonymous_sign_ins`） | オン | ← | ← |
| 手動リンク（`enable_manual_linking`） | オン | ← | ← |
| 匿名サインインの IP ごとの上限（`[auth.rate_limit] anonymous_users`） | 100 / 時間 | ← | ← |
| CAPTCHA（`[auth.captcha]`、`provider = "turnstile"`） | オン（テスト用の秘密鍵 `1x0000000000000000000000000000000AA`） | オン（dev 用のウィジェット） | オン（prod 用のウィジェット） |
| Google（`[auth.external.google]`） | オン（ローカル・dev 共用のクライアント） | ← | オン（今のクライアント） |
| X（`[auth.external.x]`、OAuth 2.0） | オン（ローカル・dev 共用のアプリ） | ← | オン（今のアプリで OAuth 2.0 を有効にする） |
| `site_url` | `http://localhost:3000` | Vercel の develop ブランチの URL | `https://www.sekirepo.com` |
| リダイレクトを許す URL | `http://localhost:3000/**`、`http://127.0.0.1:3000/**` | develop ブランチの URL の `/**`、`http://localhost:3000/**` | `https://www.sekirepo.com/**` |
| メール送信 | Mailpit（`supabase start` に付属） | Supabase の標準（使うのは自分だけ） | Amazon SES の SMTP（審査に落ちたら Resend） |

- **匿名サインインの上限**：終演後に携帯回線の共有 IP（CGNAT）から初めての匿名ユーザーが集まっても当たらないよう、既定の 30 から上げた。無料プランには MAU の超過料金がなく（50,000 MAU を超えると通知と猶予期間）、費用は増えない。上限を超えた悪用は Turnstile と Go の投稿数の制限で守る。
- **CAPTCHA**：API ごとに切り替える設定はないので、匿名サインインに加えて、メールとパスワードのログイン・新規登録・パスワードの再設定にもトークンが要ることを受け入れる。Google と X のログインにはかからない。ローカルもオンにするのは、フロントがトークンを渡し忘れても気づけるようにするため。
- **Turnstile のウィジェット**：dev 用（許可するドメインは develop ブランチの URL）と prod 用（`www.sekirepo.com`）の 2 つを、Cloudflare の管理画面で手で作る。Terraform で作ると秘密鍵が state に入り、一度作れば変わらないので得るものが少ないため。
- **X**：旧方式の `twitter`（OAuth 1.0a）は将来なくなる予定なので、`x`（OAuth 2.0）に切り替える。既存のユーザーは引き継がないので影響はない。
- **OAuth のアプリ**：prod は今の Google のクライアントと X のアプリを使い続け、ローカルと dev で共用するアプリを 1 組だけ新しく作る。コールバック URL は `http://127.0.0.1:54321/auth/v1/callback`（X は `localhost` ではなく `127.0.0.1` を求める）と `https://ekbitoqbsuguqtbujowx.supabase.co/auth/v1/callback`。X の無料プランで 2 つ目のアプリを作れなければ、1 つのアプリにコールバック URL を 3 つ登録して共用する。
- **Amazon SES**（改訂、下記）：送信元は `no-reply@sekirepo.com`、表示名は仮で「SEKI-REPO」（`sender_name` の 1 行なので、名前が変われば push し直す）。SMTP の設定は `[remotes.prod.auth.email.smtp]` に書き（ホストは `email-smtp.ap-northeast-1.amazonaws.com`）、パスワードは `env()`。当初は Resend（Free プランは $0、月 3,000 通・1 日 100 通・ドメイン 3 つ。https://resend.com/pricing 、2026-11-02 確認）にしていた。
- **メールの文面**：日本語で `supabase/templates/` に置き、`[auth.email.template.*]` で読み込む。文面そのものは、メールとパスワードの登録を作る縦切りで書く。

### 定期アクセス

- 規約と AUP に禁止する条項はなく、公式は「API を呼んで活動を作る」ことを一時停止を防ぐ方法として挙げている（明示的な許可はない）。これを受けて、prod にだけ `GET /health`（DB に `select 1`）を 1 日数回（例：6 時間ごと）叩く方針にする。dev は止まってもよく、使うときに管理画面から再開する。

### 確かめること（dev に初めて push する作業で行う）

- Vercel の develop ブランチの実際の URL（Vercel のプロジェクトがまだリポジトリにひも付いていない）
- `supabase/.env` に Google・X の値がないときの `supabase start` の動き（起動はしてログインだけ失敗するか）
- X の無料プランで作れるアプリの数

ADR は作らない。設定の置き場所は、あとから Terraform に移すのも難しくないため（「元に戻しにくい」を満たさない）。

改訂（2026-11-02、「[DNS の移行と証明書の計画](17-dns-and-certificates.md)」から）：prod のメールは Resend から Amazon SES に改めた。外部のアカウントを増やさず、Terraform で管理できるため。SES の本番利用の審査に落ちたら Resend に戻す。SMTP のパスワードは送信専用の IAM ユーザーのアクセスキーから作り、`supabase/.env` に置く。下の申し送りの Resend の項目は、SES に読み替える。

### 申し送り

- [DNS の移行と証明書の計画](17-dns-and-certificates.md)へ：Resend の認証用レコード（`send.sekirepo.com` などのサブドメインの MX と TXT、`resend._domainkey` の DKIM）。ルートの ImprovMX の MX と SPF には触れない。
- [秘密情報と設定値の置き場所](15-secrets-and-config.md)へ：Supabase Auth の設定に使う秘密（Google と X の secret、Turnstile の秘密鍵、Resend の API キー）は、Lambda や Parameter Store ではなく `supabase/.env` に置き、`config push` で Supabase に送る。
- 縦切り「匿名での投稿」へ：その前に、dev 用の Turnstile のウィジェットとローカル・dev 共用の OAuth アプリを作り、`config.toml` を上の表のとおりに直し、`supabase/.env.example` を足して、dev に push する。上の「確かめること」もここで行う。
- フロントエンドのマップへ：Turnstile のウィジェットを、匿名サインイン・メールとパスワードのログイン・新規登録・パスワードの再設定に置き、`captchaToken` を渡す。サービス名（「SEKI-REPO」のままか「せきれぽ！」などにするか）を決める。
- CI/CD のマップへ：prod への `config push` を、新しいフロントへの切り替えの手順に入れる（順番と実行する人）。CI から push するか。定期アクセスの cron（prod だけ、1 日数回の `GET /health`）。

補足（フロントエンドのマップの「[Netlify Free の試作](../../frontend/issues/12-netlify-prototype.md)」から）：上の表の「Vercel の develop ブランチの URL」は、Netlify の `https://develop--<サイト名>.netlify.app` になる（dev の `site_url` とリダイレクトを許す URL）。

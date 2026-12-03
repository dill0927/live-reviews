# ブラウザでの認証と XSS 対策

Type: grilling
Status: resolved
Blocked by: 01, 11

## Question

Supabase Auth をフロントでどう扱うかを決める。

- JWT（セッション）の保存場所：supabase-js の既定（localStorage）か、`@supabase/ssr` の Cookie か。公開ページは JWT を使わない（公開の GET は JWT を無視する）ので、サーバー側でセッションが要る場面があるか
- XSS 対策と CSP（Content Security Policy）の方針。どの外部オリジン（`api`・`img`・Supabase・Turnstile）を許可するか
- 匿名サインインと Turnstile の組み込み方（いつ匿名サインインするか、本登録への手動リンクの流れ）
- Google と X のログイン・OAuth のコールバック・ログアウト
- JWT の期限切れと更新を TanStack Query からの呼び出しとどうつなぐか

前提：[認証と匿名投稿の守り](../../backend-infra/issues/12-auth-and-abuse-prevention.md)、[Supabase の設定の分け方と Auth の設定](../../backend-infra/issues/14-supabase-config-and-auth.md)

補足（「[ページと URL の一覧](04-pages-and-urls.md)」から）：OAuth のコールバックの URL と作り方（ページか Route Handler か）はここで決める。`/login`・`/signup` の URL はそのまま、`noindex`、外枠だけ返して中身はブラウザで描く。

## Resolution（2026-11-25）

調査：[docs/research/frontend-auth.md](../../../docs/research/frontend-auth.md)（supabase-js v2.119.2・@supabase/ssr v0.12.7・supabase/auth v2.198.0 を読んだ）

### セッションの保存場所と XSS 対策（[ADR 0012](../../../docs/adr/0012-session-in-localstorage-and-static-csp.md)）

- **supabase-js の `createClient` をブラウザだけで使い、セッションは既定の localStorage に置く**。`flowType: 'pkce'` を明示する（既定は `implicit`）。`@supabase/ssr` は使わない。
  - `@supabase/ssr` の Cookie は `httpOnly: false` で JS から読めるので、XSS への強さは localStorage と同じ（Supabase の公式も HttpOnly は要らないという立場）。
  - サーバーがセッションを読む場面がない（公開ページは JWT を使わず、自分用の部分はブラウザで描く）。逆にサーバーで `cookies()` を読むとキャッシュできなくなる。
- **CSP は nonce なしの固定の値を、`next.config` の `headers()` で全ページに付ける**。nonce を使う CSP は全ページを動的レンダリングにし、`'use cache'` と両立しないため。そのぶん `script-src` に `'unsafe-inline'` が要る。

  ```
  default-src 'self';
  script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com;
  frame-src https://challenges.cloudflare.com;
  connect-src 'self' <API のオリジン> <Supabase の URL>;
  img-src 'self' <画像のオリジン> data: blob:;
  style-src 'self' 'unsafe-inline';
  object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
  ```

  オリジンは環境変数から組み立てる（dev は `api-dev`・`img-dev`・dev の Supabase）。あわせて `X-Content-Type-Options: nosniff` と `Referrer-Policy: strict-origin-when-cross-origin`。
- 投稿者の入力はテキストとして描くだけにする（`dangerouslySetInnerHTML` を使わず、リンクも自動で作らない）。
- Netlify では `netlify.toml` と `_headers` は Next.js のページに付かない。`headers()` がキャッシュから返すレスポンスにも付くかは未確認なので、縦切り 1 で確かめる。

### 匿名サインインと Turnstile

- 匿名サインインは、**セッションがない人が投稿フォームの「投稿する」を押したとき**にする（Turnstile のトークン → `signInAnonymously({ options: { captchaToken } })` → `POST /seat-reports`）。見るだけの人にユーザーを作らない。
- Turnstile は、投稿フォーム（セッションがないときだけ）・パスワードでのログイン・新規登録・パスワードの再設定に置く。**Managed ＋ `appearance: 'interaction-only'`**（公式：「ほとんどの訪問者はウィジェットを一度も見ない」）。トークンは 5 分・1 回限りなので、ボタンを押したときに取り（`execution: 'execute'`）、使うたびにリセットする。ライブラリは `@marsidev/react-turnstile`（Cloudflare が案内しているコミュニティ製）。
- 離脱が心配で Turnstile を外す案も考えたが、匿名サインインは Go の前の WAF とレート制限が効かない Supabase Auth の入口なので、外すと守りが IP ごとの上限だけになる。ふつうの人には見えない設定にして残した。
- 匿名ユーザーをメールで本登録にする `updateUser` には、トークンは要らない。

### 本登録とログイン

- `/signup` と `/login` は分けたまま、中で匿名のセッションがあるかを見て呼ぶ関数を変える。
  - セッションなしの新規登録：`signUp`（メールとパスワードを一度に。Turnstile あり）か `signInWithOAuth`（Google は `'google'`、X は `'x'`）。
  - 匿名のセッションありの新規登録：リンクで同じユーザー ID のまま本登録にする。メールは `/signup` でメールだけ → 確認メールのリンクで `/auth/callback` → 「パスワードを設定」で `updateUser({ password })`。Google・X は `linkIdentity`。
  - ぶつかったとき（メールは `email_exists`、OAuth は `/auth/callback` のクエリに `identity_already_exists`）は、そのアカウントでログインして下の付け替えをする。
- **匿名で書いた座席レポは、既存のアカウントにログインしても引き継ぐ**（公式の指針「既存アカウントにログインし直して、アプリ側でデータを付け替える」のとおり）。ライブの記録として使っている人が、引き継がれないことを理由に本登録をためらわないため。
  1. ログインの直前に、匿名ユーザー A の JWT を `getSession()` で取り（期限が近ければ更新される）、`sessionStorage` に退避する。退避するのはアクセストークンだけで、refresh token は持ち出さない。
  2. 本登録したユーザー B でログインする。
  3. B の JWT を付けて Go の付け替えのエンドポイント（仮：`POST /me/merge-anonymous`、本文に A の JWT）を呼ぶ。Go は A の JWT も同じ検証にかけ、`is_anonymous = true` で期限内のときだけ、A の座席レポと A が追加したアイドル（`app.idols.created_by`）を B に移す。`app.post_logs` は移さない。
  4. 確認は出さずに移し、「匿名で書いた座席レポ N 件を引き継ぎました」と知らせる。移したあとの A は投稿が 0 件になり、30 日の掃除で消える（Go に Auth のユーザーを消させない。ADR 0008）。
  - 移せなかったとき（退避した JWT が 1 時間で切れた、など。直前に更新するのでほぼ起きない）は「引き継げませんでした」と出し、座席レポは A に残す。
  - 別の端末で書いた匿名の座席レポは移せない。その端末で B にログインしたときに移る。
- **ログアウト**は本登録したユーザーにだけ出し、`signOut({ scope: 'local' })`（既定は `'global'`）。匿名ユーザーには出さず、ヘッダーには「ログイン／新規登録」を出す（ログアウトすると同じ匿名ユーザーに戻れないため）。
- ログイン済みで `/login`・`/signup` を開いたらマイページへ送る。メールの確認待ちなら「確認メールを送りました」を出す。

### コールバック

- **ブラウザで描くページ `/auth/callback` を 1 つ**（`noindex`）にし、OAuth のログイン・`linkIdentity`・メール確認のリンクの戻り先をすべてここにする。今の `/oauth/callback` はやめる。Route Handler は作らない（`flowType: 'pkce'` と `detectSessionInUrl` で `?code=` を supabase-js が交換する）。
- ページは交換を待って、付け替え（退避した A の JWT があれば）をしてから `next` へ送る。エラーのクエリが `identity_already_exists` なら既存のアカウントでのログインに誘い、ほかのエラーは「ログインできませんでした」。
- Supabase のリダイレクトを許す URL は `/**` のまま（同じサイトの中にしか戻らず、戻り先は下の検証で守る）。
- **ログイン後の戻り先**は `?next=` で持つ。`/` で始まり `//` で始まらないパスだけを受け付け、それ以外は `/`（オープンリダイレクトを防ぐ）。OAuth では `redirectTo` の `/auth/callback?next=...` で引き継ぐ。

### API のエラーと JWT の更新

- openapi-fetch のミドルウェアで、リクエストのたびに `supabase.auth.getSession()` から JWT を取って `Authorization` に付ける（期限が近ければ更新してから返すので、更新を自分で書かない）。
- `onAuthStateChange` を見る Provider を 1 つ作ってログイン状態を配り、ユーザーが変わったら `queryClient.clear()`。今の `SupabaseProvider`（最初に 1 回読むだけ）は作り直す。
- **401**：書き込みは自動で再試行しない。匿名ユーザーは手元のセッションを消し、入力を残して「もう一度『投稿する』を押してください」（押すと新しい匿名ユーザーで投稿）。本登録したユーザーはセッションを消して `/login?next=...` へ。
- **403 `forbidden`**：匿名ユーザーには画像・いいね・プロフィールの変更・退会のボタンを押せない形で出し（`is_anonymous` を見る）、本登録に誘う。403 は保険として同じく本登録へ。
- **429 `rate-limited`**：入力を残し、`Retry-After` から「あと約 N 時間で投稿できます」。匿名ユーザーには「本登録すると上限が 20 件に増えます」も添える。

### 書いたもの

- このチケット、[ADR 0012](../../../docs/adr/0012-session-in-localstorage-and-static-csp.md)、調査メモ、CONTEXT.md（「本登録」を足し、「匿名投稿」に引き継ぎの範囲を書き足した）。

### 縦切りで確かめる（完了条件）

- 縦切り 1：Netlify にデプロイして `curl -I` で、キャッシュから返すページにも CSP と 2 つのヘッダーが付くか。付かなければ付け方を考え直す。
- 縦切り 3：`@marsidev/react-turnstile` で `interaction-only` と `execution: 'execute'` が使えるか、ふつうのブラウザで画面に出ないか。
- 縦切り 5：`identity_already_exists` が `/auth/callback` にどう届くか、付け替えが動くか。

### 申し送り

- [バックエンド＋インフラ](../../backend-infra/map.md) へ：付け替えのエンドポイント（仮：`POST /me/merge-anonymous`）。B は本登録したユーザーに限り、A の JWT を同じ検証にかけて `is_anonymous` を確かめ、座席レポと `app.idols.created_by` を 1 つのトランザクションで移す。スロットリングは書き込み系と同じ。縦切り 5 の前に決める。
- 「[ディレクトリ構成と API クライアント](08-layout-and-api-client.md)」へ：Supabase のクライアント・認証の Provider・openapi-fetch のミドルウェアの置き場所。エラーの振り分け（401・403・429）はこのチケットの動きに合わせる。
- 「[CloudFront のキャッシュと CORS](07-cloudfront-cache-and-cors.md)」へ：JWT は `Authorization` ヘッダーで送り、Cookie は使わない（`credentials` は要らない）。
- UI/UX のマップへ：エラー（401・403・429）、引き継ぎの知らせ、本登録への誘いの文言と見せ方。Turnstile のチェックボックスが出たときの見せ方。

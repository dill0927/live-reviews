# フロントの認証（supabase-js・匿名ログイン・Turnstile・CSP・Netlify のヘッダー）調査

- 調査日: 2026-11-25
- 前提構成: Next.js 16（App Router、Cache Components）を Netlify Free に置く。公開ページは `'use cache'` でキャッシュし、人によって違う部分はブラウザで描く。ブラウザから Go の API を直接呼び、`Authorization` ヘッダーに Supabase の JWT を付ける（openapi-fetch + TanStack Query）。Supabase Auth は匿名ログイン・手動リンク（manual linking）有効・CAPTCHA は Turnstile・Google と X（OAuth 2.0、設定キー `[auth.external.x]`）・メール＋パスワード（メール確認あり）
- 根拠: 一次情報（supabase.com/docs、github.com/supabase/*、nextjs.org/docs、developers.cloudflare.com/turnstile、docs.netlify.com、MDN）。確認できなかった点は「（未確認）」と書いた

## 要約

1. **素の `createClient` の既定は「localStorage に保存・implicit フロー・`detectSessionInUrl: true`・`autoRefreshToken: true`」**。自動更新は 30 秒ごとに見て、期限の 90 秒前に更新する（タブが隠れている間は止まる）。`getSession()` は期限切れ間近なら refresh token で更新してから返す。アクセストークンの既定の有効期限は 1 時間。PKCE を使うなら `flowType: 'pkce'` を明示する。
2. **`@supabase/ssr` の `createBrowserClient` の cookie は `httpOnly: false`（JS から読める）で、XSS からは守れない**。Supabase は「HttpOnly にする必要はない。ブラウザは refresh token を読める必要がある」という立場。サーバーでセッションを読まないこの構成なら、素の `createClient`（localStorage）で足りる（推測）。
3. **Next.js 16 で nonce の CSP を使うと全ページが動的レンダリングになり、静的シェル・ISR・CDN キャッシュ・PPR と両立しない**（公式ガイド）。`'use cache'` で公開ページをキャッシュするなら、`next.config` の `headers()` で固定の CSP（公式例は `script-src 'self' 'unsafe-inline'`）にする。実験的な SRI は静的生成と両立するが、インラインスクリプトの扱いは（未確認）。`cookies()` を Suspense の外で読むとそのルートは事前レンダリングできず、`'use cache'` の中では読めない。
4. **匿名→本登録は「手動リンクを有効にして」、メールなら `updateUser({ email })` →確認→ `updateUser({ password })` の順、OAuth なら `linkIdentity`**。ユーザー ID は変わらず、`is_anonymous` が `false` になる。既存ユーザーとぶつかると、メールは `email_exists`、OAuth は `identity_already_exists`（コールバック URL のクエリで返る）。自動マージはなく、公式の指針は「既存アカウントにログインし直して、アプリがデータを付け替える」。
5. **`signInAnonymously({ options: { captchaToken } })`**。CAPTCHA は `/signup`（匿名・新規登録）・パスワードログイン・パスワード再設定などに必要で、トークン更新・PKCE の交換・OAuth の開始には要らない。Turnstile のトークンは 5 分有効で 1 回だけ。モードは Managed / Non-Interactive / Invisible。React は Cloudflare が `@marsidev/react-turnstile` を推奨（コミュニティ製）。CSP は `script-src` と `frame-src` に `https://challenges.cloudflare.com`。
6. **X（OAuth 2.0）のプロバイダー名は `'x'`**（`'twitter'` は OAuth 1.0a で廃止予定）。ブラウザだけの PKCE なら、`detectSessionInUrl` が `?code=` を見つけて自動で交換するので Route Handler は不要。`redirectTo` は Redirect URLs の許可リストに一致させる（本番は正確なパス）。
7. **`signOut()` の既定は `'global'`（全端末）**。ボタンには `{ scope: 'local' }` を公式も勧める。ログアウトしても発行済みの JWT は期限まで有効。
8. **Netlify の `netlify.toml` / `_headers` は function 経由の Next.js のページには付かない**（公式の制限）。`next.config` の `headers()` がキャッシュ済みのレスポンスにも付くかは（未確認）で、デプロイして `curl -I` で確かめる。
9. **CSP の `connect-src` に `https://<ref>.supabase.co` と Go の API**。OAuth の開始はトップレベルの移動で、CSP で制限するディレクティブはない。

---

## 1. supabase-js v2 の `createClient` の既定の動き

調査時点の最新: `@supabase/supabase-js` **2.119.2**、`@supabase/ssr` **0.12.7**（出典: https://registry.npmjs.org/@supabase/supabase-js/latest 、 https://registry.npmjs.org/@supabase/ssr/latest ）。ソースは `v2.119.2` タグを読んだ（auth のコードは supabase-js のモノレポ内 `packages/core/auth-js` にある）。

| 項目 | 既定値・動き | 出典 |
| --- | --- | --- |
| セッションの保存先 | `persistSession: true` で、`storage` を指定しなければ **`globalThis.localStorage`**（使えない環境ではメモリ）。キーは `sb-<プロジェクト ref>-auth-token`（auth-js 単体の既定は `supabase.auth.token` だが、supabase-js がホスト名の先頭からこのキーを作って渡す。`SupabaseClient.ts` の `defaultStorageKey`） | https://github.com/supabase/supabase-js/blob/v2.119.2/packages/core/auth-js/src/GoTrueClient.ts （`DEFAULT_OPTIONS` と constructor の `supportsLocalStorage()` 分岐）、 https://github.com/supabase/supabase-js/blob/v2.119.2/packages/core/supabase-js/src/SupabaseClient.ts |
| `flowType` | **`'implicit'`**（supabase-js の `DEFAULT_AUTH_OPTIONS` も auth-js の `DEFAULT_OPTIONS` も同じ） | https://github.com/supabase/supabase-js/blob/v2.119.2/packages/core/supabase-js/src/lib/constants.ts 、 GoTrueClient.ts |
| `detectSessionInUrl` | **`true`**。ブラウザで URL にコールバックの値（implicit なら `#access_token=…`、PKCE なら `?code=…`）があれば、初期化時に自動で取り込む。PKCE ドキュメントも「`detectSessionInUrl: true` にするとリダイレクト後に自動で交換できる」と書く | GoTrueClient.ts（`_initialize` 内 `isBrowser() && this.detectSessionInUrl`）、 https://supabase.com/docs/guides/auth/sessions/pkce-flow |
| `autoRefreshToken` | **`true`**。30 秒ごとに確認し（`AUTO_REFRESH_TICK_DURATION_MS = 30*1000`）、期限まで 3 tick（=90 秒、`EXPIRY_MARGIN_MS`）を切ったらリフレッシュする。ブラウザではタブが隠れている間は止まり、表示に戻ると確認し直す | https://github.com/supabase/supabase-js/blob/v2.119.2/packages/core/auth-js/src/lib/constants.ts 、 https://supabase.com/docs/guides/auth/sessions （"In the browser, auto refresh pauses while the tab is hidden…"） |
| `getSession()` は期限切れを更新するか | **する**。保存されたセッションの期限まで 90 秒を切っていれば、refresh token で更新してから返す。ブラウザでは裏で自動更新しているので普段は即座に返る。ただし公式は「署名鍵が非対称になってからは低レベル API。`getClaims()` か `getUser()` を勧める」「cookie などの信用できない保存先から読んだ user は信用しない」と注記 | GoTrueClient.ts の `getSession()` の JSDoc と `__loadSession()`（`hasExpired` → `_callRefreshToken`） |
| JWT（アクセストークン）の既定の有効期限 | **1 時間**（"Most applications should use the default expiration time of 1 hour"）。5 分未満は勧めない。refresh token は期限なしだが 1 回しか使えない | https://supabase.com/docs/guides/auth/sessions |

メモ:
- 同じブラウザで `GoTrueClient` を複数作ると「同じ storage key で並行に使うと未定義の動き」と警告が出る。クライアントは 1 つにする（GoTrueClient.ts constructor）。
- `createClient` を素のまま使う場合、OAuth やメールのリンクは implicit（トークンが URL の `#` に乗って返る）。PKCE にしたいなら `auth: { flowType: 'pkce' }` を明示する。

## 2. `@supabase/ssr` の `createBrowserClient` と XSS

| 項目 | 内容 | 出典 |
| --- | --- | --- |
| 保存先 | ブラウザでは **`document.cookie`** を読み書きする | https://github.com/supabase/ssr/blob/v0.12.7/src/cookies.ts |
| cookie の属性 | 既定 `httpOnly: false`、`sameSite: 'lax'`、`path: '/'`、`maxAge` 400 日。**JS から読める**（HttpOnly ではない） | https://github.com/supabase/ssr/blob/v0.12.7/src/utils/constants.ts |
| flowType | **`'pkce'` に固定**（オプションの後ろで上書きしている）。`autoRefreshToken`・`detectSessionInUrl` はブラウザなら `true` | https://github.com/supabase/ssr/blob/v0.12.7/src/createBrowserClient.ts |
| シングルトン | ブラウザでは既定でシングルトン（`isSingleton` 未指定かつブラウザ） | 同上 |

**XSS から守れるか**: 守れない。localStorage でも `createBrowserClient` の cookie でも、ページ上の JS から読める場所にある。公式の立場は次のとおり。

- 「cookie を `HttpOnly` にするには？」→ **「必要ない。アクセストークンも refresh token もアプリの各部分に渡す前提の設計で、ブラウザ側はセッション維持のために refresh token を読める必要がある」**（https://supabase.com/docs/guides/auth/server-side/advanced-guide ）
- 「HTTP-only cookie に保存するのは、すべてのロジックがサーバーにあり HTML だけ返す従来型のアプリなら可能。ブラウザの JS でリッチな体験を作るアプリでは現実的でない（ブラウザがトークンを読めなくなる）」（https://supabase.com/docs/guides/auth/sessions の "Using HTTP-only cookies to store access and refresh tokens"）
- refresh token の再利用検知は「ログ等で漏れた refresh token」への対策で、「端末上でセッションを盗まれた場合は守らない」と明記（同 sessions ページ）。
- XSS 対策そのもの（CSP 等）について Supabase ドキュメントにまとまった記述は見つからなかった（未確認: supabase.com/docs 内を "XSS" で検索して確認）。

**この構成への含意（推測）**: ブラウザから Go の API を直接呼ぶ以上、JS がアクセストークンを読める必要があり、トークンは XSS に対して露出する。保存先を cookie にしても XSS 耐性は上がらない。サーバー（Next.js）でセッションを読まないなら `@supabase/ssr` を使う理由は薄く、素の `createClient`（localStorage）＋ `flowType: 'pkce'` で足りる。XSS への備えは CSP と、React の自動エスケープ・`dangerouslySetInnerHTML` を使わないことで行う。

## 3. Next.js 16: `cookies()` / `headers()`・nonce の CSP と `'use cache'`

### 3.1 `cookies()` / `headers()` を読むとどうなるか

| 状況 | 動き | 出典 |
| --- | --- | --- |
| Cache Components 有効、`<Suspense>` の内側で `cookies()` | その部分木だけリクエスト時にストリーミングし、残りは事前レンダリング（静的シェル）される | https://nextjs.org/docs/app/api-reference/functions/cookies （lastUpdated 2026-11-06） |
| Cache Components 有効、`<Suspense>` の外で `cookies()` | **そのルートは事前レンダリングできなくなる**（"Calling it outside a boundary prevents the route from being prerendered"） | 同上 |
| Cache Components なし | ページ・レイアウトで使うとルート全体が動的レンダリングになる | 同上 |
| `'use cache'` の中で `cookies()`/`headers()`/`searchParams` | **使えない**。呼び出し先の関数で読んでも `next-request-in-use-cache` エラー。外で読んで値を引数で渡すのが推奨 | https://nextjs.org/docs/app/api-reference/directives/use-cache （lastUpdated 2026-11-18） |

この構成では公開ページで `cookies()` を読まない（人によって違う部分はブラウザで描く）ので、静的シェルを壊さない。逆に、`@supabase/ssr` の `createServerClient` でサーバー側のセッションを読む構成にすると `cookies()` が必要になり、その部分は Suspense の内側の動的な穴になる。

なお Supabase の匿名ログインのドキュメントには「Next.js の静的レンダリングで、匿名ユーザー間で user のメタデータがキャッシュされたという報告がある。動的レンダリングを使うこと」という注意がある（https://supabase.com/docs/guides/auth/auth-anonymous ）。ユーザーごとの値をサーバーで描いてキャッシュに入れない、という意味で、ブラウザで描く今の方針と整合する（推測）。

### 3.2 CSP と nonce（Next.js の CSP ガイド、lastUpdated 2026-03-20）

出典: https://nextjs.org/docs/app/guides/content-security-policy

- **nonce を使うなら動的レンダリングが必須**: 「nonce を付けるには dynamic rendering を使わなければならない」「静的ページはビルド時に作られ、リクエストヘッダーがないので nonce を入れられない」。nonce を使うと「**すべてのページを動的にレンダリング**する必要があり、静的最適化と ISR は無効、CDN にキャッシュできない、**Partial Prerendering（PPR）とは両立しない**（静的シェルのスクリプトが nonce を持てない）」。
  - Next.js は proxy から渡されたリクエストの `Content-Security-Policy` ヘッダーから `'nonce-…'` を取り出し、フレームワークのスクリプト・ページのバンドル・Next.js が出すインラインのスクリプトとスタイルに自動で付ける。
  - 「ビルドは通るが、動的レンダリングにしていないと実行時にエラーになることがある」ので `await connection()` で明示的に動的にする例が載っている。
  - → **`'use cache'` で静的シェルを作る公開ページとは両立しない**。
- **nonce なし**（静的・キャッシュするページ向け）: `next.config.js` の `headers()` で固定の CSP を付ける。ガイドの例は **`script-src 'self' 'unsafe-inline'`**（開発時は `'unsafe-eval'` も）、`style-src 'self' 'unsafe-inline'`。
  - なぜ `'unsafe-inline'` が要るかの説明はガイドにない。Next.js がインラインの `<script>`（RSC のデータを流し込むもの）を出すためと考えられる（推測。ビルドした HTML に `self.__next_f.push(…)` のインラインスクリプトがあるかを見れば確認できる）。
- **SRI（実験的）**: `experimental.sri.algorithm`（`sha256`/`sha384`/`sha512`）。ビルド時に JS ファイルのハッシュを `integrity` 属性に付ける。「nonce の代わりに、静的生成を保ったまま厳しい CSP にできる」「CDN キャッシュと両立」。App Router のみ、14.0.0 で追加、「変更・削除されうる」。ガイドの SRI 例は `script-src 'self'`（`'unsafe-inline'` なし）。
  - ただし SRI は**外部ファイル**の改ざん検知で、インラインスクリプトを許可する仕組みではない。SRI だけで `'unsafe-inline'` なしの CSP がインラインの RSC スクリプトを通せるかは（未確認）: `experimental.sri` を有効にしてビルドし、`next start` でブラウザのコンソールに CSP 違反が出ないかで確認する。
- **開発時は `'unsafe-eval'` が必要**（React がデバッグ情報のために `eval` を使う）。本番では不要。
- 固定値の CSP を proxy で付けること自体はレンダリングに影響しない（nonce をリクエストヘッダー経由で Next.js に渡さない限り）と考えられるが、ガイドに明記はない（推測）。

**この構成への含意（推測）**: 公開ページを `'use cache'` で静的に保つなら nonce 方式は使えず、`script-src 'self' 'unsafe-inline'` の固定 CSP（＋必要なら実験的 SRI）になる。`'unsafe-inline'` があるとインラインスクリプトの注入は CSP で止められないので、XSS 対策の主役は「React のエスケープ・`dangerouslySetInnerHTML` を使わない・ユーザー入力を URL（`href`）に入れるときの検査」になり、CSP は `connect-src`・`frame-src`・`form-action`・`frame-ancestors`・`object-src`・`base-uri` などで被害の範囲を狭める役になる。

## 4. 匿名ユーザーを本登録にする（リンク）

前提: **手動リンク（manual linking）を有効にする必要がある**（"This requires you to enable manual linking"）。出典: https://supabase.com/docs/guides/auth/auth-anonymous

### 4.1 メール＋パスワード

順番は **① `updateUser({ email })` → ② メールのリンクか 6 桁 OTP で確認 → ③ `updateUser({ password })`**。「匿名ユーザーにパスワードを付けるには、先にメール（または電話番号）を確認する必要がある」（同上の JS の例とコメント）。

- 書き方: `supabase.auth.updateUser({ email }, { emailRedirectTo })`。PKCE（`flowType: 'pkce'`）でメールを変えるときは code challenge を付けて送るので、確認リンクは `?code=…` 付きで戻ってくる（https://github.com/supabase/supabase-js/blob/v2.119.2/packages/core/auth-js/src/GoTrueClient.ts の `_updateUser`）。
- サーバー側（supabase/auth v2.198.0）の確認結果:
  - 匿名ユーザーがメールも電話もなしにパスワードだけ送ると `422 validation_failed`「Updating password of an anonymous user without an email or phone is not allowed」（https://github.com/supabase/auth/blob/v2.198.0/internal/api/user.go ）。
  - 「メール確認なし（autoconfirm）」の設定なら、匿名ユーザーのメール追加はその場で確定する（同 user.go。今回はメール確認ありなので該当しない）。
  - メール変更の確認が済むと `is_anonymous` が `false` になる（https://github.com/supabase/auth/blob/v2.198.0/internal/api/verify.go ）。
  - **すでに別のユーザーが使っているメール**を `updateUser({ email })` に渡すと **`422 email_exists`**（"Email address already exists in the system."）（user.go、 https://supabase.com/docs/guides/auth/debugging/error-codes ）。

### 4.2 OAuth（Google / X）

- `supabase.auth.linkIdentity({ provider: 'google' })`（X なら `'x'`、6 章）。ブラウザでは返ってきた URL へ自動でリダイレクトする。ログイン中である必要がある（GoTrueClient.ts の `linkIdentity` の JSDoc、 https://supabase.com/docs/guides/auth/auth-identity-linking ）。
- **その OAuth の ID がすでに別ユーザーに付いている**と **`422 identity_already_exists`**（メッセージ "Identity is already linked to another user"。自分に付いている場合は "Identity is already linked"）（https://github.com/supabase/auth/blob/v2.198.0/internal/api/identity.go の `linkIdentityToUser`）。OAuth のコールバックで起きたエラーはリダイレクト先 URL のクエリ（とフラグメント）に `error`・`error_code`・`error_description` として付く（https://github.com/supabase/auth/blob/v2.198.0/internal/api/external.go の `redirectErrors` / `getErrorQueryString`）。
- リンクに成功すると `is_anonymous` は `false` になる（identity.go）。
- 手動リンクが無効だと `manual_linking_disabled`（error-codes ページ）。

### 4.3 ユーザー ID は変わるか

**変わらない**。どちらの方法も「今ログインしている（匿名）ユーザー」に ID（identity）やメールを追加する処理で、新しいユーザーは作らない（identity.go の `linkIdentityToUser` は `getTargetUser(ctx)` に identity を作る。user.go は同じ user を更新する）。公式ドキュメントも「匿名ユーザーを本登録に変えるには identity をリンクする」と説明している（https://supabase.com/docs/guides/auth/auth-anonymous ）。

### 4.4 衝突したとき（既存アカウントがある）の公式の指針

https://supabase.com/docs/guides/auth/auth-anonymous の "Resolving identity conflicts" / "Linking an anonymous user to an existing account":

1. 今のセッションが匿名か確かめる
2. `updateUser({ email })` を試す → エラー（既存ユーザーのメール）
3. 既存アカウントに `signInWithPassword` でログインし直す
4. 匿名ユーザーに紐づくデータの `user_id` を既存ユーザーに付け替える（アプリ側の処理）
5. 衝突の解き方（上書き・匿名側で上書き・マージ）をアプリで決める

つまり**自動マージはなく、アプリが自分でデータを移す**。サインインし直すと匿名ユーザーのセッションは失われるので、付け替えに必要な匿名ユーザーの ID（やアクセストークン）を先に控えておく必要がある（推測）。この構成ではデータは Go の API 側にあるので、付け替えは「匿名ユーザーの JWT と既存ユーザーの JWT の両方を Go に見せて、Go が付け替える」などの設計が要る（推測）。

| エラーコード | 意味（公式） | 起きる場面 |
| --- | --- | --- |
| `email_exists` | Email address already exists in the system. | 匿名ユーザーの `updateUser({ email })` で既存メール |
| `identity_already_exists` | The identity to which the API relates is already linked to a user. | `linkIdentity` で既存の Google / X アカウント |
| `user_already_exists` | User with this information … cannot be created again as it already exists. | `signUp` 系（本件のリンクでは user.go / identity.go は使わない） |
| `manual_linking_disabled` | Calling the supabase.auth.linkUser() and related APIs is not enabled on the Auth server. | 手動リンクが無効 |
| `validation_failed` | — | 匿名ユーザーがメールなしでパスワードだけ設定 |

出典: https://supabase.com/docs/guides/auth/debugging/error-codes （表のデータ元: https://github.com/supabase/supabase/blob/master/apps/docs/data/errorCodes/authErrorCodes.json ）、エラーコードの型: https://github.com/supabase/supabase-js/blob/v2.119.2/packages/core/auth-js/src/lib/error-codes.ts 。判定は `error.code` で行い、メッセージの文字列や HTTP ステータスに頼らない（error-codes ページの "Best practices"）。

## 5. 匿名ログインと Turnstile（CAPTCHA）

### 5.1 `signInAnonymously` に CAPTCHA のトークンを渡す

```ts
await supabase.auth.signInAnonymously({ options: { captchaToken } })
```

- 型: `SignInAnonymouslyCredentials = { options?: { data?: object; captchaToken?: string } }`。中では `POST /signup` に `gotrue_meta_security: { captcha_token }` として送る（https://github.com/supabase/supabase-js/blob/v2.119.2/packages/core/auth-js/src/lib/types.ts 、 GoTrueClient.ts の `signInAnonymously`）。
- 公式は「匿名ログインには invisible CAPTCHA か Cloudflare Turnstile を有効にすることを強く勧める」。IP ごとの上限は既定で 1 時間 30 回（https://supabase.com/docs/guides/auth/auth-anonymous の "Abuse prevention and rate limits"）。
- Supabase の CAPTCHA ガイドの Turnstile の例は **`@marsidev/react-turnstile`** の `<Turnstile siteKey onSuccess={setCaptchaToken} />`（例は `signUp` に `options: { captchaToken }`）。localhost で試すには Turnstile 側のドメイン許可に localhost を足す（https://supabase.com/docs/guides/auth/auth-captcha ）。

**CAPTCHA を有効にすると、どの呼び出しにトークンが要るか**（supabase/auth v2.198.0 のルーティング）:

| 要る | 要らない |
| --- | --- |
| `/signup`（`signUp`、**`signInAnonymously`**）、`/token` の `grant_type=password`（`signInWithPassword`）、`/recover`（`resetPasswordForEmail`）、`/resend`、`/otp`・`/magiclink`、SSO | `/token` の `grant_type=refresh_token`（自動更新）、`pkce`（`exchangeCodeForSession`）、`id_token`。OAuth のリダイレクト開始（`/authorize`）や `updateUser`・`linkIdentity` には `verifyCaptcha` が付いていない |

出典: https://github.com/supabase/auth/blob/v2.198.0/internal/api/api.go （`api.verifyCaptcha` の付いたルート）、 https://github.com/supabase/auth/blob/v2.198.0/internal/api/middleware.go （`verifyCaptcha`、`isIgnoreCaptchaRoute`）。トークンがないと `400 captcha_failed`「captcha protection: request disallowed (no captcha_token found)」。`signInWithOAuth` に CAPTCHA が要らない点はコードからの読み取り（ドキュメントに明記はない）。

### 5.2 Turnstile のトークン

| 項目 | 内容 | 出典 |
| --- | --- | --- |
| 有効期間 | 発行から **300 秒（5 分）** | https://developers.cloudflare.com/turnstile/get-started/server-side-validation/ （dateModified 2026-11-16） |
| 使い回し | **1 回だけ**。2 回目は `timeout-or-duplicate`（期限切れか検証済み）。再利用の検知は結果整合なので、ごく短い間隔なら通ることがある | 同上 |

→ 失敗・成功のどちらでも Supabase に送った後はウィジェットを `reset` して新しいトークンを取る（Supabase の hCaptcha の例も呼び出し後に `resetCaptcha()` している）。5 分以上たったトークンも使えない。

### 5.3 ウィジェットのモードと React

| モード（ダッシュボードで選ぶ） | 説明（公式） |
| --- | --- |
| Managed | 訪問者のリスクに応じて、操作なしかチェックボックスを自動で選ぶ |
| Non-Interactive | ウィジェットは見える（読み込み中の表示）が、操作は要らない |
| Invisible | 画面に何も出さず裏で実行する |

出典: https://developers.cloudflare.com/turnstile/concepts/widget/ （dateModified 2026-04-16）

- 埋め込み: `https://challenges.cloudflare.com/turnstile/v0/api.js`（明示的に描くなら `?render=explicit`）。SPA 向けに explicit rendering があり、`turnstile.render`/`reset`/`remove`/`execute`、オプション `execution: 'render' | 'execute'`、`appearance: 'always' | 'execute' | 'interaction-only'`。**api.js をプロキシしたりキャッシュしたりすると将来の更新で壊れる**（自前ホスト不可）。出典: https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/ （dateModified 2026-11-16）
- React: 公式（Cloudflare）の React コンポーネントはない。コミュニティ資料のページで **「`@marsidev/react-turnstile` を勧める。実際に導入して安全に動くことを確認した」** と書かれている（コミュニティ製で Cloudflare は保守しない、という断り書き付き）。出典: https://developers.cloudflare.com/turnstile/community-resources/ （dateModified 2026-11-05）

### 5.4 Turnstile に必要な CSP

出典: https://developers.cloudflare.com/turnstile/reference/content-security-policy/ （dateModified 2026-05-05）

| ディレクティブ | 値 |
| --- | --- |
| `script-src` | `https://challenges.cloudflare.com` |
| `frame-src` | `https://challenges.cloudflare.com` |
| `connect-src` | pre-clearance（事前クリアランス）モードを使うときだけ `'self'` が必要 |

- Cloudflare は nonce 方式の CSP を勧めている（`api.js` の script タグに nonce を付ければ動的に読み込むものにも伝わる）。`'strict-dynamic'` でも動く。

## 6. OAuth（Google / X）とコールバック

### 6.1 X のプロバイダー名

**`'x'`**。supabase-js の型 `Provider` に `'twitter'`（コメント: "Uses OAuth 1.0a"）と `'x'`（"Uses OAuth 2.0"）が別々にある（https://github.com/supabase/supabase-js/blob/v2.119.2/packages/core/auth-js/src/lib/types.ts ）。

```ts
await supabase.auth.signInWithOAuth({ provider: 'x', options: { redirectTo } })
await supabase.auth.linkIdentity({ provider: 'x', options: { redirectTo } })
```

Supabase の X のページ（https://supabase.com/docs/guides/auth/social-login/auth-twitter ）: JS の例は `provider: 'x'`、旧 **Twitter（OAuth 1.0a）は将来廃止予定**で OAuth 2.0 を勧める。X 側のコールバック URL は `https://<project-ref>.supabase.co/auth/v1/callback`（ローカルは `http://localhost:54321/auth/v1/callback`）。メールを受け取るには X アプリの設定で "Request email from users" を有効にする。

### 6.2 PKCE のコールバックをどこで受けるか

- PKCE では認証後に `https://自分のサイト/...?code=<...>` に戻り、`exchangeCodeForSession(code)` でセッションに交換する。**code は 5 分有効・1 回だけ**（https://supabase.com/docs/guides/auth/sessions/pkce-flow ）。
- **ブラウザだけのクライアント＋`detectSessionInUrl: true`（既定）なら、専用のルートハンドラーは不要**。クライアントの初期化時に URL の `?code=` と、保存しておいた code verifier（localStorage）を見つけると、自動で `_exchangeCodeForSession` を呼び、成功したら URL から `code` を消し（`history.replaceState`）、`SIGNED_IN` を通知する（https://github.com/supabase/supabase-js/blob/v2.119.2/packages/core/auth-js/src/GoTrueClient.ts の `_initialize` / `_getSessionFromURL` / `_isPKCECallback`）。
  - code verifier はブラウザの storage にあるので、交換は**同じブラウザ**で行う必要がある。サーバー（Route Handler）で交換する公式の形は、verifier を cookie に置く `@supabase/ssr` 前提（X のページの PKCE の注記）。今回のようにサーバーでセッションを持たない構成では、Route Handler で交換するとセッションがサーバー側にしか残らないので合わない（推測）。
  - URL にエラー（`error`・`error_code`・`error_description`）があれば初期化はエラーを返し、既存のセッションは消さない。`identity_already_exists` もこの経路で返る（同 `_initialize`）。画面でエラーを出すには、初期化の結果（`supabase.auth.initialize()` の戻り値）か URL のクエリを自分で読む必要がある（（未確認）: どちらが推奨かの公式記述は見つけていない）。
  - 同じブラウザで PKCE のフローを 2 つ同時に始めると、先の verifier が上書きされて先のフローの交換が失敗する。`experimental: { appendPkceFlowIdToRedirects: true }` で分けられる（pkce-flow ページ）。
- **専用ページを作るかどうか（推測）**: 必須ではないが、戻り先を 1 つのページ（例 `/auth/callback`、`'use client'` で処理して元のページへ戻す）に固定すると、許可リストを狭くでき、エラー表示と「戻り先の復元」を 1 か所にまとめられる。静的にキャッシュされたページでも、交換はブラウザで起きるので問題ない。Supabase の Next.js 向け注意として「ログイン直後は Next.js の prefetch のないページに一度送るのがよい」とある（https://supabase.com/docs/guides/auth/server-side/advanced-guide 。cookie で SSR する前提の話）。
- **素の `createClient` の既定は implicit** なので、PKCE にするには `flowType: 'pkce'` を明示する（1 章）。

### 6.3 `redirectTo` と許可リスト

出典: https://supabase.com/docs/guides/auth/redirect-urls

- `redirectTo` の URL は **Redirect URLs の許可リストに一致する必要がある**。指定しないとき・一致しないときは **Site URL** に戻る（Site URL はメール確認やパスワード再設定にも使われる）。
- ワイルドカード: `*`（`.` と `/` を含まない任意の文字列）、`**`（何でも）、`?` など。**本番は正確なパスを登録するよう推奨**（`**` は開発やプレビュー向け）。
- Netlify の例: `SITE_URL` は本番 URL、追加で `http://localhost:3000/**` と `https://**--my_org.netlify.app/**`（デプロイプレビュー）。
- ローカル・セルフホストでは `config.toml` の `auth.additional_redirect_urls`。

## 7. `signOut` のスコープ

出典: https://github.com/supabase/supabase-js/blob/v2.119.2/packages/core/auth-js/src/GoTrueClient.ts （`signOut` の JSDoc）、 https://github.com/supabase/supabase-js/blob/v2.119.2/packages/core/auth-js/src/lib/types.ts （`SignOut`）、 https://supabase.com/docs/guides/auth/signout

| `scope` | 動き |
| --- | --- |
| `'global'`（**既定**） | そのユーザーの**全端末・全セッション**をログアウト |
| `'local'` | 今のセッションだけ |
| `'others'` | 今のセッション以外すべて（今のセッションにはサインアウトのイベントが来ない） |

- JSDoc は「ログアウトボタンには普通 `{ scope: 'local' }` が望ましい」と明記。既定の `global` はオフラインだとエラーになりログインが残るので、そのときは `local` で再試行する。
- ログアウトは refresh token を無効にしてクライアントの JWT を消すが、**発行済みのアクセストークン（JWT）は期限まで有効のまま**（同 JSDoc）。Go の API が JWT を自前で検証するだけなら、ログアウト後も最大 1 時間は通る。
- 匿名ユーザーがログアウトすると、そのアカウントには二度と入れない（"the user can't access their account if they sign out…" https://supabase.com/docs/guides/auth/auth-anonymous ）。→ 匿名ユーザーには「ログアウト」を出さないか、データが消える旨を警告する（推測）。

## 8. Netlify で CSP などのレスポンスヘッダーを付ける

| 方法 | Next.js のページに効くか | 出典 |
| --- | --- | --- |
| `netlify.toml` の `[[headers]]` / `_headers` ファイル | **効かないと考えられる**。公式の制限:「カスタムヘッダーは Netlify が自前の保存領域から配るファイルにだけ付く。function や edge function が扱う URL（SSR のページなど）には付かない。その場合は function 側がヘッダーを返す」。Next.js のページは、事前レンダリング済みでも「デプロイ後の初回アクセス時に function がルートキャッシュから取り出す」（Netlify の Next.js ページ）ので function 経由になる。`/_next/static/*` のような静的ファイルには効く | https://docs.netlify.com/manage/routing/headers/ （更新 2025-12-01）、 https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview/ （更新 2026-02-04） |
| `next.config` の `headers()` | Netlify の Next.js アダプターは「Redirects and rewrites: Full Support」「Cache Components: Full Support」と書くが、**`headers()` についての記述はない**。Next.js の CSP ガイドの「nonce なし」の公式の形はこれ。**Netlify の CDN キャッシュから返るレスポンスにも付くかは（未確認）** | 同上、 https://nextjs.org/docs/app/guides/content-security-policy |
| `proxy.ts`（旧 middleware）で `response.headers.set` | Netlify では Edge Functions で動く（Full support）。「Netlify ではヘッダーとリダイレクトは middleware の**後**に評価される（単体の Next.js と違う）」という制限あり。proxy はリクエストごとに動くので、キャッシュ済みのページにも付くはずだが、Edge Function の実行回数が増える（推測） | https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview/ |

補足:
- `_headers` / `netlify.toml` のヘッダーは全デプロイ共通で、ブランチやデプロイコンテキストごとに変えられない（headers ページ）。
- Netlify で cache 可能なレスポンスは Next Runtime 5.5.0 以降、自動で durable cache を使う（https://docs.netlify.com/build/caching/caching-overview/ 。検索結果の要約から。本文は（未確認））。

**確認方法（未確認の点）**: `next.config` の `headers()` で CSP を付けてデプロイし、`curl -sI https://<site>/` と 2 回目以降（`cache-status` ヘッダーで Netlify の CDN ヒットを確認）の両方で `content-security-policy` が付くかを見る。付かなければ `proxy.ts` で付ける。

## 9. ブラウザから使う外部ドメインと CSP

| 用途 | ディレクティブ | 値 | 根拠 |
| --- | --- | --- | --- |
| Supabase Auth の API（`/auth/v1/*`: 匿名ログイン、パスワードログイン、トークン更新、PKCE の code 交換、`updateUser` など） | `connect-src` | `https://<project-ref>.supabase.co`（カスタムドメインならそのドメイン） | supabase-js は `fetch` で呼ぶ（GoTrueClient.ts の `_request`）。`fetch` は `connect-src` の対象（https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/connect-src ） |
| Supabase Realtime を使う場合 | `connect-src` | `wss://<project-ref>.supabase.co` | WebSocket も `connect-src` の対象（同 MDN）。今回使わないなら不要（推測） |
| Go の API | `connect-src` | `https://api.sekirepo.com` | 同上 |
| OAuth の開始（`signInWithOAuth` / `linkIdentity`） | なし | — | ブラウザでは返ってきた URL に `window.location` で移動する（トップレベルの移動）。CSP にトップレベルの移動を制限するディレクティブはなく、MDN の navigation directives は `form-action` と `frame-ancestors` だけ（https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy ）。ただし `linkIdentity` は先に `/auth/v1/user/identities/authorize` を `fetch`（GET）して URL を受け取ってから `window.location.assign` で移動するので、その `fetch` は上の Supabase の `connect-src` で足りる（GoTrueClient.ts の `linkIdentityOAuth`） |
| Turnstile | `script-src`・`frame-src` | `https://challenges.cloudflare.com` | 5.4 |
| Google / X のアイコン画像を表示するなら | `img-src` | `https://lh3.googleusercontent.com`、`https://pbs.twimg.com` など | （未確認）: 実際の `user_metadata.avatar_url` のホストを見て決める |

- `default-src` は `connect-src`・`frame-src` などの fetch 系ディレクティブの代わりになるが、`form-action` には効かない（同 MDN）。
- Supabase のドキュメントに CSP の設定例は見つからなかった（supabase/supabase リポジトリの `apps/docs/content` を `connect-src` で検索して 0 件）。

### 例（推測。nonce なし・公開ページをキャッシュする前提）

```
default-src 'self';
script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com;
style-src 'self' 'unsafe-inline';
img-src 'self' blob: data:;
font-src 'self';
connect-src 'self' https://<project-ref>.supabase.co https://api.sekirepo.com;
frame-src https://challenges.cloudflare.com;
object-src 'none';
base-uri 'self';
form-action 'self';
frame-ancestors 'none';
upgrade-insecure-requests;
```

（Next.js の CSP ガイドの「nonce なし」の例に、Turnstile と Supabase・Go の API を足したもの。開発時は `script-src` に `'unsafe-eval'` を足す。）


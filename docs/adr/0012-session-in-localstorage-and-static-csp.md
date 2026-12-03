# セッションは localStorage に置き、CSP は nonce なしの固定にする

Supabase Auth のセッション（JWT と refresh token）は、supabase-js の既定のとおりブラウザの localStorage に置く。`@supabase/ssr` の Cookie は使わない。CSP は nonce を使わず、固定の値を `next.config` の `headers()` で全ページに付け、`script-src` に `'unsafe-inline'` を許す。

「HttpOnly の Cookie にすれば XSS で盗まれない」と考えがちだが、`@supabase/ssr` の Cookie は `httpOnly: false` で JS から読める（ブラウザの supabase-js が refresh token を読む必要があるため。Supabase の公式もこの立場）。XSS への強さは localStorage と変わらず、サーバーで `cookies()` を読めばそのページはキャッシュできなくなる。このサイトでは、公開ページは JWT を使わず、自分用の部分はブラウザで描くので、サーバーがセッションを読む場面がない。

nonce を使う CSP はスクリプトを最も強く守れるが、Next.js では全ページが動的レンダリングになり、公開ページのキャッシュ（`'use cache'`）と両立しない。キャッシュを優先し、XSS は「投稿者の入力をテキストとして描くだけにする（`dangerouslySetInnerHTML` を使わない）」ことと、固定の CSP で外のスクリプトの読み込みと外への送信（`connect-src`）を止めることで守る。

調査：`docs/research/frontend-auth.md`。決めたチケット：`.scratch/frontend/issues/05-auth-in-browser.md`。

## Considered Options

- **`@supabase/ssr` の Cookie**：XSS への強さは変わらず、サーバーで読むとキャッシュできなくなる。
- **自前の HttpOnly の Cookie（BFF）**：Next.js のサーバーがトークンを持ち、API への呼び出しを中継する。XSS でトークンは盗まれないが、Next.js が書き込みの経路になり（データ取得の方針で否定した）、Netlify の関数の実行が増える。
- **nonce を使う CSP**：`'unsafe-inline'` を外せるが、全ページが動的レンダリングになる。
- **SRI（実験的）**：静的生成と両立するが、インラインスクリプトに効くかは確認できていない。

## Consequences

- XSS が起きれば、そのブラウザのセッションは盗まれうる。発行済みの JWT はログアウトしても期限（1 時間）まで有効。
- CSP の `script-src 'unsafe-inline'` は、インラインのスクリプトの注入を止めない。止められるのは外のオリジンからの読み込みと送信。
- Netlify では `netlify.toml` と `_headers` は Next.js のページに付かないので、ヘッダーは `next.config` の `headers()` で付ける。キャッシュから返すレスポンスにも付くかは縦切り 1 で確かめる。
- Next.js の SRI が安定し、インラインスクリプトも守れるようになったら、`'unsafe-inline'` を外せないか見直す。

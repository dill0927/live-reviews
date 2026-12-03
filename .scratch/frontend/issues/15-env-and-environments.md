# 環境変数と dev/prod の切り替え

Type: grilling
Status: resolved
Blocked by: 08

## Question

フロントの環境ごとの値を、どこに置いてどう切り替えるか決める。

- 値の一覧：API のオリジン（`api-dev` / `api`）、Supabase の URL と公開鍵、Turnstile のサイトキー、画像のオリジン（`img-dev` / `img`）、dev のフロントの URL（`develop--<サイト名>.netlify.app`。Supabase の `site_url` に入れる）、再検証の秘密の値 `REVALIDATE_SECRET`（Netlify の秘密の環境変数、環境ごと。「[投稿直後の一覧への反映](06-post-and-revalidation.md)」）
- ビルド時に埋める値（`NEXT_PUBLIC_*`）と Netlify の環境変数（ブランチごとに値を分けられるか）のどちらに置くか。ローカルの `.env` の扱い
- CSP（「[ブラウザでの認証と XSS 対策](05-auth-in-browser.md)」）の `connect-src`・`img-src` をこの値から組み立てる方法
- `lib/api/server.ts`・`lib/api/browser.ts` の `baseUrl`（「[ディレクトリ構成と API クライアント](08-layout-and-api-client.md)」）

補足（「[OG 画像・sitemap・generateMetadata](13-og-sitemap-metadata.md)」から）：環境を見分ける値（`robots.ts` の中身と dev の `X-Robots-Tag: noindex` の切り替え）と、環境ごとのサイトの URL（`metadataBase`・canonical・sitemap の URL）も要る。

補足（「[投稿フォームと画像アップロード](14-post-form-and-image-upload.md)」から）：画像はブラウザから S3 のアップロード用のバケットへ直接 `fetch` で POST するので、CSP の `connect-src` にそのオリジン（presigned POST の URL のオリジン。例：`https://<バケット名>.s3.ap-northeast-1.amazonaws.com`）も要る。環境ごとに違う。

## Resolution（2026-12-03）

### 確かめた事実

- Netlify は環境変数の値を、本番・ブランチデプロイ・特定のブランチ（`develop`）・ローカルごとに分けられる。`netlify.toml` でも、画面・CLI でも設定できる。ただし **`netlify.toml` の変数はビルドのときにしか使えず**（スコープは Builds と Post processing だけ）、実行中の関数から読むには画面・CLI・API で設定する（[Netlify docs: Get started with environment variables](https://docs.netlify.com/build/environment-variables/get-started/)）。
- `next build` はいつも production として動き、`.env.production` を読む。そのため `.env.*` のファイルでは、Netlify 上の dev と prod を分けられない。
- Next.js が値を埋め込むのは、`process.env.NEXT_PUBLIC_X` と名前をそのまま書いたときだけ。`process.env[name]` のように名前を組み立てると埋め込まれない（Next.js の公式ドキュメント「Environment Variables」）。
- Supabase の鍵は、新しい publishable key を前提にする（[調査メモ](../../../docs/research/supabase-aws-integration.md)）。今の `frontend/` は旧式の `NEXT_PUBLIC_SUPABASE_ANON_KEY` を使っている。

### 決めたこと

**値の一覧**（どれもブラウザに配る値で、秘密ではない）

| 変数 | prod | dev | ローカル | 使う場所 |
|---|---|---|---|---|
| `NEXT_PUBLIC_APP_ENV` | `prod` | `dev` | `local` | `robots.ts`・`X-Robots-Tag` |
| `NEXT_PUBLIC_SITE_URL` | `https://www.sekirepo.com` | `https://develop--<サイト名>.netlify.app` | `http://localhost:3000` | `metadataBase`・canonical・sitemap・Auth の戻り先（`/auth/callback`） |
| `NEXT_PUBLIC_API_ORIGIN` | `https://api.sekirepo.com` | `https://api-dev.sekirepo.com` | `http://localhost:8080` | `lib/api/server.ts`・`lib/api/browser.ts` の `baseUrl`、CSP の `connect-src` |
| `NEXT_PUBLIC_SUPABASE_URL` | prod のプロジェクト | dev のプロジェクト | `http://127.0.0.1:54321` | `lib/supabase.ts`、CSP の `connect-src` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | prod | dev | ローカルの鍵 | `lib/supabase.ts` |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | prod 用のウィジェット | dev 用のウィジェット | テスト用 `1x00000000000000000000AA` | Turnstile |
| `NEXT_PUBLIC_IMAGE_ORIGIN` | `https://img.sekirepo.com` | `https://img-dev.sekirepo.com` | なし | CSP の `img-src` |
| `NEXT_PUBLIC_UPLOAD_ORIGIN` | アップロード用バケットのオリジン | 同じく dev | なし | CSP の `connect-src` |

- 環境の名前は独立した変数にする。URL から判断すると、URL を変えたときに `robots` の切り替えが静かに壊れるため。
- 画像の URL は API が返すので、画像と S3 のオリジンは CSP にしか使わない。S3 は `https://*.s3.ap-northeast-1.amazonaws.com` のようなワイルドカードにしない（攻撃者のバケットへも送れてしまい、CSP で外への送信を止める意味がなくなる）。
- Turnstile のウィジェットは、バックエンドの「[Supabase の設定の分け方と Auth の設定](../../backend-infra/issues/14-supabase-config-and-auth.md)」のとおり dev 用と prod 用の 2 つ。
- 旧式の anon key はやめ、publishable key にする。

**置き場所**

- **prod と dev**：`frontend/netlify.toml` の `[context.production.environment]` と `[context.develop.environment]` に書いて、コミットする。値がリポジトリに残ってレビューでき、`NEXT_PUBLIC_*` はビルドのときに埋め込まれるので、ビルドでしか使えない制約は問題にならない。サーバー側（`lib/api/server.ts`）も同じ値を使う。`deploy-preview` とほかのブランチのコンテキストは書かない（PR のプレビューは作らない。もし作られても、値がないのでビルドが止まる）。`<サイト名>` は、縦切り 1 で Netlify にサイトを作ってから書き込む。
- **ローカル**：`frontend/.env.development`（`next dev` だけが読む）に書いて、コミットする。バックエンドの `backend/.env.local` と同じ扱い。`.gitignore` の `.env*` に `!.env.development` を足す。人ごとの上書きは、無視される `.env.local` で行う。`.env` にしないのは、`next build` でも読まれ、Netlify で値を書き忘れても localhost の値で黙ってビルドが通ってしまうため。そのぶん、ローカルで `next build` を試すときは値を自分で渡す。
- **`REVALIDATE_SECRET`**：Route Handler が実行中に読むので、`netlify.toml` には置けない。`netlify env:set REVALIDATE_SECRET <値> --secret --context production`（と `--context branch:develop`）で設定し、スコープは Functions にする。値は Parameter Store の同じ環境の値とそろえる。ローカルでは設定せず、値がなければ Route Handler はいつも 401 を返す（Go もローカルでは呼ばない）。テストでは `vi.stubEnv` で値を入れる。

**読み方：`src/lib/env.ts`**

- `process.env.NEXT_PUBLIC_API_ORIGIN` のように 1 つずつ名前で書いて読み、空なら例外を投げる。ほかのファイルは `env.apiOrigin` のように、このモジュールから読む。
- `next.config.ts` もこれを import するので、値が足りなければビルドの最初で止まる。
- 画像と S3 のオリジンは、`APP_ENV` が `local` のときだけ空を許す。zod は使わない（確かめるのは「空でないか」だけのため）。

**CSP**

- `next.config.ts` の `headers()` で、上の値から組み立てる（値はビルドのときに決まるので固定の CSP のままで、キャッシュと両立する）。形は「[ブラウザでの認証と XSS 対策](05-auth-in-browser.md)」のとおりで、`connect-src` に API・Supabase・アップロード用 S3、`img-src` に画像のオリジンを入れる。値が「なし」のものは含めない。
- ローカル（`next dev`）にも付け、開発時だけ `script-src` に `'unsafe-eval'` を足す（React が開発モードで `eval` を使うため。Next.js 公式の CSP の例も同じ）。CSP の漏れに、dev へ出す前に気づける。
- dev の `X-Robots-Tag: noindex` も、`APP_ENV` を見て同じ `headers()` で付ける。

### 縦切り 1 で確かめること

- `NEXT_PUBLIC_*` がサーバー側のコード（`lib/api/server.ts`・`next.config.ts`）でも、Netlify のビルドで期待どおりの値になるか（未確認。dev にデプロイして、`curl -I` で CSP の中身を、ページの canonical で `SITE_URL` を見る）。
- ローカルの Supabase の publishable key が固定の値か（未確認。`supabase status` で確かめる）。

### 書いたもの

- このチケットとマップ。ADR は書かない（どれもあとから直せ、Next.js と Netlify の標準のやり方のため）。CONTEXT.md も変えない（新しい用語はない）。

### 申し送り

- CI/CD のマップへ：`netlify.toml` のコンテキストごとの値は、Git 連携のビルドならブランチに合わせて自動で選ばれる。CLI でデプロイするなら、`--context` の指定が要るかを確かめる（未確認）。`REVALIDATE_SECRET` は CI に置かず、Netlify に手で設定する。

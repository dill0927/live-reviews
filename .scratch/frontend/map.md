# フロントエンド（領域別マップ）

Label: wayfinder:map
Status: 完了（2026-11-04 作成、2026-12-03 完了）
親：[SEKI-REPO リプレイス（メタマップ）](../seki-repo-replace/map.md) の「領域別マップへの引き継ぎ」の 3 番目

## Destination

`frontend/`（Next.js）の構成・ライブラリ・方針がすべて決まり、縦切り 1「会場一覧」から「画像付きの投稿」までを、このマップへ判断を戻さずに実装できる。あわせて、[バックエンド＋インフラ](../backend-infra/map.md) のマップに残した「CloudFront のキャッシュ」と「CORS」を決めて戻す。

## Notes

- **計画だけ（短く）**のマップ。実装は縦切りで行う。作らないと決められないものがあるときだけ、捨てる前提の試作チケットにする（コードは `prototype/<名前>` ブランチに置き、develop にはマージしない）。
- 今の `frontend/` は参考として見るだけで、**新しく作り直す**（データの流れが根本から変わり、本番ユーザーがいないため）。prod の切り替えは、Supabase の設定で決めた「新しいフロントに切り替える日」にまとめて行う。
- 見た目と操作（UI ライブラリ・shadcn/ui の導入、ダークモード、投稿フロー、エラーや「処理中」の見せ方）は UI/UX のマップで扱う。縦切り 1 では Tailwind だけの仮の見た目にする。
- セッションごとに `/grilling` と `/domain-modeling` を使う。research チケットは `/research` のサブエージェントで解決し、結果は `docs/research/` に置く。
- 用語は [CONTEXT.md](../../CONTEXT.md) に従う（「座席レポ」「アイドル」など）。ADR の 3 条件（元に戻しにくい・背景なしでは意外・本物のトレードオフ）を満たす判断は `docs/adr/` に残す。
- 学習も兼ねるので、各判断では「なぜそうするか」を言語化する。
- コスト：固定費のかかる構成は使わない（AWS の無料枠を最優先する方針と同じ）。
- チケットのファイルは `issues/` にある。frontier（今取りかかれるもの）は、`Status: open` で、`Blocked by` のチケットがすべて resolved のもののうち、番号が若い順。取りかかるときは `Status: claimed` にしてから始める。
- 決定済みの前提（チャーティング時に確定）：
  - データ取得の方針は [フロントのデータ取得の方針](../seki-repo-replace/issues/11-frontend-data-fetching.md) のとおり（公開ページは Server Components と ISR、人によって違う部分はブラウザから Go の API を直接呼び TanStack Query と openapi-fetch で扱う、Next.js は書き込みの経路にならない）。
  - ホスティングは Vercel を前提にせず、決め直す（今まで比べて選んだ記録がなかったため）。収益化（広告・アフィリエイトなど）は今は予定がないが、将来の可能性は残したい。
  - Next.js は最新の安定版から始める。
  - フロントの単体テストの方針はこのマップで決める（E2E は CI/CD のマップ）。

## Decisions so far

<!-- 解決したチケットごとに1行：[チケット名](issues/NN-xxx.md) — 結論の要約 -->

- [Next.js の最新版とキャッシュの仕組みの調査](issues/01-nextjs-caching-research.md) — 最新は 16.4.5（React 19.3、Turbopack が既定）。キャッシュは Cache Components（`use cache`・`cacheLife`・`cacheTag`）が推奨で、60 秒の ISR は `cacheLife('minutes')`。外部からの再検証は秘密の値を確かめる Route Handler で `revalidateTag`。セルフホストは 1 台なら素直に動き、複数台・サーバーレスは共有のキャッシュハンドラーなどが要る（調査：[docs/research/nextjs-caching.md](../../docs/research/nextjs-caching.md)）
- [ホスティングの調査](issues/02-hosting-research.md) — Vercel Hobby は広告を載せると商用扱いで Pro（月 $20）が要る。Amplify は Next.js 15 までで、オンデマンド ISR に対応していない。固定費なし・広告の余地・オンデマンド再検証・Next.js 16 をすべて満たすのは OpenNext on AWS（Terraform を全部自分で書く）と Cloudflare Workers（Free は CPU 10 ms/リクエスト、超えたら月 $5）の 2 つ（調査：[docs/research/frontend-hosting.md](../../docs/research/frontend-hosting.md)）
- [ホスティングの決定](issues/03-hosting-decision.md) — **2026-11-09 取り消し**（下の実測を参照）。Cloudflare Workers Free に OpenNext で載せる（[ADR 0010](../../docs/adr/0010-frontend-on-cloudflare-workers.md)）。CPU 10 ms に収まらなければ OpenNext on AWS へ。Worker は環境ごと（`www`・`www-dev`）、PR プレビューなし。Worker は Wrangler、R2（と D1）は Terraform。ルートは Redirect Rule で www へ
- [Cloudflare Workers Free の CPU 時間の実測](issues/10-workers-cpu-prototype.md) — 収まらない。キャッシュから返すだけで CPU 中央値 42 ms（上限 10 ms）、`next/og` は 170 ms 前後で一部は 503。ホスティングは「[ホスティングの決め直し](issues/11-hosting-redecision.md)」で決め直す。あわせて、Cache Components は OpenNext の Cloudflare 版で壊れる、R2 は無料枠でも支払い方法の登録が要る、DNS はまだお名前.com にある（試作：`prototype/workers-cpu` ブランチ）
- [ホスティングの決め直し](issues/11-hosting-redecision.md) — **Netlify Free**（条件付き。「[Netlify Free の試作](issues/12-netlify-prototype.md)」で確かめてから ADR 0011）。物差しは「広告を入れても固定費なし・従量課金は受け入れる・Cache Components は必須でない・手間は少なく」。駄目なら OpenNext on AWS（Terraform）。prod は `main`、dev は `develop` のブランチデプロイ（クレジットを使わない）。DNS は Cloudflare のまま（調査：[docs/research/frontend-hosting-recheck.md](../../docs/research/frontend-hosting-recheck.md)）。dev の URL は下の試作で改めた
- [Netlify Free の試作](issues/12-netlify-prototype.md) — **Netlify Free で確定**（[ADR 0011](../../docs/adr/0011-frontend-on-netlify-free.md)）。Cache Components・`revalidateTag(tag, { expire: 0 })`・`next/og` はすべて動いた。日本からはシンガポールの Edge で、当たれば 0.1 秒以内・外れると 0.3〜2 秒（受け入れる）。CLI の `--prod` も 15 クレジット、下書きは 0。dev は `www-dev` を付けられないので `develop--<サイト名>.netlify.app` のまま。`www` は Cloudflare のプロキシをオフ。新しいアカウントは既定で外から見られない保護が付く（試作：`prototype/netlify` ブランチ）
- [ページと URL の一覧](issues/04-pages-and-urls.md) — URL は用語に合わせて `/venues/[id]`・`/seat-reports/[id]` などに変え、旧 `/venue/[id]` は 308。データのある公開ページはすべて `cacheLife('minutes')`、投稿・編集・マイページ・ログインは外枠だけ返してブラウザで描く（`noindex`）。いいね済み・編集ボタン・ログイン状態はブラウザで埋める。会場ページの絞り込みは URL のクエリ。縦切りは 1 会場一覧 → 2 閲覧 → 3 匿名での投稿 → 4 編集と削除 → 5 本登録とログイン → 6 画像付きの投稿 → 7 いいね
- [ブラウザでの認証と XSS 対策](issues/05-auth-in-browser.md) — セッションは supabase-js の既定の localStorage（`flowType: 'pkce'`、`@supabase/ssr` は使わない）、CSP は nonce なしの固定の値を `next.config` の `headers()` で付ける（`'unsafe-inline'` を許す。[ADR 0012](../../docs/adr/0012-session-in-localstorage-and-static-csp.md)）。匿名サインインは「投稿する」を押したとき、Turnstile は Managed ＋ `interaction-only`。匿名で書いた座席レポは、本登録でも既存のアカウントへのログインでも引き継ぐ（既存なら退避した匿名の JWT で Go が付け替える。エンドポイントはバックエンドへ申し送り）。コールバックはブラウザのページ `/auth/callback` 1 つ、戻り先は `?next=` を同じサイトのパスだけ。401 は匿名なら投稿し直し・本登録なら `/login`、403 は本登録へ、429 は残り時間（調査：[docs/research/frontend-auth.md](../../docs/research/frontend-auth.md)）
- [投稿直後の一覧への反映](issues/06-post-and-revalidation.md) — オンデマンド再検証を使う。Go が座席レポの投稿・編集・削除をコミットした後、同期で（2 秒で打ち切り、失敗しても書き込みは成功）`POST /api/revalidate` に `venue_id`・`seat_report_id` を秘密のヘッダー付きで送り、Route Handler がタグ（`venue:<id>`・`seat-report:<id>`・`seat-reports:latest`）に変えて `revalidateTag(tag, { expire: 0 })`。いいね・表示名・退会は時間任せで、`cacheLife('minutes')` は保険に残す。投稿・削除の後は会場ページ、編集の後は詳細へ移す
- [CloudFront のキャッシュと CORS](issues/07-cloudfront-cache-and-cors.md) — API の CloudFront ではキャッシュしない（`CachingDisabled`。再検証の後に古いレスポンスでページを作り直さないため）。CORS は Go のミドルウェアのいちばん外側で `rs/cors` が返し、API Gateway の CORS は使わない（プリフライトのため `OPTIONS` のルートが要る）。オリジンは環境ごとに 1 つ（`www`・`develop--<サイト名>.netlify.app`・`localhost:3000`）を `CORS_ALLOWED_ORIGINS` で渡し、`Retry-After`・`X-Request-Id` を読めるようにし、Max-Age は 7200。アップロード用の S3 はバケットの CORS で `POST` だけを同じオリジンに許可する。ローカルでは画像のアップロードを試さない。バックエンド＋インフラのマップへ戻した
- [ディレクトリ構成と API クライアント](issues/08-layout-and-api-client.md) — `src/` の下を `app/`（ルーティングだけ）・`features/<用語>/`（`server.ts` にキャッシュする取得関数、`queries.ts` にブラウザのフック）・`lib/` に分ける。`'use client'` は境目のファイルだけ。openapi-fetch のクライアントはサーバー用（JWT なし・`server-only`）とブラウザ用（`getSession()` で JWT・`client-only`）の 2 つ。TanStack Query は openapi-react-query でキーは自動、会場ページの一覧はキャッシュした 1 ページ目を `initialData`、楽観的更新はいいねだけ。エラーは `ApiError` の `kind`（`network`・Problem の名前・`unknown`）で呼んだ側が振り分ける。`make gen` に openapi-typescript を足す。フォームは別チケットに分けた
- [フロントのテスト方針](issues/09-frontend-test-strategy.md) — Vitest・Testing Library・jsdom を使う。主力は Client Component を操作して確かめるテスト。ほかに、分岐の多い純粋な関数と、再検証の Route Handler（秘密のヘッダー・タグ・400）もテストする。async の Server Component とキャッシュする取得関数は E2E に任せる。API の偽物は MSW v3 と openapi-msw で作り、レスポンスまで型を付けて `tsc` でスキーマとのずれを止める。偽物のないリクエストは失敗させる（`onUnhandledFrame: 'error'`）。Supabase は `vi.mock`。テストは対象の隣に、共通の部品は `src/test/` に置く。`make test` で Go のあとに `tsc --noEmit && vitest run` を流す。縦切りの完了条件は、主な操作の正常系と主な `ApiError` の `kind`
- [OG 画像・sitemap・generateMetadata](issues/13-og-sitemap-metadata.md) — OG はトップが固定の画像、会場がその会場の写真、座席レポだけ `next/og` のカード（`opengraph-image.tsx`、`'use cache'` と `seat-report:<id>` のタグ。Netlify でキャッシュされなくても受け入れる）。sitemap はトップ・会場・座席レポ全件・規約の 1 ファイルで `cacheLife('hours')`、座席レポ全件は Go に足す軽いエンドポイント（仮：`GET /sitemap/seat-reports`）から取る（バックエンドへ申し送り）。`generateMetadata` は `'use cache'` でページと同じ取得関数を使い、canonical を付ける。`robots.ts` で環境ごとに中身を変え、dev は `X-Robots-Tag: noindex` も付ける。縦切り 1 は共通のメタデータと robots、2 は会場・座席レポのメタデータと OG と sitemap
- [投稿フォームと画像アップロード](issues/14-post-form-and-image-upload.md) — React Hook Form ＋手書きの zod（生成した本文の型に合うかを `tsc` で確かめる）。項目名は本文とそろえ（アイドルだけ `idol` の 1 項目）、Go の `validation` の `errors` は `[{ pointer, detail }]` にして `setError` で付ける（バックエンドへ申し送り）。画像は選んだらすぐ発行 → S3 へ POST → 1 秒ごとに変換待ち（30 秒で打ち切り）、RHF には `ready` の画像だけを持ち、終わっていない画像があるあいだは「投稿する」を押せない。本登録の 401 では入力を `sessionStorage` に退避。成功したら一覧のクエリを無効化し `router.refresh()`。テストの S3 は MSW、Turnstile は `vi.mock`
- [環境変数と dev/prod の切り替え](issues/15-env-and-environments.md) — 公開してよい 8 つの値（`NEXT_PUBLIC_APP_ENV`・`SITE_URL`・`API_ORIGIN`・`SUPABASE_URL`・`SUPABASE_PUBLISHABLE_KEY`・`TURNSTILE_SITE_KEY`・`IMAGE_ORIGIN`・`UPLOAD_ORIGIN`）は、prod と dev を `netlify.toml` の `production`・`develop` のコンテキストに、ローカルを `.env.development` に書いてコミットする。`REVALIDATE_SECRET` だけは実行中に読むので、Netlify の CLI で環境ごとに秘密として設定する（ローカルはなしで 401）。値は `src/lib/env.ts` で 1 つずつ読み、足りなければビルドを止める。CSP と dev の `noindex` は `next.config.ts` でこの値から組み立て、ローカルにも付ける（開発時だけ `'unsafe-eval'`）。anon key は publishable key に替える

## Not yet specified

（なし。残りの論点はすべてチケットになった）

## Out of scope

- UI ライブラリ・shadcn/ui の導入、見た目と操作：UI/UX のマップで扱う。
- E2E テスト：CI/CD のマップで扱う。
- 既存の座席レポの URL（`/review/[id]`）の転送：座席レポは移行しないため、転送先がない。
- アイドルで会場をまたいで探すページ：今の画面になく、まず会場から探す流れを作り直すのが先のため。API（`GET /seat-reports` の `idol_id`）はあるので、あとから足せる（「[ページと URL の一覧](issues/04-pages-and-urls.md)」）。
- 利用規約とプライバシーポリシーの中身の見直し：ページの作り方ではなく prod の切り替えの前提条件のため、メタマップへ申し送った（「[ページと URL の一覧](issues/04-pages-and-urls.md)」）。

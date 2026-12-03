# ディレクトリ構成と API クライアント

Type: grilling
Status: resolved
Blocked by: 04

## Question

`frontend/` の中の構成と、Go の API の呼び方を決める。

- ディレクトリ構成（`app/` と機能ごとのまとまり（features など）の分け方、Server Components と Client Components の境目）
- openapi-typescript の生成先と `make gen` への組み込み（ADR 0001）
- openapi-fetch のクライアントを、サーバー（ISR）とブラウザ（JWT 付き）でどう分けるか
- TanStack Query の使い方：クエリキーの決め方、ISR で取ったデータを初期値にするか、楽観的更新をどこで使うか（いいねなど）
- フォームとバリデーション（ライブラリを使うか、OpenAPI のスキーマから検証を作るか）
- RFC 9457 のエラー（`urn:sekirepo:problem:<名前>`）をフロントでどう受けて振り分けるか（見せ方は UI/UX のマップ）

大きければ、解くときに分ける。

補足（「[ページと URL の一覧](04-pages-and-urls.md)」から）：ページと描き方・呼ぶエンドポイントは同チケットの表のとおり。いいね済みは `GET /me/likes` を表示中のページの分まとめて 1 回（本登録したユーザーだけ）。会場ページの絞り込みは URL のクエリをブラウザ側（`useSearchParams`）で読み、サーバー側で `searchParams` を読まない。

補足（「[投稿直後の一覧への反映](06-post-and-revalidation.md)」から）：`app/api/revalidate/route.ts`（Go から呼ばれる再検証の Route Handler）を置く。タグの名前（`venue:<id>`・`seat-report:<id>`・`seat-reports:latest`）を、キャッシュする取得関数の `cacheTag` と Route Handler で共有する。

補足（「[ブラウザでの認証と XSS 対策](05-auth-in-browser.md)」から）：supabase-js の `createClient`（ブラウザだけ、`flowType: 'pkce'`）・`onAuthStateChange` を見る認証の Provider（ユーザーが変わったら `queryClient.clear()`）・リクエストのたびに `getSession()` で JWT を付ける openapi-fetch のミドルウェアの置き場所を決める。401・403・429 の振り分けの動きは同チケットで決めた。CSP は `next.config` の `headers()` に書く。

補足（「[CloudFront のキャッシュと CORS](07-cloudfront-cache-and-cors.md)」から）：Go より手前で返る応答（WAF のブロック、API Gateway のスロットリングの 429、CloudFront のエラー）には CORS のヘッダーが付かないので、ブラウザの `fetch` では `TypeError` になり中身は読めない。エラーの振り分けで「通信できなかった」として扱う。Go が返すエラー（401・403・429 など）は CORS のヘッダー付きで読め、`Retry-After` と `X-Request-Id` も読める。

## Resolution（2026-11-25）

### 決めたこと

**分け方**：フォームとバリデーションは、マップの霧の「画像アップロードのブラウザ側の流れ」と合わせて「[投稿フォームと画像アップロード](14-post-form-and-image-upload.md)」に分けた（どちらも投稿・編集フォームの話で、縦切り 3 から要るため）。このチケットでは、構成・API クライアント・TanStack Query・エラーの受け方を決めた。

**ディレクトリ構成**

```
frontend/src/
├── app/                    ← ルーティングだけ。page.tsx・layout.tsx は薄く、features の部品を並べる
│   ├── providers.tsx       ← QueryClientProvider（外）と AuthProvider（内）
│   └── api/revalidate/route.ts
├── features/               ← CONTEXT.md の用語ごと：venues / seat-reports / idols / auth / me
│   └── seat-reports/       ← いいねもここ
│       ├── components/
│       ├── server.ts       ← キャッシュする取得関数（'use cache'・cacheLife・cacheTag）
│       └── queries.ts      ← ブラウザ用の TanStack Query のフック
└── lib/
    ├── api/
    │   ├── schema.gen.ts   ← openapi-typescript の生成物（コミットする）
    │   ├── server.ts       ← JWT なしのクライアント（server-only）
    │   ├── browser.ts      ← JWT 付きのクライアントと openapi-react-query の $api（client-only）
    │   └── errors.ts       ← ApiError
    ├── supabase.ts         ← ブラウザ用の createClient（flowType: 'pkce'、client-only）
    └── cache-tags.ts       ← venueTag(id)・seatReportTag(id)・LATEST_SEAT_REPORTS_TAG
```

`app/` の中の `_components` にページごとにまとめる案は採らない（会場ページと詳細で座席レポの部品を共有するため、置き場所に迷う）。

**Server Components と Client Components の境目**

- 既定は Server Components。Client にするのは、操作するもの（絞り込み・ボタン・フォーム）と、人によって違うもの（いいね済み・編集ボタン・ヘッダーのログイン状態）だけ。末端の小さい部品にする。
- `'use client'` は、Server Component から import される**境目のファイルにだけ**付ける。そこから import される部品・関数は自動でブラウザ側になるので付けない（[React の公式ドキュメント](https://react.dev/reference/rsc/use-client)で確認）。hooks を使わない見た目だけの部品は、印を付けなければサーバーとブラウザの両方から使える。
- 注意：境目は import の関係で決まり、画面の親子では決まらない。Server Component が `children` などの JSX として渡した部品はサーバーのまま。Server から Client への props は JSON にできる値だけ（クラスのインスタンス・関数は不可）。
- ファイル名に `.client.tsx` のような印は付けない。

**型の生成と `make gen`**

- openapi-typescript は `frontend` の devDependencies に入れて版を固定する。`package.json` の `"gen": "openapi-typescript ../api/openapi.yaml -o src/lib/api/schema.gen.ts"`。
- 直下の Makefile の `gen` は oapi-codegen → sqlc → `npm --prefix frontend run gen` の順（Go 側の「[Go のディレクトリ構成](../../backend-infra/issues/11-go-layout.md)」で「TypeScript の生成もあとからここに足す」とした分）。

**openapi-fetch のクライアントを 2 つに分ける**

- `lib/api/server.ts`：JWT を付けない。キャッシュする取得関数（公開ページ）からだけ使う。`import 'server-only'`。JWT を付けるとキャッシュの中身が人によって変わるため、サーバーからは付けない。
- `lib/api/browser.ts`：リクエストのたびに `supabase.auth.getSession()` で JWT を付けるミドルウェア入り。`import 'client-only'`。
- どちらも `baseUrl` は環境変数から読む（置き場所は「[環境変数と dev/prod の切り替え](15-env-and-environments.md)」）。

**キャッシュのタグ**：`lib/cache-tags.ts` の関数・定数を、取得関数の `cacheTag` と `app/api/revalidate/route.ts` の両方から使う。

**TanStack Query**

- **openapi-react-query を使う**（openapi-fetch の公式ラッパー）。`$api.useQuery('get', '/seat-reports', { params })` と書き、キーは自動で `['get', '/seat-reports', params]` になる（[公式ドキュメント](https://openapi-ts.dev/openapi-react-query/query-options)で確認）。キーの一覧（key factory）は自分で作らない。無効化は前方一致（例：`{ queryKey: ['get', '/me/likes'] }`）。ユーザーが変わったら `queryClient.clear()` するので、キーにユーザーの ID は入れない。
- **キャッシュしたデータを初期値にする**：会場ページの座席レポの一覧は、全体を 1 つの Client Component（`useInfiniteQuery`）にする。サーバーでキャッシュした「絞り込みなしの 1 ページ目」を、絞り込みなしのキーの `initialData` として渡す。URL に絞り込みがあるときは、読み込み中を見せてからブラウザで取る。`staleTime` は既定で 60 秒（`cacheLife('minutes')` とそろえ、すぐ取り直さない）。サーバーの 1 ページ目と、ブラウザの 2 ページ目以降を別のリストにする案は採らない（絞り込んだときの差し替えが 2 か所に分かれる）。
- **楽観的更新はいいねだけ**（縦切り 7）。投稿・編集・削除は成功を待ってから画面を移す。

**エラーの受け方**

- `lib/api/errors.ts` の `ApiError` に、`kind`・`status`・`retryAfter`・`requestId`・`errors`（validation のとき）を持たせる。`kind` は次のどれか。
  - `'network'`：`fetch` が `TypeError` で落ちたとき。WAF・API Gateway のスロットリング・CloudFront で止められ、CORS のヘッダーがない場合もここに入る
  - Problem の `type` の名前：`'validation'`・`'unauthorized'`・`'forbidden'`・`'not-found'`・`'rate-limited'`・`'conflict'`
  - `'unknown'`：`about:blank` や、JSON でない応答
- ブラウザ用のクライアントは、ミドルウェアでエラーを `ApiError` にして投げる。TanStack Query の `error` にそのまま入る。
- サーバー側の取得関数は、404 なら `notFound()`。それ以外は投げて `error.tsx` に任せる。
- 401・403・429 のときの動き（「[ブラウザでの認証と XSS 対策](05-auth-in-browser.md)」で決定済み）は、呼んだ側で `kind` を見て行う。`QueryCache` / `MutationCache` の `onError` でまとめては処理しない（匿名なら投稿し直し、のように画面ごとに動きが違うため）。

**認証まわりの置き場所**

- `lib/supabase.ts`：ブラウザ用の `createClient`（`flowType: 'pkce'`、`client-only`）。
- `features/auth/AuthProvider.tsx`：`onAuthStateChange` を見て、ユーザーが変わったら `queryClient.clear()`。
- `app/providers.tsx`：外側に QueryClientProvider、内側に AuthProvider。縦切り 1 はログインがないので、AuthProvider は縦切り 3（匿名サインイン）で足す。

### 書いたもの

- このチケット。
- 新しいチケット：「[投稿フォームと画像アップロード](14-post-form-and-image-upload.md)」「[環境変数と dev/prod の切り替え](15-env-and-environments.md)」（霧から移した）。
- ADR と CONTEXT.md は変えない（どれもあとから直せ、ライブラリの標準の使い方で、新しい用語もないため）。

### 申し送り

- 「[フロントのテスト方針](09-frontend-test-strategy.md)」へ：API の呼び出しは openapi-react-query の `$api` で、エラーは `ApiError` の `kind` で振り分ける。テストの対象と偽物の作り方は、この形を前提にする。

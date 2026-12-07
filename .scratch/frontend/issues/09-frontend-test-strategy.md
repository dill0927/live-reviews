# フロントのテスト方針

Type: grilling
Status: resolved
Blocked by: 08

## Question

フロントの単体テストの大枠を決める（E2E は CI/CD のマップ）。

- 何をテストするか（関数・フック・コンポーネント）、何はテストしないか
- ツール（Vitest・Testing Library など）と、API の偽物の作り方（MSW など）。OpenAPI の型を使って偽物がスキーマからずれないようにするか
- `make test` への組み込みと、縦切りごとの完了条件

前提：[Go のテスト戦略](../../backend-infra/issues/19-go-test-strategy.md)

補足（「[ディレクトリ構成と API クライアント](08-layout-and-api-client.md)」から）：API の呼び出しはブラウザでは openapi-react-query の `$api`、サーバーではキャッシュする取得関数（`features/*/server.ts`）。エラーは `ApiError` の `kind` で振り分ける。構成は `src/` の下に `app/`・`features/<用語>/`・`lib/`。

## Resolution（2026-11-25）

### 決めたこと

**何をテストするか**

- **主力は Client Component のテスト**：Testing Library で描画し、user-event でクリック・入力をして、画面に出たものを確かめる。API は偽物（MSW）。Go 側の「HTTP のテストが主力」と同じ考え方で、`features/*/queries.ts` のフックはこの中で一緒に確かめる。
- **純粋な関数は、分岐の多いものだけ直接テストする**：`ApiError` への変換（`kind` の振り分け）、`?next=` の戻り先の検証、`cache-tags.ts` など。テーブル駆動で書く。
- **再検証の Route Handler（`app/api/revalidate/route.ts`）は単体テストを書く**：`POST` に `Request` を直接渡す。`next/cache` は `vi.mock` して、呼ばれたタグを見る。確かめるのは次の 4 つ。
  - 秘密のヘッダーがない・違うときは 401 で、`revalidateTag` を呼ばない
  - `venue_id`・`seat_report_id` からタグ（`venue:<id>`・`seat-report:<id>`・`seat-reports:latest`）を作る
  - body が壊れているときは 400
  - 秘密の値を、長さや中身で応答時間が変わらない方法で比べている
- **書かないもの**：
  - フックだけのテスト（薄いので、コンポーネントのテストで足りる）
  - async の Server Component と、キャッシュする取得関数（`features/*/server.ts`）。Vitest は async の Server Component に対応しておらず、公式も E2E を勧めている（[Next.js の Vitest のガイド](https://nextjs.org/docs/app/guides/testing/vitest)で確認）。中身も API を呼んで並べるだけなので、E2E（CI/CD のマップ）に任せる
  - スナップショットテスト、見た目の回帰テスト、`page.tsx`・`layout.tsx`
  - a11y の自動チェック（axe）。入れるかは UI/UX のマップで決める → 「[アクセシビリティの基準](../../ui-ux/issues/05-accessibility-baseline.md)」で、共通の部品のテストにだけ入れると決めた（`vitest-axe`）。画面のテストには入れない

**ツール**

- **Vitest と React Testing Library**。描画先は **jsdom**（Next.js の公式ガイドと同じ）。happy-dom は API が一部足りないので使わない。Vitest の Browser Mode は、ブラウザを入れる手間がかかるので使わない（本物のブラウザでは E2E で確かめる）。
- `@testing-library/jest-dom`（`toBeInTheDocument()` など）と `@testing-library/user-event` も入れる。
- QueryClient は、[TanStack Query の公式ガイド](https://tanstack.com/query/latest/docs/framework/react/guides/testing)のとおり、テストごとに新しく作り `retry: false` にする。
- 入れるときの版の目安（2026-11-25 時点で、2 週間以内に出た版を除いた最新）。縦切り 1 で入れるときに、改めて確かめる。
  - vitest 5.1.0
  - @testing-library/react 16.3.3
  - @testing-library/dom 10.4.2
  - @testing-library/user-event 14.6.9
  - @testing-library/jest-dom 7.0.1
  - jsdom 31.0.0
  - @vitejs/plugin-react 6.3.0
  - vite-tsconfig-paths 6.1.1
  - msw 3.0.4
  - openapi-msw 2.1.1

**API の偽物**

- **MSW v3 と openapi-msw** を使う。
  - openapi-msw の `createOpenApiHttp<paths>()` は、`schema.gen.ts` の `paths` 型から MSW のハンドラを作る（[GitHub](https://github.com/christoph-fricke/openapi-msw)で確認。msw v2 と v3 の両方に対応）。
  - パス・path params・query・request body が型で確かめられる。
  - レスポンスは `response` ヘルパーで、ステータスコード × body まで型を付ける。型の付かない `untyped` は使わない。
  - こうすると、`openapi.yaml` が変わって `make gen` したとき、偽物のずれが `tsc` の型エラーになる。Go 側は kin-openapi でレスポンスを検証しているので、両側がスキーマを挟んで守られる。
- MSW は v3 で、`onUnhandledFrame: 'error'` にする。偽物のないリクエストはテストを失敗させる。v2 の `onUnhandledRequest` は v3 では無視されるので注意（[MSW の移行ガイド](https://mswjs.io/docs/migrations/2.x-to-3.x)で確認）。`setupServer` は `msw/node` から import し、`listen`・`resetHandlers`・`close` を `beforeAll`・`afterEach`・`afterAll` で呼ぶ。
- **Supabase（supabase-js）は MSW で作らない**：`lib/supabase.ts` を `vi.mock` で差し替え、決まったセッションを返す。テストでは「どのメソッドが呼ばれたか」を見る（`signInAnonymously` など）。Supabase Auth の HTTP の形は私たちが決めたものではないので、偽物を作り込まない。本物とつながるかは、縦切りで動かすときと E2E で確かめる。
- `server-only` と `client-only` は、共通の設定（`vitest.setup.ts`）で空のモジュールに差し替える。

**置き場所**

- テストは対象の隣に置く（`errors.ts` の隣に `errors.test.ts`）。
- テスト用の共通の部品は `src/test/` に置き、テストのコードからだけ import する。Go の `internal/testutil/` にあたる。入れるのは次のもの。
  - MSW のサーバーと openapi-msw の `http`
  - QueryClient を包む `renderWithProviders`
  - 座席レポなどのテストデータを作る関数

**流し方**

- `frontend/package.json` の `"test"` は `tsc --noEmit && vitest run`。`tsc` を先にするのは、偽物のずれを型エラーで止めるため。
- 直下の Makefile の `test` は、`go test ./...` のあとに `npm --prefix frontend test`。フロントのテストは Supabase なしで動くが、手順を 1 つにまとめる。lint と CI での流し方は CI/CD のマップで扱う。

**縦切りでの運用**

- 縦切りで作った Client Component について、次の 2 つを書くことを完了条件にする。
  - 主な操作の正常系
  - その画面で起きる主な `ApiError` の `kind`（`network`・`unauthorized`・`forbidden`・`rate-limited`・`validation` など）
- カバレッジの数値の目標は置かない。TDD にするかは縦切りごとに選ぶ（Go 側と同じ）。

### 未確認（縦切り 1 で確かめる）

- Vitest で `next/cache` を `vi.mock` せずに読み込んだとき、エラーになるか（`cacheLife` は「キャッシュの指示の外で呼ぶとエラー」とだけ公式にある。Vitest での手順は書かれていない）。
- `server-only` を空のモジュールに差し替える方法（`vi.mock` か `resolve.alias` か）。Vitest 向けの公式の手順はない。
- Vitest と jsdom で、MSW が `fetch` を横取りできるか。MSW の公式は「Vitest には Jest の jsdom の問題がない」とだけ書いていて、動くとは明記していない。

### 書いたもの

- このチケット。
- 「[投稿フォームと画像アップロード](14-post-form-and-image-upload.md)」に申し送りを足した。
- ADR と CONTEXT.md は変えない（どれもあとから直せ、新しい用語もないため）。

### 追記（2026-12-03、「[新しい frontend/ の土台を作る](../../ui-ux/issues/01-new-frontend-scaffold.md)」から）

- Vitest・Testing Library・jsdom・jest-dom・user-event は土台で入れた（版は同チケットの表）。MSW・openapi-msw は縦切り 1 で足す。
- `vite-tsconfig-paths` は使わず、Vite 標準の `resolve.tsconfigPaths: true` にした。

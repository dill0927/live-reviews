# 新しい frontend/ の土台を作る

Type: task
Status: resolved
Blocked by:

## Question

トークンと共通の部品を実装する場所として、新しい `frontend/` の最小の土台を `develop` に作る。縦切り 1 はこの上に作る。

- 旧 `frontend/` を `develop` から消す（参考にするときは `main` ブランチで見る）
- `create-next-app` で Next.js 16（最新の安定版）・TypeScript・Tailwind v4・App Router・`src/` ディレクトリで作る。Cache Components を有効にする（[Next.js の最新版とキャッシュの仕組みの調査](../../frontend/issues/01-nextjs-caching-research.md)）
- ディレクトリは [ディレクトリ構成と API クライアント](../../frontend/issues/08-layout-and-api-client.md) の `app/`・`features/`・`lib/` に合わせる（中身は空でよい）
- Vitest・Testing Library・jsdom の設定と `make test` への追加は [フロントのテスト方針](../../frontend/issues/09-frontend-test-strategy.md) のとおり。この土台で入れるか、縦切り 1 に回すかもここで決める
- `make dev` でトップページが表示できるところまで

UI ライブラリやフォントはまだ入れない（「UI ライブラリとアイコン・トーストの決定」と「トークンの設計とダークモード」の後）。

## Resolution（2026-12-03）

### 決めたこと

- **テストの道具は、部品のテストが書けるところまで土台に入れる**：Vitest・Testing Library・jsdom・jest-dom・user-event。次の「トークンと共通の部品の実装」で部品のテストを書けるようにするため。MSW と openapi-msw は、`api/openapi.yaml` がまだなく偽物を書けないので、API ができる縦切り 1 で足す。

### やったこと

- 旧 `frontend/` を `develop` から消した。旧フロントのコードと画像（会場の写真・ロゴ、35 ファイル）は `main` ブランチの直下（`app/`・`public/img/`・`public/logo/`）で見られる。
- `create-next-app@16.4.6` で作り直した（TypeScript・Tailwind v4・ESLint・App Router・`src/`・Cache Components、`--empty`）。生成されたままのもの：
  - `next.config.ts` に `cacheComponents: true` と `partialPrefetching: true`。Tailwind は PostCSS ではなく `@tailwindcss/turbopack` のローダーで読む
  - `lint` は `eslint`（16 系で `next lint` は削除済み）
  - `frontend/AGENTS.md`（Next.js が `next dev` のたびに書き戻す、コーディングエージェント向けの注意書き）
- 手で変えたもの：`<html lang="ja">`、タイトルを「SEKI-REPO」、`src/features/`・`src/lib/` を空で作成（`.gitkeep`）。
- テスト：`vitest.config.mts`（jsdom、`vitest.setup.ts` で jest-dom の読み込みと毎回の `cleanup`）、道具がつながっているかを見るテスト `src/test/toolchain.test.tsx`（本物の部品のテストができたら消してよい）。`"test": "tsc --noEmit && vitest run"`。
- 直下の Makefile に `dev`（`npm --prefix frontend run dev`）と `test`（`npm --prefix frontend test`。Go の API ができたら先頭に `go test ./...` を足す）。
- 確かめたこと：`make dev` で `http://localhost:3000` が 200（`lang="ja"`、タイトル SEKI-REPO、ログに「Cache Components enabled」）。`make test` と `npm run lint` が通る。

### 入れた版（2026-12-03 時点。公開から 2 週間以内の版を除いた最新）

| パッケージ | 版 | 備考 |
| --- | --- | --- |
| next・eslint-config-next | 16.4.6 | 最新は 16.5.0（2026-12-02 公開）なので見送り |
| react・react-dom | 19.3.0 | create-next-app のまま |
| tailwindcss・@tailwindcss/turbopack | 4.3.3 | create-next-app のまま |
| vitest | 5.1.1 | |
| vite | 8.3.8 | vitest と plugin-react の peer。最新の 8.4.x は 2 週間以内なので、直接入れて固定した |
| @vitejs/plugin-react | 6.3.0 | |
| jsdom | 31.0.1 | |
| @testing-library/react・dom・user-event・jest-dom | 16.3.3・10.4.2・14.6.13・7.0.1 | jest-dom 8.0.0 は 2026-11-19 公開の大きな版上げなので見送り |
| @types/node | 24.19.2 | create-next-app の `^20` では vitest 5 の peer（`^22 \|\| >=24`）に合わないので、手元の Node 24 に合わせて上げた |

### テスト方針から変えたこと

- **`vite-tsconfig-paths` は使わない**：Next.js のガイドは入れる手順だが、Vite が「tsconfig の paths は標準で解決できる（`resolve.tsconfigPaths: true`）」と警告を出したので、そちらにした。`@/` の別名が効くことはテストで確かめた。

### 困ったこと

- 手元の npm 11.4.2 で `vitest` を入れると `Cannot read properties of null (reading 'edgesOut')` で落ちる（空のフォルダでも再現。peer 依存の解決の中で落ちる）。npm 11.21.2 では入るので、今回の追加は `npx npm@11.21.2 install` で行った。手元の npm を上げるまでは、`frontend` でパッケージを足すときに同じことが起きうる。

### 申し送り

- 縦切り 1 へ：MSW・openapi-msw の追加、`server-only`・`client-only` の差し替え、「[フロントのテスト方針](../../frontend/issues/09-frontend-test-strategy.md)」の未確認 3 点は、縦切り 1 で行う。
- ADR と CONTEXT.md は変えない（決めた方針どおりの土台作りで、新しい用語もないため）。

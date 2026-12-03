# Next.js の最新版とキャッシュの仕組みの調査

Type: research
Status: resolved（2026-11-04）
Blocked by:

## Question

作り直すときに使う Next.js の最新の安定版と、その版でのキャッシュ・再検証の仕組みを一次情報で確かめる。

- 調査日時点の最新の安定版と、15 系からの主な変更（App Router・React のバージョン・Turbopack など）
- ISR の書き方：`revalidate`、`use cache`・Cache Components・`cacheLife`・`cacheTag` などの現状と、どれが推奨か。15 系の書き方が非推奨になっていないか
- オンデマンド再検証（`revalidatePath`・`revalidateTag`）を外部（Go の API など）から起こす方法。Route Handler に秘密のトークンを付けて呼ぶのが定石か
- `fetch` の既定のキャッシュの挙動（15 系から変わったか）
- `generateMetadata`・OG 画像（`next/og`）・`sitemap.ts` の現状
- セルフホスト（Vercel 以外）で ISR・オンデマンド再検証を動かすときに必要なもの（キャッシュハンドラー、複数インスタンスでのキャッシュ共有など）。ホスティングの決定の判断材料にする

申し送り元：[フロントのデータ取得の方針](../../seki-repo-replace/issues/11-frontend-data-fetching.md)

## Answer

調査：[docs/research/nextjs-caching.md](../../../docs/research/nextjs-caching.md)

- **最新の安定版は next 16.4.5**（2026-11-03）。React 19.3 を同梱し、Turbopack が既定。`params`・`cookies()` は `await` が必須、`middleware.ts` は `proxy.ts` に改名、`next lint` は削除。15 系は Maintenance LTS で、セキュリティ修正は 2027-01-31 まで。
- **キャッシュは Cache Components が公式の推奨**（16.4 で全アプリに推奨、`create-next-app` で既定、17 で既定の予定）。`'use cache'`＋`cacheLife`＋`cacheTag` で書き、60 秒の ISR は `cacheLife('minutes')` で書ける。有効にすると 15 系の `export const revalidate`・`dynamic`・`dynamicParams` は使えない（ビルドエラー）。引数 1 つの `revalidateTag(tag)` と `unstable_cache` は非推奨。
- **外部（Go の API）からの再検証**は、POST の Route Handler で秘密の値を確かめてから `revalidateTag` を呼ぶのが公式の形（認証は自分で付ける）。`updateTag` は Server Action 専用。すぐ反映させるなら `revalidateTag(tag, { expire: 0 })`。
- **`fetch` は既定でキャッシュしない**（15 系から。16 系も同じ）。Cache Components では `'use cache'` の関数の中で `fetch` する。
- **セルフホスト**は Node.js サーバー 1 台なら設定なしで全機能が動く。複数台・サーバーレスでは、共有のキャッシュハンドラー 2 種（`cacheHandler`・`cacheHandlers`）、インスタンス間のタグの無効化（`refreshTags`/`updateTags`）、そろえたビルド ID と `deploymentId`、CDN のパージが要る。公式の検証済みアダプターは Vercel と Bun だけ。
- 作り直しで変わる点：OG 画像は `@vercel/og` と `runtime = "edge"` をやめ、next に同梱の `next/og` にする（Cache Components では `runtime` を書けない）。
- 未確認：17 で旧モデルが消えるか、Cache Components で `fetch` に `force-cache` を書いたときの動き、`ImageResponse` で日本語フォントを使う方法。

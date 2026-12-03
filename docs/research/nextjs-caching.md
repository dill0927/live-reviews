# Next.js の最新版とキャッシュの仕組み（Cache Components・ISR・オンデマンド再検証・セルフホスト）調査

- 調査日: 2026-11-04
- 前提構成: `frontend/` を最新の安定版の Next.js（App Router）で作り直す。公開ページ（トップ、会場ページ、座席レポの詳細、サイトマップ、OG 画像）は Server Components で Go の API を呼び、ISR で目安 60 秒ごとに作り直す。ページごとのタイトルや OG 画像は `generateMetadata` で設定する。人によって違う部分とボタンの操作は、ブラウザから `api.sekirepo.com`（Go の API）を直接呼ぶ。Next.js はデータを書き換える経路にしない（[フロントのデータ取得の方針](../../.scratch/seki-repo-replace/issues/11-frontend-data-fetching.md)）。今の `frontend/` は Next.js 15.2.1
- 根拠: 一次情報（Next.js 公式ドキュメント、Next.js 公式ブログ、GitHub の vercel/next.js のリリースノート・ソースコード・examples、npm レジストリ）。ドキュメントは調査日時点の最新版（16.4 系）を読み、各ページの `lastUpdated` を確認した。ソースコードは `v16.4.5` タグを読んだ。確認できなかった点は「未確認」と書いた
- 調査日時点の最新の安定版: **next 16.4.5**（npm 公開 2026-11-03）。出典: https://registry.npmjs.org/next 、 https://github.com/vercel/next.js/releases/tag/v16.4.5

## 要約

1. **最新の安定版は 16.4.5（2026-11-03）**。16 系は Active LTS（積極的に保守される版）、15 系は Maintenance LTS（重大なバグとセキュリティの修正だけ）で、15 系のセキュリティ修正は 2027-01-31 まで。16 系では Turbopack が既定のビルドツールになり、`params`・`cookies()` などは `await` が必須になり、`next lint` は削除され、`middleware.ts` は `proxy.ts` に改名された。16.4 は React 19.3 を同梱する。
2. **キャッシュは「Cache Components」が公式の推奨**。16.4 のブログで「すべての Next.js アプリに Cache Components を勧める」と宣言され、`create-next-app` で作る新しいアプリでは既定で有効、Next.js 17 で既定になる予定。書き方は `'use cache'` + `cacheLife` + `cacheTag`。目安 60 秒の ISR は、組み込みの `cacheLife('minutes')`（60 秒ごとに作り直し）で書ける。
3. **15 系の書き方（`export const revalidate = 60`、`fetch` の `next.revalidate` など）は「旧モデル（Previous Model）」として残っている**が、Cache Components を有効にすると `revalidate`・`dynamic`・`fetchCache`・`dynamicParams` の書き出しは使えない（ビルドエラー）。`revalidateTag(tag)` の引数 1 つの形と `unstable_cache` は非推奨。
4. **外部（Go の API）からの再検証は「Route Handler を作り、秘密の値を確かめてから `revalidateTag` / `revalidatePath` を呼ぶ」が公式の形**。公式ドキュメント（Pages Router）と公式の example（`cms-contentful`）がこの形で、example は POST とヘッダーで秘密の値を受け取る。App Router のドキュメントの例には認証がないので、自分で付ける必要がある。`updateTag` は Server Action 専用なので Route Handler からは使えない。投稿直後にすぐ反映させたいなら `revalidateTag(tag, { expire: 0 })`。
5. **`fetch` は 15 系から「既定ではキャッシュしない」**（14 系までは既定でキャッシュ）。16 系も同じ。Cache Components では `fetch` のオプションではなく、`'use cache'` を付けた関数の中で `fetch` する書き方に移すよう案内されている。
6. **セルフホストは「Node.js サーバー 1 台（`next start`）」ならすべての機能が設定なしで動く**。複数台・サーバーレス・CDN を前に置く構成では、共有のキャッシュハンドラー（ISR 用の `cacheHandler` と `'use cache'` 用の `cacheHandlers`）、インスタンス間でタグの無効化を伝える仕組み（`refreshTags` / `updateTags`）、同じビルド ID・暗号鍵・`deploymentId`、ストリーミングを止めない経路、CDN の削除（パージ）が必要になる。公式の「検証済みアダプター」は Vercel と Bun だけ。

---

## 1. 最新の安定版と 15 系からの主な変更

### 1.1 版と日付

| 項目 | 値 | 出典 |
| --- | --- | --- |
| 最新の安定版 | 16.4.5（npm 2026-11-03、GitHub Release 2026-11-03） | npm、GitHub Releases |
| 16.4.0 | 2026-10-06（npm）、ブログ公開 2026-10-06 | npm、https://nextjs.org/blog/next-16-4 |
| 16.3.0 | 2026-08-03 | npm、https://nextjs.org/blog/next-16-3 |
| 16.2.0 | 2026-03-18 | npm、https://nextjs.org/blog/next-16-2 |
| 16.1.0 | 2025-12-18 | npm、https://nextjs.org/blog/next-16-1 |
| 16.0.0 | 2025-10-22（npm、UTC）、ブログは 2025-10-21 | npm、https://nextjs.org/blog/next-16 |
| 15 系の最新 | 15.5.29（2026-11-03、npm の `backport` タグ） | npm |
| 開発中 | 16.5.0-canary.40（`canary` タグ）。17 系は npm にまだない | npm |
| 必要な Node.js | 20.9.0 以上（16.4.5 の `engines`） | https://registry.npmjs.org/next/16.4.5 |
| `create-next-app` | 16.4.5（2026-11-03） | https://registry.npmjs.org/create-next-app |

npm の dist-tag の `latest` が 16.4.5 で、これが「安定版」。`canary` は毎日のように出る開発版で、本番には使わない。

出典: https://registry.npmjs.org/next 、 https://github.com/vercel/next.js/releases

### 1.2 サポート期間

- 新しいメジャー版が出ると、1 つ前のメジャー版は **Maintenance LTS**（LTS = 長期サポート。重大なバグ修正とセキュリティ修正だけを出す段階）になる。
- 調査日時点の表: **16.x は Active LTS**（2025-10-21 から）、**15.x は Maintenance LTS**。
- 15 系の Maintenance LTS は、もともとの終了日 2026-10-21 から延長され、**セキュリティ修正は 2027-01-31 まで**出る。

出典: https://nextjs.org/support-policy

### 1.3 15 系からの主な変更（16.0〜16.4）

**ビルドツール（Turbopack）**
- Turbopack（Next.js 用に Rust で作られたビルドツール。今までの webpack の代わり）が 16.0 で安定版になり、**`next dev` と `next build` の既定**になった。webpack に戻すときは `next build --webpack`。
- 開発時のディスクキャッシュ（再起動しても前回のビルド結果を使う仕組み）は 16.1 で既定で有効、16.3 で `next build` でも既定で有効。

出典: https://nextjs.org/blog/next-16 、 https://nextjs.org/blog/next-16-1 、 https://nextjs.org/blog/next-16-3

**React**
- 16.0 の App Router は React 19.2 の機能（View Transitions、`useEffectEvent`、`<Activity>`）を含む React Canary（React の先行版）を使う。
- **16.4 は React 19.3 を同梱**（ブログ: "Next.js 16.4 ships with React 19.3"）。npm の react は 19.3.0（2026-09-09）、最新は 19.3.1（2026-10-14）。
- `next` の peerDependencies（一緒に入れる必要のあるパッケージの条件）は `react: ^18.2.0 || ^19.0.0`。

出典: https://nextjs.org/blog/next-16 、 https://nextjs.org/blog/next-16-4 、 https://registry.npmjs.org/react 、 https://registry.npmjs.org/next/16.4.5

**App Router まわりの破壊的変更（16.0）**
- `params`・`searchParams`・`cookies()`・`headers()`・`draftMode()` は `await` が必須（同期的な読み取りは削除）。
- OG 画像などの画像ルートの `params`、`sitemap` の `id` も Promise になった。
- `middleware.ts` は非推奨になり `proxy.ts` に改名（Node.js で動く）。
- `next lint` コマンドは削除。ESLint か Biome を直接使う。**今の `frontend/package.json` は `"lint": "next lint"` なので作り直しで変える必要がある**。
- AMP、`serverRuntimeConfig` / `publicRuntimeConfig` は削除。
- 最低要件: Node.js 20.9 以上、TypeScript 5.1 以上、ブラウザは Chrome/Edge/Firefox 111 以上・Safari 16.4 以上。
- `next/image` の既定が変わった（`minimumCacheTTL` が 60 秒→4 時間、`qualities` が `[75]` だけ、など）。

出典: https://nextjs.org/blog/next-16 、 https://nextjs.org/docs/app/guides/upgrading/version-16

**キャッシュまわり**
- Cache Components（2 章）が 16.0 で安定版になり、`experimental.dynamicIO`・`experimental.ppr` は `cacheComponents` に統合・削除。
- `revalidateTag` は 2 つ目の引数が必須になり、`updateTag`・`refresh` が追加（3 章）。
- 16.3 で Partial Prefetching（後述）と「Cache Components での ISR の改善」が入り、16.4 で Cache Components が全アプリに推奨された。

出典: https://nextjs.org/blog/next-16 、 https://nextjs.org/blog/next-16-3 、 https://nextjs.org/blog/next-16-4

**その他（16.2〜16.4）**
- 16.2: Adapters API（ホスティング先ごとにビルド結果を作り変える仕組み）が安定版。`ImageResponse`（OG 画像の生成）が 2〜20 倍速くなり、既定のフォントが Geist Sans に変わった。
- 16.3: ルートの params（`[lang]` など）をどこからでも読める `next/root-params`、エラー境界を作る `catchError`。
- 16.4: `ensureStatic`（ページが静的であることをビルドで保証する設定）、`next upgrade --agent`。

出典: https://nextjs.org/blog/next-16-2 、 https://nextjs.org/blog/next-16-3 、 https://nextjs.org/blog/next-16-4

---

## 2. ISR の書き方：Cache Components と旧モデル

### 2.1 用語

- **キャッシュ**: 一度作った結果（データや HTML）を保存しておき、次のリクエストで作り直さずに返す仕組み。
- **再検証（revalidate）**: キャッシュを新しい内容に作り直すこと。「時間で作り直す」と「必要なときに作り直す（オンデマンド）」の 2 種類がある。
- **ISR（Incremental Static Regeneration）**: 事前に作った静的なページを、ビルドし直さずに、時間が来たら（またはオンデマンドで）裏で作り直す仕組み。古いページを返しながら裏で作り直す動き方を **stale-while-revalidate（SWR）** と呼ぶ。
- **プリレンダー（prerender）**: リクエストが来る前（ビルド時など）にページを作っておくこと。
- **static shell（静的な外枠）**: プリレンダーで作られた HTML。CDN からそのまま返せる。
- **PPR（Partial Prerendering）**: 1 つのページの中で、静的に作れる部分は事前に作り、作れない部分だけをリクエスト時に流し込む（ストリーミングする）方式。Cache Components を有効にすると既定でこの方式になる。
- **`<Suspense>`**: React の部品。中身の準備ができるまで代わりの表示（fallback、例:「読み込み中」）を出す。
- **Request-time API / runtime API**: リクエストが来ないと値がわからない API。`cookies()`、`headers()`、`searchParams` など。

出典: https://nextjs.org/docs/app/getting-started/caching 、 https://nextjs.org/docs/app/guides/incremental-static-regeneration

### 2.2 現状と推奨

- 16.4 のブログ: "**Starting with Next.js 16.4, we're excited to recommend Cache Components as the best choice for every Next.js app.**" "all new apps created with `create-next-app` will have Cache Components enabled by default." "it will become the default in Next.js 17."
- `create-next-app` 16.4.5 のソースコード（`packages/create-next-app/templates/index.ts`）は、Cache Components を選ぶと `next.config.ts` に `cacheComponents: true` と `partialPrefetching: true` を書き込む。
- 公式ドキュメントのキャッシュの入門ページ（Caching、2026-10-06 更新）は Cache Components 前提で書かれ、旧モデルは別ページ「Caching and Revalidating (Previous Model)」に移されている。

有効にする設定（公式）:

```ts
// next.config.ts
import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
}

export default nextConfig
```

- `partialPrefetching`（Partial Prefetching。リンク先のページのうち静的な部分だけを先読みする方式）は**明示的に書く**よう案内されている。書かないと警告が出る。どちらの設定も次のメジャー版ではすべてのアプリで有効になり、設定項目は削除される予定。
- Cache Components は Node.js ランタイムが必須で、`export const runtime = ...` は（`'nodejs'` でも）書けない。**今の `frontend/app/api/og/review/[id]/route.tsx` は `export const runtime = "edge"` なので、作り直しでは外す必要がある**。

出典: https://nextjs.org/blog/next-16-4 、 https://github.com/vercel/next.js/blob/v16.4.5/packages/create-next-app/templates/index.ts 、 https://nextjs.org/docs/app/getting-started/caching 、 https://nextjs.org/docs/app/api-reference/config/next-config-js/cacheComponents

### 2.3 Cache Components での書き方

**基本の考え方**: Cache Components では「何もしなければキャッシュしない（リクエストのたびに実行）」。キャッシュしたい関数やコンポーネントに `'use cache'` を付け、`cacheLife` で寿命を、`cacheTag` でタグ（あとで無効にするための名札）を付ける。

```ts
// app/lib/venues.ts（例。Go の API を呼ぶ関数）
import { cacheLife, cacheTag } from 'next/cache'

export async function getVenue(id: string) {
  'use cache'
  cacheLife('minutes') // 60 秒ごとに裏で作り直す
  cacheTag(`venue-${id}`)
  const res = await fetch(`https://api.sekirepo.com/venues/${id}`)
  return res.json()
}
```

- `'use cache'` は関数・コンポーネント・ページ・ファイルの先頭に書ける。引数は自動でキャッシュのキーになる。
- 公式は「すべての `'use cache'` に `cacheLife` を付ける」ことを勧めている。付けないと `default`（15 分ごとに作り直し）が使われる。

出典: https://nextjs.org/docs/app/getting-started/caching 、 https://nextjs.org/docs/app/api-reference/directives/use-cache 、 https://nextjs.org/docs/app/api-reference/functions/cacheLife

**`cacheLife` の 3 つの時間**

| 項目 | 意味 |
| --- | --- |
| `stale` | ブラウザ側で、サーバーに確かめずにキャッシュを使ってよい時間 |
| `revalidate` | この時間を過ぎたあとの最初のリクエストで、古い内容を返しつつ裏で作り直す（ISR と同じ動き） |
| `expire` | この時間リクエストがなかったら、次のリクエストは新しい内容ができるまで待つ |

組み込みのプロファイル（v16.4.5 のソースコード `packages/next/src/server/config-shared.ts` と一致することを確認）:

| プロファイル | `stale` | `revalidate` | `expire` |
| --- | --- | --- | --- |
| `default` | 5 分 | 15 分 | なし |
| `seconds` | 30 秒 | 1 秒 | 1 分 |
| **`minutes`** | 5 分 | **1 分** | 1 時間 |
| `hours` | 5 分 | 1 時間 | 1 日 |
| `days` | 5 分 | 1 日 | 1 週 |
| `weeks` | 5 分 | 1 週 | 30 日 |
| `max` | 5 分 | 30 日 | 1 年 |

- **目安 60 秒の ISR は `cacheLife('minutes')` がそのまま当てはまる**。別の値にしたいときは `next.config.ts` の `cacheLife` で独自のプロファイルを定義するか、`cacheLife({ revalidate: 60, expire: 3600 })` のように直接書く。
- 寿命が短すぎるとプリレンダーから外れる: `revalidate: 0`、または `expire` が 5 分未満、または `stale` が 30 秒未満だと、その部分は「動的な穴」になりリクエスト時に作られる。組み込みでは `seconds` だけが該当する。
- ブラウザ側のキャッシュ（`stale`）は最低 30 秒に固定される。

出典: https://nextjs.org/docs/app/api-reference/functions/cacheLife 、 https://github.com/vercel/next.js/blob/v16.4.5/packages/next/src/server/config-shared.ts

**動的なルート（`/venues/[id]` など）の ISR**
- `generateStaticParams`（ビルド時に作るページの params の一覧を返す関数）で、事前に作るページを選ぶ。一覧にない URL は、最初の訪問で App Shell（URL によらない共通の外枠。params に依存する部分は fallback のまま）を返し、裏で完全なページを作ってキャッシュする（16.3 から）。
- **Cache Components では `generateStaticParams` は 1 件以上返す必要がある**。空の配列はエラー。`generateStaticParams` を消すと、そのルートは ISR の対象外になり毎回作られる（データに `'use cache'` を付けていても）。
- `dynamicParams` の書き出しはビルドエラーになる。存在しない id は `notFound()` で 404 にする。
- 一覧にない URL を最初の訪問から完全なページで返したいときは `export const ensureStatic = 'navigation'`。

出典: https://nextjs.org/docs/app/guides/incremental-static-regeneration-cache-components 、 https://nextjs.org/docs/app/guides/migrating-to-cache-components

**キャッシュの保存先（2.5 と 6 章の判断に関わる）**
- プリレンダーされた HTML: セルフホストではディスク、ホスティング事業者では事業者の永続ストレージ（CDN の裏）。
- `'use cache'` の結果: 既定では**インスタンスごとのメモリ**。サーバーレスでは使い捨てになりやすい。`'use cache: remote'` にすると、設定したキャッシュハンドラー（共有ストレージ）に置ける。
- どの保存先も**デプロイごとに別**。新しくデプロイすると、`'use cache'` のエントリは引き継がれない（キャッシュのキーにビルド ID が入るため）。

出典: https://nextjs.org/docs/app/getting-started/caching#where-cached-content-is-stored 、 https://nextjs.org/docs/app/api-reference/directives/use-cache#runtime-caching-considerations

### 2.4 15 系の書き方は非推奨になったか

| 15 系の書き方 | 16.4 での扱い | 出典 |
| --- | --- | --- |
| `export const revalidate = 60`（ルート単位） | 旧モデルでは使える。**Cache Components では使えない**（16.0 で削除）。`'use cache'` + `cacheLife` に置き換える | route-segment-config、migrating-to-cache-components |
| `export const dynamic = ...` / `fetchCache` | 同上（Cache Components では使えない） | route-segment-config |
| `export const dynamicParams` | Cache Components ではビルドエラー | migrating-to-cache-components |
| `fetch(url, { next: { revalidate, tags } })` | 旧モデルでは使える。Cache Components では `'use cache'` の関数に移すよう案内 | migrating-to-cache-components |
| `unstable_cache` | 「16 で `use cache` に置き換えられた」。Cache Components でもそのまま動く | unstable_cache、migrating-to-cache-components |
| `revalidateTag(tag)`（引数 1 つ） | **非推奨**。`revalidateTag(tag, 'max')` などに変える | revalidateTag、next-16 ブログ |
| `unstable_cacheLife` / `unstable_cacheTag` | 非推奨。`cacheLife` / `cacheTag` に変える | cacheLife |
| `experimental.dynamicIO` / `experimental.ppr` | 削除。`cacheComponents` に統合 | next-16 ブログ |

- 旧モデル（Cache Components を有効にしない書き方）自体が「非推奨」と書かれた箇所は見つからなかった。ドキュメントでは「Previous Model」と呼ばれ、別ページで説明が続いている。17 系で旧モデルが削除されるかは**未確認**。

出典: https://nextjs.org/docs/app/api-reference/file-conventions/route-segment-config 、 https://nextjs.org/docs/app/guides/migrating-to-cache-components 、 https://nextjs.org/docs/app/guides/caching-without-cache-components 、 https://nextjs.org/docs/app/api-reference/functions/unstable_cache 、 https://nextjs.org/docs/app/api-reference/functions/revalidateTag 、 https://nextjs.org/blog/next-16

### 2.5 このプロジェクトへの当てはめ（判断材料）

- 新しく作り直すので、公式の推奨どおり **Cache Components（`cacheComponents: true` + `partialPrefetching: true`）で始めるのが自然**。旧モデルで書くと、17 系で書き直す可能性が高い。
- 公開ページのデータ取得関数に `'use cache'` + `cacheLife('minutes')` + `cacheTag(...)` を付ければ、方針の「ISR で目安 60 秒」と「オンデマンド再検証」の両方に対応できる。
- 公開ページの中の「自分用」の部分（いいね済みかどうか）は、方針どおりブラウザ側で取得する。Next.js のサーバー側で `cookies()` を読まないので、ページ全体が静的なまま保てる。これを保証したいなら `ensureStatic` が使える。

---

## 3. オンデマンド再検証を外部（Go の API）から起こす

### 3.1 使える関数

| 関数 | 呼べる場所 | 動き | 出典 |
| --- | --- | --- | --- |
| `revalidateTag(tag, profile)` | Server Functions、**Route Handler** | タグの付いたキャッシュを「古い」と印を付ける。2 つ目の引数で、古い内容を返してよい時間を決める | revalidateTag |
| `updateTag(tag)` | **Server Action だけ** | すぐに期限切れにし、同じリクエストで新しい内容を読む（自分の書き込みがすぐ見える） | updateTag |
| `revalidatePath(path, type?)` | Server Functions、**Route Handler** | パス単位で無効にする。Route Handler から呼ぶと、次にそのパスが訪問されたときに作り直す | revalidatePath |

- Route Handler は `app/.../route.ts` に `GET`・`POST` などの関数を書いて、Next.js の中に HTTP の口を作る仕組み。Server Action は、フォームなどからサーバーの関数を直接呼ぶ仕組み。
- このプロジェクトは Server Action を書き込みの経路にしないので、**外から呼ぶなら Route Handler + `revalidateTag` / `revalidatePath`** になる。`updateTag` は Route Handler で呼ぶとエラーになる。

`revalidateTag` の 2 つ目の引数:
- `'max'`（推奨）: 古い内容を最大 1 年返しながら裏で作り直す。**次の 1 人目の訪問者には古い内容が返る**。
- `{ expire: 0 }`: 古い内容を返さず、次のリクエストは新しい内容ができるまで待つ。公式: "When the invalidation comes from outside a Server Action, for example a webhook or another service calling a Route Handler, `updateTag` is not available. Pass `{ expire: 0 }` to expire the data immediately"。
- 引数なし（非推奨）: `{ expire: 0 }` と同じ動き。
- 作り直しは `revalidateTag` を呼んだ瞬間ではなく、**次のリクエストで起きる**（ページは訪問されたものから順に作り直される）。
- 公式は、パスより**タグでの再検証を勧めている**（無駄な無効化が少ないため）。`revalidatePath` は内部ではパスから自動で作られるタグ（soft tag）を使っている。

出典: https://nextjs.org/docs/app/getting-started/revalidating 、 https://nextjs.org/docs/app/api-reference/functions/revalidateTag 、 https://nextjs.org/docs/app/api-reference/functions/updateTag 、 https://nextjs.org/docs/app/api-reference/functions/revalidatePath 、 https://nextjs.org/docs/app/guides/how-revalidation-works

**判断材料**: 申し送りの「投稿した直後に自分の座席レポが一覧に出ない」問題は、Go の API が投稿を保存したあとに Next.js の再検証用 Route Handler を呼び、`revalidateTag(tag, { expire: 0 })` にすれば、次に開いた人（投稿者を含む）から新しい一覧になる。`'max'` だと投稿者が最初の 1 人になった場合に古い一覧が見える。

### 3.2 Route Handler に秘密のトークンを付けて呼ぶのは定石か

**定石と言える**。根拠は次の 2 つ。

1. 公式ドキュメント（Pages Router の ISR ガイド）: "this API Route can be called at `/api/revalidate?secret=<token>` ... Create a secret token only known by your Next.js app. This secret will be used to prevent unauthorized access to the revalidation API Route." そして `process.env.MY_SECRET_TOKEN` と違えば 401 を返す例がある。
   出典: https://nextjs.org/docs/pages/guides/incremental-static-regeneration
2. vercel/next.js の公式 example `examples/cms-contentful/app/api/revalidate/route.ts`（v16.4.5）は App Router で、**`POST` で受け、ヘッダー（`x-vercel-reval-key`）の値を環境変数と比べ、違えば 401** を返してから `revalidateTag` を呼ぶ。ただしこの example は非推奨の引数 1 つの `revalidateTag("posts")` のまま。
   出典: https://github.com/vercel/next.js/blob/v16.4.5/examples/cms-contentful/app/api/revalidate/route.ts

注意点:
- App Router のドキュメント（`revalidateTag`・`revalidatePath` のページ）の Route Handler の例は、**認証なしの `GET` でクエリの値をそのまま渡す**形。学習用の例なので、そのまま公開すると誰でもキャッシュを消せる（負荷をかけられる）。必ず秘密の値の確認を足す。
- Cache Components では `GET` の Route Handler もページと同じくプリレンダーの対象になる（リクエストの値を読めばリクエスト時に実行される）。また、Route Handler の `GET` 以外のメソッドはキャッシュされない。再検証の口は **`POST`** にしておくと迷いがない。
  出典: https://nextjs.org/docs/app/getting-started/route-handlers 、 https://nextjs.org/docs/app/guides/migrating-to-cache-components
- 秘密の値はクエリ（`?secret=`）よりヘッダー（例: `Authorization: Bearer ...`）で送るほうが、アクセスログに残りにくい。これは公式の記述ではなく一般的な判断（example がヘッダーを使っている点は事実）。
- 公式の Data Security ガイドは「Server Actions は直接の POST で到達できるものとして扱い、中で認証・認可を確かめる」と書いている。Route Handler も公開された HTTP の口なので同じ考え方になる。
  出典: https://nextjs.org/docs/app/guides/data-security

例（公式の形に、2 つ目の引数と秘密の値の確認を合わせたもの）:

```ts
// app/api/revalidate/route.ts
import { revalidateTag } from 'next/cache'

export async function POST(request: Request) {
  if (request.headers.get('authorization') !== `Bearer ${process.env.REVALIDATE_SECRET}`) {
    return Response.json({ message: 'Invalid token' }, { status: 401 })
  }
  const { tags } = (await request.json()) as { tags: string[] }
  for (const tag of tags) {
    revalidateTag(tag, { expire: 0 })
  }
  return Response.json({ revalidated: true })
}
```

**このプロジェクトでの位置づけ（判断材料）**: この Route Handler はデータを書き換えず、Next.js 自身のキャッシュを消すだけなので、方針の「Next.js は書き込みの経路にしない」とはぶつからないと考えられる。呼ぶのは Go の API（投稿・編集・削除の成功後）で、秘密の値は Go 側と Next.js 側の両方の環境変数に置く。Go から呼ぶ処理を投稿のレスポンスより前に待つか、待たずに投げるかは未決定。

### 3.3 外から呼ぶときの落とし穴

- **複数インスタンス**: 既定では `revalidateTag` は**呼ばれたインスタンスのキャッシュだけ**を消す。他のインスタンスは古い内容を返し続ける（6 章）。
- **CDN**: `revalidateTag` / `revalidatePath` は Next.js のサーバーのキャッシュを消すだけで、**前に置いた CDN のキャッシュは `s-maxage` が切れるまで残る**。公式は「再検証と一緒に CDN の削除 API を呼ぶ（HTML と RSC の両方）」を一般的な形として挙げている。
- 再検証が効いたかは、レスポンスヘッダー `x-nextjs-cache`（`HIT` / `STALE` / `MISS` / `REVALIDATED`）で確かめられる。

出典: https://nextjs.org/docs/app/guides/self-hosting#multi-instance-cache-coordination 、 https://nextjs.org/docs/app/guides/cdn-caching 、 https://nextjs.org/docs/app/guides/incremental-static-regeneration

---

## 4. `fetch` の既定のキャッシュの挙動

| 版 | 既定の動き | 出典 |
| --- | --- | --- |
| 14 系 | `fetch` は既定でキャッシュされた | Next.js 15 ブログ・15 の移行ガイド（「もうキャッシュされない」という書き方から） |
| **15 系** | **既定ではキャッシュしない**（破壊的変更）。`GET` の Route Handler とクライアントのルーターキャッシュも既定でキャッシュしないに変わった | https://nextjs.org/blog/next-15 、 https://nextjs.org/docs/app/guides/upgrading/version-15 |
| 16 系（旧モデル） | 15 系と同じ。既定は「`auto no cache`」: ルートがプリレンダーされるなら `next build` のときに 1 回だけ取得し、Request-time API を使うルートならリクエストのたびに取得する。キャッシュしたいときは `cache: 'force-cache'` か `next: { revalidate }` | https://nextjs.org/docs/app/api-reference/functions/fetch |
| 16 系（Cache Components） | `fetch` 自体はキャッシュしない。**`'use cache'` を付けた関数の中で `fetch` すると、その関数の結果としてキャッシュされる**。`revalidate`・`tags` は `cacheLife`・`cacheTag` に置き換える | https://nextjs.org/docs/app/guides/migrating-to-cache-components |

- つまり **15 系から 16 系で `fetch` の既定は変わっていない**。変わったのは「Cache Components ではキャッシュの指定を `fetch` のオプションではなく `'use cache'` で書く」点。
- 保存先の違い: 公式の移行ガイドは「`fetch` の Data Cache はデプロイをまたいでも、サーバーレスのインスタンスをまたいでも残る。`'use cache'` は既定ではメモリで、インスタンスが消えると消え、デプロイごとに別」と書いている。デプロイをまたいで残したいデータは `fetch` のキャッシュか `unstable_cache` を使うよう案内がある。
- 同じ URL とオプションの `GET` の `fetch` は、1 回の描画の中では自動で 1 回にまとめられる（memoization）。これはキャッシュとは別。

出典: https://nextjs.org/docs/app/api-reference/functions/fetch 、 https://nextjs.org/docs/app/guides/migrating-to-cache-components 、 https://nextjs.org/docs/app/api-reference/directives/use-cache#runtime-caching-considerations

---

## 5. `generateMetadata`・OG 画像（`next/og`）・`sitemap.ts` の現状

### 5.1 `generateMetadata`

- ページごとのタイトル・説明文・OG 画像を返す関数。Server Component の中だけで使える。
- プリレンダーできるページなら、メタデータは最初の HTML の `<head>` に入る。リクエスト時に作るページでは、メタデータを後から流し込む（streaming metadata、15.2 から）。ただし **X（Twitterbot）・Slackbot・Bingbot など `<head>` にメタデータがあることを期待するクローラーには流し込まない**（User-Agent で判定。`htmlLimitedBots` で変えられる）。
- **Cache Components では、`generateMetadata` も他のコンポーネントと同じ規則**。キャッシュしていない `fetch` や `params` を読むのに、ページの他の部分がすべてプリレンダーできる場合はエラーになり、どちらかを選ぶよう求められる。外部のデータ（Go の API）に依存するだけなら `generateMetadata` に `'use cache'` を付ける。
- `'use cache'` を付けた `generateMetadata` は返り値をシリアライズ（文字列などに変換して保存）できる必要があり、`URL` オブジェクトは使えない（`metadataBase` は文字列で返す）。
- ページ本体とメタデータで同じデータを取るときは、`fetch` は自動でまとめられる。`fetch` 以外は React の `cache` を使う。

出典: https://nextjs.org/docs/app/api-reference/functions/generate-metadata 、 https://nextjs.org/docs/app/getting-started/metadata-and-og-images 、 https://nextjs.org/docs/app/guides/migrating-to-cache-components

### 5.2 OG 画像（`next/og`）

- `ImageResponse` を `next/og` から読み込んで、JSX と CSS から PNG を作る。中身は `@vercel/og`（Satori と Resvg）。`next` 16.4.5 のパッケージには `@vercel/og` 1.0.1 が同梱されている（`next/dist/compiled/@vercel/og`）。**今の `frontend/` は `@vercel/og`（0.6.5）を別に入れて `from "@vercel/og"` で読んでいるが、`next/og` を使えば別パッケージは要らない**と考えられる（「要らない」と明記した公式の文は見つからなかった）。
- 置き方は 2 通り:
  - ファイル規約 `opengraph-image.tsx`（ページと同じフォルダーに置くと、`<meta property="og:image">` が自動で付く）。既定ではビルド時に作ってキャッシュされ、Request-time API かキャッシュしていないデータを使うとリクエスト時に作られる。`params` は 16.0 から Promise。
  - Route Handler で `new ImageResponse(...)` を返す（今の `frontend/app/api/og/review/[id]/route.tsx` の形）。
- 16.2 で `ImageResponse` が速くなり（基本の画像で 2 倍、複雑な画像で最大 20 倍）、既定のフォントが Noto Sans から Geist Sans に変わった。日本語を出すなら自分でフォントを渡す必要がある（今のコードの扱いは作り直しで確認）。
- Cache Components では `runtime` の書き出しが使えないので、今の `export const runtime = "edge"` は外す（2.2）。

出典: https://nextjs.org/docs/app/api-reference/functions/image-response 、 https://nextjs.org/docs/app/api-reference/file-conventions/metadata/opengraph-image 、 https://nextjs.org/blog/next-16-2 、 https://unpkg.com/next@16.4.5/dist/compiled/@vercel/og/package.json

### 5.3 `sitemap.ts`

- `app/sitemap.ts` で `MetadataRoute.Sitemap` の配列を返す。特別な Route Handler で、Request-time API などを使わなければ**既定でキャッシュされる**。
- 件数が多いときは `generateSitemaps` で分割できる。`id` は 16.0 から Promise。
- 画像・動画・多言語（localizations）の項目にも対応。

出典: https://nextjs.org/docs/app/api-reference/file-conventions/metadata/sitemap

---

## 6. セルフホスト（Vercel 以外）で ISR・オンデマンド再検証を動かすときに必要なもの

### 6.1 最低限

- 公式: "To run Next.js, your platform needs **a Node.js server**. That's it." `next start` のプロセス 1 つで、Server Components・ISR・PPR・Cache Components・Server Actions・Proxy・`after()` がすべて正しく動く。画像の最適化には `sharp` が要る。
- 既定のキャッシュは**各インスタンスのディスクとメモリ（メモリは既定 50MB）**。ディスクが残る 1 台構成なら設定なしで動く。
- Docker で動かすなら `output: "standalone"`（必要なファイルだけを集めた出力）の公式 example がある。

出典: https://nextjs.org/docs/app/guides/deploying-to-platforms 、 https://nextjs.org/docs/app/guides/self-hosting 、 https://nextjs.org/docs/app/getting-started/deploying

### 6.2 機能ごとに要るもの（公式の表）

| 機能 | ストリーミング | 共有キャッシュ | 補足 |
| --- | --- | --- | --- |
| Server Components | 必要 | 不要 | |
| ISR（時間） | 不要 | 推奨 | 共有キャッシュがなくても、インスタンスごとに動く |
| ISR（オンデマンド） | 不要 | 推奨 | 複数インスタンスでタグの無効化を伝えるには共有キャッシュが要る |
| PPR | 必要 | 推奨 | |
| Cache Components（`use cache`） | 必要 | 推奨 | 共有キャッシュでインスタンス間の一貫性が取れる |

- 「ストリーミングが必要」= レスポンスをためずに少しずつ送れること。**AWS の ALB + Lambda の組み合わせなど、既定でレスポンスをためるロードバランサーがある**と公式に書かれている。nginx なら `X-Accel-Buffering: no`。ストリーミングできないと、PPR の「外枠を先に返す」利点がなくなる（動作はする）。

出典: https://nextjs.org/docs/app/guides/deploying-to-platforms 、 https://nextjs.org/docs/app/guides/self-hosting#streaming-and-suspense

### 6.3 複数インスタンス・サーバーレスで要るもの

1. **キャッシュハンドラー（2 種類）**
   - `cacheHandler`（単数形）: ISR のページ、Route Handler のレスポンス、`fetch` / `unstable_cache`、画像最適化のキャッシュの置き場所。`get`・`set`・`revalidateTag`・`resetRequestCache` を実装する。`cacheMaxMemorySize: 0` でメモリのキャッシュを止める。
   - `cacheHandlers`（複数形）: `'use cache'`（`default`）と `'use cache: remote'`（`remote`）の置き場所。`set`・`get`・`refreshTags`・`getExpiration`・`updateTags` の 5 つを実装する。
   - 本番のハンドラーの条件（公式）: どのインスタンスからも届く場所（Redis、S3 など）に置く／サイズに上限を付ける／`Buffer` や `Map` を含むので自分でシリアライズする／タグの索引を共有ストレージに持つ／ストレージのエラーを処理する（読み取りエラーは `undefined` を返してキャッシュなし扱いにする。例外を投げると描画エラーになる）。
   - 公式の実装例は Redis の `cacheHandler` example。コミュニティ製の Redis ハンドラーも README で紹介されている。
2. **タグの無効化を全インスタンスに伝える**: 既定では `revalidateTag` は呼ばれたインスタンスだけに効く。`updateTags()`（無効化を共有ストレージに書く）と `refreshTags()`（リクエストの前に共有ストレージから読む）を実装する。
3. **同じビルドを全インスタンスで使う**: ビルド ID をそろえる（`generateBuildId`、または `deploymentId`）。
4. **Server Functions の暗号鍵をそろえる**: `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`（このプロジェクトは Server Action を使わない方針なので影響は小さいと考えられる）。
5. **`deploymentId`**: ローリングデプロイ中に古い画面と新しいサーバーが混ざる問題（version skew）を防ぐ。
6. **サーバーレスでの `'use cache'`**: 既定のメモリのキャッシュは、リクエストごとに別インスタンスになりうるので、ほぼ再利用されない（ビルド時のプリレンダーは普通に効く）。実行時にも共有したいなら `'use cache: remote'` + `cacheHandlers`。

出典: https://nextjs.org/docs/app/guides/self-hosting 、 https://nextjs.org/docs/app/api-reference/config/next-config-js/incrementalCacheHandlerPath 、 https://nextjs.org/docs/app/api-reference/config/next-config-js/cacheHandlers 、 https://nextjs.org/docs/app/guides/how-revalidation-works 、 https://github.com/vercel/next.js/tree/canary/examples/cache-handler-redis

### 6.4 CDN を前に置くとき

- Next.js が付ける `Cache-Control`: 静的なページは `s-maxage=31536000`、ISR のページは `s-maxage={revalidate}, stale-while-revalidate={expire - revalidate}`、動的なページは `private, no-cache, no-store, max-age=0, must-revalidate`。
- CDN はこの値と `Vary`（`rsc` などのヘッダーでレスポンスが変わることの印）を守る必要がある。`rsc` ヘッダーは消さずに転送し、`_rsc` クエリは CDN のキャッシュキーに含める（クエリを消す CDN の既定に注意）。HTML と RSC（画面遷移用のデータ）は同じ寿命でキャッシュする。
- オンデマンド再検証は CDN には伝わらないので、CDN の削除 API を一緒に呼ぶ（3.3）。

出典: https://nextjs.org/docs/app/guides/cdn-caching 、 https://nextjs.org/docs/app/guides/how-revalidation-works

### 6.5 ホスティング先の選択肢（判断材料）

| 選択肢 | ISR・オンデマンド再検証に必要な追加作業 | 公式の位置づけ |
| --- | --- | --- |
| Vercel | 公式ドキュメント上は不要（Vercel 用の検証済みアダプター） | 検証済みアダプター（Vercel、Bun の 2 つ） |
| Node.js サーバー 1 台（VM・コンテナ 1 つ、ディスクが残る） | なし。再検証の Route Handler だけ作る | 全機能に対応 |
| コンテナ複数台（ECS・Kubernetes など） | 共有キャッシュハンドラー 2 種、`refreshTags` / `updateTags`、ビルド ID・`deploymentId` | 全機能に対応（設定が必要） |
| サーバーレス（Lambda など） | 上に加えて、ストリーミングできる経路、メモリのキャッシュが残らない前提 | アダプター次第 |
| AWS Amplify Hosting、Cloudflare、Netlify など | 事業者の実装次第 | 「Other Platforms」: 公開の Adapter API の上に作られておらず、Next.js チームの検証もない（Cloudflare と Netlify は検証済みアダプターを作っている途中） |

- Vercel Hobby プランの ISR・関数実行の上限は、この調査の範囲外（**未確認**）。申し送りどおり別に確認が必要。
- AWS で動かす場合の具体的な手段（OpenNext など、Next.js 公式ではないプロジェクト）は、この調査では一次情報として扱っていない（**未確認**）。

出典: https://nextjs.org/docs/app/getting-started/deploying 、 https://nextjs.org/docs/app/guides/deploying-to-platforms

---

## 7. 未確認の点（試して確かめるもの）

- Next.js 17 で旧モデル（`export const revalidate` など）が削除されるか。17 の公開時期
- Cache Components を有効にしたまま `fetch(url, { cache: 'force-cache', next: { revalidate } })` を書いたときの動き（エラーになるか、無視されるか）
- `next` に同梱の `next/og` を使えば `@vercel/og` を別に入れなくてよいことの公式の明記（パッケージの中身からはそう読める）
- `ImageResponse` で日本語フォントを読み込む方法と、16.2 の既定フォント変更（Geist Sans）の影響
- Vercel 上で `'use cache'` の実行時キャッシュがどこに置かれるか（公式の表では「Adapters: Platform-specific」）と、Vercel Hobby プランの ISR・関数実行の上限
- Vercel 上で `revalidateTag(tag, { expire: 0 })` を Route Handler から呼んだとき、CDN のキャッシュまで即時に消えるか
- AWS で動かす場合（Lambda・ECS・Amplify Hosting、OpenNext など）の ISR・オンデマンド再検証・ストリーミングの対応状況
- Go の API から再検証の Route Handler を呼ぶとき、投稿のレスポンスを返す前に待つべきか（待ち時間と確実さの兼ね合い）

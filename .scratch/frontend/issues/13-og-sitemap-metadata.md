# OG 画像・sitemap・generateMetadata

Type: grilling
Status: resolved
Blocked by: 06, 08

## Question

公開ページの検索エンジンと SNS 向けの情報の作り方を決める。

- **OG 画像**：どのページで作るか（トップ・会場・座席レポの詳細）。`next/og` で毎回作るか（Netlify ではキャッシュされず 0.6〜0.8 秒。「[Netlify Free の試作](12-netlify-prototype.md)」）、固定の画像（会場の画像など）にするか、キャッシュさせる方法があるか。今は `@vercel/og` を使っている
- **sitemap**：載せる URL（トップ・会場・座席レポの詳細。`noindex` のページは載せない）。座席レポが増えたときに 1 つの sitemap で足りるか、Cache Components での作り方と寿命
- **`generateMetadata`**：ページごとのタイトル・説明文。Cache Components では `'use cache'` を付ける（調査：[docs/research/nextjs-caching.md](../../../docs/research/nextjs-caching.md)）
- `robots.txt` と、dev（`develop--<サイト名>.netlify.app`）を検索エンジンに載せないこと

前提：[ページと URL の一覧](04-pages-and-urls.md)

## Resolution（2026-11-25）

### 決めたこと

**OG 画像**

| ページ | OG 画像 | 作り方 |
|---|---|---|
| `/` | 固定の 1 枚 | `app/opengraph-image.png`（関数は動かない） |
| `/venues/[id]` | 会場の写真（`/img/<image_key>`）。なければトップと同じ画像 | `generateMetadata` の `openGraph.images` |
| `/seat-reports/[id]` | `next/og` で作るカード | `app/seat-reports/[id]/opengraph-image.tsx` |

- 座席レポのカードに載せるのは、アイドル名・会場名・座席・公演名（あれば）・見やすさの評価（★）・サイトのロゴ。投稿者の名前（匿名だと「匿名ユーザー」と出るだけ）とコメント本文（長さがまちまちで崩れる）は載せない。見た目の細かいところは UI/UX のマップ。
- 投稿された写真の 1 枚目を使う案は取らなかった。写真のないレポのほうが多く、見た目がばらばらになる。全部固定の画像にする案も取らなかった。シェアしたときにどのレポか伝わらない。
- **キャッシュ**：データの取得に `'use cache'` と `cacheTag('seat-report:<id>')` を付け（「[投稿直後の一覧への反映](06-post-and-revalidation.md)」と同じタグなので、編集するとカードも作り直される）、リクエスト時の値は読まない。Netlify で本当にキャッシュされるかは縦切り 2 で確かめる。**キャッシュされなくても受け入れる**（毎回 0.6〜0.8 秒）。読みに来るのは SNS のクローラーだけで人を待たせず、1 回あたり約 0.002 クレジット（1 万回で約 20 クレジット、月 300 の 1 割弱。単価からの概算）のため。
- 日本語のフォントは試作と同じく、使う文字だけを Google Fonts から取る。
- 今の `app/api/og/review/[id]/route.tsx`（`@vercel/og`）は、どのページからも参照されていなかった。作り直しでは使わない。

**sitemap（`app/sitemap.ts`）**

- 載せる URL：トップ、会場の全件、座席レポの詳細の全件、`/terms`、`/privacy-policy`。`/login`・`/signup` と `noindex` のページは載せない（今は載っている）。
- 座席レポを全件載せるのは、会場ページの 1 ページ目より古いものはブラウザの「もっと見る」を押さないと出てこず、クローラーがたどり着けないため。
- 全件は **Go に足してもらう軽いエンドポイント**（仮：`GET /sitemap/seat-reports`。全件の `id` と `updated_at` だけ、上限 5 万件）から取る。今の `GET /seat-reports` をカーソルで最後まで呼ぶ案は、件数が増えると 1 回で何十〜何百回も呼び、関数の 60 秒の上限も気になるので取らなかった。
- 1 ファイルで作る（上限 5 万 URL。超えたら `generateSitemaps` で分ける）。`'use cache'` と `cacheLife('hours')`（新しいレポが載るまで最大 1 時間ほど遅れる）。

**`generateMetadata`**

- 共通のレイアウトで `title.template: '%s | 席レポ'`、`metadataBase` は環境ごとのサイトの URL（`'use cache'` の中では文字列で返す）。
- 会場：タイトル「{会場名}の座席からの見え方・座席レポ」、説明文は件数と 3 軸の平均から作る。
- 座席レポ：タイトル「{会場名} {座席} の座席レポ（{アイドル名}）」、説明文は見やすさのコメントの先頭 100 文字ほど（なければ固定の文）。
- `generateMetadata` に `'use cache'` を付け、ページと同じ取得関数（`features/<用語>/server.ts`）を使う（キャッシュがあるので API は 2 回呼ばれない）。canonical を付ける（会場ページの絞り込みのクエリは含めない）。`keywords` はやめる。
- JSON-LD は今の `WebSite` だけを移す。座席レポに `Review` などは付けない（Google が評価の星を出すのは決まった種類へのレビューだけで、会場の座席は当てはまらない見込み。未確認。確かめるなら Google 検索セントラルの「Review snippet」）。

**`robots.txt` と dev**

- `public/robots.txt` をやめて `app/robots.ts` にし、環境で中身を変える。prod は全部許可して `/api/` だけ拒否し、sitemap の場所を書く。dev はすべて拒否。
- dev は、`next.config` の `headers()` で全ページに `X-Robots-Tag: noindex` も付ける（`robots.txt` の拒否だけでは、リンクされた URL が検索結果に出ることがあるため）。Netlify がブランチデプロイに自動で付けるかは未確認で、縦切り 1 で `curl -I` して確かめる。付いていても自分で付ける。

**縦切りへの割り当て**

- 縦切り 1：共通のレイアウトのメタデータ（`template`・`metadataBase`・JSON-LD）、トップの固定の OG 画像、`robots.ts` と dev の `noindex`。
- 縦切り 2：会場・座席レポの `generateMetadata`、会場の写真の OG、座席レポの OG カード（Netlify でキャッシュされるかの確認を含む）、`sitemap.ts`。sitemap 用のエンドポイントがまだなら、座席レポは後から足す。

### 書いたもの

- このチケットとマップ。ADR は書かない（どれもあとから変えられ、フレームワークの標準の使い方で、3 条件を満たさない）。

### 申し送り

- バックエンド＋インフラのマップへ（「Not yet specified」に追記）：sitemap 用に、座席レポ全件の `id` と `updated_at` だけを返すエンドポイント（仮：`GET /sitemap/seat-reports`、認証不要、上限 5 万件）。縦切り 2 の前にチケットにする。
- 「[環境変数と dev/prod の切り替え](15-env-and-environments.md)」へ：環境を見分ける値（`robots.ts` と `X-Robots-Tag` の切り替え）と、環境ごとのサイトの URL（`metadataBase`・canonical・sitemap）。
- UI/UX のマップへ：座席レポの OG カードとトップの固定の OG 画像の見た目。

追記（2026-12-04、[別の方向性との見比べ（1 回だけ）](../../ui-ux/issues/12-alternative-direction-comparison.md) から）：会場の平均は「3 軸」ではなく、ファンサを含む 4 軸と総合評価（4 軸の平均）と件数になった。

追記（2026-12-07、[座席レポの OG カードとトップの OG 画像の見た目](../../ui-ux/issues/14-og-card-design.md) から）：座席レポのカードとトップの固定の画像は、どちらもチケットの形にした。座席レポのカードに載せる評価は、見やすさだけではなく **4 軸**（軸ごとのアイコン＋星＋数字）にした。試作は `prototype/og-card`。`next/og` で崩れないための書き方の注意もそのチケットにある。

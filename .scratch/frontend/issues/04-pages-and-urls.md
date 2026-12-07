# ページと URL の一覧

Type: grilling
Status: resolved
Blocked by: 01, 12

## Question

作るページを一覧にし、それぞれの URL と描画の方法を決める。

- ページの一覧（トップ、会場、座席レポの詳細・投稿・編集、マイページ、ログイン・新規登録、OAuth のコールバック、利用規約、プライバシーポリシーなど）
- URL を CONTEXT.md の用語に合わせて変えるか（今は `/venue/[id]`・`/review/[reviewId]`・`/venue/[id]/review`・`/mypage`）。変えるなら、会場は ID を引き継いでいるので旧 URL から 308 で転送するか
- ページごとの描画：ISR（再検証の間隔）か、ブラウザで取得するか、静的か。ISR のページの中で、あとからブラウザが埋める「自分用」の部分（いいね済み、自分のレポか）
- 各ページが呼ぶエンドポイント（[エンドポイントの一覧](../../backend-infra/issues/07-endpoint-list.md)）
- 縦切りごとにどのページを作るか

補足（「[Cloudflare Workers Free の CPU 時間の実測](10-workers-cpu-prototype.md)」から）：Cache Components（`cacheComponents: true`・`'use cache'`）は OpenNext の Cloudflare 版で壊れた（PPR の続きの描画が失敗する）。従来の書き方（`export const revalidate`）なら動いた。どちらで書くかは、「[ホスティングの決め直し](11-hosting-redecision.md)」で決めた載せ先で動くかに左右される。

補足（「[ホスティングの決め直し](11-hosting-redecision.md)」から）：載せ先は Netlify Free（条件付き）。Netlify の公式の対応表では Cache Components は "Full Support" で、動くかは「[Netlify Free の試作](12-netlify-prototype.md)」で確かめる。動けば Cache Components で書き、駄目なら従来の書き方にする。

補足（「[Netlify Free の試作](12-netlify-prototype.md)」から）：Cache Components（`'use cache'`・`cacheLife`・`cacheTag`）は Netlify で動いた（PPR のページも）。Cache Components で書く。

## Resolution（2026-11-09）

### 決めたこと

**ページと URL**

| URL | 中身 | 描き方 | 呼ぶエンドポイント | 縦切り |
|---|---|---|---|---|
| `/` | 会場の一覧と検索、新着の座席レポ | キャッシュ（`'minutes'`）。会場の検索は全件を持っているのでブラウザの中で絞る（API の `q` は使わない）。新着はいいねの件数だけ見せ、ボタンは置かない | `GET /venues`、`GET /seat-reports`（`venue_id` なしの 1 ページ目） | 1（新着は 2） |
| `/venues/[id]` | 会場の情報・3 軸の平均・座席レポの一覧（絞り込み・「もっと見る」） | キャッシュ（`'minutes'`）するのは絞り込みなしの 1 ページ目まで。絞り込みと 2 ページ目からはブラウザ | `GET /venues/{id}`、`GET /seat-reports`、`GET /idols` | 2 |
| `/seat-reports/[id]` | 座席レポの詳細 | キャッシュ（`'minutes'`）。自分のレポなら編集・削除のボタンをブラウザで出す | `GET /seat-reports/{id}`、`DELETE /seat-reports/{id}` | 2（ボタンは 4） |
| `/venues/[id]/seat-reports/new` | 投稿 | 外枠だけ返して中身はブラウザ。会場名だけはサーバーで会場ページと同じキャッシュから入れる。`noindex` | `POST /seat-reports`、`GET /idols`、`GET /me` | 3（画像は 6） |
| `/seat-reports/[id]/edit` | 編集 | 外枠だけ返して、レポもブラウザで取る（本人しか開かないため）。`noindex` | `PUT /seat-reports/{id}`、`GET /idols` | 4（画像は 6） |
| `/login`・`/signup`・OAuth のコールバック | ログイン・新規登録 | 外枠だけ返して中身はブラウザ。`noindex`。コールバックの URL と作り方は「[ブラウザでの認証と XSS 対策](05-auth-in-browser.md)」で決める | （Supabase Auth） | 5 |
| `/mypage` | プロフィール・自分の座席レポ・いいねした座席レポ（1 ページで切り替える）・退会 | 外枠だけ返して中身はブラウザ。`noindex` | `GET /me`、`PATCH /me/profile`、`GET /me/seat-reports`、`GET /me/liked-seat-reports`、`DELETE /me` | 5（いいねは 7） |
| `/terms`・`/privacy-policy` | 利用規約・プライバシーポリシー | 静的（データを呼ばない） | — | 5 |
| 404（`not-found.tsx`） | 見つからない会場・座席レポ | API が 404 を返したら `notFound()`。削除された座席レポも 404（410 で分けない） | — | 1 |

- **URL は CONTEXT.md の用語と API に合わせて変える**（`review` をやめる）。旧 URL の `/venue/[id]` と `/venue/[id]/review` は、会場の ID を引き継いでいるので `next.config.ts` の `redirects` で 308 転送する（縦切り 2 と 3）。`/review/...` は座席レポを移行しないので転送しない。`/mypage`・`/login`・`/signup`・`/terms`・`/privacy-policy` はそのまま。
- **作らないページ**：アイドルで会場をまたいで探すページ（範囲外。API は `idol_id` だけでも探せるので、あとから足せる）、他のユーザーのページ（エンドポイントの一覧で決定済み）。
- **キャッシュの寿命**：データのある公開ページは、すべて `'use cache'` に `cacheLife('minutes')`（最大 1 分ほど古い）。会場のマスタはめったに変わらないが、会場ページには座席レポの平均が入るので、会場だけ長くする意味は薄い。値をそろえる。
- **`generateStaticParams`**：会場は全件を返す。座席レポは新着の 1 ページ目を返し、0 件のときは存在しない `id` を 1 つ返す（Cache Components では 1 件以上返さないとビルドエラーで、関数を書かないと毎回作られるため）。動きは縦切り 2 で確かめる。
- **会場ページの絞り込みは URL のクエリに持つ**（`?idol_id=...&seat_number=...`）。共有と戻るボタンのため。クエリはブラウザ側（`useSearchParams`）だけで読み、サーバー側で `searchParams` を読まない（読むとページがキャッシュされなくなる）。
- **人によって違う部分はブラウザで埋める**：
  - 全ページのヘッダーのログイン状態（縦切り 1 はロゴだけ、ログイン状態は 5）
  - 詳細の編集・削除ボタン（公開のレスポンスの `author.id` と JWT の `sub` を比べる）
  - 一覧（会場ページ）と詳細のいいね済み：本登録したユーザーにだけ、表示中のページの分を `GET /me/likes` でまとめて 1 回聞く（「もっと見る」のたびに 1 回）。匿名ユーザーとログインしていない人はいいねできないので呼ばない。今の `LikeButton` は 1 件ごとに 2 回問い合わせていたが、それをやめる。ハートがあとから付くのは受け入れる。

**縦切り**

1. 会場一覧：`/`（会場の一覧）、共通のレイアウト（ヘッダーはロゴだけ）、404
2. 座席レポの閲覧：`/venues/[id]`、`/seat-reports/[id]`、トップの新着、旧 `/venue/[id]` の 308
3. 匿名での投稿：`/venues/[id]/seat-reports/new`、旧 `/venue/[id]/review` の 308
4. 編集と削除：`/seat-reports/[id]/edit`、詳細の編集・削除ボタン（匿名ユーザーも自分のレポを編集・削除できるので、本登録より前に置ける）
5. 本登録とログイン：`/login`、`/signup`、OAuth のコールバック、ヘッダーのログイン状態、`/mypage`、`/terms`、`/privacy-policy`
6. 画像付きの投稿：投稿と編集のフォームに画像を足す（画像はログインした人だけなので 5 のあと）
7. いいね：一覧と詳細のハート、マイページの「いいねした座席レポ」

### 書いたもの

- このチケットのみ。ADR は書かない（URL はあとから 308 で変えられ、他はフレームワークの標準の使い方で、3 条件を満たさない）。

### 申し送り

- メタマップへ：prod を切り替える前に、利用規約とプライバシーポリシーの中身を見直す（データの置き場所が AWS・Cloudflare・Netlify に変わるため）。縦切り 5 では今の文章をそのまま移す。
- 「[投稿直後の一覧への反映](06-post-and-revalidation.md)」へ：何もしなくてもキャッシュは最大 1 分ほど古い（`'minutes'`）。削除した座席レポも、その間は詳細が見える。キャッシュするのは、トップの新着・会場ページの 1 ページ目・座席レポの詳細・会場の情報と平均。
- 「[ブラウザでの認証と XSS 対策](05-auth-in-browser.md)」へ：OAuth のコールバックの URL と作り方（ページか Route Handler か）。
- 「[ディレクトリ構成と API クライアント](08-layout-and-api-client.md)」へ：いいね済みは `GET /me/likes` を表示中のページの分まとめて 1 回。会場ページの絞り込みは URL のクエリをブラウザで読む。
- UI/UX のマップへ：マイページの「自分の座席レポ」と「いいねした座席レポ」の切り替え方、いいね済みのハートがあとから付く見せ方。

追記（2026-12-04、[別の方向性との見比べ（1 回だけ）](../../ui-ux/issues/12-alternative-direction-comparison.md) から）：会場の平均は「3 軸」ではなく、ファンサを含む 4 軸と総合評価（4 軸の平均）と件数になった。

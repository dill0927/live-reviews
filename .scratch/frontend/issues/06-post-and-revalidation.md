# 投稿直後の一覧への反映

Type: grilling
Status: resolved
Blocked by: 04, 12

## Question

ISR のページは一定時間ごとに作り直すため、座席レポを投稿・編集・削除した直後に、一覧や詳細に反映されない。これをどう扱うか決める。

- オンデマンド再検証を使うか。使うなら誰が起こすか（Go の API が書き込みのあとに呼ぶ、ブラウザが投稿の成功後に呼ぶ）と、そのときの認証（秘密のトークン）
- 使わないなら、投稿した本人の画面で補う方法（投稿後は詳細ページへ移り、そこだけブラウザで取得する、など）
- 画像の変換が終わる前に ISR がページを作ったときの扱い
- 再検証の間隔（「ページと URL の一覧」で決めた値）との兼ね合い

申し送り元：[フロントのデータ取得の方針](../../seki-repo-replace/issues/11-frontend-data-fetching.md)

補足（「[ホスティングの決定](03-hosting-decision.md)」から。2026-11-09 取り消し：載せ先は「[ホスティングの決め直し](11-hosting-redecision.md)」で決め直す）：フロントは Cloudflare Workers（OpenNext）に載せる。オンデマンド再検証（`revalidateTag`）を使うなら、タグの記録に D1 が要る。D1 のデータベースは Terraform（`environments/<env>`）で作り、Terraform 用の Cloudflare のトークンに D1 の編集権限を足す。使わないなら D1 は作らない。

補足（「[ホスティングの決め直し](11-hosting-redecision.md)」から）：載せ先は Netlify Free（条件付き）。上の D1 の話はなくなった。オンデマンド再検証のタグの記録は Netlify が持つので、Terraform で作るものはない。`revalidateTag` が効くかは「[Netlify Free の試作](12-netlify-prototype.md)」で確かめる。

補足（「[Netlify Free の試作](12-netlify-prototype.md)」から）：秘密の値を確かめる Route Handler から `revalidateTag(tag, { expire: 0 })` を呼ぶと、Netlify でも直後のリクエストで新しい一覧になった。

補足（「[ページと URL の一覧](04-pages-and-urls.md)」から）：データのある公開ページはすべて `cacheLife('minutes')`（何もしなくても最大 1 分ほど古い）。キャッシュするのは、トップの新着・会場ページ（会場の情報・3 軸の平均・絞り込みなしの 1 ページ目）・座席レポの詳細。削除した座席レポも、その間は詳細が見える（削除後は 404）。座席レポの詳細の `generateStaticParams` は新着の 1 ページ目。

## Resolution（2026-11-25）

### 前提として分かったこと

- `cacheLife('minutes')` は stale 5 分・revalidate 1 分・expire 1 時間。1 分を過ぎた後の**最初の 1 人には古いページ**を返して裏で作り直すので、アクセスが少ないうちは最大 1 時間前のページが返りうる。「最大 1 分ほど古い」はアクセスが続くときだけ成り立つ。投稿した本人がその「最初の 1 人」になりやすい。
- 画像の変換前に ISR がページを作ることはない。`POST /seat-reports`・`PUT` は変換済みの画像しか受け付けない（Go の `HeadObject`、なければ 422。バックエンドの「[画像のアップロードと変換の詳細](../../backend-infra/issues/13-image-upload-details.md)」）。編集で外した画像はコミットの後に S3 から消えるので、古いページが残る間は欠けて見えうるが、下の再検証で短くなるので受け入れる。

### 決めたこと

```
① ブラウザ ─ POST/PUT/DELETE /seat-reports ─▶ Go：DB をコミット
② Go ─ POST {FRONTEND_ORIGIN}/api/revalidate（ヘッダーに秘密の値、本文 { venue_id, seat_report_id }）─▶ Next.js
     → 秘密の値を確かめ、タグに変えて revalidateTag(tag, { expire: 0 })
③ Go ─ 2xx ─▶ ブラウザ：投稿・削除は会場ページへ、編集は詳細へ移る
④ 次のリクエスト（③ の本人を含む）で、印の付いたページがその場で作り直される
```

- **オンデマンド再検証を使い、起こすのは Go の API**。書き込みをコミットした後に、フロントの Route Handler を呼ぶ。
  - ブラウザから呼ぶ案は取らなかった。ブラウザは秘密の値を持てないので、誰でもキャッシュを消し続けられ、Netlify のクレジットと Go の API に負荷がかかる。
  - 時間だけに任せる案も取らなかった。上のとおり本人に古い一覧が見えやすく、編集の直後の詳細が古いと「保存できていない」ように見える。
- **同期で呼ぶ**。コミットの後、レスポンスを返す前に呼び、タイムアウトは 2 秒。失敗しても書き込みは成功として返し、WARN のログを出す（その場合は時間で直る）。Lambda はレスポンスを返すと止まるので「返してから裏で呼ぶ」はできない。非同期（SQS や別の Lambda）にすると、本人が会場ページへ戻る前に終わる保証がなく、部品も増える。東京の Lambda から Netlify の関数（米国オハイオ）までの分、書き込みが数百 ms〜1 秒強ほど遅くなる見込み（未計測。縦切り 3 で測る）。
- **Go が送るのは「何が変わったか」だけ**（`venue_id` と `seat_report_id`）。タグの名前はフロントの Route Handler が決める。Go はタグを知らないので、キャッシュの分け方を変えても Go を直さずに済む。
  - `venue:<id>`：会場ページ（会場の情報・3 軸の平均・絞り込みなしの 1 ページ目）
  - `seat-report:<id>`：座席レポの詳細（削除の後は API が 404 を返し `notFound()`）
  - `seat-reports:latest`：トップの新着
- **Route Handler は `POST /api/revalidate`**。秘密の値はヘッダーで受け、時間が一定になる比べ方で確かめ、違えば 401。`updateTag` は Server Action 専用なので使えない（調査：[docs/research/nextjs-caching.md](../../../docs/research/nextjs-caching.md)）。
- **呼ぶのは座席レポの投稿・編集・削除の 3 つだけ**。いいね（件数が頻繁に変わり、作り直しでクレジットを使う）、表示名の変更、退会では呼ばず、時間で直るのを待つ。
- **`cacheLife('minutes')` は保険として残す**（いいねの件数、再検証の失敗、表示名の変更のため）。
- **秘密の値と呼び先**：
  - Go：`REVALIDATE_SECRET` は Parameter Store の SecureString（4 つ目の秘密）。呼び先の `FRONTEND_ORIGIN` は Lambda の環境変数（dev は `https://develop--<サイト名>.netlify.app`、prod は `https://www.sekirepo.com`）。
  - Netlify：同じ値を秘密の環境変数として、環境ごと（`production` と `branch:develop`）に置く（`netlify env:set --secret` は `--context` が要る）。
  - ローカル：`FRONTEND_ORIGIN` が空なら Go は呼ばない（`next dev` はキャッシュしないため）。
- **終わった後の行き先**：投稿 → 会場ページ、編集 → 座席レポの詳細、削除 → 会場ページ。座席レポは会場に付いた投稿で、会場ページから投稿画面へ来るため（口コミサイトと同じ形）。通知の見せ方は UI/UX のマップ。

### 縦切り 3「匿名での投稿」で確かめる（完了条件）

- 投稿の後に会場ページへ戻ると、新しい座席レポが出ること。ブラウザ側のキャッシュ（Router Cache。`stale` 5 分）が投稿の前に見ていた会場ページを返して古い一覧が出るなら、`router.refresh()` を足す（Next.js 16 でどう動くかは未確認）。
- 再検証の呼び出しで、書き込みがどれだけ遅くなるか（Lambda から Netlify まで）。

### 書いたもの

- このチケットとマップ。ADR は書かない（あとから変えられ、公式の形そのままで、3 条件を満たさない）。

### 申し送り

- バックエンド＋インフラのマップへ（「Not yet specified」に追記）：Go が座席レポの投稿・編集・削除のコミットの後に再検証を呼ぶ。秘密は 4 つ目（`REVALIDATE_SECRET`）、環境変数に `FRONTEND_ORIGIN`、失敗は WARN。
- 「[ディレクトリ構成と API クライアント](08-layout-and-api-client.md)」へ：`app/api/revalidate/route.ts` を置く。タグの名前（上の 3 つ）を、キャッシュする取得関数の `cacheTag` と Route Handler で共有する。
- 「環境変数と dev/prod の切り替え」（Not yet specified）へ：Netlify の秘密の環境変数 `REVALIDATE_SECRET`（環境ごと）。
- UI/UX のマップへ：投稿・削除の後に会場ページへ、編集の後に詳細へ戻すときの通知の見せ方。

補足（2026-12-08、UI/UX のマップの「[状態の見せ方](../../ui-ux/issues/16-state-presentation.md)」から）：投稿のあとは、投稿画面のまま（URL を変えずに）フォームを完了の画面に入れ替え、X での共有に誘う。会場ページへは完了の画面の「会場のページへ戻る」で移る。「投稿 → 会場ページ」は「投稿 → 完了の画面 → 会場ページ（ボタンで）」と読み替える。編集・削除の行き先は変えない。

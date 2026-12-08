# 投稿フォームと画像アップロード

Type: grilling
Status: resolved
Blocked by: 08

## Question

座席レポの投稿・編集フォームの作り方と、画像アップロードのブラウザ側の流れを決める（見た目と操作は UI/UX のマップ）。

- フォームとバリデーション：ライブラリを使うか（React Hook Form など）、`useActionState` などの React の標準で済ませるか。検証のルールを OpenAPI のスキーマから作るか、手で書くか
- Go が返す `validation` の `errors`（どの項目か）を、フォームの項目にどう結びつけるか
- 画像：presigned POST の発行 → S3 への送信 → `GET /report-images/{id}` での変換待ち。待ち方（ポーリングの間隔・打ち切り）と、投稿フォームとの組み合わせ方（先にアップロードするか、送信のときにまとめるか）
- 匿名で 401 になったときの「投稿し直し」で、入力した中身をどう残すか

前提：「[ディレクトリ構成と API クライアント](08-layout-and-api-client.md)」（`ApiError`・openapi-react-query）、「[ブラウザでの認証と XSS 対策](05-auth-in-browser.md)」、[画像アップロードの詳細](../../backend-infra/issues/13-image-upload-details.md)、[CloudFront のキャッシュと CORS](07-cloudfront-cache-and-cors.md)（ローカルでは画像のアップロードを試さない）

補足（「[フロントのテスト方針](09-frontend-test-strategy.md)」から）：フォームは Client Component のテスト（Testing Library と user-event、API は MSW と openapi-msw）で確かめる。Supabase は `lib/supabase.ts` を `vi.mock` で差し替える。Turnstile のウィジェットと、S3 へのアップロード（MSW で返すか、関数を差し替えるか）をテストでどう偽物にするかは、このチケットで決める。

## Resolution（2026-11-25）

### 決めたこと

**フォームと入力チェック**

- **React Hook Form（RHF）を使う**。送信は RHF の `handleSubmit` から `$api.useMutation('post', '/seat-reports')`（編集は `'put'`）を呼ぶ。`useActionState` と `<form action>` は採らない（Next.js を書き込みの経路にしないので Server Actions と組み合わせられず、React 19 の送信後の自動リセットでエラーのときに入力を残すのに工夫が要り、オートコンプリートや画像のような自分で状態を持つ部品とも合わないため）。
- **入力チェックは zod で手書きし、`@hookform/resolvers` で RHF につなぐ**。見るのは必須・文字数の上限・評価が 1〜5・参戦日が未来でない程度で、正しさの最終判断は Go。zod から出した型が、生成した本文の型（`components['schemas'][...]`）に変換できることを `tsc` で確かめ、項目の付け忘れや名前のずれを止める。OpenAPI から zod を生成する案（ジェネレーターが増え、日本語のメッセージを付けられない）と、ブラウザでは見ない案は採らなかった。
- **フォームの項目名は API の本文の名前とそろえる**。例外はアイドルだけで、フォームの値は `idol: { kind: 'existing', id, name } | { kind: 'new', name }` の 1 つにし、送信のときに `idol_id` か `new_idol` に変える。オートコンプリートは `$api.useQuery('get', '/idols', { params: { query: { q } } })` を、入力が止まって 300ms 後に呼ぶ。編集では `kind: 'new'` を選べない（決定済み）。

**Go の `validation` エラーを項目に結びつける**

- `errors` の形を `[{ "pointer": "/ratings/visibility", "detail": "1〜5 で入力してください" }]` にする（RFC 9457 の例と同じく、`pointer` は本文の中の場所を指す JSON Pointer）。
- `lib/api/validation-errors.ts` で `pointer` を RHF の項目名に変え（`/ratings/visibility` → `ratings.visibility`。`/idol_id` と `/new_idol/...` は `idol`）、`setError` で付ける。`pointer` がない・知らない場所のものは、フォームの上にまとめて出す。
- `detail` は Go が日本語で作り、フロントはそのまま出す。

**画像のアップロードと変換待ち**

```
ファイルを選ぶ（1 枚ごとにすぐ始める・blob: の URL でプレビュー）
  → type が JPEG・PNG でなければ止める（決定済み）
  → POST /report-images（presigned POST）
  → S3 へ fetch で POST（FormData）
  → GET /report-images/{id} を 1 秒ごと（refetchInterval）、ready・failed で止める、30 秒で打ち切り（failed と同じ扱い）
  → ready なら RHF の images に足す
```

- **先にアップロードする**（presigned POST の有効期限が 5 分で「選んだ直後に発行してすぐ送る」前提のため）。プレビューは `ready` のあとも手元の `blob:` の URL を使う。
- 30 秒は仮の値で、縦切り 6 で変換にかかる時間を見て直す。打ち切りのときの表示は UI/UX のマップ。
- 外した画像は何もしない（配信用の `state=pending` のタグで 1〜2 日で消える。決定済み）。
- **終わっていない画像（アップロード中・変換待ち・失敗）があるあいだは「投稿する」を押せない**。失敗した画像は外すまで押せない。押してから待つ案は、待っている間に失敗したときの戻し方がややこしくなるので採らなかった。
- **状態の持ち方**：RHF の値には `ready` になった画像だけを `images: { id, url }[]`（並び順どおり）で持ち、送信のときに `id` の並びにする。アップロード中・変換待ち・失敗の画像（`File`・`blob:` の URL）は画像の部品 `ReportImagePicker` の中で持ち、「終わっていない画像があるか」を親に知らせる。保存できない値を RHF に入れないため（下の下書きに使う）。
- 匿名ユーザーには画像の部品を押せない形で出す（「[ブラウザでの認証と XSS 対策](05-auth-in-browser.md)」の 403 の扱いと同じ）。

**401 で入力を残す**

- 匿名ユーザーの 401 はページを移らないので、入力はメモリに残ったまま（画像は匿名では付けられないので、テキストだけ）。
- 本登録したユーザーの 401（`/login?next=...` へ移る）では、移る直前に入力（テキストと `images`）を `sessionStorage` に下書きとして置き、ログインのあと同じフォームを開いたら戻して消す。`getSession()` が JWT を自動で更新するのでまれだが、長いコメントが消えるのは痛いため。タブを閉じたときなどの下書きの保存全般はやらない。

**投稿・編集・削除のあとの古い表示**

- 成功したら `invalidateQueries({ queryKey: ['get', '/seat-reports'] })` と `['get', '/me/seat-reports']` を呼ぶ（会場ページの一覧は `staleTime` 60 秒のため）。
- 画面を移す `router.push` のあとに `router.refresh()` を呼び、Next.js のブラウザ側のルーターキャッシュ（`<Link>` で先読みしたページ）を捨てる。Next.js 16 での既定の時間と、`router.refresh()` で消えるかは未確認（縦切り 3 で確かめる）。

**編集フォーム**

- 編集ページ（ブラウザで描く）は `$api.useQuery('get', '/seat-reports/{id}')` で取り、RHF の `reset` で入れる。
- `author.id` が自分の `sub` と違う、または未ログインなら、フォームを出さずに「この座席レポは編集できません」と詳細ページへのリンクを出す。本当の確認は Go の `PUT` が行う（403・404）。

**テストの偽物**（「[フロントのテスト方針](09-frontend-test-strategy.md)」の続き）

- **S3 へのアップロード**：MSW で返す。`POST /report-images` の偽物（openapi-msw）が `https://uploads.test/...` のような URL を返し、そこへの `POST` も MSW の `http.post` で受ける（「偽物のないリクエストは失敗させる」とそろう）。
- **変換待ち**：`GET /report-images/{id}` の偽物が 1 回目は `processing`、2 回目に `ready` を返す。時間は `vi.useFakeTimers()` と user-event の `advanceTimers` で進める。
- **Turnstile**：`@marsidev/react-turnstile` を `vi.mock` し、`execute` を呼ぶとすぐ決まったトークンを返す偽物の部品にする。

**ファイルの置き場所**

```
features/seat-reports/
  components/SeatReportForm.tsx   ← 投稿と編集で共通（'use client'）
  form-schema.ts                  ← zod のルールと、フォームの値 ⇄ 本文の変換
  form-draft.ts                   ← 401 のときの sessionStorage の下書き
features/report-images/           ← CONTEXT.md の「レポ画像」
  components/ReportImagePicker.tsx
  upload.ts                       ← 発行 → S3 への POST
features/idols/components/IdolCombobox.tsx
lib/api/validation-errors.ts      ← pointer → RHF の項目名
```

**縦切りへの割り振り**

- 縦切り 3（匿名での投稿）：フォーム・zod・`validation` の結びつけ・Turnstile・アイドルの項目・古い表示の対策
- 縦切り 4（編集と削除）：編集フォーム
- 縦切り 5（本登録とログイン）：401 の下書き
- 縦切り 6（画像付きの投稿）：画像の部品と変換待ち、S3 の偽物

### 書いたもの

- このチケット。
- 「[環境変数と dev/prod の切り替え](15-env-and-environments.md)」に補足（CSP の `connect-src` に S3 のアップロード用のオリジン）。
- [バックエンド＋インフラ](../../backend-infra/map.md) の「Not yet specified」に申し送り（`errors` の形と日本語の `detail`）。
- ADR と CONTEXT.md は変えない（どれもあとから直せ、ライブラリの標準の使い方で、新しい用語もないため）。

### 縦切りで確かめる（完了条件）

- 縦切り 3：投稿して会場ページに戻ったら、新しい座席レポが見えること（TanStack Query とルーターキャッシュの両方）。
- 縦切り 6：変換待ちの上限 30 秒が実際の変換時間に対して妥当か。

### 申し送り

- [バックエンド＋インフラ](../../backend-infra/map.md) へ：`validation` の `errors` は `[{ pointer, detail }]`（`pointer` は本文の JSON Pointer）。`detail` は日本語にし、kin-openapi が作る英語のメッセージも日本語にそろえる。縦切り 3 の前に決める。
- 「[環境変数と dev/prod の切り替え](15-env-and-environments.md)」へ：CSP の `connect-src` に S3 のアップロード用のオリジン（presigned POST の URL のオリジン）を足す。
- UI/UX のマップへ：変換待ちの打ち切り・失敗の表示、「投稿する」を押せない理由の見せ方、項目に結びつかないエラーの見せ方、編集できないときの表示。

補足（2026-12-08、UI/UX のマップの「[状態の見せ方](../../ui-ux/issues/16-state-presentation.md)」から）：変換待ちの打ち切り・失敗は同じ表示（「画像をアップロードできませんでした。削除して、もう一度選んでください。」と「削除」）、「投稿する」を押せない理由はボタンの上に出して `aria-describedby` で結ぶ、項目に結びつかないエラーは「投稿する」の上の箱（フォーカスを移す）。投稿の後は完了の画面に入れ替える。

補足（2026-12-08、UI/UX のマップの「[投稿フローの操作](../../ui-ux/issues/17-post-flow-interaction.md)」から）：4 軸のコメントは必須に改めた（zod で空白だけを不可にする）。評価は `number | null` で最初は未選択。公演名の候補はアイドルを選んだ後に `GET /idols/{id}/show-titles`（仮）から出す。`IdolCombobox` は `Combobox.Label` ではなく `FormField`（`Field.Label`）か `<label>` で名前を付ける。

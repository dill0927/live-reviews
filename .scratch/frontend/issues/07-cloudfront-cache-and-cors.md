# CloudFront のキャッシュと CORS

Type: grilling
Status: resolved
Blocked by: 05, 06

## Question

[バックエンド＋インフラ](../../backend-infra/map.md) のマップの「Not yet specified」に残した 2 つを決めて、あちらへ戻す。

- **CloudFront のキャッシュ**：公開の GET（JWT を無視し、誰にでも同じレスポンス）を、API の前の CloudFront でキャッシュするか。ISR がすでにキャッシュの役目を果たすので、二重にする意味があるか。キャッシュするなら、オンデマンド再検証（「投稿直後の一覧への反映」）との順番（CloudFront の古いレスポンスで ISR が作り直されないか）とキャッシュポリシー
- **CORS**：`www` から `api` を呼ぶときの許可（オリジン・メソッド・`Authorization` ヘッダー・プリフライトのキャッシュ）。dev とローカルのオリジン。API Gateway で設定するか Go で返すか、CloudFront を通るときの注意
- 画像のアップロード（S3 への presigned POST）の CORS も同じ形でそろえるか

決めたら、バックエンド＋インフラのマップの「Not yet specified」から 2 つを消し、決定をこのチケットへのリンクとともにあちらに書き足す。

補足（「[Netlify Free の試作](12-netlify-prototype.md)」から）：dev のフロントのオリジンは `https://develop--<サイト名>.netlify.app`（`www-dev.sekirepo.com` ではない）。prod は `https://www.sekirepo.com`。

補足（「[ブラウザでの認証と XSS 対策](05-auth-in-browser.md)」から）：JWT は `Authorization` ヘッダーで送り、Cookie は使わない（`credentials` は要らない）。

## Resolution（2026-11-25）

### 前提として分かったこと

- API を呼ぶのは 2 か所：Next.js の ISR（公開の GET）と、ブラウザ（`/me/...`・書き込み・`GET /seat-reports` の 2 ページ目以降・`GET /idols`・`GET /report-images/{id}`）。
- CloudFront の定額制 Free プランでは、自作のキャッシュポリシーが使えない（マネージドのものだけ。調査：[docs/research/aws-architecture.md](../../../docs/research/aws-architecture.md)）。
- `Retry-After` は CORS で読めるヘッダー（`Content-Type` など）に入っていないので、`Access-Control-Expose-Headers` に入れないとブラウザの JS から読めない。
- API Gateway HTTP API の CORS の設定を使うと、API Gateway がプリフライトに答え、バックエンドが返す CORS のヘッダーは無視される（AWS の公式ドキュメントの記述。実機では未確認）。

### 決めたこと

```
ブラウザ（www / develop--<サイト名>.netlify.app / localhost:3000）
  ├─ OPTIONS（プリフライト）・GET/POST/PUT/PATCH/DELETE ─▶ CloudFront（CachingDisabled）─▶ API Gateway ─▶ Lambda
  │     Go のミドルウェアのいちばん外側の CORS ─▶ 秘密のヘッダー ─▶ IP ─▶ JWT ─▶ handler
  └─ presigned POST ─▶ S3 アップロード用（バケットの CORS 設定）
Next.js（ISR）─ GET ─▶ CloudFront（CachingDisabled）─▶ …（CORS は関係しない）
```

- **API の CloudFront ではキャッシュしない**（マネージドの `CachingDisabled`。dev も prod も）。
  - オンデマンド再検証（「[投稿直後の一覧への反映](06-post-and-revalidation.md)」）では、再検証の後に Next.js が API を呼び直す。CloudFront に古いレスポンスが残っていると、作り直したページも古いままになる。避けるには CloudFront の無効化（非同期）を挟むことになり、手間が増える。
  - ISR がすでにキャッシュしているので、CloudFront に届く公開の GET は作り直しの 1 回と、ブラウザからの 2 ページ目以降・アイドルの検索だけ。
  - Free プランで使えるマネージドの `CachingOptimized` は、クエリ文字列をキャッシュのキーに入れない。そのため `?venue_id=` が違う GET に同じレスポンスを返してしまう。
  - アクセスが増えて Lambda の同時実行数 10 がきつくなったら考え直す。
- **CORS は Go のミドルウェアで返す**（`rs/cors`。版は縦切り 1 で確かめる）。API Gateway の CORS の設定は使わない。
  - ローカル（API Gateway がない）と本番で同じコードが動く（ADR 0004・0006 と同じ考え方）。
  - ミドルウェアの**いちばん外側**（秘密のヘッダーの照合より前）に置き、401・403・422・429 などのエラーにもヘッダーを付ける。プリフライトにはここで 204 を返し、先へ進ませない。
  - 引き換えに、プリフライトも Lambda まで届く。そのため API Gateway のルートには `OPTIONS` も含める（`ANY` にするか、`OPTIONS` のルートを足す）。CloudFront のキャッシュビヘイビアの `allowed_methods` は 7 つ全部。`Origin` などのヘッダーは `AllViewerExceptHostHeader` でそのまま届く。
- **許可するオリジンは環境ごとに 1 つ**。値は環境変数 `CORS_ALLOWED_ORIGINS`（秘密ではないので Lambda の環境変数）で渡す。
  - prod：`https://www.sekirepo.com`
  - dev：`https://develop--<サイト名>.netlify.app`
  - ローカル：`http://localhost:3000`（`backend/.env.local`）
  - ワイルドカードは使わない（`*.netlify.app` は他人のサイトも含む）。Netlify の PR プレビューは作らないので許可しない。dev の API に `localhost` は許可しない（ローカルのフロントはローカルの Supabase の JWT を持つので、dev の API につないでも通らない）。
- **細かい値**：
  - メソッド：`GET`・`POST`・`PUT`・`PATCH`・`DELETE`
  - リクエストヘッダー：`Authorization`・`Content-Type`
  - `Access-Control-Expose-Headers`：`Retry-After`（429 の残り時間の表示用）と `X-Request-Id`（問い合わせ用）
  - `Access-Control-Max-Age: 7200`（Chrome は 2 時間を超える値を 2 時間に切り詰める）
  - `Access-Control-Allow-Credentials` は付けない（Cookie を使わない。JWT は `Authorization` ヘッダー）
- **画像のアップロード用の S3 バケットは、バケットの CORS 設定で許可する**（Terraform の `aws_s3_bucket_cors_configuration`。`images` モジュール）。
  - メソッドは `POST` だけ、Max-Age は 7200。
  - オリジンは tfvars の 1 つの変数から、Lambda の `CORS_ALLOWED_ORIGINS` と S3 の両方に渡す（ずれないように）。
  - 配信用（`img`）は `<img>` で表示するだけなので CORS の設定は要らない。
- **ローカルでは画像のアップロードを試さない**。画像付きの投稿は dev のフロントで確かめる。ローカルの Go のテストは今までどおり `testdata/` の小さな画像で行う。dev のバケットに `localhost` は足さない。

### 縦切り 1 で確かめる（完了条件）

- `www` から `api` を呼んだときに、プリフライトに Go が 204 と CORS のヘッダーを返すこと（API Gateway と CloudFront を通っても `OPTIONS` が Lambda まで届くこと）。

### 書いたもの

- このチケットと、フロントエンド・バックエンド＋インフラの 2 つのマップ。ADR は書かない（あとから変えられ、定番の形で、3 条件を満たさない）。

### 申し送り

- バックエンド＋インフラのマップへ：「Not yet specified」の 2 つ（CloudFront のキャッシュ・CORS）を消し、このチケットの決定として書き足した。Terraform（`cdn` モジュールの `CachingDisabled`・`allowed_methods`、`api` モジュールの `OPTIONS` のルート、`images` モジュールのアップロード用の CORS、tfvars の許可するオリジン）と Go（`rs/cors` のミドルウェア、`CORS_ALLOWED_ORIGINS`）は縦切り 1 で作る。
- 「[ディレクトリ構成と API クライアント](08-layout-and-api-client.md)」へ：Go より手前で返る応答（WAF のブロック、API Gateway のスロットリングの 429、CloudFront のエラー）には CORS のヘッダーが付かないので、ブラウザの `fetch` では `TypeError`（ネットワークエラー）になり、中身は読めない。openapi-fetch のエラーの振り分けで「通信できなかった」として扱う。

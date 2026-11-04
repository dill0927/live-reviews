# Go のディレクトリとレイヤー構成

Type: grilling
Status: resolved
Blocked by: 01, 10

## Question

`backend/` のディレクトリとレイヤー構成を決める。

- API と画像変換の 2 つの関数のエントリーポイント（`cmd/`）と、共通のコードの置き場所
- ハンドラー・業務ロジック・DB アクセスの層の分け方（どこまで分けるか）
- oapi-codegen で生成したコードの置き場所と、`make gen` の流れ
- エラーの扱い：RFC 9457 の `type` の一覧の作り方、層をまたぐエラーの変換
- ログ：`slog` の形式、リクエスト ID
- 使うライブラリの確定（ルーター、検証ミドルウェア、Lambda のアダプタ）

補足（「[DB アクセスの方式](10-db-access.md)」から）：DB アクセスは sqlc（pgx/v5・`exec` モード）に決まった。ここでは、`.sql` と生成コードの置き場所、`make gen` に `sqlc generate` を入れる流れ、sqlc のバージョンの固定方法、トランザクション（投稿・画像・`post_logs` をまとめる処理）をどの層で張るかを決める。

## Resolution（2026-10-26）

### 全体像

```
backend/
├── go.mod                 ← 1 つのモジュール。oapi-codegen と sqlc は tool ディレクティブで固定
├── sqlc.yaml              ← ../supabase/migrations を読む
├── cmd/
│   ├── api/               ← API。ローカルでも Lambda でも同じもの（ポートで待つ Web サーバー）
│   └── image-lambda/      ← 画像変換。S3 イベントを lambda.Start で受ける
└── internal/
    ├── handler/           ← 生成された StrictServerInterface を実装。型の変換とエラーの変換だけ
    ├── service/           ← 業務ロジックとトランザクション
    ├── db/                ← sqlc の生成コード（SQL は db/queries/*.sql）
    ├── apigen/            ← oapi-codegen の生成コードと設定（oapi-codegen.yaml）
    ├── problem/           ← RFC 9457 のエラーと type の一覧
    └── imageconv/         ← 試作の pipeline パッケージを移したもの
```

リクエストの流れ：API Gateway → Lambda Web Adapter（JSON を HTTP に変えて `localhost:8080` へ）→ `cmd/api` のルーター → handler → service → db → Supabase の Postgres。

### 決めたこと

- **入口は 2 つ、`go.mod` は 1 つ**。`cmd/api`（ローカルと Lambda の共用）と `cmd/image-lambda`。画像変換の関数は API のコードを使わないが、依存のバージョンを 1 か所で管理するため同じモジュールにする。画像変換はローカル用の入口を作らず、変換の部分をテストで確かめる。
- **層は handler → service → db（sqlc）の 3 層**。読み出しだけで service がほぼ素通しになる場合も、同じ形にそろえる（業務ロジックの置き場所で迷わないため）。**トランザクションは service で張る**（`pool.BeginTx` → `db.New(tx)`）。リポジトリのインターフェースとモックは作らない。sqlc の SQL が正しいかはモックでは確かめられないため、DB を使うテストはローカルの Supabase に対して流す。
- **ルーターは oapi-codegen の `std-http-server` と `strict-server`**（Go 標準の `net/http.ServeMux` が土台）。chi は使わない。認証の要否は検証ミドルウェアが `openapi.yaml` の `security` で判断するので、ルートのグループごとのミドルウェアは要らない。ミドルウェアは `func(http.Handler) http.Handler` を重ねる。
- **Lambda のアダプタは Lambda Web Adapter（レイヤー）**。理由：AWS の公式の組織で保守が活発。Go のプログラムはポートで待つ普通の Web サーバーのままなので、ローカルと Lambda で入口が同じになる。algnhsa は最後のタグが 2023 年で、問題が見つかっても直す人がいない懸念があった。aws-lambda-go-api-proxy はアーカイブ済み。引き換えに、レイヤーの ARN と版を Terraform で管理し、版の更新は自分で行う。
- **生成コードの置き場所と `make gen`**。oapi-codegen は `api/openapi.yaml`（リポジトリの直下）から `backend/internal/apigen/apigen.gen.go` を生成し、設定は `backend/internal/apigen/oapi-codegen.yaml` に置く。sqlc は `backend/sqlc.yaml`、SQL は `backend/internal/db/queries/*.sql`、生成先は `backend/internal/db/`。リポジトリの直下の Makefile に `gen` を足し、oapi-codegen → sqlc の順に流す（TypeScript の生成もあとからここに足す）。
- **ツールのバージョンは `go.mod` の `tool` ディレクティブで固定する**（`go get -tool …@v2.8.1`、実行は `go tool oapi-codegen` / `go tool sqlc`）。CI でも同じ版が入るので、ADR 0001 の「再生成して差分が出ない」が版の違いで崩れない。
- **エラー**：service はアプリ用のエラー（`problem.Error{Kind, Detail}`）を返し、handler とミドルウェアの共通のエラーハンドラー（nethttp-middleware の `ErrorHandlerWithOpts` と strict server の `RequestErrorHandlerFunc` / `ResponseErrorHandlerFunc`）で RFC 9457 の JSON に変える。`pgx.ErrNoRows` は service で `NotFound` に変える。想定していないエラーは 500 にし、詳細はログにだけ出す。
- **`type` はフロントが区別したいものだけ固有の値にする**。形は `urn:sekirepo:problem:<名前>`（説明のページを作らないので URL にしない）。最初の一覧は `validation`（どの項目かを `errors` の配列で返す）・`unauthorized`・`forbidden`・`not-found`・`rate-limited`・`conflict`。それ以外は `about:blank`。一覧は `internal/problem` に定数で並べ、`openapi.yaml` の Problem のスキーマに `enum` で書く。
- **ログ**：Lambda では aws-lambda-go の `lambdacontext.NewLogHandler()`（JSON・Lambda のリクエスト ID を自動で付ける・`AWS_LAMBDA_LOG_LEVEL` に従う）、ローカルでは `slog.NewTextHandler`。アクセスログはミドルウェアで 1 リクエストにつき 1 行（メソッド・パスのテンプレート・ステータス・処理時間・ユーザーの id）。IP・JWT・本文は出さない。リクエスト ID はレスポンスヘッダー `X-Request-Id` でも返し、Problem の `instance` は使わない。

### 確かめたこと（作業用のディレクトリで実行）

- `go get -tool` で sqlc v1.31.1 と oapi-codegen v2.8.1 を `go.mod` に入れ、`go tool sqlc version` / `go tool oapi-codegen -version` が動いた（Go 1.27.3・M4 の Mac）。sqlc の初回のビルドは約 24 秒（cgo）、2 回目からは約 1 秒。
- 2 つのツールで、`go.mod` に間接の依存が 58 行増える（ツールの依存もアプリと同じモジュールの依存として記録される）。アプリのバイナリには入らない。

### 未確認（縦切り 1 で確かめる）

- Lambda Web Adapter を `provided.al2023` の zip で使うときに必須の設定（`AWS_LAMBDA_EXEC_WRAPPER` の要否。公式の Go の例と README が食い違う）と、コールドスタートへの影響。
- `lambdacontext.NewLogHandler()` が Lambda Web Adapter 越しでもリクエスト ID を付けられるか。LWA では Go の関数が Lambda から直接呼ばれないので、付かない可能性がある。付かない場合は、LWA が渡すヘッダー（`x-amzn-request-context` など）から取り出してログに足す。

### 書いたもの

- このチケット。
- [ADR 0004](../../../docs/adr/0004-single-lambda-for-api.md) に注記（入口が Lambda Web Adapter で 1 つになったこと）。

### 申し送り

- [Terraform の構成](16-terraform-layout.md)へ：API の Lambda に Lambda Web Adapter の arm64 のレイヤーを付ける。ARN の版の固定と更新の仕方を決める。
- [監視とログ](18-monitoring-and-logs.md)へ：ログは JSON（`level` 付き）でアクセスログが 1 リクエスト 1 行なので、Lambda のログ形式を JSON にしてレベルで絞り込める。
- [Go のテスト戦略](19-go-test-strategy.md)へ：モック用のインターフェースは作らない。service と db はローカルの Supabase に対してテストする。画像変換（`internal/imageconv`）はローカル用の入口がないので、テストで確かめる。
- [画像変換の Lambda のメモリ設定の実測](20-image-lambda-memory.md)へ：試作でも入口は `lambda.Start`（LWA は使わない）。

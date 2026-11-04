# Go の API で使うライブラリ（oapi-codegen・検証ミドルウェア・JWT・Lambda アダプタ・slog）調査

- 調査日: 2026-10-26
- 前提構成: Go の API を 1 つの Lambda（Event Functions・On-Demand・arm64・`provided.al2023`）に載せ、API Gateway HTTP API（payload v2）から呼ぶ。oapi-codegen が `api/openapi.yaml` から生成するルーター（`http.Handler`）を、ローカルの `cmd/api` と Lambda の `cmd/lambda` で共有する（docs/adr/0004）。リクエストの形はスキーマで検証し、エラーは RFC 9457（Problem Details）で返す（docs/adr/0001）。Supabase Auth の JWT（ES256）を Go のミドルウェアで JWKS を使って検証し、JWKS のキャッシュは 10 分以内にする（docs/adr/0006）
- 根拠: 一次情報（各ライブラリの GitHub 公式リポジトリの README・ソースコード・リリースノート・`go.mod`、GitHub API で取得したリリース日・アーカイブ状態、AWS Lambda 公式ドキュメント、Supabase 公式ドキュメント、go.dev のダウンロード一覧）。ソースコードは調査日時点のデフォルトブランチ（一部はタグを指定）を読んだ。AWS・Supabase のドキュメントページには更新日の表記がなく、閲覧日（2026-10-26）を確認日とする。確認できなかった点は「未確認」と書いた
- 調査日時点の Go の最新版: go1.27.3 と go1.26.10（出典: https://go.dev/dl/?mode=json ）

## 要約

1. **oapi-codegen は OpenAPI 3.0 と 3.1 の両方に対応**（3.1 は v2.8.0、2026-07-17 からの「初期対応」）。最新は v2.8.1（2026-10-24、セキュリティ修正）。strict server は `chi-server` や `std-http-server`（標準の `net/http`）と組み合わせて生成し、どちらも `http.Handler` になるので、ローカルと Lambda で同じルーターを使える。
2. **検証ミドルウェアは `oapi-codegen/nethttp-middleware`（中身は kin-openapi の `openapi3filter`）が公式の組み合わせ**。RFC 9457 の形を自動で返す機能はないが、`ErrorHandlerWithOpts` と strict server の `RequestErrorHandlerFunc` / `ResponseErrorHandlerFunc` を自分で書けば、すべてのエラーを Problem Details にそろえられる。v2.8.1 の修正を効かせるには「v2.8.1 で生成・runtime v1.8.0 以上・nethttp-middleware v1.3.1 以上」の 3 点がそろう必要がある。
3. **JWT は golang-jwt v5 + keyfunc v3 で ADR 0006 の要件（ES256・`aud`・`iss`・`exp`）を満たせる**。ただし keyfunc の既定の JWKS 更新間隔は **1 時間**なので、`Override.RefreshInterval` で 10 分以内に変える必要がある。
4. **Lambda アダプタ**: aws-lambda-go-api-proxy は**アーカイブ済み（読み取り専用）**。algnhsa は保守が細く、最後のタグは v1.1.0（2023-12）。Lambda Web Adapter は AWS 公式の組織で活発（v1.1.0、2026-09）だが、Go の外にレイヤー（拡張機能）が 1 つ増える。
5. **slog**: Go（`provided.al2023`）は Lambda が「アプリのログを自動で JSON にする」対象外なので、自分で JSON を出す。aws-lambda-go v1.52.0（2026-01）から `lambdacontext.NewLogHandler()` があり、`AWS_LAMBDA_LOG_FORMAT` / `AWS_LAMBDA_LOG_LEVEL` を読み、`requestId` を自動で付ける slog のハンドラーを作れる。

---

## 1. oapi-codegen

### 1.1 保守状況・バージョン

| 項目 | 値 | 出典 |
| --- | --- | --- |
| リポジトリ | `github.com/oapi-codegen/oapi-codegen`（旧 `deepmap/oapi-codegen` から移転） | README「Action Required: The repository for this project has changed」 |
| 最新リリース | v2.8.1（2026-10-24） | GitHub Releases |
| 直近のリリース | v2.8.0（2026-07-17）、v2.7.2（2026-07-07）、v2.7.1（2026-06-05） | GitHub Releases |
| ライセンス | Apache-2.0 | GitHub |
| ツール自体のビルドに必要な Go | 1.25 以上（`go.mod` は `go 1.25.0`） | README「requires Go 1.25+」、`go.mod` |
| 生成コードに必要な Go | `chi-server`・`std-http-server` とも 1.24 以上 | README「Supported Servers」の表 |

出典: https://github.com/oapi-codegen/oapi-codegen 、 https://github.com/oapi-codegen/oapi-codegen/releases

### 1.2 OpenAPI 3.0 と 3.1 のどちらに対応しているか

- **両方に対応**。README: "based on OpenAPI 3.0 and OpenAPI 3.1"。FAQ「Does `oapi-codegen` support OpenAPI 3.1?」の答えは "Yes. Initial OpenAPI 3.1 support landed with #2336"。
- 3.1 対応は **v2.8.0（2026-07-17）から**。リリースノートでは "initial OpenAPI 3.1 support" と書かれ、"This is initial support, so we'd love to hear about the specs it doesn't yet handle well." とある。つまり「まだ初期段階」という位置づけ。
- 3.1 で扱えるもの: webhooks、callbacks、`type: [T, "null"]` の形の nullable（null を許す書き方）、`oneOf` + `const` で書く enum。
- 制約: `type: [string, number, boolean]` のような複数の型の組み合わせは、Go に対応する型がないので `any` になる（README の FAQ）。
- v2.8.0 から Go 1.25 が必須になった。理由は "to pull in a kin-openapi that supports OpenAPI 3.1"。
- v2.7.x 以前で 3.1 を使いたい場合は、Overlay（仕様書を書き換える仕組み）で 3.0 に「ダウングレード」する方法が案内されていた。v2.8.0 以降なら不要。

出典: README（FAQ）、v2.8.0 リリースノート https://github.com/oapi-codegen/oapi-codegen/releases/tag/v2.8.0 、PR #2336（2026-06-20 マージ）

**判断材料**: 3.0 で書けば実績のある経路だけを使える。3.1 で書くと JSON Schema 2020-12 の書き方（`type: [string, "null"]` など）が使え、TypeScript 側の openapi-typescript との相性も良いと考えられるが、oapi-codegen 側は「初期対応」なので、使う書き方を試してから決めるのが安全。openapi-typescript 側の 3.1 対応はこの調査の範囲外（**未確認**）。

### 1.3 strict server（型付きのハンドラー）の使い方

strict server は、ハンドラーの形を「HTTP の生のリクエスト・レスポンス」から「型の付いた入力と出力」に変える生成モード。

```diff
-FindPets(w http.ResponseWriter, r *http.Request, params FindPetsParams)
+FindPets(ctx context.Context, request FindPetsRequestObject) (FindPetsResponseObject, error)
```

- 設定では、strict server **だけでは生成できず、ルーター用のサーバーも一緒に指定する**必要がある（README の NOTE: "you must specify another server to be generated"）。

  ```yaml
  package: api
  generate:
    std-http-server: true   # または chi-server: true
    strict-server: true
    models: true
  output: server.gen.go
  ```

- strict server がしてくれること（README）: ステータスコードごとのレスポンス型、JSON の自動の変換と `Content-Type`・ステータスコードの設定、ハンドラーが `error` を返したら 500、`multipart/form-data` と `application/x-www-form-urlencoded` の扱い。
- strict server がしないこと: **リクエストのスキーマ検証**（README の NOTE: "This doesn't include validation of incoming requests"）。検証は 2 章のミドルウェアで行う。
- エラー時の応答は `StrictHTTPServerOptions` で差し替えられる（生成テンプレート `pkg/codegen/templates/strict/strict-http.tmpl`）。

  ```go
  type StrictHTTPServerOptions struct {
      RequestErrorHandlerFunc  func(w http.ResponseWriter, r *http.Request, err error) // 既定は http.Error で 400
      ResponseErrorHandlerFunc func(w http.ResponseWriter, r *http.Request, err error) // 既定は http.Error で 500
  }
  ```

  既定ではエラー文字列をそのまま `text/plain` で返すので、RFC 9457 にそろえるならここを自分で書く（2.3 節）。
- `application/problem+json` は oapi-codegen の中で JSON の Content-Type として扱われる（`pkg/codegen/template_helpers.go` の `contentTypesJSON` に含まれる）。そのため OpenAPI のエラーレスポンスを `application/problem+json` で定義しても、JSON として型付きのレスポンスが生成されると考えられる。生成される型名などは手元で生成して確かめていない（**未確認**）。
- v2.8.0 の破壊的変更: `security` のスコープを context に入れるコード（`BearerAuthScopes` など）を既定で生成しなくなった。理由は「OR・AND・匿名 `{}` の組み合わせを表せないため」で、認証・認可は検証ミドルウェアで行うよう勧めている。昔の動きに戻すには `compatibility: enable-auth-scopes-on-context: true`。

出典: README「Strict server」「What does it look like?」、`strict-http.tmpl`、v2.8.0 リリースノート

### 1.4 組み合わせられるルーター

| ルーター | 生成フラグ | 生成コードの Go | 検証ミドルウェア | `http.Handler` になるか |
| --- | --- | --- | --- | --- |
| 標準の `net/http`（`http.ServeMux`、Go 1.22 以降のパターン） | `std-http-server` | 1.24+ | nethttp-middleware | なる |
| chi（`go-chi/chi`） | `chi-server` | 1.24+ | nethttp-middleware | なる |
| gorilla/mux | `gorilla-server` | 1.24+ | nethttp-middleware | なる |
| Echo / Echo v5 / Gin / Iris | 各フラグ | 1.24+〜1.25+ | 専用のミドルウェア | フレームワーク独自の型 |
| Fiber / Fiber v3 | 各フラグ | 1.24+ / 1.25+ | 専用のミドルウェア | **ならない**（`net/http` 上で動かない） |

出典: README「Supported Servers」「Request/response validation middleware」、docs/stdhttp-server.md

- `std-http-server` は Go 1.22 で強化された `http.ServeMux`（`"GET /pets/{id}"` のようにメソッドとパス変数を書けるルーティング）を使うコードを生成する。生成される `HandlerFromMux` / `HandlerWithOptions` は `http.Handler` を返す。
- v2.8.0 の破壊的変更（`std-http-server` のみ）: 末尾が `/` のパスを `{$}` で固定するようになり、下の階層を丸ごと受ける動きをしなくなった。
- chi の状況: `go-chi/chi` は保守中（最新 v5.5.0、2026-10-14、MIT）。

**ローカルと Lambda で同じルーターを使えるか（ADR 0004）**: 使える。`std-http-server` でも `chi-server` でも、最終的に `http.Handler` が 1 つできる。`cmd/api` は `http.ListenAndServe(":8080", handler)`、`cmd/lambda` は同じ `handler` を 4 章のアダプタに渡すだけになる（Fiber だけはこの形にならないので対象外）。

**判断材料**: ルーターの機能（ミドルウェアのグループ分けなど）を自分で使わないなら、依存が増えない `std-http-server` で足りる。chi を選ぶ理由は、ルート単位のミドルウェアや chi の既製ミドルウェア（`middleware.RequestID` など）を使いたい場合。

---

## 2. リクエストをスキーマで検証するミドルウェア

### 2.1 候補と保守状況

| ライブラリ | 役割 | 最新 | ライセンス | 備考 |
| --- | --- | --- | --- | --- |
| `github.com/oapi-codegen/nethttp-middleware` | `net/http` 用の検証ミドルウェア（oapi-codegen 公式） | v1.3.1（2026-10-23） | Apache-2.0 | 中で kin-openapi の `openapi3filter` を使う。`go.mod` は `go 1.25.0`、kin-openapi v0.152.0 に依存 |
| `github.com/getkin/kin-openapi`（`openapi3filter`） | OpenAPI の読み込みと、リクエスト・レスポンスの検証の本体 | v0.152.0（2026-10-22） | MIT | v1 未満で、**マイナー版ごとに破壊的変更がある**（README「Sub-v1 breaking API changes」） |
| `github.com/oapi-codegen/runtime` | 生成コードが使う補助ライブラリ | v1.8.0（2026-10-23） | Apache-2.0 | v2.8.x の生成コードには v1.6.0 以上、v2.8.1 の修正には v1.8.0 以上が必要 |

出典: 各リポジトリの GitHub Releases・`go.mod`、kin-openapi README

- kin-openapi は OpenAPI 2.0・3.0・3.1 を対象とし、3.2 は一部のみ（README）。3.1 の文書では JSON Schema 2020-12 の検証器を自動で使う。
- kin-openapi の README の変更履歴には、まだリリースされていない v0.153.0 の破壊的変更（数値の解釈を厳しくする）が既に載っている。kin-openapi を上げるときは、nethttp-middleware が対応する版にそろえる必要がある（nethttp-middleware の README の FAQ に「kin-openapi を上げたらビルドできなくなった」という項目がある）。

### 2.2 使い方の要点

```go
spec, _ := openapi3.NewLoader().LoadFromData(rawSpec)
spec.Servers = nil // servers があると Host ヘッダーまで検証されるため（README の注意）

mw := middleware.OapiRequestValidatorWithOptions(spec, &middleware.Options{
    Options: openapi3filter.Options{
        AuthenticationFunc: authenticate, // security の宣言があるルートで呼ばれる
    },
    ErrorHandlerWithOpts: writeProblem,  // エラーの応答を自分で書く
})
handler := mw(api.HandlerFromMux(strictServer, http.NewServeMux()))
```

- `AuthenticationFunc`: `openapi.yaml` の `security` が付いた操作だけで呼ばれる関数。ADR 0006 の「どのエンドポイントに JWT が必要かを `security` で宣言し、ミドルウェアがそれを読む」はこの仕組みでそのまま実現できる。oapi-codegen の README も「認証は検証ミドルウェアで `AuthenticationFunc` を使う」と案内している（"Out-of-the-box, the server-side code generated by `oapi-codegen` does not provide security validation."）。
- **レスポンスの検証はミドルウェアではできない**（oapi-codegen README: "It is not currently possible to validate the HTTP response with a middleware."）。kin-openapi の `openapi3filter.ValidateResponse` を直接使えばテストで検証はできる。
- **v2.8.1 のセキュリティ修正（GHSA-q4jc-cx6x-3rqw）**: ミドルウェアが検証した本文と、strict server が改めて読み直した本文が食い違うことがあった（`encoding/json` がキー名の大文字小文字を区別しないため、`{"role":"user","ROLE":"admin"}` が `role: user` として検証を通り、`Role: "admin"` として読まれる）。修正を効かせるには次の 3 点がすべて必要（v2.8.1 リリースノート）。
  - v2.8.1 で生成したコード
  - `oapi-codegen/runtime` v1.8.0 以上
  - `nethttp-middleware` v1.3.1 以上（検証した値を保持する `KeepValidatedValue` が既定で有効）

出典: nethttp-middleware の README と `oapi_validate.go`、oapi-codegen README「Request/response validation middleware」「Implementing security」、v2.8.1 リリースノート

### 2.3 エラーを RFC 9457 の形で返せるか（ADR 0001）

- **どのライブラリにも RFC 9457（Problem Details）を自動で返す機能はない**。調査した README・ソースに RFC 9457 / 7807 の記述はなかった。
- ただし差し替え口はそろっている。エラーが出る場所は 3 か所で、それぞれ自分の関数を渡せる。

| エラーが出る場所 | 既定の動き | 差し替え口 |
| --- | --- | --- |
| 検証ミドルウェア（スキーマ違反・認証失敗・存在しないルート） | `http.Error` で文字列を返す | `Options.ErrorHandlerWithOpts`（`err` と推奨ステータスコード `opts.StatusCode`、一致したルートを受け取る） |
| strict server のリクエストの読み取り失敗 | `http.Error` で 400 | `StrictHTTPServerOptions.RequestErrorHandlerFunc` |
| strict server のハンドラーが `error` を返した | `http.Error` で 500 | `StrictHTTPServerOptions.ResponseErrorHandlerFunc` |

- `ErrorHandlerWithOpts` に届く `err` の型は、`*openapi3filter.SecurityRequirementsError`（認証失敗）か `*openapi3filter.RequestError`（不正なリクエスト）で、`MultiError` を有効にすると `openapi3.MultiError`（複数のエラーのまとめ）になる（`oapi_validate.go` のコメント）。これを見て `type`・`title`・`status`・`detail` を組み立てれば Problem Details にできる。
- 業務エラー（404 や 409 など、ハンドラーが意図して返すもの）は、OpenAPI に `application/problem+json` のレスポンスを定義し、strict server の型付きレスポンスとして返すのが自然な形。
- 注意: kin-openapi の検証エラーの文字列には、送られてきた値が含まれる。3.1 の文書では値を隠すオプション（`DisableSchemaErrorDetails`）が使えない（kin-openapi README: 3.1 で使う JSON Schema 2020-12 の検証器は値をエラーに含めるため）。`detail` に `err.Error()` をそのまま入れるかどうかは決めておく必要がある（`CustomSchemaErrorFunc` で文言を差し替える方法はある）。

---

## 3. JWKS（ES256）に対応した JWT のライブラリ

### 3.1 候補と保守状況

| ライブラリ | 最新 | ライセンス | 最低 Go | JWKS の取得・更新 | 備考 |
| --- | --- | --- | --- | --- | --- |
| `github.com/golang-jwt/jwt/v5` | v5.3.1（2026-01-28） | MIT | 1.21 | なし（`Keyfunc` を外から渡す） | JWT の解析と `exp`・`iss`・`aud` の検証。ES256 対応 |
| `github.com/MicahParks/keyfunc/v3` | v3.8.0（2026-02-11） | Apache-2.0 | 1.21 | あり（`jwkset` を使う） | golang-jwt v5 用の `Keyfunc` を JWKS の URL から作る |
| `github.com/MicahParks/jwkset` | v0.11.3（2026-08-01） | Apache-2.0 | — | あり | keyfunc v3 の中身。v1 未満 |
| `github.com/lestrrat-go/jwx/v4`（参考） | v4.6.0（2026-10-23） | MIT | **1.26.10**（`go.mod`） | 別モジュール `jwx-go/jwkfetch` に分離 | Go 1.26 では `GOEXPERIMENT=jsonv2` が必要（Go 1.27 からは不要）。v3 系も v3.4.0 を同日に出している |

出典: 各リポジトリの GitHub Releases・`go.mod`・README

- 用語: **JWKS**（JSON Web Key Set）は、JWT の署名を確かめるための公開鍵の一覧を JSON で公開したもの。Supabase では `https://<project-ref>.supabase.co/auth/v1/.well-known/jwks.json`。**`kid`** は JWT のヘッダーに入っている「どの鍵で署名したか」を示す ID。
- keyfunc の `go.mod` には `retract`（「この版は使わないで」という宣言）があり、v3.0.0〜v3.3.7 の一部に「更新時に古い鍵が残る」「更新処理の競合」の不具合があった。v3.8.0 なら対象外。

### 3.2 `aud`・`iss`・`exp` の検証（golang-jwt v5）

`jwt.Parse` にオプションを渡して検証する（`parser_option.go`、`validator.go`）。

```go
token, err := jwt.Parse(raw, k.Keyfunc,
    jwt.WithValidMethods([]string{"ES256"}),                       // alg を固定（alg のすり替え対策）
    jwt.WithIssuer("https://<ref>.supabase.co/auth/v1"),
    jwt.WithAudience("authenticated"),
    jwt.WithExpirationRequired(),                                   // exp が無い JWT を拒否
    jwt.WithLeeway(30*time.Second),                                 // 時計のずれの許容（任意）
)
```

- `exp`: 既定でも「あれば期限切れを拒否」するが、**`exp` の存在は既定では必須ではない**（ソースのコメント: "usage of the claim itself is OPTIONAL by default"）。必須にするには `WithExpirationRequired()`。
- `iss`・`aud`: `WithIssuer` / `WithAudience` を渡したときだけ検証され、その場合は該当の claim が無いと失敗する。渡さないと検証されない。
- `WithValidMethods`: 受け付ける署名方式を限定する。指定しないと鍵の型との組み合わせで判定されるので、明示しておくのが安全。

### 3.3 鍵のキャッシュと更新（keyfunc v3 / jwkset）

- `keyfunc.NewDefaultCtx(ctx, []string{jwksURL})` の既定の動き（`jwkset` の `NewDefaultHTTPClientCtx` のソースとコメント）:
  1. **1 時間ごと**にバックグラウンドの goroutine（Go の軽量スレッド）で JWKS を取り直す（`RefreshInterval: time.Hour`）
  2. 知らない `kid` の JWT が来たら取り直す。ただし **5 分に 1 回まで**（`rate.Every(5*time.Minute)`）
  3. 最初の取得に失敗してもエラーにしない（`NoErrorReturnFirstHTTPReq: true`）。更新の失敗は `slog.Default()` にログを出す
- **ADR 0006 の「10 分以内」とは既定値が合わない**。`keyfunc.NewDefaultOverrideCtx(ctx, urls, keyfunc.Override{RefreshInterval: 10 * time.Minute})` のように上書きする（`Override` 型は v3.8.0 のタグで存在を確認）。
- Supabase 側の数値（公式ドキュメント）: JWKS のエンドポイントは Supabase のエッジで 10 分キャッシュされ、Supabase のクライアントライブラリはさらに 10 分メモリに持つことがあり、この多段のキャッシュは 20 分ごとに消える。署名方式は ES256 を推奨、RS256 は対応だが P-256（ES256）を勧める、HS256 は本番では非推奨。
  出典: https://supabase.com/docs/guides/auth/signing-keys
- **Lambda での注意**: Lambda は呼び出しが終わると実行環境を「凍結」し、バックグラウンドの処理は次の呼び出しで再開される（AWS 公式: "Background processes or callbacks that were initiated by your Lambda function and did not complete when the function ended resume if Lambda reuses the execution environment."）。つまり keyfunc の更新用 goroutine は、呼び出しの合間には動かない。凍結が長く続いた後の最初のリクエストでは、10 分以上前の鍵で検証することになりうる。鍵の入れ替え直後は「知らない `kid` → 取り直し」で救われるが、**失効させた鍵**が残るのは次の更新までになる。Go の `time.Ticker` は取りこぼした tick を貯めないので、解凍直後に 1 回更新が走る形になると考えられるが、実際の挙動は**未確認**。厳密に「10 分以内」を守るなら、リクエストの処理中に「最後に取得してから 10 分以上たっていれば取り直す」形（`jwkset` の Storage を自分で更新する）を検討する。
  出典: https://docs.aws.amazon.com/lambda/latest/dg/lambda-runtime-environment.html

**判断材料**: ADR 0006 の候補（golang-jwt v5 + keyfunc v3）は要件を満たし、どちらも保守されている。注意点は「既定の更新間隔が 1 時間」と「Lambda の凍結」の 2 つ。jwx は 1 つで全部そろうが、v4 は Go 1.26.10 以上と `GOEXPERIMENT` が必要で、JWKS の自動更新は別モジュールになっている。

---

## 4. API Gateway HTTP API（payload v2）を `net/http` に変換するアダプタ

用語: **アダプタ**は、Lambda が受け取る JSON のイベント（API Gateway が HTTP リクエストを JSON に詰めたもの）を Go の `*http.Request` に変換し、`http.Handler` の応答を JSON に戻す部品。**payload v2** は HTTP API の新しいイベント形式（`rawPath`・`cookies` などの項目がある）。

### 4.1 比較表

| 項目 | aws-lambda-go-api-proxy | algnhsa | Lambda Web Adapter（LWA） |
| --- | --- | --- | --- |
| リポジトリ | `awslabs/aws-lambda-go-api-proxy` | `akrylysov/algnhsa` | `aws/aws-lambda-web-adapter`（旧 `awslabs/`） |
| 形 | Go のライブラリ（`httpadapter.NewV2`） | Go のライブラリ（`algnhsa.ListenAndServe(handler, opts)`） | Go の外の別プロセス（Lambda の拡張機能。レイヤーで追加） |
| 保守状況 | **アーカイブ済み（読み取り専用）**。最後の push は 2024-12-11、最後のコミットは 2024-10-29。最後のタグは v0.16.2 | 個人のリポジトリ。最後のタグは **v1.1.0（2023-12-29）**、最後のコミットは 2025-04-16（タグなし） | AWS 公式の組織で活発。v1.1.0（2026-09-18）、最後の push は 2026-10-23 |
| payload v2 | 対応（`adapterv2.go`） | 対応（`RequestTypeAPIGatewayV2`。既定はイベントから自動判定） | 対応（"Supports Amazon API Gateway Rest API and Http API endpoints"） |
| arm64・`provided.al2023` | Go のコードなので `GOARCH=arm64` でそのまま動くはず（公式の明記はなし、**未確認**） | 同左（**未確認**） | arm64 のレイヤーあり（`LambdaAdapterLayerArm64:30`）。公式の Go（Gin）の zip の例は `Runtime: provided.al2023` |
| コードの変更 | `cmd/lambda` に数行 | `cmd/lambda` に数行 | Go のコードは普通の Web サーバーのまま（ポートで待つ）。設定は環境変数とレイヤー |
| Lambda のリクエスト情報（requestId など） | アダプタの関数で取得 | `r.Context()` に Lambda の context が入る（`http.NewRequestWithContext(event.Context, ...)`）。`algnhsa.APIGatewayV2RequestFromContext` でイベントも取れる | HTTP ヘッダー（`x-amzn-request-context` など）経由。詳細は**未確認** |
| 依存 | aws-lambda-go のほか、Gin・Echo・Fiber などのアダプタ群を含むモジュール | aws-lambda-go と testify のみ（`go.mod`） | なし（Go のモジュールに入らない） |

出典: GitHub API（`archived`・`pushed_at`・タグ）、各 README、algnhsa の `adapter.go`・`request.go`・`options.go`・`go.mod`、LWA の README と `examples/gin-zip/template.yaml`

### 4.2 補足

- **aws-lambda-go-api-proxy**: アーカイブ済みなので、今後 aws-lambda-go の変更やセキュリティの問題に追従しない。新規に採るのは避けた方がよい材料になる。
- **algnhsa**: 中身は小さく（`httptest.NewRecorder()` で応答を受けて JSON に詰める）、読んで理解できる量。ただし応答を全部メモリに貯める形なので、ストリーミング（少しずつ返す）はできない（この API では不要と考えられる）。タグが 2023 年から止まっており、最新のコミットを使うには疑似バージョン（`v1.1.1-0.2025...` のような形）になる。
- **Lambda Web Adapter**: 
  - zip での使い方（README）: レイヤーを付け、`AWS_LAMBDA_EXEC_WRAPPER=/opt/bootstrap` を設定し、ハンドラーを起動スクリプトにする。ただし公式の Go の例（`examples/gin-zip`）は `provided.al2023` で `Handler: bootstrap`、環境変数は `PORT` だけで `AWS_LAMBDA_EXEC_WRAPPER` を設定していない。`provided.al2023` で何が必須かは**未確認**（試して確かめる）。
  - 起動時にアプリの「準備完了」を HTTP で確かめる（`AWS_LWA_READINESS_CHECK_PATH`、既定 `/`、既定で 100〜499 を正常とみなす）。
  - 外部の拡張機能が 1 つ増えるので、Lambda の Shutdown の上限が 2,000 ms になる（AWS 公式: 外部拡張がある場合）。コールドスタートへの影響の数値は公式に見当たらず**未確認**。
  - README の冒頭で、Node.js なら Lambda Web Functions を勧めている（Go は対象外なので LWA を使い続ける位置づけ）。
- **自作する選択肢**: aws-lambda-go の `events.APIGatewayV2HTTPRequest` / `APIGatewayV2HTTPResponse` を使えば、変換を自分で書くこともできる（algnhsa 程度の量）。aws-lambda-go は AWS 公式で活発（v1.55.1、2026-09-21）。ただし **v1.55.0 から最低の Go が 1.26** になっている。

**判断材料**: 「Go のライブラリで完結させ、`cmd/lambda` を数行にする」なら algnhsa（保守が細い点を受け入れる）か、aws-lambda-go の型で変換を自作。「保守の確かさ」を優先するなら LWA（ただしレイヤーの管理が Terraform に増え、arm64 のレイヤー ARN の版を追う必要がある）。

---

## 5. 構造化ログ（`log/slog`）を Lambda で使うときの注意

用語: **構造化ログ**は、ログを `{"level":"INFO","message":"...","userId":"..."}` のような JSON で出し、CloudWatch Logs で項目ごとに検索できるようにする書き方。`log/slog` は Go 1.21 から標準に入った構造化ログのパッケージ。

- **Go は Lambda の「アプリのログを自動で JSON にする」機能の対象外**。対象は Java・.NET・Node.js・Python・Ruby・Rust の決まったログ手段だけ（AWS 公式の表に Go がない）。それ以外は "your Event Function code must output log events to `stdout` or `stderr` as JSON formatted objects that contain a key value pair with the key `"level"`"。つまり Go では slog の JSON ハンドラーで自分で JSON を出す。
- **ログレベルでの絞り込み**（Lambda の設定で INFO 以上だけ残す、など）を使うには、関数のログ形式を JSON にする必要がある（既定はプレーンテキスト）。`level` が無い・不正なときは INFO 扱い。`timestamp` は RFC 3339 の形式でないと Lambda が付け直す。
- Lambda はログ設定を環境変数 `AWS_LAMBDA_LOG_FORMAT`（`JSON` / `Text`）と `AWS_LAMBDA_LOG_LEVEL` で渡す（カスタムランタイム向けの説明）。
- **aws-lambda-go v1.52.0（2026-01-15）から `lambdacontext.NewLogHandler()` / `NewLogger()` がある**（`lambdacontext/logger.go`）。
  - `AWS_LAMBDA_LOG_FORMAT` が `JSON` なら `slog.NewJSONHandler`、それ以外は `slog.NewTextHandler`
  - `AWS_LAMBDA_LOG_LEVEL` を DEBUG / INFO / WARN / ERROR に対応させる（slog には TRACE と FATAL がないので、それ以外は INFO）
  - キー名を Lambda の形式にそろえる（`time` → `timestamp`、`msg` → `message`）
  - `slog.InfoContext(ctx, ...)` のように context 付きで呼ぶと、Lambda の context から `requestId` を自動で足す
- **アダプタとの組み合わせ**: `requestId` を付けるには、ハンドラーの中で `r.Context()` に Lambda の context が入っている必要がある。algnhsa は入る（4.1 の表）。LWA は別プロセスなので Lambda の context は Go に届かず、`NewLogHandler` の `requestId` 自動付与は効かないと考えられる（**未確認**）。
- **ローカルとの共通化**: `cmd/api` では `AWS_LAMBDA_LOG_FORMAT` が無いのでテキスト形式になり、`requestId` も付かない（context に Lambda の情報がないため）。ローカルも JSON にしたい場合は、`cmd/api` 側で `slog.NewJSONHandler` を使う。
- そのほか（AWS 公式）:
  - Lambda は `stdout` / `stderr` を CloudWatch Logs に送る。ロググループは関数を消しても残るので、保持期間を設定する。
  - Lambda は `START`・`END`・`REPORT` の行を自動で出す（JSON 形式にすると `platform.start` などの JSON になる）。
  - 秘密の情報を出さない（JWT 本体や Authorization ヘッダーをそのままログに出さない）のはアプリ側の責任。

出典: https://docs.aws.amazon.com/lambda/latest/dg/monitoring-cloudwatchlogs-logformat.html 、 https://docs.aws.amazon.com/lambda/latest/dg/monitoring-cloudwatchlogs-log-level.html 、 https://docs.aws.amazon.com/lambda/latest/dg/golang-logging.html 、 https://github.com/aws/aws-lambda-go/blob/main/lambdacontext/logger.go 、 aws-lambda-go v1.52.0 リリースノート

---

## 6. Go の版のまとめ（ビルドに効く制約）

| モジュール | 必要な Go（`go.mod`） |
| --- | --- |
| oapi-codegen v2.8.x（ツール） | 1.25.0 |
| kin-openapi v0.152.0 | 1.25 |
| nethttp-middleware v1.3.1 | 1.25.0 |
| golang-jwt v5 | 1.21 |
| keyfunc v3.8.0 | 1.21 |
| aws-lambda-go v1.55.x | **1.26** |
| jwx v4（参考） | 1.26.10（Go 1.26 では `GOEXPERIMENT=jsonv2`） |

調査日時点の Go は 1.27.3 と 1.26.10 がサポート中（go.dev）。Go 1.26 以上にすれば、上の表のすべてを満たす。

AWS の Go の Lambda の作り方（公式）: OS 専用ランタイム（`provided.al2023`）を使い、実行ファイル名は `bootstrap`、`GOOS=linux GOARCH=arm64 go build -tags lambda.norpc -o bootstrap`（`lambda.norpc` は廃止された Go 1.x ランタイム用の部品を外してサイズを減らすタグ）。`CGO_ENABLED=0` を付けると libc の違いの影響を受けない。
出典: https://docs.aws.amazon.com/lambda/latest/dg/golang-package.html

## 7. 未確認の点（試して確かめるもの）

- oapi-codegen で `application/problem+json` のレスポンスを定義したときに生成される型の名前と使い勝手
- OpenAPI 3.1 で書いた `api/openapi.yaml` を oapi-codegen v2.8.1 と openapi-typescript の両方で問題なく生成できるか
- keyfunc の更新用 goroutine が、Lambda の凍結から戻った直後にどう動くか
- Lambda Web Adapter を `provided.al2023` の zip で使うときに `AWS_LAMBDA_EXEC_WRAPPER` が必要か、コールドスタートがどれだけ増えるか、Lambda の `requestId` を Go 側で取れるか
- algnhsa・aws-lambda-go-api-proxy が arm64 で問題なく動くか（純粋な Go なので動くと考えられるが、公式の明記はない）

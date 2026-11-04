# Go のライブラリの調査

Type: research
Status: resolved（2026-10-26）
Blocked by:

## Question

Go の API（1 つの Lambda、arm64。ADR 0004）で使うライブラリの候補を、一次情報で比べる。

- oapi-codegen：OpenAPI 3.0 と 3.1 のどちらに対応しているか。strict server（型付きのハンドラー）の使い方と、組み合わせられるルーター（標準の `net/http`、chi など）。ローカルと Lambda で同じルーターを使えるか（ADR 0004）
- リクエストをスキーマで検証するミドルウェア（kin-openapi の検証ミドルウェアなど）と、エラーを RFC 9457 の形で返せるか（ADR 0001）
- JWKS（ES256）に対応した JWT のライブラリ。鍵のキャッシュと更新、`aud`・`iss`・`exp` の検証（ADR 0006）
- API Gateway HTTP API（payload v2）のイベントを `net/http` に変換するアダプタ（aws-lambda-go-api-proxy、Lambda Web Adapter、algnhsa など）。保守の状況、arm64・`provided.al2023` での動き
- 構造化ログ（`log/slog`）を Lambda で使うときの注意

申し送り元：[API 契約の管理方式](../../seki-repo-replace/issues/04-api-contract.md)、[Lambda の粒度](../../seki-repo-replace/issues/10-lambda-granularity.md)、[JWT の検証場所](../../seki-repo-replace/issues/14-jwt-verification-location.md)

## Answer

調査：[Go の API で使うライブラリ](../../../docs/research/go-libraries.md)

oapi-codegen（3.0・3.1 対応）+ 標準の `net/http` か chi + nethttp-middleware で、ローカルと Lambda に同じ `http.Handler` を載せられる。JWT は golang-jwt v5 + keyfunc v3 で足りるが、鍵の更新間隔の既定値（1 時間）は変える必要がある。

- **oapi-codegen**：OpenAPI 3.0 と 3.1 の両方に対応（3.1 は v2.8.0 からの「初期対応」）。最新は v2.8.1（2026-10-24、セキュリティ修正）。strict server は `std-http-server` か `chi-server` と一緒に生成し、どちらも `http.Handler` になるので、ローカルと Lambda で同じルーターを使える。
- **検証ミドルウェア**：`oapi-codegen/nethttp-middleware`（中身は kin-openapi）。RFC 9457 を自動で返す機能はないが、ミドルウェアの `ErrorHandlerWithOpts` と strict server の `RequestErrorHandlerFunc` / `ResponseErrorHandlerFunc` を自分で書けば、エラーをすべて Problem Details にそろえられる。`security` の宣言は `AuthenticationFunc` で読める（ADR 0006 の形）。
- **セキュリティ修正を効かせる条件**：v2.8.1 で生成・`oapi-codegen/runtime` v1.8.0 以上・nethttp-middleware v1.3.1 以上の 3 点をそろえる。kin-openapi は v1 未満で、マイナー版ごとに破壊的変更がある。
- **JWT**：golang-jwt v5 で ES256・`iss`・`aud` を検証できる。`exp` の存在は既定では必須でないので `WithExpirationRequired()` を付ける。keyfunc v3 の JWKS 更新の既定は 1 時間なので、`Override.RefreshInterval` で 10 分以内にする。Lambda は呼び出しの合間に凍結するため、バックグラウンドの更新はその間は動かない。
- **アダプタ**：aws-lambda-go-api-proxy はアーカイブ済み。algnhsa は小さく使いやすいが、最後のタグが 2023-12。Lambda Web Adapter は AWS 公式で活発（v1.1.0、arm64 のレイヤーあり）だが、Go の外にレイヤーが 1 つ増える。
- **slog**：Go は Lambda の「アプリのログを自動で JSON にする」対象外なので、自分で JSON を出す。aws-lambda-go v1.52.0 以降の `lambdacontext.NewLogHandler()` は、Lambda のログ設定を読み、`requestId` を自動で付ける（ただし aws-lambda-go v1.55 は Go 1.26 以上が必要）。
- **未確認**：`application/problem+json` で生成される型、3.1 で書いた YAML が TypeScript 側でも通るか、Lambda Web Adapter の `provided.al2023` での必須設定とコールドスタートへの影響。どれも試して確かめる。

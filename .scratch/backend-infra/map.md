# バックエンド＋インフラ（領域別マップ）

Label: wayfinder:map
Status: チケットはすべて解決済み（2026-11-02）。「Not yet specified」の 2 つ（CloudFront のキャッシュ・CORS）はフロントエンドのマップで決まった（2026-11-25）。匿名の座席レポの付け替えと、座席レポの書き込みの後の再検証の呼び出し、sitemap 用のエンドポイント、`validation` のエラーの形はフロントエンドのマップから、一時停止中の見分け方・座席レポのコメントの必須・公演名の候補の API は UI/UX のマップから戻ってきた。決まったら戻ってチケットにする（2026-10-26 作成）
親：[SEKI-REPO リプレイス（メタマップ）](../seki-repo-replace/map.md) の「領域別マップへの引き継ぎ」の 2 番目

## Destination

`backend/`（Go）と `infrastructure/`（Terraform）の構成・ライブラリ・設定値がすべて決まり、作らないと決められないもの（WebP の実測など）は試作で確かめ終えている。縦切り 1「会場一覧」から「画像付きの投稿」までを、このマップへ判断を戻さずに実装できる。

## Notes

- **計画だけ**のマップ（検証用の試作は含める）。実装は縦切りで行う。DNS・ACM・CloudFront などのリソースは Terraform のコードとして縦切り 1 で作り、このマップでは「何をどう書くか」だけ決める。手で作るのは、判断や試作に必要なもの（ツールのインストール、予算アラート、作業用の AWS 認証）だけ。
- 試作のコードは捨てる前提で `prototype/<名前>` ブランチに置き、develop にはマージしない。AWS に作ったリソースは測り終えたら消す。
- `openapi.yaml` は、このマップではエンドポイントの一覧（パス・メソッド・認証・匿名可否・制限の対象）まで決める。スキーマは縦切りごとに書く。
- セッションごとに `/grilling` と `/domain-modeling` を使う。research チケットは `/research` のサブエージェントで解決し、結果は `docs/research/` に置く。
- 用語は [CONTEXT.md](../../CONTEXT.md) に従う（「座席レポ」「アイドル」など）。ADR の 3 条件（元に戻しにくい・背景なしでは意外・本物のトレードオフ）を満たす判断は `docs/adr/` に残す。
- 学習も兼ねるので、各判断では「なぜそうするか」を言語化し、新しい用語（AWS・Go・Terraform）は構成図や具体例とセットで説明する。
- コスト：AWS は無料枠を最優先する。NAT Gateway・常時起動の ALB・RDS など、固定費がかかるリソースは使わない。
- チケットのファイルは `issues/` にある。frontier（今取りかかれるもの）は、`Status: open` で、`Blocked by` のチケットがすべて resolved のもののうち、番号が若い順。取りかかるときは `Status: claimed` にしてから始める。
- 決定済みの前提（チャーティング時に確定）：
  - 範囲は縦切り 1 だけでなく、バックエンド＋インフラの判断すべて。
  - CloudFront 経由の IP のヘッダーは、候補を調査と判断で決め、実機での確認は縦切り 1 の完了条件にする。
  - メタマップの霧のうち、監視とログ、Go のテスト戦略、作業用の AWS 認証、Supabase の設定の分け方をこのマップで扱う。
  - Supabase を Terraform で管理するか（設定だけ・全部・使わない）は「Supabase の設定の分け方と Auth の設定」で決める。

## Decisions so far

<!-- 解決したチケットごとに1行：[チケット名](issues/NN-xxx.md) — 結論の要約 -->

- [Go のライブラリの調査](issues/01-go-libraries-research.md) — oapi-codegen（3.0・3.1 対応、v2.8.1）の strict server と標準の `net/http` か chi、nethttp-middleware で、ローカルと Lambda に同じ `http.Handler` を載せられる。RFC 9457 はエラーハンドラーを自分で書けばそろう。JWT は golang-jwt v5 と keyfunc v3（鍵の更新間隔は短くする）。アダプタは aws-lambda-go-api-proxy がアーカイブ済みで、algnhsa か Lambda Web Adapter。Go は 1.26 以上にする（調査：[docs/research/go-libraries.md](../../docs/research/go-libraries.md)）
- [Go から Supabase の Postgres への接続の調査](issues/02-go-postgres-connection-research.md) — transaction mode で動くかは pgx の実行モード（`exec`）だけで決まり、sqlc・pgx 直接・ORM のどれでも差はない。プールは `main` で 1 回、`MaxConns = 1` で作る。無料プランはプーラーのクライアントが 200 までなので、Lambda の同時実行数の上限が論点。`search_path` が Supavisor 経由で効くかなどは dev で確かめる（調査：[docs/research/go-postgres-connection.md](../../docs/research/go-postgres-connection.md)）
- [AWS 構成の調査](issues/03-aws-architecture-research.md) — CloudFront 定額制 Free プランは Terraform（プロバイダー 6.69.0 以上）で加入できるが、自作のポリシーやヘッダーで判定する WAF ルールは使えない。`execute-api` を無効にするとオリジン用のカスタムドメインと東京の証明書がもう 1 つ要る。IP は秘密のヘッダーを確かめてから `CloudFront-Viewer-Address` を読む。作業の認証は `aws login`（Terraform 1.15 以上）か Identity Center（Organizations が要る）。秘密は Parameter Store の標準と `value_wo` で無料かつ state に残さない。ログは保持期間を指定し、通知はアラーム → SNS のメール（調査：[docs/research/aws-architecture.md](../../docs/research/aws-architecture.md)）
- [Supabase の運用の調査](issues/04-supabase-operations-research.md) — dev と prod の設定は `config.toml` の `[remotes.*]` でも Terraform の `supabase_settings` でも書け、Auth の必要な項目はどちらでも足りる（Terraform は秘密が state に入る）。DB のスキーマを Terraform で書く手段は見つからなかった。定期アクセスは公式が停止を防ぐ方法として挙げるが、明示的な許可はない。公開リポジトリの Actions の定期実行は 60 日動きがないと止まる。Turnstile は Supabase Auth が検証し、投稿ごとにかけるなら Go で別に検証する（調査：[docs/research/supabase-operations.md](../../docs/research/supabase-operations.md)）
- [画像処理ライブラリの調査](issues/05-image-libraries-research.md) — cgo なしで lossy の WebP を作れるのは `gen2brain/webp`・`deepteams/webp`・`gen2brain/vpx` の 3 つで、どれも新しく Lambda での速度は未公表なので実測で選ぶ。向きの補正は自前か `imaging` で 1 段足す。EXIF は再エンコードで消える。HEIC は `accept` に JPEG を並べれば Safari が変換する（調査：[docs/research/image-libraries.md](../../docs/research/image-libraries.md)）
- [ツールのインストールと予算アラート](issues/06-tools-and-budget-alert.md) — Go 1.27.3・Terraform 1.17.0・air v1.67.4・AWS CLI 2.38.1 を入れた（Terraform は `hashicorp/tap`、air は `go install`）。予算は月 $1 で、実績と予測の 100% をルートのメールに通知（確認済み）。`aws login` はプロファイルにリージョンがないので `--region` が要る
- [エンドポイントの一覧](issues/07-endpoint-list.md) — フラットなパス（`/v1` なし）にカーソルのページングで、本人の操作は `/me` の下にまとめた。公開の GET は JWT を無視して全員に同じものを返す（ISR 用）。会場の平均は固定の 3 軸を `GET /venues/{id}` に含める。投稿数の制限は `POST /seat-reports` だけで、編集ではアイドルを追加できない。いいねは `PUT`/`DELETE`、退会は `DELETE /me`。18 本の一覧はチケットにある
- [WebP エンコーダーの arm64 での実測](issues/08-webp-arm64-prototype.md) — deepteams/webp の q75 で WebP にし、縮小は ApproxBiLinear、向きの補正は自作する。ローカル（M4・1 コア）で合計 310〜390ms・1 枚のピーク 60〜86MB、出力は 41〜80KB で EXIF なし。時間とメモリの大半は縮小方式で決まる。Lambda での実測は別チケットに分けた（試作：ブランチ `prototype/webp-arm64`）
- [作業用の AWS 認証](issues/09-aws-work-auth.md) — IAM ユーザー `mi-noda`（`AdministratorAccess`・パスキーの MFA）で `aws login` し、プロファイル `sekirepo`（東京）を `AWS_PROFILE` で渡す。Identity Center とアクセスキーは使わず、ルートのプロファイルは消した。Terraform のコードにはプロファイル名を書かない
- [DB アクセスの方式](issues/10-db-access.md) — sqlc（pgx/v5・`exec` モード）で SQL を `.sql` に書いて生成する。任意の条件は `sqlc.narg` の `is null or` で 1 本にまとめ、テーブルはいつも `app.` 付き。部分一致は NFKC と小文字にそろえた `like`（エスケープは Go）。スキーマは `supabase/migrations/` をそのまま読み、型は `uuid.UUID`・`*string`・`time.Time` に上書きする（sqlc v1.31.1 で生成を確認）
- [Go のディレクトリとレイヤー構成](issues/11-go-layout.md) — `go.mod` 1 つに入口は `cmd/api`（ローカルと Lambda の共用）と `cmd/image-lambda`。handler → service → db（sqlc）の 3 層で、トランザクションは service、モックは作らない。ルーターは `std-http-server`、Lambda との橋渡しは Lambda Web Adapter（ADR 0004 に追記）。oapi-codegen と sqlc は `go.mod` の `tool` で版を固定し `make gen` で生成。エラーは `urn:sekirepo:problem:<名前>` の 6 種類＋`about:blank`、ログは slog（Lambda は JSON）で `X-Request-Id` を返す
- [認証と匿名投稿の守り](issues/12-auth-and-abuse-prevention.md) — Go は秘密のヘッダー（`X-Origin-Verify`、名前と値は環境変数）→ `CloudFront-Viewer-Address` の IP（IPv6 は `/64`）→ `security` のあるルートだけ JWT（ES256）の順に確かめ、匿名の不可は service で 403。`execute-api` は無効にしない。Turnstile は Supabase Auth だけが検証する。投稿数は 24 時間で匿名 5・本登録 20、IP 30 は匿名の投稿だけを数える（携帯回線の共有 IP で本登録の人を巻き込まない。本登録の投稿では `ip_hash` を null にする）。WAF はマネージド 3＋5 分 500 回、スロットリングは既定 20/40・書き込み 5/10。アカウントの同時実行数が 10 で予約できないので、それを費用の上限とみなす（ADR 0005・0006 に追記）
- [画像のアップロードと変換の詳細](issues/13-image-upload-details.md) — バケットはアップロード用と配信用の 2 つで、配信用は `report-images/<id>.webp`、持ち主はメタデータの `owner`。未投稿の画像は `state=pending` のタグと 1 日のルールで消し、投稿時に Go がタグを外す。長辺 1600px の 1 種類、JPEG と PNG だけを中身で判定し、HEIC は `accept` で Safari に JPEG へ変換させる。presigned POST は 15MB・5 分、5,000 万画素まで。`GET /report-images/{id}` は `ready`・`processing`・`failed`。直らない失敗は正常終了、一時的な失敗は既定の再試行 2 回で、DLQ は作らない（ADR 0003 に追記）
- [Supabase の設定の分け方と Auth の設定](issues/14-supabase-config-and-auth.md) — `config.toml` 1 つで、ベースを全環境の共通の値（クラウドに合わせる）、`[remotes.dev]`・`[remotes.prod]` を URL・client_id・SMTP の差分にし、秘密は `supabase/.env`。Terraform は使わない。dev へは縦切り「匿名での投稿」の前、prod へは新しいフロントに切り替える日に push する。匿名サインイン・手動リンク・Turnstile の CAPTCHA は全環境でオン（ローカルはテスト用のキー、匿名の IP 上限は 1 時間 100 回）。X は `x`（OAuth 2.0）に切り替え、OAuth アプリは prod は今のもの、ローカルと dev は共用の 1 組。prod のメールは Amazon SES（「DNS の移行と証明書の計画」で Resend から改めた）。定期アクセスは prod にだけ 1 日数回
- [秘密情報と設定値の置き場所](issues/15-secrets-and-config.md) — 秘密は Parameter Store の SecureString（`/sekirepo/<環境>/<環境変数名>`）に置き、Lambda が起動時に `GetParametersByPath` で 1 回読んで環境変数に入れる（読めなければ起動失敗）。秘密ではない値は Lambda の環境変数。秘密は `DATABASE_URL`（手で put）・`IP_HASH_KEY`（ephemeral の `random_password` と `value_wo`）・`ORIGIN_VERIFY_VALUE`（CloudFront と共有）の 3 つで、入れ替えは `secrets_version` を上げて apply。ローカルは `backend/.env.local` をコミット。退会は secret key を持たず `security definer` の `app.delete_user` で消す（ADR 0008 に追記）
- [Terraform の構成](issues/16-terraform-layout.md) — ルートは `bootstrap/`・`dns/`（環境に関係ないレコード）・`environments/dev`・`prod`、モジュールは `api`・`images`・`cdn`（CloudFront＋証明書＋DNS を 1 台分、WAF と定額プランは変数）。Terraform `~> 1.17`・aws `~> 6.70` などを `~>` で固定し、ロックファイルはコミット。Lambda は `archive_file` と `code_sha256` で Terraform がデプロイし、Web Adapter のレイヤーは ARN を直書き。Cloudflare のトークンはゾーンの DNS 編集だけでキーチェーンに置く。予算アラートは Terraform に入れない。CloudFront に結びつくもの（証明書・WAF・定額プランの加入）は us-east-1
- [DNS の移行と証明書の計画](issues/17-dns-and-certificates.md) — Cloudflare のゾーンは手で作り、自動でコピーされたレコードは消して、今の 7 件（`_dmarc` を含む）を `dns/` で作り直す。縦切り 1 の最初に apply → `dig` で照合 → NS を切り替え、お名前.com 側は 2 日以上残す（サイトもメールも止まらない）。証明書はホスト名ごとに us-east-1 で、検証用の CNAME は残す。CAA は置かず、DNSSEC は切り替えのあと手で有効にする。prod のメールは Resend から Amazon SES に改め（`environments/prod` に直接書き、SMTP のパスワードは手で作って state に残さない、DKIM の 3 件だけ）、審査に落ちたら Resend に戻す
- [監視とログ](issues/18-monitoring-and-logs.md) — ログは prod 30 日・dev 7 日（Standard、JSON、レベルは `AWS_LAMBDA_LOG_LEVEL` を Go の slog が読む）。アラームは prod だけの 5 個：API Gateway の `5xx`・API の Lambda の `Errors`・画像変換の `AsyncEventsDropped`（どれも 5 分で 1 件以上）と SES のバウンス率 2%・苦情率 0.05%。置き場所は見張る相手と同じモジュール（`alarm_topic_arn` が null なら作らない）、SNS のトピックは `environments/prod`、メールの購読は手で作る。403・429・画像の直らない失敗はログだけ。起動失敗が `Errors` に入るかは縦切り 1 で確かめる
- [Go のテスト戦略](issues/19-go-test-strategy.md) — 標準の `testing`＋`go-cmp` のテーブル駆動。主力は `httptest` でミドルウェアから db までを通してローカルの Supabase に当てる HTTP のテストで、kin-openapi のレスポンス検証を挟んで契約テストも兼ねる（GET 以外に `security` があるかのテストも 1 本）。service のテストは投稿数の制限の境目だけ。データは片付けず、テストごとに新しい uuid と IP を使って全部 `t.Parallel()`。アプリは `sekirepo_api`、準備は `postgres` でつなぐ。JWT は自前の ES256 の鍵と `httptest` の JWKS。画像は小さな `testdata/`、`app.delete_user` は pgTAP。`make test` は DB がなければ失敗させる。縦切りごとに正常系と主な異常系の HTTP のテストを完了条件にする
- [画像変換の Lambda のメモリ設定の実測](issues/20-image-lambda-memory.md) — メモリ 1024MB・タイムアウト 10 秒（`GOMEMLIMIT` なし）。48MP を通すと Go が約 540MB まで使い、256MB は OOM、512MB は上限ぎりぎり。1024MB は写真 1 枚 1.4〜1.6 秒（48MP で 2.2 秒）で GB 秒も最安、1769MB は 0.3 秒しか縮まない。Graviton の 1 コアは M4 の約 3 倍遅い（試作：ブランチ `prototype/webp-arm64`）

- [CloudFront のキャッシュと CORS](../frontend/issues/07-cloudfront-cache-and-cors.md)（フロントエンドのマップで決定）— API の CloudFront はマネージドの `CachingDisabled`（ISR と二重にせず、再検証の後に古いレスポンスでページを作り直さないため）。CORS は Go のミドルウェアのいちばん外側で `rs/cors` が返し（エラーにも付け、プリフライトは 204）、API Gateway の CORS 設定は使わない。API Gateway のルートは `OPTIONS` も Lambda へ通し、CloudFront の `allowed_methods` は 7 つ。オリジンは環境ごとに 1 つを Lambda の環境変数 `CORS_ALLOWED_ORIGINS` で渡す。アップロード用の S3 は `aws_s3_bucket_cors_configuration` で `POST` だけを同じオリジンに許可する（tfvars の 1 つの変数から両方へ）。縦切り 1 で作る

## Not yet specified

- **匿名の座席レポの付け替え**：匿名ユーザーが既存の本登録のアカウントにログインしたとき、匿名で書いた座席レポ（と `app.idols.created_by`）を移すエンドポイント（仮：`POST /me/merge-anonymous`、本文に匿名ユーザーの JWT）。Go は匿名の JWT も同じ検証にかけ、`is_anonymous = true` を確かめて 1 つのトランザクションで移す。`app.post_logs` は移さない。フロントのマップの「[ブラウザでの認証と XSS 対策](../frontend/issues/05-auth-in-browser.md)」で決まった。縦切り 5（本登録とログイン）の前にチケットにする。
- **座席レポの書き込みの後の再検証の呼び出し**：Go が座席レポの投稿・編集・削除をコミットした後、レスポンスを返す前に `POST {FRONTEND_ORIGIN}/api/revalidate` を呼ぶ（本文 `{ venue_id, seat_report_id }`、秘密の値はヘッダー、タイムアウト 2 秒、失敗しても書き込みは成功として返し WARN）。秘密は 4 つ目の `REVALIDATE_SECRET`（Parameter Store の SecureString）、`FRONTEND_ORIGIN` は Lambda の環境変数（dev は `https://develop--<サイト名>.netlify.app`、prod は `https://www.sekirepo.com`、ローカルは空で呼ばない）。フロントエンドのマップの「[投稿直後の一覧への反映](../frontend/issues/06-post-and-revalidation.md)」で決まった。縦切り 3（匿名での投稿）の前にチケットにする。
- **sitemap 用の座席レポ全件のエンドポイント**：座席レポ全件の `id` と `updated_at` だけを返す（仮：`GET /sitemap/seat-reports`、認証不要、上限 5 万件）。フロントの `sitemap.ts` が 1 時間ごと（`cacheLife('hours')`）に呼ぶ。`GET /seat-reports` をカーソルで最後まで呼ぶと、件数が増えたときに呼び出しが多くなるため。フロントエンドのマップの「[OG 画像・sitemap・generateMetadata](../frontend/issues/13-og-sitemap-metadata.md)」で決まった。縦切り 2（座席レポの閲覧）の前にチケットにする。

- **`validation` のエラーの形**：`errors` を `[{ "pointer": "/ratings/visibility", "detail": "..." }]`（`pointer` は本文の JSON Pointer、RFC 9457 の例と同じ）にし、`detail` は日本語にする（kin-openapi が作る英語のメッセージもそろえる）。フロントは `pointer` を項目名に変えてフォームに付ける。フロントエンドのマップの「[投稿フォームと画像アップロード](../frontend/issues/14-post-form-and-image-upload.md)」で決まった。縦切り 3（匿名での投稿）の前にチケットにする。
- **一時停止中の見分け方**：Supabase が無料プランで一時停止したとき、フロントが「一時停止中」の画面（寝ているもちもち）を出せるように、Go が何を返すかを決める。HTTP 540 を返すのは Supabase の API で、Go が停止中の DB につなげないときに何を返すか（500・503 など）は未確認。専用の Problem の `type`（例：`paused`）を足すかも含めて決める。UI/UX のマップの「[状態の見せ方](../ui-ux/issues/16-state-presentation.md)」で決まった。縦切り 1 の前にチケットにする。
- **座席レポのコメントを必須に**：4 軸のコメントの列（`<axis>_comment`）に `not null` を足すマイグレーションと、OpenAPI の本文で 4 つを必須にする。空白だけは不可（Go で trim して確かめる）、文字数の下限はなし。座席レポの移行はしないので、今なら制約を足しても困らない。データモデルの「[座席レポのテーブル](../data-model/issues/09-seat-report-table.md)」の「軸ごとに任意」を改める。UI/UX のマップの「[投稿フローの操作](../ui-ux/issues/17-post-flow-interaction.md)」で決まった。縦切り 3（匿名での投稿）の中で行う。
- **公演名の候補の API**：選んだアイドルの座席レポにある公演名を、使われている件数の多い順に最大 10 件、入力中の文字を含むものに絞って返す（仮：`GET /idols/{id}/show-titles?q=`）。公演名のマスタは作らない。UI/UX のマップの「[投稿フローの操作](../ui-ux/issues/17-post-flow-interaction.md)」で決まった。縦切り 3 の前にチケットにする。

## Out of scope

- GitHub Actions の OIDC ロール、dev と prod への plan/apply の流れ、`supabase db push` の実行タイミング、Supabase への定期アクセスの cron：CI/CD のマップで扱う。
- E2E テスト：CI/CD のマップで扱う。
- リクエストとレスポンスのスキーマの詳細：縦切りごとに書く。
- DNS・ACM・CloudFront などのリソースの作成：縦切り 1 で Terraform のコードとして作る。
- フロントの実装（ISR、JWT の保存場所、Vercel の上限）：フロントエンドのマップで扱う。

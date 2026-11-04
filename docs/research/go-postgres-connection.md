# Go（Lambda）から Supabase の Postgres への接続（Supavisor transaction mode・pgx・DB アクセスの書き方）調査

- 調査日: 2026-10-26
- 前提構成: Go の API は 1 つの Lambda（Event Functions・On-Demand・arm64、VPC の外）に載せる（ADR 0004）。DB は Supabase 無料プランの Postgres 17 で、Lambda からは Supavisor の transaction mode（6543 番、IPv4）経由で接続する（ADR 0002）。接続ロールは専用の `sekirepo_api` で、`search_path` は `app`、テーブルは `app` スキーマにある（ADR 0007・0008）。ローカルは `supabase start`（DB は `127.0.0.1:54322`、`config.toml` の `[db.pooler] enabled = false`）
- 根拠の種類: 一次情報（supabase.com/docs・Supabase 公式ブログ、Supavisor と Supabase CLI の公式リポジトリ、pgx v5.11.0 のソースコードと pkg.go.dev、sqlc・GORM・Bun・Squirrel の公式ドキュメント / README、AWS Lambda 公式ドキュメント、PostgreSQL 17 公式ドキュメント）。Supabase と AWS のドキュメントには更新日の表記がなく、閲覧日（2026-10-26）を確認日とする。ローカルの Supabase に psql でつないで確かめたことは「ローカルで確認」と書いた。確認できなかった点は「未確認」と書いた

## 要約

1. **transaction mode で使えないもの**: prepared statement、セッション単位の状態（`SET`／`RESET`、セッション単位の advisory lock、`LISTEN`／`NOTIFY`、一時テーブル）、トランザクションをまたぐカーソル（`WITH HOLD`）、クエリのパイプライン。トランザクションの中に閉じていれば（`SET LOCAL`、`pg_advisory_xact_lock` など）使える。
2. **pgx の設定**: pgx の既定（`QueryExecModeCacheStatement`）は名前付き prepared statement を作るので使えない。pgx 自身は、prepared statement を使えないプーラーでは **`QueryExecModeExec` を第一に勧め**、`SimpleProtocol` は「できれば避ける」、`DescribeExec` は transaction pooling で「使うな」としている。接続文字列なら `default_query_exec_mode=exec`。
3. **書き方の候補**: どれも最後は pgx（または pgx の database/sql ドライバー）を通るので、**transaction mode で動くかどうかは「pgx の実行モード」で決まり、書き方の選択では決まらない**。sqlc（`sql_package: pgx/v5`）は prepared statement を自前で作らず、pgx の実行モードに従う。GORM・Bun も公式ドキュメントに「暗黙の prepared statement を止める」設定がある。
4. **Lambda での使い回し**: AWS も Supabase も「接続はハンドラーの外で 1 回だけ作る」と書いている。Supabase はサーバーレスでは「プールは 1 接続」を勧める。Lambda の 1 つの実行環境は同時に 1 リクエストしか処理しないので、`MaxConns = 1` で足りる。pgxpool の既定は `max(4, CPU 数)`。
5. **接続数の上限（無料プラン、Nano）**: Postgres の最大接続 60、プーラーのクライアント 200。Supavisor のプールの大きさは「ユーザー・DB・モードの組み合わせごと」で、既定値は Nano については公式ドキュメントで確認できず、2023 年の公式ブログでは Micro が 15。transaction mode では、Lambda の同時実行が増えても Postgres 側の接続はプールの大きさで頭打ちになり、超えた分は Supavisor で待たされる。
6. **`sekirepo_api` の注意**: ユーザー名は `sekirepo_api.<project-ref>`。`alter role ... set search_path = app` はログイン時だけ効く PostgreSQL の仕様で、Supavisor の向こうの Postgres 接続が `sekirepo_api` としてログインしていれば効くはずだが、**Supavisor 経由で効くことは未確認**。SQL でテーブルを `app.venues` のようにスキーマ付きで書けば、この点に依存しない。
7. **ローカルとの切り替え**: 接続文字列を環境変数 1 つ（例: `DATABASE_URL`）で渡し、ローカルは `postgresql://sekirepo_api:local-only@127.0.0.1:54322/postgres?sslmode=disable`、dev / prod は `postgresql://sekirepo_api.<ref>:<PW>@<POOLER-HOST>:6543/postgres?sslmode=require&default_query_exec_mode=exec` のように切り替えられる。ローカルの DB は SSL が off なので（ローカルで確認）、`sslmode=require` のままではつながらない。

---

## 1. transaction mode の制約と pgx の設定

### 1.1 transaction mode で使えないもの

transaction mode は「1 つのトランザクションのあいだだけ、Postgres への接続を貸す」方式。トランザクションが終わると、その Postgres 接続は別のクライアント（別の Lambda）に回される。だから「次のトランザクションまで覚えておいてほしい状態」はすべて消える。

| 使えないもの | 何が起きるか / 代わりの方法 |
|---|---|
| prepared statement（名前付き） | 作った接続と、次に使う接続が別になりうる。ドライバー側で無効にする |
| `SET` / `RESET`（セッション単位の設定） | 次のトランザクションでは別の接続になり、設定が消える。トランザクションの中で `SET LOCAL` を使う |
| セッション単位の advisory lock | 同上。トランザクション単位の `pg_advisory_xact_lock` ならトランザクション内で完結する |
| `LISTEN` / `NOTIFY` | 同上 |
| 一時テーブル | 同上 |
| `WITH HOLD` カーソル | トランザクションの外まで生き残る前提なので使えない。普通のカーソルはトランザクションの中だけなら使える |
| クエリのパイプライン | 「応答が 1 つ終わった時点で接続を返す」ため使えない |

出典: https://supabase.com/docs/guides/database/connecting-to-postgres （更新日表記なし）
- "**Session-level state** is lost between transactions." "This covers `set` and `reset`, session-level advisory locks, `listen` and `notify`, and temporary tables." "Run them inside the transaction that needs them, or use session mode or a direct connection instead."
- "Cursors work inside a single transaction only." "A `with hold` cursor is meant to outlive its transaction, and it doesn't survive the connection returning to the pool."
- "Query pipelining isn't supported: transaction mode returns a connection to the pool as soon as it sees one reply finish"
- prepared statement について: "To avoid errors, turn them off in your connection library."

補足: Supabase のトラブルシューティングのページ（https://supabase.com/docs/guides/troubleshooting/disabling-prepared-statements-qL8lEL ）には Prisma・Drizzle・node-postgres・psycopg・asyncpg・JDBC の無効化方法が載っているが、**Go / pgx の記述はない**。

### 1.2 Supavisor 自体は prepared statement に対応しつつある（記述の食い違い）

- Supavisor の公式リポジトリの FAQ: "In transaction mode, named prepared statements are supported when the `named_prepared_statements` feature flag is enabled"（機能フラグで有効にした場合だけ）。出典: https://github.com/supabase/supavisor/blob/main/docs/faq.md
- 2023-12-13 の公式ブログ: "Supavisor now supports named prepared statements."（`PREPARE` をすべての接続に配る方式）。出典: https://supabase.com/blog/supavisor-postgres-connection-pooler
- 一方、現在の Supabase のドキュメントは「transaction mode は prepared statement に対応していない」と書いている（1.1 の出典）。
- Supabase が運用している共有プーラーでこの機能フラグが有効かどうかは**未確認**。この調査では、現在のドキュメントに従い「使えない」前提で扱う。

### 1.3 pgx v5 の実行モード（QueryExecMode）

pgx は、クエリを Postgres に送るやり方を 5 つから選べる。「extended protocol」は、SQL とパラメータを別々に送る Postgres の通信方式（SQL インジェクションに強い）。「simple protocol」は SQL の文字列 1 本だけを送る方式で、パラメータは pgx がエスケープして文字列に埋め込む。

| モード（接続文字列の値） | 方式 | 往復 | 名前付き prepared statement | transaction mode で | pgx の説明 |
|---|---|---|---|---|---|
| `QueryExecModeCacheStatement`（`cache_statement`、**既定**） | extended | 1（キャッシュ後） | 作る | **使えない** | 自動で prepare してキャッシュする |
| `QueryExecModeCacheDescribe`（`cache_describe`） | extended | 1（キャッシュ後） | 作らない | 動くとされる（PgBouncer 向けの説明） | 引数と結果の型だけをキャッシュする。スキーマが変わると初回が失敗しうる |
| `QueryExecModeDescribeExec`（`describe_exec`） | extended | **2** | 作らない（無名の statement を使う） | **使わない** | "may cause problems with connection poolers that switch the underlying connection between round trips" |
| `QueryExecModeExec`（`exec`） | extended（テキスト形式） | 1 | 作らない | **動く（pgx が第一に勧める）** | 引数の型は Go の型から決める。`map[string]string` のようにあいまいな型は拒否される |
| `QueryExecModeSimpleProtocol`（`simple_protocol`） | simple | 1 | 作らない | 動く | クライアント側でパラメータを埋め込む。`[]byte` は bytea 扱いになるので、text・json・jsonb には `string` を渡す |

出典:
- 各モードのコメント: https://github.com/jackc/pgx/blob/v5.11.0/conn.go （v5.11.0、2026-09-07 公開。https://pkg.go.dev/github.com/jackc/pgx/v5 の表示でも最新は v5.11.0）
  - `QueryExecModeExec`: "Assume the PostgreSQL query parameter types based on the Go type of the arguments. This uses the extended protocol with text formatted parameters and results. Queries are executed in a single round trip."
  - `QueryExecModeSimpleProtocol`: "Prefer QueryExecModeExec over QueryExecModeSimpleProtocol whenever possible. In general QueryExecModeSimpleProtocol should only be used if connecting to a proxy server, connection pool server, or non-PostgreSQL server that does not support the extended protocol."
- pkg.go.dev の PgBouncer の節: "Prefer QueryExecModeExec over QueryExecModeSimpleProtocol whenever possible." "Do not use QueryExecModeDescribeExec with transaction pooling"。
- 接続文字列のパラメータ `default_query_exec_mode` には `cache_statement` / `cache_describe` / `describe_exec` / `exec` / `simple_protocol` を指定できる（同ページの `ParseConfig`）。
- ソースで確かめたこと: `exec` モードでは、パラメータの型（OID）を送らず（`ExecParams` の paramOIDs に `nil`）、型の決定を Postgres に任せる。そのため、uuid や date の列に Go の `string` を渡しても Postgres 側で解釈される（conn.go の `Query` の `QueryExecModeExec` の分岐）。

pgx の PgBouncer 向けの説明が Supavisor にもそのまま当てはまるかは、pgx・Supabase のどちらにも書かれておらず**未確認**。ただし `exec` は「名前付き prepared statement を作らない」「1 往復で終わる」ので、Supabase の条件（prepared statement を無効にする）と 1.1 の制約の両方に合う。

設定の例（pgx の API どおりの書き方。dev で動かして確かめてはいない）:

```go
cfg, err := pgxpool.ParseConfig(os.Getenv("DATABASE_URL"))
// ...
cfg.ConnConfig.DefaultQueryExecMode = pgx.QueryExecModeExec // 接続文字列の default_query_exec_mode=exec と同じ
cfg.MaxConns = 1
pool, err := pgxpool.NewWithConfig(ctx, cfg)
```

### 1.4 気をつける pgx の機能（Batch・CopyFrom）

ソースから読み取ったことで、Supavisor で試してはいない（**未確認**）。

- **Batch（`SendBatch`）**: `exec` モードでは、複数のクエリを続けて送り、最後に 1 回だけ同期（Sync）する（`sendBatchQueryExecModeExec`）。Supabase の「パイプラインは使えない」に当たるかどうかは**未確認**。使うなら明示的なトランザクション（`BEGIN`〜`COMMIT`）の中に入れると、その間は同じ接続が貸し続けられるので安全側になる。
- **CopyFrom（`COPY` で大量に入れる）**: `exec` / `simple_protocol` のときは内部で `DescribeExec` 相当に切り替わり、2 往復になる（copy_from.go のコメント）。使うならトランザクションの中で使う。
- 出典: https://github.com/jackc/pgx/blob/v5.11.0/conn.go 、 https://github.com/jackc/pgx/blob/v5.11.0/copy_from.go

---

## 2. DB アクセスの書き方の候補

### 2.1 比較表

「transaction mode で動くか」は、どの候補でも pgx（か pgx の database/sql ドライバー）の実行モードで決まる。下の「設定」は、prepared statement を使わないようにするための設定。

| 候補 | どんなものか | 下で使うドライバー | transaction mode のための設定 | 動的な条件（あれば絞り込む、など） | 保守の状況（2026-10-26 時点の最新リリース） |
|---|---|---|---|---|---|
| **sqlc** | SQL ファイルを書くと、型付きの Go の関数を生成する | `sql_package: pgx/v5` で pgx を直接使う（既定は database/sql） | pgx 側で `exec` にするだけ。`emit_prepared_queries` は既定で false で、database/sql 向けのオプション | SQL で書く（`sqlc.narg()` で NULL を許す引数を作り、`coalesce` や `IS NULL OR` で分岐）。SQL 文字列を組み立てる機能は公式ドキュメントで見つからなかった | v1.31.1（2026-04-22） |
| **pgx を直接** | SQL 文字列と引数を `pool.Query` に渡し、結果を自分で Scan する（`pgx.CollectRows` などの補助あり） | pgx | `exec` にするだけ | 自由に組み立てられる（SQL インジェクションに注意し、値は必ず引数で渡す） | v5.11.0（2026-09-07） |
| **Squirrel**（軽いクエリビルダー） | Go のメソッドで SQL を組み立てる。`PlaceholderFormat(sq.Dollar)` で `$1` 形式になる | 実行は database/sql か pgx（生成した SQL と引数を渡す） | 下のドライバーの設定に従う | 得意 | v1.5.4（2023-03）。README は "complete"（機能追加なし、バグ修正は "slowly"） |
| **Bun**（軽い ORM / クエリビルダー） | 構造体と SQL の中間 | 独自の pgdriver か pgx | pgx を使う場合、公式は `DefaultQueryExecMode` を `SimpleProtocol` にする例を載せ、"Bun does not benefit from using them" としている | 得意 | v1.3.0（2026-10-03） |
| **GORM**（ORM） | 構造体からテーブル操作を作る | pgx の database/sql ドライバー | 公式は `PreferSimpleProtocol: true`（"disables implicit prepared statement usage"） | 得意 | v1.31.2（2026-06-25） |

出典:
- sqlc の設定: https://docs.sqlc.dev/en/latest/reference/config.html （`sql_package`: "Either `pgx/v4`, `pgx/v5` or `database/sql`. Defaults to `database/sql`."、`emit_prepared_queries`: "If true, include support for prepared queries. Defaults to `false`."）
- sqlc と pgx: https://docs.sqlc.dev/en/latest/guides/using-go-and-pgx.html （`db.New(conn)` にも `db.New(pool)` にも渡せる。実行モードへの言及はない）
- sqlc の `sqlc.narg`: https://docs.sqlc.dev/en/latest/howto/named_parameters.html
- sqlc の型: https://docs.sqlc.dev/en/latest/reference/datatypes.html （pgx/v5 では uuid は `pgtype.UUID`、NULL を許す text は `pgtype.Text`。`overrides` で `uuid.UUID` や `*string` に変えられる）
- GORM: https://gorm.io/docs/connecting_to_the_database.html
- Bun: https://bun.uptrace.dev/postgres/
- Squirrel: https://github.com/Masterminds/squirrel
- 最新リリースの日付: 各リポジトリの GitHub Releases（`/releases/latest`）
- ent など、ここに挙げていない ORM は調べていない。

### 2.2 判断に効く事実

- sqlc が生成するコードは pgx の `Query` / `Exec` / `QueryRow` を呼ぶだけで、prepared statement を自分では作らない（上の sqlc と pgx のガイドと、`emit_prepared_queries` が database/sql 向けであることから。生成コードを実際に見て確かめてはいない）。したがって、sqlc を使っても使わなくても、transaction mode のための設定は「pgx を `exec` にする」1 か所で済む。
- sqlc の生成物は、型の対応（uuid → `pgtype.UUID` など）を overrides で調整できる。
- 「SQL を手で書く」系（sqlc・pgx 直接）は、会場名の部分一致・期間・会場ごとの平均のような集計を SQL のまま書ける。「組み立てる」系（Squirrel・Bun・GORM）は条件の付け外しが楽な代わりに、最終的な SQL がコードからは見えにくい。どちらが合うかは検索の SQL の形次第で、次の grilling チケット（DB アクセスの方式）で決める。

---

## 3. Lambda で接続を使い回す方法

### 3.1 ハンドラーの外で作る

- AWS: "Initialize SDK clients and database connections outside of the function handler" "Subsequent invocations processed by the same instance of your function can reuse these resources." 出典: https://docs.aws.amazon.com/lambda/latest/dg/best-practices.html 、 https://docs.aws.amazon.com/lambda/latest/dg/golang-handler.html
- AWS: 2 回目以降の呼び出しでは "Objects declared outside of the function's handler method remain initialized ... if your Lambda function establishes a database connection, instead of reestablishing the connection, the original connection is used in subsequent invocations." 出典: https://docs.aws.amazon.com/lambda/latest/dg/lambda-runtime-environment.html
- Supabase: "Create the client once at module scope, not per request." "The client is shared by every invocation on that warm instance" 出典: https://supabase.com/docs/guides/database/connecting-to-postgres
- Go では `main()`（または `init()`）で `pgxpool.NewWithConfig` を呼び、作ったプールをハンドラーに渡せばよい。ADR 0004 の構成なら、`cmd/lambda` と `cmd/api` の両方の入口で同じようにプールを作ってルーターに渡せる。
- pgxpool はプールを作っても**すぐには接続しない**（"A pool returns without waiting for any connections to be established."）。最初のクエリのときに接続する。出典: https://github.com/jackc/pgx/blob/v5.11.0/pgxpool/doc.go
  - Lambda の Init フェーズ（ハンドラーの外のコード）には 10 秒の上限がある（"The `Init` phase is limited to 10 seconds."、上の lambda-runtime-environment）。Init で `pool.Ping` まで行うか、最初のリクエストに任せるかは選べる。

### 3.2 プールの大きさ

- Lambda の 1 つの実行環境は、処理中は他のリクエストを受けない（"During this entire process, this execution environment is busy and cannot process other requests."）。同時に来たリクエストは別の実行環境で動く。出典: https://docs.aws.amazon.com/lambda/latest/dg/lambda-concurrency.html
- Supabase: "Set the pool to 1 connection." "Library defaults are too high for serverless." "Raise the pool above 1 only when you have evidence"（同時実行のリクエストが待たされている証拠があるとき）。出典: https://supabase.com/docs/guides/database/connecting-to-postgres
- pgxpool の既定値（https://github.com/jackc/pgx/blob/v5.11.0/pgxpool/pool.go ）:

  | 設定 | 既定値 | 接続文字列 |
  |---|---|---|
  | `MaxConns` | 4 と CPU 数の大きいほう | `pool_max_conns` |
  | `MinConns` | 0 | `pool_min_conns` |
  | `MaxConnLifetime` | 1 時間 | `pool_max_conn_lifetime` |
  | `MaxConnIdleTime` | 30 分 | `pool_max_conn_idle_time` |
  | `HealthCheckPeriod` | 1 分 | `pool_health_check_period` |
  | `ShouldPing` | 1 秒以上使われていなかった接続は、貸し出す前に ping する | （コードで設定） |

- 1 つのリクエストの中で goroutine を使って並列にクエリを流さない限り、`MaxConns = 1` で足りる（Lambda の同時実行モデルからの推論）。並列に流すと 2 本目以降は 1 本目が空くのを待つ。
- `ShouldPing` の既定により、間が 1 秒以上空いたリクエストでは、最初のクエリの前に ping の 1 往復が増える（ソースからの推論。レイテンシへの影響は実測していない）。

### 3.3 無料プランの接続数の上限

| 項目 | 値 | 出典 |
|---|---|---|
| Postgres の最大接続（直接接続の上限） | 60（Nano） | https://supabase.com/docs/guides/platform/compute-and-disk |
| プーラーのクライアントの上限 | 200（Nano） | 同上 |
| Supavisor のプールの大きさ（Postgres に張る接続数） | Nano の既定値はドキュメントで確認できず**未確認**。2023-12-13 の公式ブログの表では Micro が `default_pool_size` 15（`max_connections` 60、`default_max_clients` 200） | https://supabase.com/blog/supavisor-postgres-connection-pooler |
| プールの単位 | 「ユーザー・DB・モード」の組み合わせごと（`sekirepo_api` の transaction mode と、`postgres` の session mode は別のプール） | https://supabase.com/docs/guides/troubleshooting/supavisor-faq-YyP5tI |

- "Compute resources on the Free plan are subject to change."（無料プランの値は変わりうる）。
- 上限に達したとき: "When a pooler reaches this limit, it stops accepting new client connections until existing ones close." 出典: https://supabase.com/docs/guides/database/connecting-to-postgres/pooling-and-limits 。Supavisor のリポジトリの FAQ では、クライアントには `Max client connections reached` というエラーが Postgres のエラーとして返る（https://github.com/supabase/supavisor/blob/main/docs/faq.md ）。
- プールの大きさはダッシュボードの Database Settings で変えられる。公式の目安は「Data API をよく使うなら最大接続の 40% まで、そうでなければ 80% まで」（"This leaves adequate room for the Authentication server and other utilities."）。出典: https://supabase.com/docs/guides/database/connection-management 。このプロジェクトは Data API を止めている（ADR 0008）。
- transaction mode では、Supavisor は使われていない Postgres 接続を 5 分で閉じる（"if the connection remains unused for 5 minutes, the pooler will close it."、Supavisor FAQ）。

数字の関係（上の値から導いたもの。実測していない）:
- Lambda の 1 実行環境が 1 クライアント接続を持つので、**Lambda の同時実行数がそのままプーラーのクライアント数**になる。200 を超えると新しい接続が断られる。
- Postgres 側の接続は、プールの大きさ（Micro と同じなら 15）を超えない。同時に 15 を超えるトランザクションが来ると、Supavisor の中で順番待ちになる。
- Lambda の同時実行の上限は、関数の「予約された同時実行数」（reserved concurrency、追加料金なし）で決められる。"You can reserve concurrency to prevent your Event Function from using all the available concurrency in your account, or from overloading downstream resources." 出典: https://docs.aws.amazon.com/lambda/latest/dg/lambda-concurrency.html 。ただしアカウント全体で 100 は予約できない分として残る（同ページ）。新しいアカウントで同時実行の上限が 1,000 より低い場合に予約できるかは**未確認**。

### 3.4 実行環境のフリーズと、切れた接続

- Lambda は呼び出しのあいだ実行環境を凍結（フリーズ）する。凍結中は、pgxpool のヘルスチェックのような裏の処理も止まり、次の呼び出しで再開する（"Background processes or callbacks ... resume if Lambda reuses the execution environment."）。出典: https://docs.aws.amazon.com/lambda/latest/dg/lambda-runtime-environment.html
- AWS: "Lambda purges idle connections over time. Attempting to reuse an idle connection when invoking a function will result in a connection error." 出典: https://docs.aws.amazon.com/lambda/latest/dg/best-practices.html
- 実行環境は呼び出しが続いていても数時間ごとに作り直される（"Lambda terminates execution environments every few hours"）。
- 長く凍結されたあとに、Supavisor との接続（クライアント側）が切れているかどうか、Supavisor がアイドルのクライアント接続を何分で切るかは**未確認**。pgxpool の `ShouldPing`（1 秒以上アイドルなら貸す前に ping）は、切れた接続を貸し出す前に見つけて作り直す方向に働く（ソースからの推論）。

---

## 4. 専用ロール `sekirepo_api` で接続するときの注意

- **ユーザー名**: "If you connect as a custom role through the shared pooler, the username is `[ROLE].[PROJECT-REF]`." 出典: https://supabase.com/docs/guides/database/connecting-to-postgres 。dev では `sekirepo_api.<ref>` で 6543 番にログインでき、`app.venues` の読み取りと `app.idols` への追加ができたことを確認済み（`.scratch/data-model/issues/12-apply-to-dev.md`）。
- **`search_path` が効くか**: PostgreSQL の仕様では、`alter role ... set` の値は "Role-specific variable settings take effect only at login; SET ROLE and SET SESSION AUTHORIZATION do not process role-specific variable settings."（出典: https://www.postgresql.org/docs/17/sql-alterrole.html ）。Supavisor のプールは「ユーザーごと」なので、Supavisor の向こうの Postgres 接続も `sekirepo_api` としてログインしていると考えられ、そうなら `search_path = app` は効く。ただし Supavisor が Postgres にどのユーザーでログインするかを明記した公式の記述は見つからず（Supavisor の認証のドキュメントは、クライアントの資格情報を `auth_query` で照合する、までしか書いていない。https://github.com/supabase/supavisor/blob/main/docs/connecting/authentication.md ）、**未確認**。dev で 6543 番につないで `show search_path` を流せば確かめられる。
  - SQL の中でテーブルを `app.venues` のようにスキーマ付きで書けば、`search_path` に依存しない。
  - ローカルの直接接続では `show search_path` が `app` になることを確認した（ローカルで確認）。
- **`SET` で補えない**: transaction mode では `SET search_path` は次のトランザクションに残らない（1.1）。どうしても要るなら各トランザクションの中で `SET LOCAL` を使う。
- **接続文字列でのパラメータ**: pgx は接続文字列の未知のパラメータ（例: `search_path=app`）を起動時の設定として送るが、Supavisor がそれを Postgres に渡すかは**未確認**。
- **パスワードの渡し方**: 接続文字列にはパスワードが入るので、Lambda には秘密として渡す（方法は「秘密情報と設定の渡し方」のチケットで決める）。パスワードに `@`・`:`・`/` などが入る場合、URL 形式ではパーセントエンコードが要る（URL の一般的な規則）。
- **SSL**: Supabase はサーバーレスで "Set SSL to `require`" を勧める。ただし "`require` encrypts the connection but doesn't verify the server, so it doesn't stop a man-in-the-middle attack." で、サーバーの証明書まで確かめるには、ダッシュボードから CA 証明書をダウンロードして "`sslmode=verify-full` and `sslrootcert`" を指定する（出典: https://supabase.com/docs/guides/database/connecting-to-postgres ）。この CA 証明書で共有プーラー（`*.pooler.supabase.com`）も検証できるかは**未確認**。`verify-full` にするなら、証明書ファイルを Lambda のパッケージに含めるか、`tls.Config` をコードで作ることになる。

---

## 5. ローカル（`supabase start`）との接続先の切り替え

| 環境 | 接続先 | ユーザー名 | SSL | 実行モード |
|---|---|---|---|---|
| ローカル（今の設定） | `127.0.0.1:54322`（Postgres に直接） | `sekirepo_api`（ref は付けない） | `disable`（ローカルの DB は `ssl = off`。ローカルで確認） | 直接接続なので何でも動くが、本番とそろえて `exec` にしておける |
| ローカル（プーラーを使う場合） | `[db.pooler] enabled = true` にすると `54329` 番 | **未確認** | **未確認** | `config.toml` の `pool_mode = "transaction"` |
| dev / prod | `<POOLER-HOST>:6543`（dev は `aws-0-ap-northeast-1.pooler.supabase.com`） | `sekirepo_api.<ref>` | `require` 以上 | `exec` |

- Supabase の CLI のドキュメントは、ローカルのプーラーを "Enable the local PgBouncer service." と書いている（https://supabase.com/docs/guides/local-development/cli/config ）。一方、CLI のリポジトリのソース（`apps/cli-go/pkg/config/templates/Dockerfile`）には `supabase/supavisor` のイメージが含まれている。ローカルのプーラーの中身が PgBouncer か Supavisor か、ユーザー名に ref のような接尾辞が要るかは**未確認**。
- 切り替えは、接続文字列を 1 つの環境変数で渡すのがいちばん単純。pgx の接続文字列には、`sslmode`・`default_query_exec_mode`・`pool_max_conns` もまとめて書ける（pgx の ParseConfig / pgxpool の ParseConfig）。

  ```text
  # ローカル
  postgresql://sekirepo_api:local-only@127.0.0.1:54322/postgres?sslmode=disable&default_query_exec_mode=exec&pool_max_conns=1
  # dev / prod（値は秘密として渡す）
  postgresql://sekirepo_api.<ref>:<PW>@<POOLER-HOST>:6543/postgres?sslmode=require&default_query_exec_mode=exec&pool_max_conns=1
  ```

- ローカルでは transaction mode の制約（prepared statement が使えない、`SET` が残らない）を再現できない。ローカルで通っても dev で失敗する、ということを避けるには、(a) ローカルでも `exec` を指定する、(b) ローカルのプーラーを有効にして 54329 番経由で試す、(c) dev で最低限の確認をする、のいずれか（または組み合わせ）になる。

---

## 判断材料（事実から言えること。決定は「DB アクセスの方式」のチケットで行う）

- **pgx の実行モードは `exec` が第一候補**。pgx の作者の推奨で、1 往復・名前付き prepared statement なし・パラメータはサーバー側で束縛（SQL インジェクションに強い）。`simple_protocol` は「`exec` で問題が出たときの次の手」。既定の `cache_statement` と `describe_exec` は使わない。
- **書き方の選択は transaction mode の制約では差がつかない**。どれも pgx の設定 1 か所で対応できる。差がつくのは「検索の SQL の書きやすさ」「動的な条件の付け外し」「テストのしやすさ」「型の扱い」で、これは次の grilling の論点。
- **`MaxConns = 1`、プールは `main` で 1 回だけ作る**のが AWS・Supabase の両方の公式の勧めと合う。
- **同時実行の上限**: プーラーのクライアント 200 を超えないよう、Lambda の予約された同時実行数（無料）で上限を決めておくか、が論点になる。Postgres 側の接続はプールの大きさ（15 程度）で頭打ちになるので、DB が溢れる心配は小さく、溢れるのは Supavisor の待ち行列。
- **`search_path` に頼るかどうか**: dev で `show search_path` を確かめるか、SQL を常に `app.` 付きで書くか。後者なら Supavisor の内部の動きに依存しない。
- **SSL を `require` にするか `verify-full` にするか**: `require` は盗聴は防ぐが、なりすましは防がない。`verify-full` は CA 証明書の同梱が要る。

## 未確認のまま残った点（dev で確かめられるもの）

- Supabase の共有プーラーで、transaction mode の名前付き prepared statement の機能フラグが有効かどうか（現在のドキュメントは「非対応」）。
- pgx の `exec` モードで、Supavisor の transaction mode に対してクエリ・トランザクション・Batch・CopyFrom が動くか（Supabase に Go / pgx の公式の記述はない）。
- Supavisor 経由の接続で、`sekirepo_api` のロールに付けた `search_path = app` が効くか（`show search_path`）。
- 無料プラン（Nano）の Supavisor のプールの大きさの既定値（ダッシュボードの Database Settings で見られるはず）。
- Supavisor がアイドルのクライアント接続を切るまでの時間と、Lambda の凍結が長かったあとの最初のクエリの挙動。
- Supabase の CA 証明書で共有プーラーのホスト名を `verify-full` で検証できるか。
- ローカルのプーラーの中身（PgBouncer か Supavisor か）とユーザー名の形式。

# Go から Supabase の Postgres への接続の調査

Type: research
Status: resolved（2026-10-26）
Blocked by:

## Question

Lambda の Go から、Supavisor の transaction mode（6543 番、IPv4）経由で Supabase の Postgres に接続するときの事実を集める。

- transaction mode で使えないもの（prepared statement、セッション単位の設定など）と、pgx で避ける設定（`QueryExecModeSimpleProtocol` など）
- DB アクセスの書き方の候補（sqlc、pgx を直接、軽いクエリビルダー、ORM）と、それぞれが transaction mode で問題なく動くか
- Lambda で接続を使い回す方法（ハンドラーの外でプールを作る、プールの大きさ）と、無料プランの接続数の上限
- 専用ロール `sekirepo_api` で接続するときの注意（ADR 0008）と、ローカル（`supabase start`）との接続先の切り替え

申し送り元：[データストアと認証基盤の選定](../../seki-repo-replace/issues/06-datastore-auth-selection.md)、[Data API の封鎖と DB ロールの権限](../../data-model/issues/06-data-api-and-db-roles.md)

## Answer

transaction mode で動くかどうかは「pgx の実行モード」1 か所で決まり、sqlc・pgx 直接・クエリビルダー・ORM のどれを選んでも差はつかない。pgx を `exec` にし、プールは `main` で 1 回だけ `MaxConns = 1` で作るのが、pgx・Supabase・AWS の公式の勧めと合う。

- transaction mode では prepared statement、`SET`、セッション単位の advisory lock、`LISTEN`/`NOTIFY`、一時テーブル、`WITH HOLD` カーソル、パイプラインが使えない（トランザクション内の `SET LOCAL` などは使える）。
- pgx の既定（`cache_statement`）は使えない。pgx は `QueryExecModeExec`（`default_query_exec_mode=exec`）を第一に勧め、`simple_protocol` は次の手、`describe_exec` は使うなとしている。Batch・CopyFrom はトランザクションの中で使うのが安全側（Supavisor での動作は未確認）。
- sqlc（`sql_package: pgx/v5`）は prepared statement を自分で作らないので、pgx の設定に従う。GORM・Bun にも暗黙の prepared statement を止める公式の設定がある。違いが出るのは検索の SQL の書きやすさとテストのしやすさで、これは「DB アクセスの方式」で決める。
- Lambda の 1 実行環境は同時に 1 リクエストだけ処理するので `MaxConns = 1` で足りる（pgxpool の既定は 4 以上）。プールは作った時点では接続しない。
- 無料プラン（Nano）は Postgres の最大接続 60、プーラーのクライアント 200。Lambda の同時実行数がそのままクライアント数になるので、200 を超えないよう予約された同時実行数（無料）で上限をかけるかが論点。Supavisor のプールの大きさの既定値（Micro は 15）は Nano については未確認。
- `sekirepo_api` のユーザー名は `sekirepo_api.<ref>`。ロールに付けた `search_path = app` が Supavisor 経由で効くかは未確認なので、dev で `show search_path` を確かめるか、SQL を `app.` 付きで書く。`sslmode=require` はなりすましを防がない（`verify-full` には CA 証明書の同梱が要る）。
- ローカルは `127.0.0.1:54322` に直接、ユーザー名は `sekirepo_api`、DB の SSL が off なので `sslmode=disable`。接続文字列を環境変数 1 つで切り替え、ローカルでも `exec` を指定しておくと dev との差が小さくなる。

詳細：[Go から Supabase の Postgres への接続の調査](../../../docs/research/go-postgres-connection.md)

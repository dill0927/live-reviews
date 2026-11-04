# DB アクセスの方式

Type: grilling
Status: resolved
Blocked by: 02

## Question

Go から DB にアクセスする書き方（sqlc、pgx を直接など）を決める。transaction mode での制約、検索の SQL（部分一致・期間・会場の平均）の書きやすさ、テストのしやすさで比べる。データモデルのマップで「バックエンドのマップで決める」とした論点。

## Resolution（2026-10-26）

### 決めたこと
- **書き方は sqlc（`sql_package: pgx/v5`）**。SQL は `.sql` ファイルに書き、`sqlc generate` で型付きの Go の関数を作る。pgx は `default_query_exec_mode=exec` にする（transaction mode への対応はこの 1 か所）。理由：SQL がそのまま残るので psql に貼って `EXPLAIN` で確かめられる。列名や型の誤りが生成時にわかる。動的な条件が要るのは検索の 1 本だけ。oapi-codegen と同じ「書いて生成する」流れで `make gen` にまとめられる。pgx を直接使う書き方は列名の誤りに実行まで気づけず、Squirrel は最終的な SQL が見えにくく、機能追加も止まっている。
- **任意の条件は `sqlc.narg` で書く**。`(sqlc.narg('venue_id')::uuid is null or venue_id = sqlc.narg('venue_id'))` の形で、検索を 1 本の SQL にまとめる。`venue_id` を指定したときにインデックスが使われるかは、縦切りで `EXPLAIN` を見て確かめる。
- **テーブルはいつも `app.` 付きで書く**。`search_path` が Supavisor 経由で効くかに頼らない。dev での `show search_path` は、縦切り 1 で念のため確かめる。
- **部分一致は NFKC にそろえて小文字にし、`like` で比べる**。Go で検索語をそろえ、`%`・`_`・`\` をエスケープする。SQL 側でも列を `lower(normalize(col, NFKC))` に通してから比べる。読み仮名（`kana`）との比較では、Go で検索語をひらがなにする。インデックスを使わない（シーケンシャルスキャン）ので、列を毎回変換しても費用はほぼ変わらない。
- **sqlc は `supabase/migrations/` をそのまま読む**（`backend/sqlc.yaml` から `../supabase/migrations`。sqlc は設定ファイルからの相対パスしか受け付けない）。`pg_dump` で書き出す方式は、書き出し忘れでずれる原因になるため使わない。
- **生成する型は `uuid.UUID`（`github.com/google/uuid`）・`*string`・`time.Time`**。`overrides` と `emit_pointers_for_null_types: true` で設定する。ハンドラーと業務ロジックが pgx の型（`pgtype.*`）を知らずに済み、oapi-codegen の型とも変換なしでつながる。

### 確かめたこと（sqlc v1.31.1 を作業用のディレクトリで実行）
- 今のマイグレーション（`grant`・`policy`・`cron.schedule` を含む）を、エラーなしで読めた。
- `narg` を使った検索の SQL から、`ListSeatReports(ctx, ListSeatReportsParams{VenueID *uuid.UUID, SeatNumber *string, PageSize int32})` が生成された。
- `timestamptz` を上書きする設定は、`db_type: pg_catalog.timestamptz` では効かず、`db_type: timestamptz` で効いた。`date` も `time.Time` に上書きした。

```yaml
# 試した設定（gen.go の部分）
sql_package: pgx/v5
emit_pointers_for_null_types: true
overrides:
  - db_type: uuid
    go_type: github.com/google/uuid.UUID
  - db_type: uuid
    nullable: true
    go_type: { import: github.com/google/uuid, type: UUID, pointer: true }
  - db_type: timestamptz
    go_type: time.Time
  - db_type: date
    go_type: time.Time
```

### 書いたもの
- このチケットのみ。ADR は書かない（sqlc の SQL は pgx を直接使う形に移しやすく、元に戻しにくい判断ではない）。

### 申し送り
- [Go のディレクトリとレイヤー構成](11-go-layout.md)へ：`.sql` と生成コードの置き場所、`make gen` に `sqlc generate` を入れること、sqlc のバージョンの固定方法、トランザクション（投稿・画像・`post_logs` をまとめる処理）をどの層で張るか。
- [Go のテスト戦略](19-go-test-strategy.md)へ：生成した関数を、ローカルの Supabase に対してどうテストするか。

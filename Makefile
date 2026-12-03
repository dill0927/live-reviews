.PHONY: dev test db-reset db-test

LOCAL_DB_URL := postgresql://postgres:postgres@127.0.0.1:54322/postgres

# フロントの開発サーバーを起動する（http://localhost:3000）
dev:
	npm --prefix frontend run dev

# テストを流す（Go の API ができたら、先頭に go test ./... を足す）
test:
	npm --prefix frontend test

# ローカルの Supabase の DB を作り直す（事前に supabase start が必要）
# sekirepo_api のパスワードはローカル専用の固定値（秘密ではない）
db-reset:
	supabase db reset
	psql "$(LOCAL_DB_URL)" -c "alter role sekirepo_api password 'local-only'"

# supabase/tests の pgTAP のテストを流す
db-test:
	supabase test db

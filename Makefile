.PHONY: dev test test-frontend lint-frontend build-frontend build-storybook db-reset db-test

LOCAL_DB_URL := postgresql://postgres:postgres@127.0.0.1:54322/postgres

# フロントの開発サーバーを起動する（http://localhost:3000）
dev:
	npm --prefix frontend run dev

# テストを流す（Go の API ができたら、先頭に test-go を足す）
test: test-frontend

# CI（.github/workflows/ci.yml）も、以下の領域ごとのターゲットを呼ぶ

# フロントの型チェックと単体テスト（next typegen && tsc --noEmit && vitest run）
# next typegen は LayoutProps などの型を .next/types に作る（CI には .next がないため）
test-frontend:
	npm --prefix frontend test

lint-frontend:
	npm --prefix frontend run lint

# ビルドが通るかの確認（成果物は frontend/.next）
build-frontend:
	npm --prefix frontend run build

# Storybook のビルド（成果物は frontend/storybook-static）
build-storybook:
	npm --prefix frontend run build-storybook

# ローカルの Supabase の DB を作り直す（事前に supabase start が必要）
# sekirepo_api のパスワードはローカル専用の固定値（秘密ではない）
db-reset:
	supabase db reset
	psql "$(LOCAL_DB_URL)" -c "alter role sekirepo_api password 'local-only'"

# supabase/tests の pgTAP のテストを流す
db-test:
	supabase test db

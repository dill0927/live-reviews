# Storybook を入れるか

Type: grilling
Status: open
Blocked by: 06

## Question

共通の部品を単体で見たり確かめたりするために、Storybook を入れるかを決める。

- 入れる利点（部品を状態ごとに並べて見られる、アクセシビリティのチェックのアドオン、ポートフォリオでの見せ方）と、手間（設定、Next.js 16・Tailwind v4 との相性、依存の多さ）
- 入れないなら、部品の見た目をどこで確かめるか（試作ページ、実際の画面、Vitest のブラウザモードなど）
- 入れるなら：ストーリーを書く範囲（共通の部品だけか、画面の部品もか）、play functions をテストとして使うか（[フロントのテスト方針](../../frontend/issues/09-frontend-test-strategy.md) の Vitest との役割分担）、公開するか（無料で置ける場所）

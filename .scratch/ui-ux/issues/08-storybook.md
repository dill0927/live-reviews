# Storybook を入れるか

Type: grilling
Status: resolved（2026-12-04）
Blocked by: 06

## Question

共通の部品を単体で見たり確かめたりするために、Storybook を入れるかを決める。

- 入れる利点（部品を状態ごとに並べて見られる、アクセシビリティのチェックのアドオン、ポートフォリオでの見せ方）と、手間（設定、Next.js 16・CSS Modules との相性、依存の多さ）
- 入れないなら、部品の見た目をどこで確かめるか（試作ページ、実際の画面、Vitest のブラウザモードなど）
- 入れるなら：ストーリーを書く範囲（共通の部品だけか、画面の部品もか）、play functions をテストとして使うか（[フロントのテスト方針](../../frontend/issues/09-frontend-test-strategy.md) の Vitest との役割分担）、公開するか（無料で置ける場所）

## Answer

調べた事実は [storybook.md](../../../docs/research/storybook.md) にある。

### 決めたこと

- **Storybook を入れる**。版は **10.6.8**、フレームワークは **`@storybook/nextjs-vite`**（公式の推奨。Webpack 版は 11 で非推奨）。`frontend/` の devDependencies に入れる。11 系は 11.0.0 が 2026-12-01 に出たばかりなので、2 週間ルールで見送る。
  - 目的は 2 つ。(1) 部品を状態ごと（通常・無効・エラー・長い文字・ダーク）に並べて見た目を確かめる、(2) 画面やデータがなくても部品を作り始められる作業台にする。a11y のチェックとポートフォリオはおまけ。
  - 理由：このマップの部品は、ダークモード・4 軸の色・吹き出しのカードのように、状態や配色で見え方が変わるものが多い。並べて比べる仕組み（args・ツールバーでのテーマの切り替え）を自分で書くより、Storybook に任せたほうが早く始められる。固定費はかからない。
  - 比べた相手は、開発のときだけ開ける見本のページ（`app/dev/components/page.tsx` など）。依存は増えないが、状態を並べる仕組みとダークの切り替えを自分で書くことになり、数が増えると散らかりやすい。
- **Next.js 16 で動くかは、入れたときに最初に確かめる**。peer 依存の範囲には Next 16・React 19・Vite 8 が入るが、動かした公式の記録はない。動かなければ、上の見本のページに切り替える。
- **ストーリーは共通の部品だけ**に書く（ボタン・カード・タグ・評価の表示・スイッチ・ダイアログなど、「[トークンと共通の部品の実装](09-tokens-and-components-impl.md)」で作るもの）。部品の隣に `*.stories.tsx` で置く。画面の部品（`features/*`）には書かない。データの取得や `next/navigation` のモックが要り、縦切りの実際の画面と E2E で確かめられるため。
- **Vitest アドオンと play functions はテストに使わない**。Vitest アドオンは Browser Mode（Playwright の Chromium）が前提で、[フロントのテスト方針](../../frontend/issues/09-frontend-test-strategy.md)の「jsdom で動かし、Browser Mode は使わない」とぶつかる。axe はすでに `vitest-axe` で共通の部品のテストに入れるので、二重にもなる。テストは今までどおり Vitest＋jsdom＋`vitest-axe` で書き、Storybook は見るための道具と割り切る。
  - a11y アドオンは入れ、`parameters.a11y.test: 'todo'`（警告だけでテストは落とさない）にして作業中の目安にする。
- **今は公開しない**。ローカルで見るだけにする。GitHub Pages などへの公開はビルドと公開のワークフローが要るので、CI/CD のマップへ申し送る。

### 他のチケットへ

- 「[トークンと共通の部品の実装](09-tokens-and-components-impl.md)」：Storybook の補足を書き足した（版、最初に動作を確かめること、ストーリーの範囲、ダークの切り替え、a11y アドオンの設定）。
- メタマップの CI/CD の霧に、Storybook の公開を申し送った。
- フロントのテスト方針は変えない。CONTEXT.md も変えない（新しい用語はない）。ADR は作らない（devDependencies だけで、後から外しやすいため）。

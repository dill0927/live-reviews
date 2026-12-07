# UI の部品は Base UI を直接使い、shadcn/ui は見本として読むだけにする

共通の部品の動き・キーボード操作・読み上げは Base UI（`@base-ui/react`）に任せ、パッケージとして直接入れる。shadcn/ui は CLI も `components.json` も入れず、部品を書くときにソースを読んで、自分のトークンで書き直して置く。

shadcn/ui は部品のコードをコピーする方式なので、書き換えられる幅は Base UI を直接使うのと変わらない。差は手間にある。このサービスは見た目を全部作り直す（吹き出しの形のカード、枠線のボタン・検索欄・チップ）ため、shadcn の初期の見た目を消してから書く作業と、shadcn 流のトークンの名前（`background`・`primary` など）への合わせが部品ごとに入る。直接使えば、トークンの名前を意味から自由に決められ、何をライブラリに任せて何を自分で書いたかもはっきりする（学習も兼ねるため）。

調査：`docs/research/ui-libraries.md`・`docs/research/ui-library.md`。決めたチケット：`.scratch/ui-ux/issues/06-ui-library-decision.md`。

## Considered Options

- **shadcn/ui の Base UI 版**：2026-07 から shadcn の既定。トークンの型・ダークモードの手順・`Field` がそろうが、上の手間がかかる。`style`・`baseColor` は初期化後に変えられない。
- **React Aria Components（直接、または shadcn の aria 版）**：日付・ファイル選択・並べ替えまで部品がある。Toast が `UNSTABLE_`、配布物に `'use client'` がない、公式の Next.js 手順（`headers()` でロケールを読む）が Cache Components とぶつかる。
- **Radix**：コンボボックスとドロワーがない（shadcn の Radix 版でもコンボボックスは Base UI、ドロワーは保守の止まった vaul）。

## Consequences

- 日付の入力・ファイル選択・並べ替えの部品は Base UI にないので、ブラウザ標準の入力（`<input type="date" max>`・`<input type="file">`）と自前のボタンで作る。
- 日本語 IME のコンボボックスには Base UI の未解決の不具合（#5574）がある。実機で確かめ、問題があればコンボボックスだけ差し替える。
- shadcn の部品の直しは自動では入らない。写した部品を直したいときは、shadcn のソースを読み直す。

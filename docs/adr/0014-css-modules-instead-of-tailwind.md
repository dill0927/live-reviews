# 部品の見た目は Tailwind をやめて CSS Modules で書く

部品ごとに `*.module.css` を置き、ふつうの CSS で書く。デザイントークンは `src/styles/tokens/`（`primitive.css` と `semantic.css`）の CSS 変数で持ち、Tailwind の `@theme` は使わない。Tailwind は `frontend/` から外す。

Tailwind は比べて選んだものではなく、旧 `frontend/` も新しい `frontend/` も `create-next-app` の既定で入っていた。このサービスの見た目は、吹き出しの形のカード（しっぽを `::before`・`::after` で描く）、水玉の背景、シール風の影など、ユーティリティのクラスに収めにくいものが多い。また、レイアウトの指定がクラス名の列に埋もれると、読み書きしにくい。CSS Modules なら、CSS をそのまま読み書きできる。Base UI の部品の状態も、`.trigger[data-open]` と属性セレクタで書ける。Next.js が最初から対応しているので、足す道具もない。

決めたチケット：`.scratch/ui-ux/issues/07-tokens-and-dark-mode.md`。

## Considered Options

- **Tailwind v4 を続ける**：小さな部品は速く書ける。shadcn/ui のソースがそのまま読める。トークンは `@theme` で公開できる。上の凝った見た目と、レイアウトの読みにくさが合わない。

## Consequences

- 部品ごとに CSS のファイルが 1 つ増え、クラスの名前を考える手間がある。
- shadcn/ui のソース（Tailwind で書かれている）を見本にするときは、CSS に読み替えて書く。
- 部品からはトークンの CSS 変数を `var(--color-text)` などで参照する。生の値（`primitive.css`）は直接参照しない。

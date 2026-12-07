<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## 対応ブラウザ

CSS の `light-dark()` が使えるブラウザ（Safari 17.5 以降・Chrome と Edge 123 以降・Firefox 120 以降）。トークンの色を `light-dark()` で持っているので、これより古いブラウザでは色が付かない。2026-12-07 に、ダークの値を 2 か所に書き写すより、古い Safari（17.4 以前）を切り捨てるほうを選んだ（`DESIGN.md` の「テーマ」）。

## 見た目

トークンと部品の書き方の正本は `DESIGN.md`。部品からは `src/styles/tokens/semantic.css` の意味のトークンだけを参照する。

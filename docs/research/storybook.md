# Storybook と Next.js 16 の相性

- 調査日: 2026-12-04
- 問い: [Storybook を入れるか](../../.scratch/ui-ux/issues/08-storybook.md) の判断に要る事実（版、Next.js 16 との相性、Vitest との組み合わせ、a11y、公開先、依存の規模、Server Component）
- 前提構成: `frontend/` は Next.js 16.4.6（App Router・Cache Components）、React 19.3.0、Vite 8.3.8、Vitest 5.1.1（jsdom）。見た目は CSS Modules、UI は `@base-ui/react` 1.9.0
- 根拠: 一次情報（storybook.js.org の公式ドキュメント、GitHub の storybookjs/storybook のリリース・issue、npm レジストリ）。Chromatic の料金だけは Chromatic 自身のページ
- 実際に Storybook を入れて動かしてはいない。確かめられなかったことは「未確認」と書いた

## 要約

1. 最新は 11.0.2（2026-12-03）。11.0.0 は 2026-12-01 に出たばかり。2 週間ルールで使える最新は **10.6.8**（2026-11-20。ちょうど 14 日前で境目。余裕を持つなら 10.6.7〈11-10〉）。
2. Next.js では **`@storybook/nextjs-vite` が公式の推奨**。Webpack 版の `@storybook/nextjs` は 11.0.0 で非推奨（#36193）。
3. 10.6.8 の peer 依存は next `^14.1||^15||^16`、vite `^5〜^8`、react `^19.0.0` を含む。11.0.2 は typescript `^5.9||^6||^7` も peer 依存になった。範囲の上では今の構成に合うが、React 19.3・Vite 8 で動かした公式の記録は見つからなかった（未確認）。Cache Components への言及もない。
4. nextjs-vite では、CSS Modules は「そのまま動く」、`next/font/google` は「設定なしで対応」（`next/font/local` は一部のオプションが使えない）、`next/image` は設定なしで使える、`next/navigation` はモック。App Router の部品では `parameters.nextjs.appDirectory: true` が要る（[nextjs-vite のドキュメント](https://storybook.js.org/docs/get-started/frameworks/nextjs-vite)）。
5. **Vitest アドオン（`@storybook/addon-vitest`）は Vitest の Browser Mode（Playwright の Chromium）が前提**（公式は「既定で browser mode を設定する」）。peer 依存に `@vitest/browser`・`@vitest/browser-playwright`（`^4||^5`）がある。jsdom で動かせるとは書かれていない（未確認）。既存のテストとは `test.projects` で分けて共存させる（[Vitest アドオン](https://storybook.js.org/docs/writing-tests/integrations/vitest-addon)）。jsdom で使う道として Portable Stories（`composeStories`）もある（[Portable Stories](https://storybook.js.org/docs/api/portable-stories/portable-stories-vitest)）。
6. a11y アドオンは axe-core で、既定のルールは WCAG 2.0/2.1 の A・AA とベストプラクティス。公式は「WCAG の問題の最大 57% を自動で見つける」としている。`parameters.a11y.test` は `'off'`・`'todo'`（警告だけ）・`'error'`（テストを落とす）（[アクセシビリティのテスト](https://storybook.js.org/docs/writing-tests/accessibility-testing)）。
7. 公開先は、公式に Chromatic（無料の公開サービスとして紹介）と GitHub Pages のワークフローの例がある（[公開](https://storybook.js.org/docs/sharing/publish-storybook)）。Chromatic の無料プランは月 5,000 スナップショット。GitHub Pages を無料で使える条件（リポジトリが公開かどうか）は未確認。
8. 依存の規模（10.6.8 系で `npm install --dry-run`）：今の 436 パッケージに、`storybook`・`@storybook/nextjs-vite`・`addon-a11y`・`addon-docs` で約 96 増える。`addon-vitest`・`@vitest/browser-playwright`・`playwright` も足すと約 113。Chromium 本体は別にダウンロードされる（容量は未確認）。
9. async の Server Component は、`features: { experimentalRSC: true }` で実験的に描ける。未解決の issue（#32650・#36840・#30317）があり、Cache Components と組み合わせて動くかの記述はない。

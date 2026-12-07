# UI ライブラリ（見た目のない部品の土台を含む）・アイコン・トーストの調査

- 調査日: 2026-12-03
- 問い: [UI ライブラリの調査](../../.scratch/ui-ux/issues/03-ui-library-research.md) の「Question」のすべての観点
- 前提構成: `frontend/` は Next.js 16.4 系（React 19.3、Turbopack、Cache Components 有効）、Tailwind v4、TypeScript。フォームは React Hook Form ＋ zod。テストは Vitest・Testing Library・jsdom・MSW。CSP は nonce なしの固定の値で、`script-src` と `style-src` に `'unsafe-inline'` を許す（[ADR 0012](../adr/0012-session-in-localstorage-and-static-csp.md)、例の値は [frontend-auth.md](./frontend-auth.md) の「例」）
- 根拠: 一次情報（各ライブラリの公式ドキュメント、GitHub のリポジトリ・リリース・CHANGELOG、npm レジストリ）。版と公開日は npm レジストリの `time` と `dist-tags.latest` を調査日に取得した。IME・CSP・`'use client'` まわりは、npm の tarball（配られている JS そのもの）を展開して該当箇所を読んだ（出典は unpkg の URL で示す。中身は npm の tarball と同じ）
- 「2 週間ルール」: このプロジェクトは公開から 2 週間以内の版を入れない。調査日 2026-12-03 の 2 週間前は **2026-11-19**。表の「2 週間以上たった最新版」は、2026-11-19 以前に公開された安定版のうち最も新しいもの
- 確かめられなかったことは「未確認」と書いた。実際のブラウザ・スクリーンリーダー・IME での動作は試していない（コードを読んだ結果と、公式ドキュメントの記述だけ）

## 要約

1. **shadcn/ui は 2026-07 から Base UI が既定**になった。Radix は非推奨ではなく引き続き対応、2026-07 には React Aria も「土台」に選べるようになった（`npx shadcn init --base base|radix|aria`）。shadcn/ui はパッケージではなく、CLI でコンポーネントのソースを自分のリポジトリにコピーして持つ方式。
2. **Radix Primitives はメンテナンスが続いている**（npm の `radix-ui` 1.8.1 が 2026-10-12、GitHub の最後のコミットが 2026-10-14）が、**コンボボックス・ドロワー・日付の入力の部品がない**。shadcn の Radix 版は、コンボボックスに **Base UI** を、ドロワーに **vaul**（README で「メンテナンスしていない」と宣言）を使っている。
3. **Base UI（`@base-ui/react`）は 2025-12 に 1.0、以後ほぼ毎月リリース**（最新 1.9.0、2026-10-09）。Radix の作者を含むチームが作っている。このサービスで要る部品のうち、ダイアログ・ドロワー（スワイプで閉じる）・コンボボックス／オートコンプリート・トースト・タブ・ラジオグループ・スライダーがある。**日付の入力・ファイル選択・並べ替えはない**。
4. **React Aria Components は部品が最も多い**（DatePicker の `maxValue`、FileTrigger・DropZone、GridList のキーボードでもできる並べ替え、2026-10 に追加された Sheet）。ただし Toast はまだ `UNSTABLE_`、公式の Next.js 手順はルートレイアウトで `headers()` を読む（そのまま写すとキャッシュと衝突する。後述）、モジュールに `'use client'` がなく自分で包む必要がある。
5. **日本語 IME**: コンボボックスで「変換確定の Enter で候補が選ばれてしまう」ことへの対策は、Base UI・React Aria・Ark UI（Zag.js）・Headless UI・cmdk のいずれもコードに入っている。**変換中は候補の絞り込みを止める**コードがはっきりあるのは Base UI だけ（Android は除外）。実機での確認はしていない。
6. **アイコン**: lucide-react は 1.0（2026-03）で `aria-hidden` が既定になった一方、**ブランドのアイコン（Google・X など）を削除した**。react-icons は 5.7.0（2026-06）でリリースは年 2 回程度、ブランドのアイコンを含む。**トースト**: sonner 2.0.8（2026-08）は 2.0.7 から約 1 年ぶりのリリース、react-hot-toast 2.6.1（2026-09）も年 1 回程度。shadcn の Base UI 版には Base UI の Toast を使う `toast` が 2026-07 に加わった。
7. **CSP**: どの候補も、ADR 0012 の CSP（`script-src`・`style-src` に `'unsafe-inline'`）で問題になる書き方は見つからなかった。`<style>` を後から差し込むもの（Radix の `react-remove-scroll`、sonner、react-hot-toast、vaul、Base UI の一部）、`<script>` をインラインで出すもの（next-themes、Base UI の一部・任意）、`style` 属性を使うもの（ほぼすべて）はあるが、どれも `'unsafe-inline'` で許される。`eval`・`new Function` は見つからなかった。

---

## 1. 候補と版

### 1.1 調査日時点の版

| パッケージ | 調査日時点の最新版（公開日） | 2 週間以上たった最新版（公開日） | 出典 |
| --- | --- | --- | --- |
| `shadcn`（CLI） | 4.23.1（2026-11-25） | 4.23.0（2026-10-27） | https://registry.npmjs.org/shadcn |
| `radix-ui`（Radix Primitives の一括パッケージ） | 1.8.1（2026-10-12） | 1.8.1（同） | https://registry.npmjs.org/radix-ui |
| `@radix-ui/react-dialog`（個別パッケージの例） | 1.3.1（2026-10-12） | 1.3.1（同） | https://registry.npmjs.org/@radix-ui/react-dialog |
| `@base-ui/react` | 1.9.0（2026-10-09） | 1.9.0（同） | https://registry.npmjs.org/@base-ui/react |
| `react-aria-components` | **1.23.0（2026-12-02）** | **1.22.1（2026-10-09）** | https://registry.npmjs.org/react-aria-components |
| `react-aria`（フック） | 3.54.0（2026-12-02） | 3.53.1（2026-10-09） | https://registry.npmjs.org/react-aria |
| `@ark-ui/react` | 5.40.1（2026-11-23） | 5.40.0（2026-10-29） | https://registry.npmjs.org/@ark-ui/react |
| `@park-ui/cli` | 1.0.1（2025-11-20） | 1.0.1（同） | https://registry.npmjs.org/@park-ui/cli |
| `@headlessui/react` | 2.2.10（2026-04-07） | 2.2.10（同） | https://registry.npmjs.org/@headlessui/react |
| `@heroui/react`（参考） | 3.2.8（2026-11-22） | 3.2.7（2026-10-28） | https://registry.npmjs.org/@heroui/react |
| `lucide-react` | **1.87.0（2026-12-03）** | **1.75.0（2026-11-18）** | https://registry.npmjs.org/lucide-react |
| `react-icons` | 5.7.0（2026-06-30） | 5.7.0（同） | https://registry.npmjs.org/react-icons |
| `@tabler/icons-react`（参考） | 3.55.0（2026-12-01） | 3.52.0（2026-11-14） | https://registry.npmjs.org/@tabler/icons-react |
| `@phosphor-icons/react`（参考） | 2.1.10（2025-05-22） | 2.1.10（同） | https://registry.npmjs.org/@phosphor-icons/react |
| `sonner` | 2.0.8（2026-08-09） | 2.0.8（同） | https://registry.npmjs.org/sonner |
| `react-hot-toast` | 2.6.1（2026-09-16） | 2.6.1（同） | https://registry.npmjs.org/react-hot-toast |
| `vaul`（shadcn Radix 版のドロワー） | 1.1.2（2024-12-14） | 1.1.2（同） | https://registry.npmjs.org/vaul |
| `react-day-picker` / `@daypicker/react`（shadcn の Calendar） | 10.0.2（2026-09-30） | 10.0.2（同） | https://registry.npmjs.org/react-day-picker 、 https://registry.npmjs.org/@daypicker/react |
| `@dnd-kit/react`（並べ替え。参考） | 0.5.3（2026-10-31） | 0.5.3（同） | https://registry.npmjs.org/@dnd-kit/react |
| `@dnd-kit/sortable`（旧 API） | 10.0.0（2024-12-04） | 10.0.0（同） | https://registry.npmjs.org/@dnd-kit/sortable |
| `next-themes`（shadcn のダークモード手順） | 0.4.6（2025-03-11） | 0.4.6（同） | https://registry.npmjs.org/next-themes |
| `tailwindcss-react-aria-components` | 2.2.0（2026-06-18） | 2.2.0（同） | https://registry.npmjs.org/tailwindcss-react-aria-components |

- 太字は「最新版が公開 2 週間以内」で、入れるなら右の版になるもの。`react-aria-components` は 1.23.0 が調査日の前日に出たばかり。`@hookform/resolvers` も最新 7.0.10（2026-11-30）は 2 週間以内で、2 週間以上たった最新版は 7.0.7（2026-11-17）（https://registry.npmjs.org/@hookform/resolvers ）。
- すべての候補の peerDependencies は React 19 を含む（例: `@base-ui/react` は `react: ^17 || ^18 || ^19`、`radix-ui` は `^16.8 || … || ^19.0`、`react-aria-components` は `^16.8.0 || … || ^19.0.0-rc.1`、`@heroui/react` は `>=19.0.0`）。出典は上の各 npm の URL（`versions[<版>].peerDependencies`）。
- `@base-ui-components/react` は旧名で、npm で「Package was renamed to @base-ui/react」と非推奨になっている（https://registry.npmjs.org/@base-ui-components/react ）。

### 1.2 リリースの頻度と利用の多さ（メンテナンスの状況）

| ライブラリ | 2026 年の安定版リリース数（調査日まで） | 直近のリリース | 週間ダウンロード（2026-11-25〜12-01） |
| --- | --- | --- | --- |
| shadcn（CLI） | 61 | 2026-11-25 | —（CLI なので比較に向かない） |
| `@base-ui/react` | 10（ほぼ毎月 1 回のマイナー） | 2026-10-09 | 約 2,934 万 |
| `radix-ui` | 12 | 2026-10-12 | 約 2,682 万（個別の `@radix-ui/react-dialog` は約 9,314 万） |
| `react-aria-components` | 12（ほぼ毎月） | 2026-12-02 | 約 771 万 |
| `@ark-ui/react` | 21 | 2026-11-23 | 約 140 万 |
| `@headlessui/react` | 1 | 2026-04-07 | 約 912 万 |

出典: 各 npm レジストリの `time`、ダウンロード数は https://api.npmjs.org/downloads/point/last-week/<パッケージ名> 。

---

## 2. 各候補の現状

### 2.1 shadcn/ui（Base UI 版・Radix 版・React Aria 版）

**何か**: 部品のソースコード（`.tsx`）を CLI（`npx shadcn add dialog` など）で自分のリポジトリにコピーして持つ仕組み。npm パッケージとして部品を入れるのではない。見た目は Tailwind のクラスで書かれ、動きと ARIA は土台のライブラリ（Base UI・Radix・React Aria）に任せる。

- **土台の選択**: 2025-12 の `npx shadcn create` で Radix と Base UI を選べるようになり、2026-01 に Base UI 版のドキュメントがそろい、**2026-07-02 に Base UI が既定**になった。「Radix は非推奨ではない。すべての更新と新しい部品は両方に出す（Base UI にしかない部品を除く）」「新しく始めるなら Base UI を勧める」と書かれている。Radix を選ぶなら `npx shadcn init -b radix`。
  出典: https://github.com/shadcn-ui/ui/blob/main/apps/v4/content/docs/changelog/2025-12-shadcn-create.mdx 、 https://github.com/shadcn-ui/ui/blob/main/apps/v4/content/docs/changelog/2026-01-base-ui.mdx 、 https://github.com/shadcn-ui/ui/blob/main/apps/v4/content/docs/changelog/2026-07-base-ui-default.mdx
- **React Aria 版**: 2026-07-17 に「第一級の土台」として追加（`npx shadcn@latest init --base aria`）。CLI の `--base` は `base, radix, aria` の 3 つ。
  出典: https://github.com/shadcn-ui/ui/blob/main/apps/v4/content/docs/changelog/2026-07-react-aria.mdx 、 https://ui.shadcn.com/docs/cli
- **土台ごとの実際の依存**（GitHub の registry のソースの import を確認）:

  | 部品 | Radix 版 | Base UI 版 | React Aria 版 |
  | --- | --- | --- | --- |
  | Dialog | `radix-ui` | `@base-ui/react/dialog` | `react-aria-components` |
  | Combobox | **`@base-ui/react`**（Radix にないため） | `@base-ui/react` | `react-aria-components` |
  | Drawer | **`vaul`** | `@base-ui/react/drawer` | **`@base-ui/react/drawer`** |
  | Calendar | `react-day-picker` | `react-day-picker` | `react-aria-components` |
  | Toast | `sonner` だけ | `sonner` と Base UI の `toast` の両方 | `sonner` だけ |

  出典: https://github.com/shadcn-ui/ui/tree/main/apps/v4/registry/bases （`radix/ui/combobox.tsx`、`radix/ui/drawer.tsx`、`base/ui/toast.tsx`、`aria/ui/drawer.tsx`、`aria/ui/calendar.tsx` など）。つまり **Radix 版を選んでもコンボボックスには Base UI が入り、ドロワーにはメンテナンスされていない vaul が入る**。
- **React 19・Tailwind v4**: Tailwind v4 と React 19 に全部品が対応（`forwardRef` の削除、各部品に `data-slot` 属性、色は OKLCH、アニメーションは `tw-animate-css`）。`components.json` の `tailwind.config` は v4 では空にする。
  出典: https://ui.shadcn.com/docs/tailwind-v4 、 https://ui.shadcn.com/docs/components-json
- **Server Components**: `components.json` の `rsc: true` で、CLI がクライアント部品に `"use client"` を付ける。
  出典: https://ui.shadcn.com/docs/components-json
- **その他の最近の変更**: 2026-09 から部品は `cn` を `cn` パッケージ（`clsx` + `tailwind-merge` の置き換え）から import する。2026-02 から Radix 版は個別の `@radix-ui/react-*` ではなく一括の `radix-ui` を使う。
  出典: https://github.com/shadcn-ui/ui/blob/main/apps/v4/content/docs/changelog/2026-09-cn.mdx 、 https://github.com/shadcn-ui/ui/blob/main/apps/v4/content/docs/changelog/2026-02-radix-ui.mdx

### 2.2 Radix Primitives

- 作り手は WorkOS（サイトに「Made by WorkOS」）。
- **リリースは続いている**: 公式の Releases ページの最後の記載は 2026-07-20（Dialog の ARIA 参照の修正、Popper の inline style の上書きの修正、`radix-ui/accordion` のようなサブパスの追加など）。npm ではその後も `radix-ui` 1.7.0（2026-10-05）、1.8.0・1.8.1（2026-10-12）が出ており、GitHub の最後のコミットは 2026-10-14（iOS Safari でオーバーレイのタップで閉じない問題の修正など）。Releases ページが npm より遅れている点は確認できたが、1.7.0・1.8.x の変更内容は Releases ページに載っておらず**未確認**。
  出典: https://www.radix-ui.com/primitives/docs/overview/releases 、 https://github.com/radix-ui/primitives/commits/main 、 https://registry.npmjs.org/radix-ui
- 2026 年の公式ブログの記事はない（ブログの最新は 2024-03-23 の Radix Themes 3.0）。「今後の計画」を述べた公式の文書は見つからなかった（**未確認**）。
  出典: https://www.radix-ui.com/blog
- shadcn は「Radix は成熟していて、自分たちも本番で使い続け、移行しない」と書いている（上の 2026-07 の changelog）。
- **部品**: Accordion、Alert Dialog、Dialog、Dropdown Menu、Popover、Radio Group、Select、Slider、Tabs、Toast、Toggle Group、Tooltip、One-Time Password Field（Preview）など。**Combobox・Drawer・日付の入力・ファイル選択はない**。
  出典: https://www.radix-ui.com/primitives/docs/overview/releases （ページの目次）
- 配られる JS は先頭に `"use client"` が付いている（`@radix-ui/react-dialog@1.3.1` の `dist/index.mjs`）。出典: https://unpkg.com/@radix-ui/react-dialog@1.3.1/dist/index.mjs

### 2.3 Base UI

- 「Radix、Material UI、Floating UI の作者たちによる、見た目のない React 部品のライブラリ」。チームに Colm Tuite（Radix の共同作者）など 7 名。MUI のリポジトリ（`mui/base-ui`）で開発。
  出典: https://base-ui.com/react/overview/about.md 、 https://github.com/mui/base-ui
- **版の歩み**: 1.0.0 が 2025-12-11。以後 1.1.0（2026-01-15）〜1.9.0（2026-10-09）とほぼ毎月マイナー版。
  出典: https://base-ui.com/llms.txt （Releases の一覧）、 https://base-ui.com/react/overview/releases/v1-9-0.md
- **Tailwind v4**: 公式ドキュメントの Tailwind の例は v4 で書かれている。出典: https://base-ui.com/llms.txt
- **Server Components**: 部品のファイルの先頭に `'use client'` がある（例 `slider/root/SliderRoot.mjs`）。出典: https://unpkg.com/@base-ui/react@1.9.0/slider/root/SliderRoot.mjs
- **部品**: Accordion、Alert Dialog、Autocomplete、Checkbox、Combobox、Dialog、**Drawer（スワイプで閉じる・スナップポイント）**、Field・Fieldset・Form、Menu、Number Field、OTP Field、Popover、Radio Group、Select、Slider、Tabs、**Toast**、Toggle Group、Tooltip など。**日付の入力・ファイル選択はない**。
  出典: https://base-ui.com/llms.txt
- 1.9.0 でもドロワーの iOS・仮想キーボードまわりの修正が多数入っている（「iOS 27 でのフォーカス時のスクロール」「Chrome on iOS のキーボードの余白」など）。出典: https://base-ui.com/react/overview/releases/v1-9-0.md
- 1.9.0 の peerDependencies に `date-fns`・`@date-fns/tz` が「任意」で入っているが、どの部品が使うかは公開ドキュメントで確認できなかった（**未確認**。日付の部品の準備と推測）。出典: https://registry.npmjs.org/@base-ui/react （`versions["1.9.0"].peerDependenciesMeta`）

### 2.4 React Aria Components（Adobe）

- Adobe の React Spectrum のリポジトリで開発。フック（`react-aria`）と、その上の部品（`react-aria-components`）がある。ほぼ毎月マイナー版（1.18.0〜1.23.0 が 2026-05〜12）。
  出典: https://registry.npmjs.org/react-aria-components 、 https://react-aria.adobe.com/llms.txt （Releases）
- **最近の追加**: 1.22.0（2026-10-08）で **Sheet**（画面の端から出る、スワイプできるオーバーレイ。「モバイルのシート」「ナビゲーションドロワー」向け）。1.23.0（2026-12-02）で ProgressList と Wizard。
  出典: https://react-aria.adobe.com/releases/v1-22-0.md 、 https://react-aria.adobe.com/releases/v1-23-0.md
- **部品**: ComboBox、Autocomplete、DatePicker・DateField・Calendar、Dialog・Modal・Popover、Sheet、RadioGroup、Slider、Tabs、**FileTrigger、DropZone**、**GridList（ドラッグ＆ドロップによる並べ替え）**、Toast（**`UNSTABLE_Toast` のまま**）など。
  出典: https://react-aria.adobe.com/llms.txt 、 https://react-aria.adobe.com/Toast.md
- **Tailwind v4**: 状態は `data-[selected]:` のような data 属性で書ける。`tailwindcss-react-aria-components` の 2.x が v4 用（CSS に `@plugin "tailwindcss-react-aria-components";`）。
  出典: https://react-aria.adobe.com/styling.md
- **Server Components の境目**: 配られる `dist/exports/*.mjs` は先頭で `import "client-only"` していて、`'use client'` はない。公式の Getting started の例も、自分のファイルの先頭に `'use client'` を書いて包む形。→ **Server Component から直接 import するとビルドエラーになり、自分で `'use client'` のラッパーを作る必要がある**（shadcn の React Aria 版はこのラッパーにあたる）。
  出典: https://unpkg.com/react-aria-components@1.22.1/dist/exports/Button.mjs 、 https://react-aria.adobe.com/getting-started.md
- **Next.js の手順とキャッシュの衝突**: 公式の Next.js（App Router）手順は「サーバーとクライアントのロケールをそろえる」ため、ルートレイアウトで `(await headers()).get('accept-language')` を読み、`I18nProvider` に渡す。`headers()` を読むとそのページは動的レンダリングになる（[nextjs-caching.md](./nextjs-caching.md)）。このサービスは日本語だけなので、`locale="ja-JP"` を固定で渡せば `headers()` は要らない（推測。動作は**未確認**）。ロケールの文字列を減らすプラグイン `@react-aria/optimize-locales-plugin` は Turbopack に対応（Next.js 15.4 以上）。
  出典: https://react-aria.adobe.com/frameworks.md
- **画面の読み上げのテスト**: VoiceOver（macOS の Safari・Chrome）、JAWS・NVDA（Windows の Firefox・Chrome）などで試していると明記。出典: https://react-aria.adobe.com/quality.md

### 2.5 Ark UI / Park UI

- **Ark UI**: Chakra UI のチームの、見た目のない部品のライブラリ。React・Solid・Svelte・Vue で同じ部品を出す。中身は Zag.js（状態機械）。2026 年は 21 回リリース。部品は最も多い部類で、Combobox、Date Picker、Date Input、Dialog、**Drawer**、**File Upload**、**Rating Group**、Radio Group、Slider、Tabs、Toast など。`6.0.0-next.0`（2026-10-06）が npm の `next` タグにあり、次のメジャー版を準備中。
  出典: https://ark-ui.com/llms.txt 、 https://ark-ui.com/llms-react.txt （Changelog）、 https://registry.npmjs.org/@ark-ui/react
- Tailwind では `data-state` などの属性で書く（Styling ガイドに「Styling with Tailwind CSS」の節）。React Hook Form との組み合わせ方も公式ガイドにある。出典: https://ark-ui.com/llms-react.txt
- 部品のファイルの先頭に `"use client"` がある（例 `dist/components/dialog/dialog-root.js`）。changelog に「`asChild` が Server Components の境目をまたぐと何も描かれない」不具合の修正もある。出典: https://unpkg.com/@ark-ui/react@5.40.0/dist/components/dialog/dialog-root.js 、 https://ark-ui.com/llms-react.txt
- **Park UI**: Ark UI の上に見た目を付けたもの（shadcn/ui に相当）。**Panda CSS が前提**（インストール手順の最初が「Panda のプロジェクトを用意する」）で、リポジトリに Tailwind 向けのファイルはない。→ **Tailwind v4 の構成には合わない**。CLI は 1.0.1（2025-11-20）から更新がなく、GitHub の最後のコミットは 2026-02-21。
  出典: https://github.com/chakra-ui/park-ui/blob/main/website/src/content/docs/installation.mdx 、 https://github.com/chakra-ui/park-ui/commits/main 、 https://registry.npmjs.org/@park-ui/cli

### 2.6 Headless UI（Tailwind Labs）

- 最新 2.2.10（2026-04-07）。2.2.9（2025-09-25）から約半年ぶり。GitHub の最後のコミットは 2026-04-13。**2026 年のリリースは 1 回だけ**。
  出典: https://github.com/tailwindlabs/headlessui/blob/main/packages/%40headlessui-react/CHANGELOG.md 、 https://github.com/tailwindlabs/headlessui/commits/main
- 部品: Button、Checkbox、Combobox、Dialog、Disclosure、Field・Fieldset、Input、Listbox、Menu、Popover、Radio Group、Select、Switch、Tabs、Textarea、Transition など（tarball の `dist/components` の一覧）。**ドロワー・トースト・スライダー・日付・ファイル選択はない**。
  出典: https://unpkg.com/browse/@headlessui/react@2.2.10/dist/components/
- 部品のファイルの先頭に `"use client"` がある。出典: https://unpkg.com/@headlessui/react@2.2.10/dist/components/dialog/dialog.js

### 2.7 ほかの候補（参考）

- **HeroUI v3**（`@heroui/react` 3.2.x）: peerDependencies が `react-aria-components ^1.22.1`・`tailwindcss >=4.0.0`・`react >=19.0.0`。React Aria の上に Tailwind v4 で見た目を付けた、**パッケージとして入れる**ライブラリ（コードは持たない）。出典: https://registry.npmjs.org/@heroui/react （`versions["3.2.8"].peerDependencies`）。ドキュメントは読んでいない（**未確認**）。
- **Mantine 9**（`@mantine/core` 9.8.x、peer `react ^19.2.0`）、**Chakra UI v3**（`@chakra-ui/react` 3.38.0、peer `@emotion/react >=11`）: どちらも自前のスタイルの仕組み（Chakra は Emotion で実行時に `<style>` を差し込む）を持ち、Tailwind を土台にしない。出典: https://registry.npmjs.org/@mantine/core 、 https://registry.npmjs.org/@chakra-ui/react 。Tailwind v4 で作る前提とずれるので、詳しくは調べていない。

---

## 3. 配り方の違いと、トークン・ダークモードの組み込み方

### 3.1 コードを持つか、パッケージで入れるか

| 方式 | 該当 | 中身 |
| --- | --- | --- |
| コードをコピーして持つ | shadcn/ui（Base UI・Radix・React Aria のどれでも） | 見た目（Tailwind のクラス）と部品の組み立ては自分のリポジトリの `.tsx`。動き・ARIA・フォーカス管理は土台のパッケージ（`@base-ui/react` など）に残り、こちらは npm で更新する |
| パッケージ（見た目なし） | Base UI、Radix、React Aria Components、Ark UI、Headless UI を直接使う | 見た目は全部自分で書く。部品の組み立て（ラベル・エラーの置き方など）も自分で決める |
| パッケージ（見た目あり） | HeroUI、Mantine、Chakra | 見た目もパッケージ側。上書きはテーマの仕組みで行う |

- shadcn/ui は「コードを持つ」ので、更新は自動では来ない。shadcn は土台の移行に codemod ではなく「スキル（AI エージェント向けの手順書）」を配り、1 部品ずつ移す方式を勧めている（理由は「自分で手を入れた部品を codemod は壊すから」）。
  出典: https://github.com/shadcn-ui/ui/blob/main/apps/v4/content/docs/changelog/2026-07-base-ui-default.mdx
- `components.json` の `style`（見た目のスタイル。`base-nova` など）と `tailwind.baseColor`、`tailwind.cssVariables` は**初期化後に変えられない**。出典: https://ui.shadcn.com/docs/components-json

### 3.2 トークン（CSS 変数）

- shadcn/ui は CSS 変数を勧め、`background`・`foreground`・`primary` などの意味のあるトークンを `:root` と `.dark` に置き、Tailwind v4 の `@theme inline` でユーティリティ（`bg-background` など）にする。新しいトークンも「`:root` と `.dark` に足して `@theme inline` で出す」。値は OKLCH。
  出典: https://ui.shadcn.com/docs/theming
- 見た目のないライブラリ（Base UI など）はトークンを持たない。部品の状態は data 属性（Base UI の `data-disabled`、Radix の `data-state`、React Aria の `data-selected` など）で出るので、Tailwind の `data-*:` で書く。トークンは自分で設計する。
  出典: https://base-ui.com/react/handbook/styling.md 、 https://react-aria.adobe.com/styling.md

### 3.3 ダークモード

- shadcn/ui の Next.js の手順は `next-themes` を入れ、`ThemeProvider`（`attribute="class"`、`defaultTheme="system"`）でルートを包み、`<html suppressHydrationWarning>` にする。CSS では `@custom-variant dark (&:is(.dark *));`。
  出典: https://ui.shadcn.com/docs/dark-mode/next 、 https://ui.shadcn.com/docs/theming
- Tailwind v4 の公式は、クラスで切り替えるなら `@custom-variant dark (&:where(.dark, .dark *));`、属性なら `[data-theme=dark]` の形を示している。OS の設定だけに従うなら何も書かなくてよい（既定は `prefers-color-scheme`）。
  出典: https://tailwindcss.com/docs/dark-mode
- `next-themes` は 0.4.6（2025-03-11）から更新がない。描画前にテーマを決めるため、インラインの `<script>` を `dangerouslySetInnerHTML` で出す（`nonce` も渡せる）。→ CSP は 8 章。
  出典: https://registry.npmjs.org/next-themes 、 https://unpkg.com/next-themes@0.4.6/dist/index.mjs

---

## 4. アクセシビリティ

### 4.1 部品が持ってくれる範囲

| 項目 | Base UI | Radix | React Aria | Ark UI | Headless UI |
| --- | --- | --- | --- | --- | --- |
| WAI-ARIA APG に従う（role・aria 属性） | ○ | ○ | ○ | ○（未確認：公式の宣言は読んでいない） | ○（未確認：同） |
| キーボード操作（矢印・Home/End・Enter・Esc） | ○ | ○ | ○ | ○ | ○ |
| フォーカス管理（開いたとき・閉じたとき） | ○。`initialFocus`・`finalFocus` で変更可 | ○ | ○ | ○ | ○ |
| フォーカスの見た目 | **自分で書く**（`:focus-visible`） | 自分で書く | 自分で書く（`data-focus-visible` 属性が付く） | 自分で書く | 自分で書く |
| ラベル・説明の関連付け | Field・Fieldset・Form | Label・Form | 部品の `<Label>` を自動で関連付け | Field | Field |
| 読み上げのテスト環境の明記 | 「幅広いスクリーンリーダーで試験」 | 「よく使われる支援技術で試験」 | VoiceOver・JAWS・NVDA などを列挙 | 未確認 | 未確認 |

出典: https://base-ui.com/react/overview/accessibility.md 、 https://www.radix-ui.com/primitives/docs/overview/accessibility 、 https://react-aria.adobe.com/quality.md

- どのライブラリも「色のコントラスト」「見えるフォーカス」「アイコンだけのボタンの `aria-label`」は使う側の責任としている（Base UI・React Aria の上記ページ）。

### 4.2 日本語 IME でのコンボボックスの挙動（コードを読んだ結果）

日本語入力では「変換を確定する Enter」が keydown として届く。これを「候補を選ぶ Enter」と取り違えると、変換を確定しただけで先頭の候補が選ばれてしまう。また、変換中のひらがな（例「のぎ」）で候補を絞り込むと、漢字の候補（「乃木坂46」）が一時的に消える。

| ライブラリ（読んだ版） | 変換中の Enter・矢印を無視するか | 変換中に候補を絞り込むか | 出典 |
| --- | --- | --- | --- |
| Base UI 1.9.0（Combobox・Autocomplete 共通の `ComboboxInput`） | 無視する。`event.which === 229` で判定（コメントに「Safari は `isComposing` を正しく扱わないので避ける」）。リストの矢印移動も同じ判定 | **絞り込まない**。`compositionstart`〜`compositionend` の間は値を外に伝えず、確定時にまとめて反映（「`Empty` が誤って出ないように」とコメント）。ただし **Android は除外**（Samsung のキーボードなどが常に変換中扱いになるため） | https://unpkg.com/@base-ui/react@1.9.0/combobox/input/ComboboxInput.mjs 、 https://unpkg.com/@base-ui/react@1.9.0/floating-ui-react/hooks/useListNavigation.mjs |
| React Aria（`react-aria` 3.53.1 の `useComboBox`） | 無視する。キー操作の仕組み（`useKeyboard`）が `nativeEvent.isComposing` のとき処理しない | 絞り込むと思われる（`useComboBox`・`react-stately` に変換中を区別するコードが見つからなかった。Autocomplete の `useAutocomplete` は変換中も `setInputValue` を呼ぶ）。Autocomplete（`useAutocomplete`）は `insertCompositionText` を前向きの入力として扱い、先頭の候補に仮のフォーカスを当てる処理が CJK 向けに入っている | https://unpkg.com/react-aria@3.53.1/dist/private/interactions/useKeyboard.mjs 、 https://unpkg.com/react-aria@3.53.1/dist/private/combobox/useComboBox.mjs 、 https://unpkg.com/react-aria@3.53.1/dist/private/autocomplete/useAutocomplete.mjs |
| Ark UI 5.40.0（`@zag-js/combobox` 1.47.0） | 無視する。`isComposing || keyCode === 229` で判定 | 絞り込みの扱いは読んでいない（**未確認**） | https://unpkg.com/@zag-js/combobox@1.47.0/dist/combobox.connect.mjs 、 https://unpkg.com/@zag-js/dom-query@1.47.0/dist/event.mjs |
| Headless UI 2.2.10 | 無視する。`compositionstart` で印を付け、`compositionend` の次のフレームで外す（Safari で Enter の keydown が `compositionend` の後に来る順番にも効く書き方） | 絞り込みは使う側（`onChange` で自分で絞る）なので使う側しだい | https://unpkg.com/@headlessui/react@2.2.10/dist/components/combobox/combobox.js |
| cmdk 1.1.1（旧 shadcn の Command） | 無視する。`isComposing || keyCode === 229` | — | https://unpkg.com/cmdk@1.1.1/dist/index.mjs |
| Radix | コンボボックスの部品がない | — | — |

- React Aria の `isComposing` だけの判定は、Base UI のコメントが指摘する Safari の挙動（確定の Enter で `isComposing` が false になる）に弱い可能性がある（推測）。**macOS・iOS の Safari と日本語 IME で、確定の Enter で候補が選ばれないかは実機で確かめる必要がある**（未確認）。
- 「アイドル」は候補から選ぶか新しく追加する、「公演名」は自由入力に候補を添える使い方になる。Base UI は「Combobox は自由入力を許さない。検索のような用途は Autocomplete」と書き分けている。React Aria の ComboBox は `allowsCustomValue` で一覧にない値を入れられる（既定では、フォーカスが外れると選んだ候補の文字に戻る）。
  出典: https://base-ui.com/react/components/combobox.md （Usage guidelines）、 https://react-aria.adobe.com/ComboBox.md
- shadcn/ui の `combobox` は Base UI の **Combobox**（自由入力なし）を包んだもので、Autocomplete の部品は shadcn にはない（部品の一覧に見当たらない）。出典: https://ui.shadcn.com/llms.txt

---

## 5. このサービスで要る部品の有無

| 要る部品 | shadcn（Base UI 版） | Radix | Base UI | React Aria | Ark UI | Headless UI |
| --- | --- | --- | --- | --- | --- | --- |
| ダイアログ | ○ Dialog・Alert Dialog | ○ | ○ | ○ Dialog・Modal | ○ | ○ |
| ドロワー（下から出るシート） | ○ Drawer（Base UI の Drawer） | ✕（shadcn は vaul） | ○ Drawer（スワイプ・スナップポイント） | ○ Sheet（1.22.0 で追加、新しい） | ○ Drawer | ✕ |
| コンボボックス（アイドル・公演名） | △ Combobox のみ（自由入力は Base UI の Autocomplete を自分で包む） | ✕ | ○ Combobox・Autocomplete | ○ ComboBox・Autocomplete | ○ Combobox | ○ Combobox |
| トースト | ○ `toast`（Base UI）・`sonner` | ○ Toast | ○ Toast（F6 で通知の領域へ移動） | △ `UNSTABLE_Toast` | ○ Toast | ✕ |
| タブ | ○ | ○ | ○ | ○ | ○ | ○ |
| 4 軸評価の入力 | ○ Radio Group・Slider・Toggle Group | ○ Radio Group・Slider | ○ Radio Group・Slider | ○ RadioGroup・Slider | ○ Rating Group（星）・Radio Group・Slider | ○ Radio Group（スライダーなし） |
| 日付の入力（参戦日、未来不可） | ○ Calendar・Date Picker（react-day-picker。`disabled={{ after: 今日 }}`） | ✕ | ✕ | ○ DatePicker（`maxValue`） | ○ Date Picker（`max`） | ✕ |
| ファイル選択 | ✕ | ✕ | ✕ | ○ FileTrigger・DropZone | ○ File Upload | ✕ |
| 並べ替え（レポ画像の順番） | ✕ | ✕ | ✕ | ○ GridList のドラッグ＆ドロップ（キーボードと読み上げにも対応） | ✕（未確認） | ✕ |

出典: 2 章の各ドキュメント、 https://base-ui.com/react/components/drawer.md 、 https://base-ui.com/react/components/toast.md 、 https://react-aria.adobe.com/DatePicker.md 、 https://react-aria.adobe.com/dnd.md 、 https://daypicker.dev/selections/disabling-dates 、 https://ark-ui.com/llms-react.txt

- **4 軸評価**: ラジオグループは「いくつかの決まった値から 1 つ」を選ぶ部品で、矢印キーで動き、読み上げでも「3/5 選択」のように伝わる。スライダーは連続した値向けで、スマホで 1〜5 のような少ない段階を正確に選ぶにはつまみが小さくなりやすい（推測）。4 軸を並べて入れるならラジオグループ（見た目は星やボタンにできる）が扱いやすいと考える（推測。試作で決める）。
- **日付**: 何も入れずに `<input type="date" max="今日">` を使う手もある（ブラウザの日付選択が出る。スマホでは OS の選択 UI になる）。部品を入れるなら、shadcn は react-day-picker（v10 からパッケージ名が `@daypicker/react` に。`react-day-picker` の名前も互換のため残る）。
  出典: https://daypicker.dev/llms.txt
- **画像の選択と並べ替え**: Base UI・Radix にはないので、`<input type="file">` と、並べ替えは「上へ・下へ」ボタン（キーボード・読み上げで操作しやすい）か `@dnd-kit/react`（0.5.3、1.0 前）を使う。dnd-kit の README はキーボード操作・ARIA 属性・読み上げ用の説明と live region を組み込みとしている。
  出典: https://github.com/clauderic/dnd-kit （README）、 https://registry.npmjs.org/@dnd-kit/react

---

## 6. React Hook Form との組み合わせ方

- どのライブラリも、**React Hook Form の `Controller`** で部品を「制御された入力」としてつなぐ形を公式で示している。`<input>` そのものを描く部品（Input・Textarea）は `register` でもつながる。
- **shadcn/ui**: `<Field>` 部品と `Controller`、`zodResolver` の組み合わせを公式ガイドで示す。エラー時は `<Field data-invalid>` と入力の `aria-invalid` を付ける。
  出典: https://ui.shadcn.com/docs/forms/react-hook-form
- **Base UI**: フォームの部品はブラウザの制約検証（constraint validation）を拡張していて、React Hook Form・TanStack Form と組み合わせられる。`Controller` の `ref` は Select などでは `inputRef` に渡す（隠れた `<input>` にフォーカスを戻せるように）。
  出典: https://base-ui.com/react/handbook/forms.md
- **React Aria**: `Controller` の `field` をそのまま渡し、`validationBehavior="aria"`（ブラウザの検証ではなく React Hook Form に任せる）、`isInvalid`、`errorMessage` を渡す。
  出典: https://react-aria.adobe.com/forms.md
- **Ark UI**: 単純な入力は `register`、それ以外は `Controller`。エラー時に React Hook Form が不正な入力にフォーカスを移せるよう、`ref` の渡し方の注意がある。
  出典: https://ark-ui.com/llms-react.txt （Forms の「React Hook Form」）
- zod は `@hookform/resolvers` の `zodResolver` で使う（peer は `zod ^3.25.0 || ^4.0.0`、`react-hook-form ^7.55.0`）。出典: https://registry.npmjs.org/@hookform/resolvers

---

## 7. アイコンとトースト

### 7.1 アイコン

| ライブラリ | 状況 | 組みで使われる先 | 出典 |
| --- | --- | --- | --- |
| lucide-react | 1.0.0 を 2026-03-23 に公開（直後に 1.0.1 で訂正）。以後ほぼ毎日リリース。**1.0 で `aria-hidden` を既定で付ける**ようにし、**ブランドのアイコンを削除**、Context Provider に対応。部品のファイルに `"use client"` がある | shadcn/ui の既定、Park UI、React Aria のドキュメントの例 | https://github.com/lucide-icons/lucide/releases/tag/1.0.1 、 https://unpkg.com/lucide-react@1.75.0/dist/esm/Icon.mjs |
| react-icons | 5.7.0（2026-06-30）。5.6.0（2026-03）・5.5.0（2025-02）と年 1〜2 回。6.0.0-beta.0（2026-08-12）あり。Font Awesome・Simple Icons などをまとめたもの（ブランドのアイコンもある）。`aria-hidden` を既定で付けるコードは見つからなかった。`React.createContext` がないとき（Server Component）は既定値で描くように書かれている | 今の `frontend/` | https://github.com/react-icons/react-icons/releases 、 https://unpkg.com/react-icons@5.7.0/lib/iconContext.mjs |
| Tabler・Phosphor・Hugeicons・Remix Icon | shadcn/create で選べるアイコン（registry に `icon-tabler`・`icon-phosphor`・`icon-hugeicons`・`icon-remixicon`・`icon-lucide`） | shadcn/ui | https://github.com/shadcn-ui/ui/tree/main/apps/v4/registry/icons |

- このサービスは SNS（Google・X）でのログインがあるので、ボタンにブランドのロゴを出すなら、lucide 1.x には無い。各社の公式のロゴ素材の SVG を自分で置くか、react-icons（Simple Icons など）を使うことになる（推測。各社のロゴの利用規定は**未確認**）。

### 7.2 トースト

| ライブラリ | 状況 | アクセシビリティ（コード） | 出典 |
| --- | --- | --- | --- |
| sonner | 2.0.8（2026-08-09）。その前の 2.0.7 は 2025-08-02 で、**約 1 年リリースがなかった**。週約 5,584 万ダウンロード。shadcn の 3 つの土台すべてに `sonner` の部品がある | 通知の領域に `aria-live="polite"`、閉じるボタンに `aria-label`、ホットキー（既定 Alt+T）で領域に移動 | https://registry.npmjs.org/sonner 、 https://unpkg.com/sonner@2.0.8/dist/index.mjs |
| react-hot-toast | 2.6.1（2026-09-16）。2.6.0（2025-08）から約 1 年。週約 473 万ダウンロード | 各トーストに `role="status"`・`aria-live="polite"` | https://registry.npmjs.org/react-hot-toast 、 https://unpkg.com/react-hot-toast@2.6.1/dist/index.mjs |
| Base UI Toast | Base UI 本体と一緒に毎月更新。shadcn の Base UI 版に `toast` として 2026-07-23 に追加（アクション・種類・Promise・積み重ね・スワイプで閉じる） | F6 で通知の領域に移り、もう一度 F6 で元の場所に戻る | https://base-ui.com/react/components/toast.md 、 https://github.com/shadcn-ui/ui/blob/main/apps/v4/content/docs/changelog/2026-07-toast.mdx |

- shadcn は 2025-02 の Tailwind v4 対応のとき、旧 `toast` 部品を非推奨にして sonner を勧めた。その後 2026-07 に、Base UI 版にだけ Base UI の Toast を使う新しい `toast` を加えた（sonner も残っている）。
  出典: https://ui.shadcn.com/docs/tailwind-v4 、上の 2026-07-toast の changelog

---

## 8. CSP（ADR 0012 の固定の CSP）で問題になる書き方

ADR 0012 の CSP は `script-src 'self' 'unsafe-inline'`、`style-src 'self' 'unsafe-inline'`（例の値は [frontend-auth.md](./frontend-auth.md)）。この CSP では、インラインの `<style>`・`style` 属性・インラインの `<script>` はどれも許される。

| ライブラリ | 書き方 | この CSP で | 出典 |
| --- | --- | --- | --- |
| Base UI | ScrollArea と Select（`alignItemWithTrigger`）がスクロールバーを消す `<style>` を出す。Tabs.Indicator と Slider.Thumb は、使う側が有効にしたとき（`renderBeforeHydration`）だけ、ハイドレーション前に位置を合わせるインラインの `<script>` を出す。`style` 属性も使う。`CSPProvider` で nonce を付けるか `<style>` を止められる | 問題なし | https://base-ui.com/react/utils/csp-provider.md 、 https://unpkg.com/@base-ui/react@1.9.0/internals/PrehydrationScript.mjs |
| Radix（Dialog など） | `react-remove-scroll` → `react-style-singleton` が `<style>` を `document.createElement('style')` で差し込む（nonce は `get-nonce` で付けられる） | 問題なし | https://unpkg.com/react-style-singleton@2.2.3/dist/es2015/singleton.js |
| sonner・vaul | 読み込み時に `<style>` を `<head>` に差し込む（`__insertCSS`） | 問題なし | https://unpkg.com/sonner@2.0.8/dist/index.mjs 、 https://unpkg.com/vaul@1.1.2/dist/index.mjs |
| react-hot-toast | goober（小さな CSS-in-JS）が `<style id="_goober">` を差し込む | 問題なし | https://unpkg.com/react-hot-toast@2.6.1/dist/index.mjs |
| next-themes | インラインの `<script>`（`dangerouslySetInnerHTML`） | 問題なし（`script-src 'unsafe-inline'` が要る） | https://unpkg.com/next-themes@0.4.6/dist/index.mjs |
| Ark UI（Zag.js）・React Aria・Headless UI | 位置合わせなどに `style` 属性 | 問題なし | 例 https://unpkg.com/@zag-js/combobox@1.47.0/dist/combobox.connect.mjs （`getPlacementStyles`） |
| Chakra UI（Emotion） | 実行時に `<style>` を差し込む | 問題なし（参考） | — |

- 上の表のパッケージ（Base UI 1.9.0、radix-ui 1.8.1、@radix-ui/react-dialog 1.3.1、react-aria 3.53.1、react-aria-components 1.22.1、@ark-ui/react 5.40.0、@headlessui/react 2.2.10、sonner、react-hot-toast、vaul、next-themes、lucide-react、react-icons）の配布物を `new Function(` と `eval(` で検索し、0 件だった（`'unsafe-eval'` は要らない）。依存の依存（Zag.js の各パッケージなど）までは調べていない（**未確認**）。
- 将来 `'unsafe-inline'` を外して nonce にする場合（ADR 0012 の「見直し」）、Base UI は `CSPProvider`、Radix は `get-nonce`、next-themes は `nonce` の props で対応できる。sonner・vaul・react-hot-toast は nonce を渡す仕組みをコードで見つけられなかった（**未確認**）。
- `style` 属性と CSP の関係: CSP の `style-src` は `<style>` と `style=""` の両方にかかり、サーバーで描いた HTML の `style` 属性は `style-src-attr` の対象、JS から `element.style` で設定するものは対象外（Base UI のドキュメントの説明）。出典: https://base-ui.com/react/utils/csp-provider.md

---

## 9. 比較表

| 観点 | shadcn/ui（Base UI 版） | shadcn/ui（Radix 版） | Base UI を直接 | React Aria Components（直接 or shadcn aria 版） | Ark UI | Headless UI |
| --- | --- | --- | --- | --- | --- | --- |
| 2 週間以上たった最新版 | CLI 4.23.0 ＋ `@base-ui/react` 1.9.0 | CLI 4.23.0 ＋ `radix-ui` 1.8.1（＋ Base UI・vaul） | 1.9.0 | 1.22.1 | 5.40.0 | 2.2.10 |
| 配り方 | コードを持つ | コードを持つ | パッケージ | パッケージ（shadcn ならコードを持つ） | パッケージ | パッケージ |
| 見た目・トークン | あり（CSS 変数・`@theme inline`・`.dark`） | あり（同） | なし | なし（shadcn ならあり） | なし（Park UI は Panda 前提） | なし |
| 更新の頻度（2026 年） | CLI 61 回、Base UI 10 回 | Radix 12 回 | 10 回 | 12 回 | 21 回 | 1 回 |
| `'use client'` | 部品のファイルに付く（CLI が付ける） | 同 | 配布物に付いている | **配布物に付いておらず `client-only`。自分で包む** | 付いている | 付いている |
| Next.js のキャッシュとの相性 | 問題なし（推測） | 問題なし（推測） | 問題なし（推測） | 公式手順の `headers()` は使わず `ja-JP` 固定にする必要（推測） | 問題なし（推測） | 問題なし（推測） |
| ドロワー | ○ | △ vaul（メンテナンスなし） | ○ | ○ Sheet（新しい） | ○ | ✕ |
| コンボボックス | △（自由入力は Autocomplete を自分で） | △（同。中身は Base UI） | ○ Combobox・Autocomplete | ○ | ○ | ○ |
| IME（確定の Enter・変換中の絞り込み） | ○・止める | ○・止める（Base UI） | ○・止める | ○（`isComposing` のみ）・絞り込む | ○・未確認 | ○・使う側しだい |
| トースト | ○ Base UI Toast・sonner | ○ sonner | ○ | △ UNSTABLE | ○ | ✕ |
| 日付（未来不可） | ○ react-day-picker | ○ react-day-picker | ✕（`<input type="date">`） | ○ `maxValue` | ○ `max` | ✕ |
| ファイル選択・並べ替え | ✕（自作 or dnd-kit） | ✕ | ✕ | ○ FileTrigger・GridList DnD | △ File Upload のみ | ✕ |
| React Hook Form | 公式ガイド（Field ＋ Controller） | 同 | 公式ガイド | 公式ガイド | 公式ガイド | 未確認 |
| CSP（ADR 0012） | 問題なし | 問題なし | 問題なし | 問題なし | 問題なし | 問題なし |
| 組みのアイコン | lucide（他 4 種から選べる） | 同 | なし | なし（例は lucide） | なし（Park UI は lucide） | なし（Heroicons は別） |

---

## 10. 決定の材料になる要点

- **土台の流れは Base UI に寄っている**: shadcn/ui は 2026-07 に既定を Base UI に変え、「新しく始めるなら Base UI」と書いている。Radix は非推奨ではないが、Radix にない部品（コンボボックス）は shadcn でも Base UI を使い、ドロワーはメンテナンスされていない vaul になる。今から新しく作るなら、Radix を選ぶ理由は薄い。
- **このサービスの部品で効く差は「ドロワー」「コンボボックス（IME）」「日付」「画像の並べ替え」**。ダイアログ・タブ・ラジオグループはどれにもある。
  - ドロワー: Base UI（1.9.0 でも iOS まわりの修正が続く）か React Aria の Sheet（2026-10 に出たばかり）。
  - コンボボックス: 日本語 IME への配慮がコードで最もはっきりしているのは Base UI（確定の Enter を無視し、変換中は絞り込まない）。ただし **Android は対象外**で、**Safari での実機確認はしていない**。どれを選んでも、試作で「iOS Safari・Android Chrome・macOS Safari で、日本語入力の確定と候補選択」を確かめる必要がある。
  - 公演名のような自由入力には、Base UI なら Combobox ではなく Autocomplete を使う。shadcn には Autocomplete の部品がないので、ここは自分で包む。
  - 日付と画像の並べ替えまで部品で済ませたいなら React Aria が最も揃う。Base UI を選ぶなら、日付は `<input type="date" max>` か react-day-picker、並べ替えはボタンか dnd-kit を足す。
- **React Aria を選ぶときの注意**: Toast がまだ `UNSTABLE_`、配布物に `'use client'` がない、公式の Next.js 手順（`headers()` でロケールを読む）はキャッシュ優先の方針（[nextjs-caching.md](./nextjs-caching.md)、ADR 0012）とぶつかるので `ja-JP` 固定にする。
- **コードを持つ（shadcn）か、パッケージだけか**: shadcn は CSS 変数のトークン・ダークモード・React Hook Form の Field まで一式そろい、見た目も自分のリポジトリで直せる。代わりに更新は自動で来ず、`style`・`baseColor`・`cssVariables` は初期化後に変えられない。学習の観点では、見た目のない部品を直接使うほうが「何をライブラリに任せ、何を自分で書いているか」が見えやすい（推測）。shadcn のコードを読んで学ぶ使い方もできる。
- **アイコン**: shadcn の既定は lucide。lucide 1.x は `aria-hidden` が既定で扱いやすいが、Google・X のロゴはない。react-icons は更新がゆっくりで、`aria-hidden` は自分で付ける。どちらでも CSP の問題はない。
- **トースト**: sonner も react-hot-toast もリリースは年 1 回程度に落ちている。Base UI を土台にするなら、同じ土台の Toast（shadcn の `toast`）にすると依存が 1 つ減り、更新も本体と一緒に来る。そもそもトーストを使う場面があるかは「状態の見せ方」で決める。
- **CSP**: どの候補でも ADR 0012 の CSP のままで動く（インラインの `<style>`・`<script>`・`style` 属性はすべて `'unsafe-inline'` で許される）。将来 nonce にするなら、nonce を渡す仕組みがあるのは Base UI・Radix・next-themes。
- **2 週間ルール**: 今入れるなら `react-aria-components` は 1.22.1（1.23.0 は 12-02 公開）、`lucide-react` は 1.75.0、`@hookform/resolvers` は 7.0.7。Base UI 1.9.0・radix-ui 1.8.1・sonner 2.0.8・react-hot-toast 2.6.1・react-icons 5.7.0 は最新版をそのまま入れられる。
- **推奨（決定ではない）**: **shadcn/ui の Base UI 版**を土台にし、トーストは shadcn の `toast`（Base UI）、アイコンは lucide-react（ログインのロゴだけ SVG を置く）。足りない部品は、日付は `<input type="date" max>`（使い勝手が足りなければ shadcn の Calendar）、画像の並べ替えは「上へ・下へ」ボタンから始める。公演名・アイドルの入力は Base UI の Autocomplete を自分で包み、IME の挙動を試作で確かめる。理由: 既定の流れに乗れる、要る部品の多くが 1 つの土台で揃う、IME の扱いがコードで最も明確、CSP の逃げ道（`CSPProvider`）がある。日付・並べ替え・ファイル選択まで部品に任せたいなら、React Aria（shadcn の aria 版）が次の候補。

## 未確認のこと（確かめ方）

- 各ライブラリのコンボボックスが、**iOS Safari・macOS Safari・Android Chrome の日本語 IME**で、確定の Enter で候補を選ばないか、変換中に「該当なし」が出ないか → 試作で実機確認。
- Radix 1.7.0・1.8.x の変更内容と、Radix の今後の計画（公式の Releases ページに載っていない）→ GitHub の `radix-ui/primitives` の CHANGELOG・PR を見る。
- Base UI 1.9.0 の任意の peer `date-fns` を使う部品 → Base UI の GitHub の PR・ロードマップを見る。
- React Aria の `I18nProvider` に `ja-JP` を固定で渡したときにキャッシュされたページで問題がないか → 試作。
- Ark UI の Combobox の変換中の絞り込み、File Upload の並べ替え → ソースか試作。
- sonner・vaul・react-hot-toast に nonce を渡す方法 → 各リポジトリの Issue・README。
- HeroUI v3 の詳細（ドキュメントは読んでいない）。
- Google・X のロゴを使う際の各社の規定 → 各社のブランドガイドライン。
- jsdom（Vitest）での各部品のテストのしやすさ（ポインターイベントや `scrollIntoView` の不足など）→ 試作でテストを 1 本書いて確かめる。React Aria にはテストのガイドがある（https://react-aria.adobe.com/testing.md 。中身は読んでいない）。

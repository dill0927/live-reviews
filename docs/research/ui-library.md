# UI ライブラリ（shadcn/ui・Radix・Base UI・React Aria・Ark UI・Headless UI）とアイコン・トーストの調査

- 調査日: 2026-12-03
- 前提構成: `frontend/` は Next.js 16.4 系（React 19.3、Turbopack が既定、Cache Components を使う）、Tailwind CSS v4、TypeScript。フォームは React Hook Form ＋ zod。CSP は nonce なしの固定の値で、`script-src` と `style-src` に `'unsafe-inline'` を許す（[ADR 0012](../adr/0012-session-in-localstorage-and-static-csp.md)、値の形は [frontend-auth.md](frontend-auth.md) の `style-src 'self' 'unsafe-inline'`・`img-src 'self' blob: data:`・`font-src 'self'`）。モバイルファースト。
- 根拠: 一次情報（各ライブラリの公式ドキュメント、GitHub のリポジトリ・issue・PR・CHANGELOG、npm レジストリ、npm から取ったパッケージの中身）。パッケージは `npm pack` で取り、`dist` のファイルを直接読んだ。確認できなかった点は「（未確認）」と書き、確認方法を添えた。「推測」と書いたものは一次情報で裏付けていない。
- この調査は比べるところまで。どれを使うかは「[UI ライブラリとアイコン・トーストの決定](../../.scratch/ui-ux/issues/06-ui-library-decision.md)」で決める。

## 用語

- **見た目のない部品（ヘッドレス、unstyled）**: キーボード操作・フォーカス・ARIA 属性などの「動き」だけを持ち、見た目（CSS）を持たない部品。Radix Primitives・Base UI・React Aria Components・Ark UI・Headless UI がこれにあたる。フロントでいえば「振る舞いだけ入った `<button>` の部品」で、色や余白は自分で Tailwind のクラスを付ける。
- **shadcn/ui**: 上の見た目のない部品に Tailwind のクラスを付けた部品の「ソースコード」を、CLI で自分のリポジトリにコピーする仕組み。npm のパッケージとして入れるのではない。
- **プリミティブ（primitive）**: 見た目のない部品の 1 つ 1 つ（Dialog、Combobox など）。
- **IME（入力メソッド）**: 日本語入力の変換の仕組み。変換中（未確定）の文字は `compositionstart`〜`compositionend` のイベントの間にあり、このときの Enter や Esc は「変換の確定・取り消し」であって、部品の操作（候補の選択・ダイアログを閉じる）として扱ってはいけない。

## 要約

1. **shadcn/ui は 2026-07 から Base UI が既定**（`npx shadcn init` の既定。Radix は `-b radix` で選べ、非推奨ではない）。同じ月に **React Aria も 3 つ目の土台として選べる**ようになった。CLI は `shadcn` 4.23.1（2026-11-25）。配り方はコードのコピーで、Tailwind v4・React 19 に対応済み（OKLCH の CSS 変数、`@theme inline`、`data-slot`）。
2. **Radix Primitives は保守は続いているが、shadcn/ui の主役ではなくなった**。リポジトリの説明は "Maintained by @workos"、最後のコミットは 2026-10-14、`radix-ui` 1.8.1（2026-10-12）。ただし Combobox・Drawer・日付の入力を持たない。shadcn/ui の Radix 版でも、Combobox は Base UI の部品を、Drawer は保守が止まった `vaul` を使っている。
3. **Base UI は 1.0（2025-12-11）から毎月リリース**（最新 1.9.0、2026-10-09）。Dialog・Drawer（下から出るシート、スワイプで閉じる、スマホのキーボード対応）・Combobox・Toast・Tabs・Radio Group・Slider があり、React Hook Form との組み方は公式の手引きにある。**日付の入力・ファイル選択・並べ替えはない**。
4. **React Aria Components は部品の数がいちばん多い**（DatePicker・Calendar・DropZone・FileTrigger・ドラッグでの並べ替え・Sheet・ComboBox）。最新 1.23.0（2026-12-02）。ただし Toast はまだ `UNSTABLE_` 付き。パッケージ全体が `client-only` で、Server Component から直接 import するとビルドエラーになる（`'use client'` のファイルで包む）。
5. **日本語 IME とコンボボックス**は、どのライブラリも対策を入れているが、未解決の不具合が残っている。Base UI は「変換中にマウスで候補を選ぶと入力欄に未確定の文字が残る」（[#5574](https://github.com/mui/base-ui/issues/5574)、open）、React Aria は「Safari で変換を Esc で取り消すとダイアログが閉じる」（[#11025](https://github.com/adobe/react-spectrum/issues/11025)、open）。どちらも試作で実機（iOS Safari・Android Chrome・macOS Safari）を触って確かめる必要がある。
6. **CSP（`'unsafe-inline'` を許した固定の値）で止まる書き方は、どの候補にも見つからなかった**。インラインの `<style>`（Base UI の ScrollArea・Select、Radix の ScrollArea・Select、Sonner、react-hot-toast）、`style` 属性（ポップアップの位置）、インラインの `<script>`（Base UI の任意の機能、next-themes）は、どれも `'unsafe-inline'` で通る。将来 `'unsafe-inline'` を外すときは、nonce を渡せる口（Base UI の `CSPProvider`、Radix の `nonce`、React Aria の `<meta property="csp-nonce">`、next-themes の `nonce`）の有無が効く。
7. **アイコンは lucide-react が shadcn/ui の既定の組み**（1.87.0、ほぼ毎日リリース）。旧 `frontend/`（`main` ブランチ）が使う react-icons の最新は 5.7.0（2026-06-30）で、多くのアイコンセットを 1 つにまとめたもの。**トーストは Sonner（2.0.8、2026-08-09）が shadcn/ui の全土台で使われ**、2026-07 から Base UI 版には Base UI の Toast を使う `toast` 部品も加わった。旧サイトで使う react-hot-toast の最新は 2.6.1（2026-09-16）。

---

## 1. 候補ごとの版・保守の状況・対応

### 1.1 版と日付（npm レジストリ、2026-12-03 時点）

| パッケージ | 最新版 | 公開日 | 直近のリリース | `peerDependencies` の react |
| --- | --- | --- | --- | --- |
| `shadcn`（CLI） | 4.23.1 | 2026-11-25 | 2026-10 に 5 回、11 月に 1 回 | なし（CLI） |
| `radix-ui`（Radix の統合パッケージ） | 1.8.1 | 2026-10-12 | 1.6.5〜1.6.7（2026-07）、1.7.0（10-05）、1.8.0/1.8.1（10-12） | `^16.8 \|\| ^17 \|\| ^18 \|\| ^19` |
| `@radix-ui/react-dialog` | 1.3.1 | 2026-10-12 | 同上 | 同上 |
| `@base-ui/react` | 1.9.0 | 2026-10-09 | ほぼ毎月（1.5.0 05-19、1.6.0 06-18、1.7.0 08-04、1.8.0 09-04、1.9.0 10-09） | `^17 \|\| ^18 \|\| ^19` |
| `react-aria-components` | 1.23.0 | 2026-12-02 | ほぼ毎月（1.20.0 07-31、1.21.0 09-01、1.22.0 10-08、1.23.0 12-02） | `^16.8 \|\| ^17 \|\| ^18 \|\| ^19` |
| `@ark-ui/react` | 5.40.1 | 2026-11-23 | 月に 1〜2 回 | `>=18` |
| `@park-ui/panda-preset` | 0.43.1 | 2024-11-22 | 2024-11 から出ていない | なし |
| `@headlessui/react` | 2.2.10 | 2026-04-07 | 2.2.9（2025-09-25）の次が 2.2.10 | `^18 \|\| ^19` |

- 旧名の `@base-ui-components/react` は npm で「Package was renamed to @base-ui/react」と非推奨になっている。
- 参考: `next` の最新は調査日の前日に出た **16.5.0（2026-12-02）**。この調査は 16.4 系を前提にしている。`react` の最新は 19.3.1（2026-10-14）。

出典: https://registry.npmjs.org/ の各パッケージ（`shadcn`、`radix-ui`、`@radix-ui/react-dialog`、`@base-ui/react`、`@base-ui-components/react`、`react-aria-components`、`@ark-ui/react`、`@park-ui/panda-preset`、`@headlessui/react`、`next`、`react`）

### 1.2 shadcn/ui

- **配り方**: CLI（`npx shadcn add dialog` など）が部品のソースを `components/ui/` にコピーする。中で使う見た目のない部品（Base UI・Radix・React Aria）や `sonner` などは依存パッケージとして入る。コピーしたコードは自分のもので、自由に書き換えられる。
- **土台の選び方**:
  - 2025-12: `npx shadcn create` で Radix か Base UI を選べるようになった。「Your config doesn't just change colors, it rewrites the component code to match your setup.」
  - 2026-02: Radix 版は個別の `@radix-ui/react-*` ではなく、統合の `radix-ui` パッケージを使うようになった。
  - **2026-07: Base UI が既定**。「Base UI is stable」「Every new project we've started runs on Base UI」。Radix は非推奨ではなく、「You do not need to migrate」。新しい部品は、Base UI にしかないものを除き両方に出す。Radix を使うなら `shadcn init -b radix`。
  - **2026-07: React Aria が 3 つ目の土台**（「first-class component base」）。`aria` の土台で init すると、`shadcn add` が React Aria 版の部品を入れる。
  - 2026-09: 部品は `cn` パッケージ（`clsx` ＋ `tailwind-merge` の代わり）から `cn` を import する。
- **Tailwind v4・React 19**: 「You can start using Tailwind v4 + React 19 today.」色は HSL から OKLCH に、`@theme inline` でトークン（CSS 変数）を Tailwind のクラスにつなぐ。どの部品にも `data-slot` 属性が付く。`forwardRef` は使わない。アニメーションは `tailwindcss-animate` をやめて `tw-animate-css`。
- **トークンとダークモード**: `globals.css` の `:root` と `.dark` に CSS 変数（`--background`・`--primary` など）を書き、`@theme inline` で `bg-background` のようなクラスにする。ダークモードの切り替えは `next-themes` の `ThemeProvider`（`attribute="class"`、`<html suppressHydrationWarning>`）。
- **部品の一覧（2026-12-03）**: Dialog、Drawer、Sheet、Combobox、Command、Toast、Tabs、Radio Group、Slider、Toggle Group、Calendar、Date Picker、Field、Input Group などがある。**ファイル選択・並べ替え・評価（Rating）の部品はない**。
- **土台ごとの中身**（GitHub の `apps/v4/registry/bases/{radix,base,aria}/ui/*.tsx` の import を読んだ）:

| 部品 | Radix 版 | Base UI 版 | React Aria 版 |
| --- | --- | --- | --- |
| Combobox | `@base-ui/react` の Combobox | `@base-ui/react` の Combobox | `react-aria-components` |
| Drawer | `vaul` | `@base-ui/react/drawer` | `@base-ui/react/drawer` |
| Calendar | `react-day-picker` | `react-day-picker` | `react-aria-components` |
| Sonner（トースト） | `sonner` ＋ `next-themes` | 同じ | 同じ |
| Toast（Base UI の Toast） | なし | `@base-ui/react/toast` | なし |

  → **Radix 版を選んでも Base UI が入る**（Combobox）。React Aria 版でも Drawer は Base UI。
- `vaul`（Radix 版の Drawer の中身）の README の冒頭: 「This repo is unmaintained. I might come back to it at some point, but not in the near future.」最後のリリースは 1.1.2（2024-12-14）。

出典: https://ui.shadcn.com/docs/changelog/2025-12-shadcn-create 、 https://ui.shadcn.com/docs/changelog/2026-02-radix-ui 、 https://ui.shadcn.com/docs/changelog/2026-07-base-ui-default 、 https://ui.shadcn.com/docs/changelog/2026-07-react-aria 、 https://ui.shadcn.com/docs/changelog/2026-07-toast 、 https://ui.shadcn.com/docs/changelog/2026-09-cn 、 https://ui.shadcn.com/docs/tailwind-v4 、 https://ui.shadcn.com/docs/dark-mode/next 、 https://ui.shadcn.com/docs/components 、 https://ui.shadcn.com/docs/components/base/drawer 、 https://github.com/shadcn-ui/ui/tree/main/apps/v4/registry/bases 、 https://github.com/emilkowalski/vaul

### 1.3 Radix Primitives

- **保守**: GitHub の説明は「Maintained by @workos」。2026-10-13〜14 にも修正のコミット（iOS Safari でオーバーレイのタップで Dialog が閉じない不具合など）がある。open の issue は 314 件。WorkOS（Radix を持つ会社）からの今後の計画の発表は見つからなかった（**未確認**。確認方法：https://github.com/radix-ui/primitives と https://www.radix-ui.com/ のブログ・お知らせを見る）。
- **部品**: Dialog、Tabs、Radio Group、Slider、Toast、Select、Popover など。**Combobox、Drawer、日付の入力、ファイル選択はない**（`radix-ui` 1.8.1 の依存パッケージの一覧で確認）。
- **Server Components**: パッケージの `dist` の先頭に `"use client"` がある（`@radix-ui/react-dialog` 1.3.1 で確認）。Server Component から import して使える（中身はクライアントで動く）。
- **見た目**: `data-state="open"` などの属性で Tailwind から状態を付ける。

出典: https://github.com/radix-ui/primitives 、 https://registry.npmjs.org/radix-ui 、 https://www.radix-ui.com/primitives/docs/overview/accessibility

### 1.4 Base UI

- **作り手**: Radix・Material UI・Floating UI を作った人たち（MUI 社）。1.0.0 が 2025-12-11、以後ほぼ毎月。Drawer は 1.3.0（2026-03-12）で preview が外れ安定版になった。
- **部品**（1.9.0）: Accordion、Alert Dialog、Autocomplete、Checkbox、Combobox、Dialog、Drawer、Field、Fieldset、Form、Input、Menu、Number Field、OTP Field、Popover、Radio Group、Scroll Area、Select、Slider、Switch、Tabs、Toast、Toggle Group、Tooltip ほか。**日付の入力・カレンダー・ファイル選択・並べ替えはない**。
- **Server Components**: 各部品のファイルの先頭に `'use client'` がある（865 ファイルで確認）。
- **導入時の注意（公式）**: ポップアップが他の要素の下に隠れないよう、アプリのルートに `isolation: isolate` を付ける。iOS 26 以降の Safari では、背景（backdrop）を `position: fixed` ではなく `absolute` にし、`body { position: relative; }` を付ける。
- **見た目**: 見た目を持たない。`data-open`・`data-highlighted` などの属性と CSS 変数（例：Drawer の `--drawer-swipe-progress`）で Tailwind から状態を付ける。部品を別の要素に差し替えるのは `render` プロパティ（Radix の `asChild` にあたる）。

出典: https://base-ui.com/react/overview/quick-start 、 https://registry.npmjs.org/@base-ui/react 、 `@base-ui/react` 1.9.0 の `CHANGELOG.md`（https://github.com/mui/base-ui/releases）

### 1.5 React Aria Components

- **作り手**: Adobe（React Spectrum の土台）。`react-aria-components` 1.23.0（2026-12-02）。ドキュメントのサイトは https://react-aria.adobe.com/ に移った。
- **部品**（1.23.0 の `dist/exports`）: Dialog・Modal・Popover、**Sheet**（端から出るシート。下が既定、スワイプで閉じる）、ComboBox・Autocomplete・Select・SearchField、Tabs、RadioGroup、Slider、ToggleButtonGroup、**DatePicker・DateField・Calendar**、**DropZone・FileTrigger**（ファイル選択）、**GridList ＋ `useDragAndDrop`**（並べ替え）、TagGroup、TokenField、Form・FieldError など。**Toast は `UNSTABLE_Toast` などの名前で、まだ安定版ではない**。Sheet が安定版かどうかはドキュメントに書かれていない（**未確認**。確認方法：https://react-aria.adobe.com/Sheet の版の表示と GitHub のリリースノートを見る）。
- **Server Components**: パッケージに `'use client'` がなく、代わりに `import "client-only"` がある。ソースのコメントは「Mark as a client only package. This will cause a build time error if you try to import it from a React Server Component in a framework like Next.js.」→ **React Aria の部品は必ず `'use client'` のファイルから import する**（shadcn/ui の React Aria 版の部品は先頭に `"use client"` があるので、それを経由すればよい）。
- **Next.js の設定（公式）**: サーバーとクライアントのロケールをそろえる（ルートの layout で `lang` を決め、`'use client'` の Provider で `I18nProvider` を包む）。30 以上の言語の文言を同梱するので、`@react-aria/optimize-locales-plugin` を Turbopack の設定に足して減らす（Next.js 15.4 以上が必要）。
- **見た目**: 既定のクラス名（`react-aria-ComboBox` など）と `data-*` 属性、render props。Tailwind v4 用のプラグイン `tailwindcss-react-aria-components` 2.2.0（2026-06-18、`peerDependencies` が `tailwindcss: ^4.0.0`）がある。

出典: https://react-aria.adobe.com/getting-started 、 https://react-aria.adobe.com/frameworks 、 https://react-aria.adobe.com/Sheet 、 https://registry.npmjs.org/react-aria-components 、 https://registry.npmjs.org/tailwindcss-react-aria-components 、 `react-aria-components` 1.23.0 の `dist/exports/index.mjs`

### 1.6 Ark UI / Park UI

- **Ark UI**: Chakra UI のチームが作る見た目のない部品。Zag.js（状態機械のライブラリ）の上に作られ、React・Solid・Vue・Svelte で同じ API。`@ark-ui/react` 5.40.1（2026-11-23）、GitHub は調査日にもコミットがある。README は「Bring your own styles with CSS-in-JS, Tailwind, vanilla CSS」。各ファイルに `'use client'` がある。
- **部品**（5.40.1 の `dist/components`）: Dialog、**Drawer**、Combobox、**Toast**、Tabs、Radio Group、Slider、**Rating Group**（評価の入力）、**Date Picker**、**File Upload**、Segment Group、Tags Input など。**並べ替え（ドラッグ）はない**。
- **Park UI**: Ark UI に見た目を付けた部品集。README は「built with Ark UI and Panda CSS」、インストールの手順は「ensure that your Panda project is set up」で、**Tailwind ではなく Panda CSS が前提**。最後のコミットは 2026-02-21、`@park-ui/panda-preset` は 2024-11 から出ていない。→ このプロジェクト（Tailwind v4）の候補にはならない。
- shadcn/ui のような「Ark UI ＋ Tailwind のコピーできる部品集」の公式のものは見つからなかった（**未確認**。確認方法：https://ark-ui.com/ の「Styling」の章を見る）。

出典: https://github.com/chakra-ui/ark 、 https://registry.npmjs.org/@ark-ui/react 、 https://github.com/cschroeter/park-ui 、 https://park-ui.com/docs/installation

### 1.7 Headless UI

- **作り手**: Tailwind Labs。`@headlessui/react` 2.2.10（2026-04-07）。その前は 2.2.9（2025-09-25）で、**リリースの間隔が長い**。最後のコミットは 2026-04-13。2026-10〜11 に Combobox の不具合の報告（React 19 の callback ref の後始末を落とす [#3911](https://github.com/tailwindlabs/headlessui/issues/3911) など）が open のまま。
- **部品**: Dialog、Popover、Tabs、Combobox、Listbox、Radio Group、Menu、Disclosure、Switch、Checkbox、Field・Fieldset、Transition。**Toast・Drawer・Slider・日付の入力・ファイル選択はない**。
- **見た目**: `data-*` 属性（`data-open`・`data-focus` など）と Tailwind の `data-*` の書き方で状態を付ける。

出典: https://headlessui.com/react/combobox 、 https://github.com/tailwindlabs/headlessui 、 https://registry.npmjs.org/@headlessui/react

### 1.8 ほかの候補（深掘りしていない）

| パッケージ | 最新版 | 特徴（npm の情報から） | このプロジェクトとの相性（推測） |
| --- | --- | --- | --- |
| `@heroui/react`（旧 NextUI） | 3.2.8（2026-11-22） | `peerDependencies` が `react >=19`・`tailwindcss >=4`。見た目つきの部品をパッケージで入れる | Tailwind v4 前提で候補にはなる。コードを持たないので見た目の自由度は shadcn/ui より低いと思われる |
| `@mantine/core` | 9.8.3（2026-11-28） | 独自の CSS（Tailwind ではない） | Tailwind と二重になる |
| `@chakra-ui/react` | 3.38.0（2026-11-03） | Ark UI ＋ Emotion（実行時に CSS を作る CSS-in-JS） | Tailwind と二重になる |

---

## 2. 配り方・トークン・ダークモード

| | 配り方 | 見た目 | トークン（CSS 変数）とダークモード |
| --- | --- | --- | --- |
| shadcn/ui | **コードをコピー**（CLI）。土台は依存パッケージとして入る | Tailwind のクラスが書かれた状態で来る | `:root` / `.dark` の CSS 変数 ＋ `@theme inline` が初めから用意される。切り替えは `next-themes` |
| Radix・Base UI・React Aria・Ark UI・Headless UI | **パッケージ**（npm） | なし。自分で Tailwind のクラスを付ける | ライブラリは持たない。自分で `@theme` と `.dark`（または `prefers-color-scheme`）を書く |

- コピーする方式の利点：部品の見た目・振る舞いを自由に直せる。欠点：土台のライブラリの更新は自分で取り込む（shadcn/ui の CLI は `--overwrite` で上書きできるが、自分の変更は消える。公式も「commit changes first」と注意している）。
- **next-themes**（shadcn/ui のダークモード）は、画面のちらつきを防ぐためにインラインの `<script>` を `<head>` に差し込む（README「ThemeProvider automatically injects a script」）。`nonce` を渡す口がある。最新は 0.4.6（2025-03-11）で、React 19 で「Encountered a script tag while rendering React component」の警告が出る報告が open のまま（[#385](https://github.com/pacocoursey/next-themes/issues/385)、[#387](https://github.com/pacocoursey/next-themes/issues/387)、[#397](https://github.com/pacocoursey/next-themes/issues/397)）。ダークモードの作り方は「トークンとダークモード」のチケットで決める（next-themes を使わず `prefers-color-scheme` だけにする道もある）。

出典: https://ui.shadcn.com/docs/tailwind-v4 、 https://ui.shadcn.com/docs/dark-mode/next 、 https://github.com/pacocoursey/next-themes 、 https://registry.npmjs.org/next-themes

---

## 3. アクセシビリティ

### 3.1 部品が持つもの・自分で持つもの

| | 部品が持つ（公式の記述） | 自分で持つ（公式の記述） | 支援技術でのテスト |
| --- | --- | --- | --- |
| Radix | WAI-ARIA の役割と属性、キーボード操作（WAI-ARIA Authoring Practices に沿う）、フォーカスの移動 | ラベル（「it's up to you to provide those labels」） | 「commonly used assistive technologies」で試験（具体名なし） |
| Base UI | ARIA・role・ポインター操作・キーボード操作・フォーカス管理（`initialFocus`・`finalFocus` で調整） | **フォーカスの見た目**（「the developer's responsibility to visually indicate focus」）、色のコントラスト（APCA を推奨）、ラベル | 「screen readers」で試験（具体名なし） |
| React Aria | 上に加え、押す・ホバー・フォーカスの動きをブラウザと入力方法（タッチ・キーボード）でそろえる（`data-pressed`・`data-focus-visible`、タッチではホバーを付けない） | ラベルなど | **VoiceOver（macOS・iOS）、JAWS・NVDA（Windows）、TalkBack（Android）** と名前を挙げている |
| Ark UI | README「WCAG compliant components tested with real assistive technologies」 | （詳しい記述は未確認） | 具体名なし |
| Headless UI | キーボード操作・フォーカス管理・ARIA（公式の各部品のページ） | ラベル | （未確認） |

- 国際化：React Aria は 30 以上の言語の文言（例：日付の入力の読み上げ）、和暦などの暦、右から左の言語を持つ。2026-12-01 に「NumberField の増減ボタンの日本語の語順と文言がおかしい」報告（[#11061](https://github.com/adobe/react-spectrum/issues/11061)、open）がある。

出典: https://www.radix-ui.com/primitives/docs/overview/accessibility 、 https://base-ui.com/react/overview/accessibility 、 https://react-aria.adobe.com/quality 、 https://github.com/chakra-ui/ark

### 3.2 日本語 IME とコンボボックス

GitHub の issue・PR を「IME」で検索した結果（2026-12-03）:

| ライブラリ | 対策済み | 未解決（open） |
| --- | --- | --- |
| Base UI | Combobox・OTP Field・Menu の入力で、変換中は文字を確定せずに待つ処理がある（3 つに同じ処理があり、まとめる PR [#6062](https://github.com/mui/base-ui/pull/6062) が open）。ポップアップが変換の取り消し後に閉じる不具合を修正（[#5978](https://github.com/mui/base-ui/pull/5978)、2026-10） | **変換中にマウスで候補を選ぶと、値は選ばれるが入力欄に未確定の文字が残る**（[#5574](https://github.com/mui/base-ui/issues/5574)）。残った文字を消すと選択も消え、必須の項目が空になる。キーボード（Enter で確定してから選ぶ）では起きない。修正の PR は [#6176](https://github.com/mui/base-ui/pull/6176)（open）。Android では変換の終わりに 2 回確定する不具合を #6062 で直す予定 |
| React Aria | Autocomplete で変換中の入力にも最初の候補を選んだ状態にする（[#10156](https://github.com/adobe/react-spectrum/pull/10156)、2026-06）、SearchField で CJK の IME の文字が落ちる不具合を修正（[#10249](https://github.com/adobe/react-spectrum/issues/10249)、2026-06）、TokenField の IME の修正（2026-06〜08） | **macOS の Safari で、変換の候補を Esc で取り消すと、まわりの Modal・Dialog・Popover が閉じて入力が消える**（[#11025](https://github.com/adobe/react-spectrum/issues/11025)）。Safari は `compositionend` の後に `isComposing: false`・`keyCode: 229` の keydown を送るため。修正の PR は [#11026](https://github.com/adobe/react-spectrum/pull/11026)（open） |
| Radix | Combobox はない。ダイアログなどが変換中の keydown を無視する修正（[#4153](https://github.com/radix-ui/primitives/pull/4153)、2026-09） | — |
| Ark UI（Zag.js） | Tags Input・Color Picker で変換中の Enter を無視する修正（2023、2026-06） | Combobox について IME の issue は見つからなかった |
| Headless UI | Combobox の IME の修正（[#2426](https://github.com/tailwindlabs/headlessui/pull/2426)、2023-04）、Android の IME（[#2580](https://github.com/tailwindlabs/headlessui/pull/2580)、2023-07） | — |
| cmdk（shadcn/ui の Command の中身） | 変換中のキー操作の二重実行を修正（[#339](https://github.com/dip/cmdk/pull/339)、2025-01） | 変換中は検索を走らせない機能の要望（[#363](https://github.com/dip/cmdk/issues/363)） |

- このサービスの公演名・アイドル名の入力では、**変換中に指で候補をタップする**操作がスマホでふつうに起こる（推測）。Base UI の #5574 はまさにこの場面なので、試作で iOS Safari・Android Chrome を触って確かめる必要がある。
- 実機での挙動は、この調査では確かめていない（**未確認**。確認方法：各ライブラリの Combobox の公式のデモを iOS Safari・Android Chrome・macOS Safari で開き、日本語で「あいどる」と打って変換中に候補をタップする、変換中に Esc を押す、の 2 つを試す）。

出典: 表中の各 issue・PR

---

## 4. このサービスで要る部品

| 要る部品 | shadcn/ui（Base UI 版） | Radix | Base UI | React Aria | Ark UI | Headless UI |
| --- | --- | --- | --- | --- | --- | --- |
| ダイアログ | Dialog | Dialog | Dialog | Dialog・Modal | Dialog | Dialog |
| ドロワー（下から出るシート） | Drawer（Base UI） | なし（shadcn の Radix 版は `vaul`） | **Drawer**（スワイプで閉じる、スナップ位置、`Drawer.VirtualKeyboardProvider` でスマホのキーボードに対応） | **Sheet**（下が既定、スワイプで閉じる） | Drawer | なし |
| コンボボックス（公演名・アイドルの候補） | Combobox（Base UI） | **なし** | Combobox・Autocomplete | ComboBox（`allowsCustomValue` で候補にない値も入れられる）・Autocomplete | Combobox | Combobox |
| トースト | Sonner、Toast（Base UI） | Toast | Toast | `UNSTABLE_Toast` | Toast | なし |
| タブ | Tabs | Tabs | Tabs | Tabs | Tabs | Tabs |
| 4 軸評価の入力 | Radio Group・Toggle Group・Slider | Radio Group・Toggle Group・Slider | Radio Group・Toggle Group・Slider | RadioGroup・ToggleButtonGroup・Slider | **Rating Group**・Radio Group・Segment Group・Slider | Radio Group |
| 日付の入力（参戦日、未来は不可） | Calendar・Date Picker（`react-day-picker`） | なし | **なし** | **DatePicker**（`maxValue`、値は `@internationalized/date`） | Date Picker | なし |
| ファイル選択 | なし | なし | なし | **FileTrigger・DropZone** | **File Upload** | なし |
| 並べ替え（画像の順番） | なし | なし | なし | **GridList ＋ `useDragAndDrop`** | なし | なし |

- **4 軸評価**：どのライブラリにも「ラジオグループ」はある。Ark UI の Rating Group は「星評価」の見た目の部品だが、CONTEXT.md は「星評価」を避ける言葉にしているので、使うとしても見た目は合わせて決める。ラジオグループかスライダーかは「投稿フローの操作」の試作で決める（このマップの Not yet specified）。
- **日付の入力**：
  - shadcn/ui の Calendar は `react-day-picker`（最新 10.0.2、2026-09-30。`date-fns` 4 に依存）。日本語は `react-day-picker/locale` の `ja`、未来の日付を選べなくするのは `disabled={{ after: 今日 }}` の形の指定（型 `DateAfter = { after: Date }` を 10.0.2 のパッケージで確認。日本語化と組み合わせた公式の例は**未確認**。確認方法：https://daypicker.dev/ の Localization と Matchers の章を見る）。
  - React Aria の DatePicker は `maxValue={today(getLocalTimeZone())}` で未来を選べなくできる（公式は `minValue` の例。`maxValue` は API 表に「The maximum allowed date that a user may select」）。`name` を付けると ISO 8601 の文字列で送る。
  - スマホではブラウザ標準の `<input type="date" max="…">` も選択肢になる（推測。部品を使わない道として判断に入れる）。
- **ファイル選択と並べ替え**：Base UI と shadcn/ui には部品がない。React Aria を使わない場合は、ファイル選択は `<input type="file">` を自分で包み、並べ替えは別のライブラリ（例：`@dnd-kit/sortable` 10.0.0 は 2024-12 から出ていない。後継の `@dnd-kit/react` は 0.5.3（2026-10-31）でまだ 1.0 前）か、上下のボタンで入れ替える形になる。並べ替えをキーボード・スクリーンリーダーで操作できるかは、部品を選ぶときの大事な差になる（React Aria の `useDragAndDrop` はキーボードでの並べ替えに対応すると公式がうたう。**未確認**。確認方法：https://react-aria.adobe.com/dnd を読む）。

出典: 1 章の各出典、 https://react-aria.adobe.com/ComboBox 、 https://react-aria.adobe.com/DatePicker 、 https://registry.npmjs.org/react-day-picker 、 https://registry.npmjs.org/@dnd-kit/sortable 、 https://registry.npmjs.org/@dnd-kit/react

---

## 5. React Hook Form との組み合わせ方

どのライブラリも、React Hook Form の **`Controller`** で包み、`field` の `value`・`onChange`・`onBlur`・`ref` を部品に渡す形が公式の例になっている。違いは「エラーの状態をどこに渡すか」と「`ref`（エラーのときにフォーカスを移すため）をどこに付けるか」。

| | 公式の手引き | エラーの状態 | `ref` の付け先 |
| --- | --- | --- | --- |
| shadcn/ui | https://ui.shadcn.com/docs/forms/react-hook-form（`useForm` ＋ `zodResolver` ＋ `Controller` ＋ `Field`） | `<Field data-invalid>` と、入力に `aria-invalid`。エラー文は `<FieldError errors={[fieldState.error]} />` | 入力に `{...field}` を展開 |
| Base UI | https://base-ui.com/react/handbook/forms | `<Field.Root name invalid touched dirty>` に `fieldState` を渡す。`<Field.Error match={!!error}>` | Select・RadioGroup・Switch は `inputRef`、Combobox は `Combobox.Input` に `ref`、Slider は `Slider.Thumb` に `inputRef` |
| React Aria | https://react-aria.adobe.com/forms | `validationBehavior="aria"`（ブラウザの検証を止める）、`isInvalid`、`errorMessage` | 部品に `ref` |
| Headless UI | React Hook Form の記述なし。`name` を付けると隠しの `<input>` を出す | — | — |

- shadcn/ui の古い `<Form>` 部品は、今の部品一覧にない（フォームは「React Hook Form」「TanStack Form」の手引きだけ）。古い書き方の記事を参考にしないよう注意。
- Base UI の Slider は `onValueChange` と `onValueCommitted` の両方に `onChange` を渡す例になっている。

出典: https://ui.shadcn.com/docs/forms/react-hook-form 、 https://base-ui.com/react/handbook/forms 、 https://react-aria.adobe.com/forms 、 https://headlessui.com/react/combobox

---

## 6. アイコンとトースト

### 6.1 アイコン

| パッケージ | 最新版 | 状況 |
| --- | --- | --- |
| `lucide-react` | 1.87.0（2026-12-03） | ほぼ毎日リリース。1.0.0 は 2026-03-23（リリースノートに「published unintentionally」とあり 1.0.1 を使うよう案内）。shadcn/ui の部品の例（Date Picker など）が import している |
| `react-icons` | 5.7.0（2026-06-30） | Font Awesome・Material・Lucide（`lu`）など多くのセットを 1 つのパッケージにまとめたもの。パッケージは展開して 85MB（lucide-react は 49MB）。旧 `frontend/`（`main` ブランチ）が使っていた |
| `@tabler/icons-react` | 3.55.0（2026-12-01） | 週に数回リリース |
| `@hugeicons/react` | 1.1.10（2026-08-21） | |
| `@phosphor-icons/react` | 2.1.10（2025-05-22） | |
| `@heroicons/react` | 2.2.0（2024-11-18） | Tailwind Labs。2024-11 から出ていない |

- shadcn/ui の部品のコードは `IconPlaceholder` を通していて、`shadcn create` でアイコンのライブラリを選ぶと書き換わる（`create` のお知らせに「icon library」を選べるとある。選べるライブラリの名前はページになかった。**未確認**。確認方法：https://ui.shadcn.com/create を開いて選択肢を見る）。
- lucide-react の `dist/esm` で `'use client'` が付くのは Context 関係のファイルだけで、アイコンそのものは Server Component でも描ける（ファイルの中身から読んだ。推測を含む）。

### 6.2 トースト

| パッケージ | 最新版 | 状況 | 仕組み |
| --- | --- | --- | --- |
| `sonner` | 2.0.8（2026-08-09） | 2.0.7（2025-08-02）の次が 2.0.8 で、リリースは年 1 回程度。shadcn/ui の Radix・Base UI・React Aria の全土台で `sonner.tsx` が使う | 実行時に `<style>` を `document.head` に差し込む（`__insertCSS`）。`styles.css` も同梱 |
| `react-hot-toast` | 2.6.1（2026-09-16） | 旧 `frontend/`（`main` ブランチ）が使っていた | `goober`（小さな CSS-in-JS）に依存し、実行時に `<style>` を作る |
| Base UI の Toast | 1.9.0 | shadcn/ui の `toast`（2026-07、Base UI 版のみ）。「supports actions, status types, promises, stacking, and swipe dismissal」 | 部品の中で完結 |
| React Aria の Toast | 1.23.0 | `UNSTABLE_` 付き | 部品の中で完結 |

- トーストの読み上げ（`role="status"`・`aria-live`）がどこまで正しいかは、各ライブラリで確かめていない（**未確認**。確認方法：試作で VoiceOver（iOS）を使い、トーストが読み上げられるか、フォーカスを奪わないかを見る）。

出典: https://registry.npmjs.org/ の各パッケージ、 https://github.com/lucide-icons/lucide/releases/tag/1.0.0 、 https://github.com/emilkowalski/sonner 、 https://ui.shadcn.com/docs/changelog/2026-07-toast 、 `sonner` 2.0.8 と `react-hot-toast` 2.6.1 のパッケージの中身

---

## 7. CSP（`'unsafe-inline'` を許した固定の値）との相性

このプロジェクトの CSP は `script-src 'self' 'unsafe-inline'`・`style-src 'self' 'unsafe-inline'`（ADR 0012、frontend-auth.md）。`style-src` は `<style>` 要素と `style` 属性の両方に効き、`'unsafe-inline'` があれば両方通る。

| ライブラリ | インラインで出すもの | nonce の口 | 今の CSP で |
| --- | --- | --- | --- |
| Base UI | `<style>`：ScrollArea の Viewport、Select（`alignItemWithTrigger` のとき）でスクロールバーを消す。`<script>`：任意の機能（`Tabs.Indicator`・`Slider.Thumb` の `renderBeforeHydration`。ハイドレーション前に位置を合わせる）。`style` 属性：ポップアップの位置など | `CSPProvider`（`nonce`、`disableStyleElements`）。`style` 属性は対象外で、公式は `style-src-attr 'unsafe-inline'` などを案内 | 通る |
| Radix | `<style>`：ScrollArea の Viewport、Select の Viewport。`style` 属性：位置 | 各部品の `nonce` プロパティ | 通る |
| React Aria | 公式が nonce の読み方を説明している（`<meta property="csp-nonce">` から自動で読む）。何を出すかの詳細は書かれていない | `<meta property="csp-nonce">` | 通る（推測：`'unsafe-inline'` で通らないものは書かれていない） |
| Sonner | 実行時に `<style>` を `document.head` に足す | なし（コードに `nonce` の文字列がない） | 通る |
| react-hot-toast | `goober` が実行時に `<style>` を作る | なし（同上） | 通る |
| next-themes | `<head>` にインラインの `<script>` | `nonce` プロパティ | 通る |

- **今の固定の CSP で問題になる書き方は見つからなかった**。注意が要るのは将来 `'unsafe-inline'` を外すとき（ADR 0012 の「見直す条件」）で、そのときは Sonner と react-hot-toast は nonce を渡せず、`style` 属性はどのライブラリも使うので `style-src-attr` を別に考える必要がある。
- 実際に CSP の違反がブラウザのコンソールに出ないかは、試作で確かめていない（**未確認**。確認方法：土台のチケットで固定の CSP を付けた状態で各部品を開き、DevTools のコンソールに「Refused to apply inline style」などが出ないかを見る）。

出典: https://base-ui.com/react/utils/csp-provider 、 https://react-aria.adobe.com/frameworks 、 https://github.com/pacocoursey/next-themes 、 `@base-ui/react` 1.9.0（`utils/styles.mjs`、`internals/PrehydrationScript.mjs`）・`@radix-ui/react-scroll-area`・`@radix-ui/react-select`・`sonner` 2.0.8・`react-hot-toast` 2.6.1 のパッケージの中身

---

## 8. 判断材料のまとめ

| 観点 | shadcn/ui ＋ Base UI | shadcn/ui ＋ Radix | shadcn/ui ＋ React Aria | 素の React Aria ＋ Tailwind | Ark UI ＋ Tailwind | Headless UI |
| --- | --- | --- | --- | --- | --- | --- |
| 保守 | ◎ shadcn の既定、Base UI は毎月 | ○ 保守は続くが既定ではない。Drawer が保守の止まった `vaul` | ◎ Adobe、毎月 | ◎ | ◎ 毎月 | △ 2026-04 から出ていない |
| 要る部品 | 日付は react-day-picker、ファイル選択・並べ替えは自前 | 同左、Combobox は Base UI が入る | 日付あり。ファイル選択・並べ替えは React Aria の部品を自分で包める（推測） | 全部ある（Toast は UNSTABLE） | 並べ替え以外ある | 足りない部品が多い |
| 見た目を作る手間 | 少ない（Tailwind 付きのコードが来る） | 少ない | 少ない | 多い（全部自分で書く） | 多い | 多い |
| Server Components | 部品に `"use client"` | 同左 | 同左（React Aria は client-only） | `'use client'` で包む必要がある | `'use client'` 付き | 一部のファイルに `'use client'` |
| IME（コンボボックス） | 変換中のタップで文字が残る不具合が open | 同左（Combobox は Base UI） | Safari の Esc でダイアログが閉じる不具合が open | 同左 | 報告なし（未確認） | 2023 に修正済み |
| 情報の多さ | 多い（新しい既定なので記事も増えている、推測） | 最も多いが古い書き方も混ざる | 2026-07 からで少ない | 公式ドキュメントは厚い | 少なめ | 中程度 |

- 決めるときの問い（決定のチケットで人と話す）:
  1. 日付の入力・ファイル選択・並べ替えを、部品で持つか（React Aria）、ブラウザ標準や自前で持つか（Base UI）。
  2. Radix を選ぶ理由があるか（shadcn/ui の Radix 版でも Base UI が入るので、「Radix だけ」にはならない）。
  3. トーストは Sonner（今も shadcn/ui の全土台で使われる）か、Base UI の Toast か、旧サイトの react-hot-toast を続けるか。
  4. アイコンは lucide-react（shadcn/ui の例と同じ）にするか、旧サイトの react-icons を続けるか。
  5. IME の不具合を試作で確かめてから決めるか（Base UI の #5574 と React Aria の #11025）。

---

## 9. 未確認の点（試して確かめるもの）

- 各ライブラリの Combobox で、日本語の変換中に候補をタップしたとき・Esc を押したときの実機の挙動（iOS Safari・Android Chrome・macOS Safari）。Base UI #5574・React Aria #11025 が直る時期
- Turbopack（Next.js 16.4 の既定）と Cache Components の下で、各ライブラリが問題なくビルド・動作するか。公式の「Next.js 16 対応」の明記は見つからなかった（Base UI・Radix・Ark UI は `'use client'` 付き、React Aria は `client-only` で、使い方は分かっている）。土台のチケットで実際にビルドして確かめる
- WorkOS からの Radix Primitives の今後の計画
- React Aria の Sheet が安定版か、Toast がいつ安定版になるか
- React Aria の `useDragAndDrop` の並べ替えが、スマホのタッチとスクリーンリーダーで使えるか
- shadcn/ui の `shadcn create` で選べるアイコンのライブラリの一覧
- `react-day-picker` 10 で日本語化（`ja`）と未来の日付の禁止を組み合わせた公式の例
- トーストの読み上げ（各ライブラリの `aria-live` の扱い）
- 固定の CSP を付けた状態で、コンソールに CSP の違反が出ないか
- Ark UI に、shadcn/ui のような Tailwind の部品集が公式にあるか

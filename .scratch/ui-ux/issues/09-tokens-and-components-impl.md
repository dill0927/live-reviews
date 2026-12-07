# トークンと共通の部品の実装

Type: task
Status: resolved（2026-12-07）
Blocked by: 01, 06, 07, 08, 12, 13

## Question

決めたトークンと UI ライブラリで、縦切りの画面が使う共通の部品を新しい `frontend/` に実装する（本物として `develop` に入れる）。

- トークン（CSS 変数・`@theme`）、フォント、ダークモード（入れる場合）
- 共通の部品：ボタン、リンク、入力欄、カード、ヘッダー・フッター、ダイアログやドロワー、トーストなど。どこまで作るかは、縦切り 1〜3 で要るものを目安にこのチケットの始めに決める（4 軸評価の入力など投稿フロー固有の部品は、投稿フローの操作が決まってから）

> 2026-12-07：作業が多いので 2 つに分けた。このチケットは**土台**（Tailwind を外す・トークン・フォント・ダークモードの仕組み・Storybook の動作確認・vitest-axe・`DESIGN.md`・手で確かめる項目の一覧、確認用にヘッダー〈ロゴとダークモードのスイッチ〉）。部品は「[共通の部品の実装](15-common-components-impl.md)」で作る。下の補足のうち部品の話（マスコット・カード・評価の表示など）は、そちらで使う。
- 部品ごとに「アクセシビリティの基準」で決めた確認を行う
- Storybook を入れる場合はストーリーも書く

実装では `styling`・`tsx-markup`・`component-design`・`express-ui-state` のスキルを参照する。

補足（「[デザインの方向性](04-design-direction.md)」から）：要る部品に、吹き出しの形のカード、枠線のボタン・検索欄・チップ、画面の下に固定する投稿のボタン、ヘッダーの 3 本の線がある。フォントは Zen Maru Gothic（`next/font`）だけ。日本語の Web フォントは重いので表示の速さを確かめる。

補足（「[アクセシビリティの基準](05-accessibility-baseline.md)」から）：`vitest-axe` を入れ、共通の部品のテストで `toHaveNoViolations()` を確かめる。主な操作は 44×44px 以上、`:focus-visible` で 2px 以上・3:1 以上のフォーカスの線、固定の要素の分の `scroll-padding`、`prefers-reduced-motion` で動きを止める仕組みを作る。手で確かめるチェックの項目（キーボードだけ・iPhone の VoiceOver・200% 拡大と幅 320px）の一覧を `docs/` に作る。

補足（「[UI ライブラリとアイコン・トーストの決定](06-ui-library-decision.md)」から）：`@base-ui/react`（1.9.0）を直接入れ、shadcn/ui は CLI を入れずにソースを見本として読む（ダイアログ・ドロワー・`Field` など）。アイコンは `lucide-react`（1.75.0）、トーストは Base UI の Toast。旧サイトの react-icons・react-hot-toast は入れない。部品を 1 つ作るたびに、ライブラリが受け持つこと（フォーカスの出入り・キーボード操作・ARIA 属性）を数行で書き出す。

補足（「[トークンの設計とダークモード](07-tokens-and-dark-mode.md)」から）：
- 見た目は **CSS Modules** で書く（[ADR 0014](../../../docs/adr/0014-css-modules-instead-of-tailwind.md)）。Tailwind（`tailwindcss`・`@tailwindcss/turbopack`）を `frontend/` から外す。
- トークンは `src/styles/tokens/primitive.css`（生の値）と `semantic.css`（意味のトークン）に置き、部品からは意味のトークンだけを参照する。`frontend/DESIGN.md` に、トークンの用途とライト・ダークのコントラストの表を書く。
- ダークモードの切り替え：ヘッダーの右に Base UI の Switch（太陽・月、名前は「ダークモード」）を置く。押すまでは `prefers-color-scheme` に従い、押したら `localStorage` に保存する。`<head>` に、描く前に値を読む `<script>` を置く。
- 4 軸の色の `-soft`（薄い背景用）は、どの部品でも使わなければ、このチケットの最後に削除する。
- ブロックしている「[別の方向性との見比べ（1 回だけ）](12-alternative-direction-comparison.md)」と「[ダークモードの配色](13-dark-mode-palette.md)」は値を決めるだけなので、トークンの仕組み・部品の形・ライトの仮の値で先に進めてよい。ダークの値と、方向性が変わった場合の値は後から入れる。

補足（[別の方向性との見比べ（1 回だけ）](12-alternative-direction-comparison.md) から）：方向性が「旧サイト寄せ＋吹き出しのカード」、配色がペリウィンクルになった。トークンの値はそのチケットの表を使う。要る部品が次のように変わった。
- 白いヘッダー（3 本の線はなし）、会場の写真の上に会場名を重ねるヒーロー、写真の下にアイコン付きの行で並べる会場の情報（カードにしない）
- 吹き出しのカードは薄い枠線とやわらかい影。検索欄・エリアのボタンの枠線は `--color-border-control`
- アイドルのタグ
- 評価の表示：星（数字を添える）と、軸ごとのアイコン（lucide の `Eye`・`HandHeart`・`Store`・`TrainFront`）の 2 種類。絵文字のラベル（`aria-hidden`）
- 軸ごとの行（ラベル・星・1 行で切ったコメント）
- 会場の評価：総合評価と 4 軸の平均
- 水玉の背景とシール風の影はなし

補足（「[Storybook を入れるか](08-storybook.md)」から）：
- 最初に Storybook 10.6.8 と `@storybook/nextjs-vite`、`@storybook/addon-a11y`・`@storybook/addon-docs` を devDependencies に入れ、Next.js 16.4・React 19.3・Vite 8・CSS Modules・`next/font/google` で動くかを確かめる（公式の動作の記録はなく、peer 依存の範囲だけが根拠）。動かなければ、開発のときだけ開ける見本のページ（本番のビルドでは外す）に切り替える。
- ストーリーは共通の部品だけに、部品の隣の `*.stories.tsx` で書く。状態（通常・無効・エラー・長い文字）を args で並べ、ライト・ダークはツールバーで切り替えられるようにする（テーマの付け方は、本物と同じ仕組みに合わせる）。
- a11y アドオンは `parameters.a11y.test: 'todo'`。Vitest アドオン（`@storybook/addon-vitest`）と play functions は使わない。テストは Vitest＋jsdom＋`vitest-axe` のまま。
- `package.json` に `storybook`（起動）の script を足す。公開はしない。

補足（「[マスコットのドット絵](10-mascot-pixel-art.md)」から）：マスコット（もちもち）の部品を作る。試作（`prototype/mascot-pixel-art` の `mascots.ts`・`PixelArt.tsx`）と同じく、文字のマス目を四角の集まりの SVG（`shape-rendering="crispEdges"`）にし、色は意味のトークン `--color-mascot-*`（輪郭・体・星・ほっぺ・汗など）で塗る。試作のコードはそのまま使わず書き直す。
- props で「表情」（ふつう・困り顔・はてな・寝ている・投稿の完了の 4 つ）と「小物」（なし・ペンライト・うちわ）を選ぶ。投稿の完了の 4 つからランダムに選ぶのは、使う側（画面）に任せるか部品に持たせるかを、作るときに決める。
- 飾りとして `aria-hidden`（`<img>` なら `alt=""`）にし、状態はそばの文字で伝える。
- 処理中の「跳ねる」は 2 コマの CSS アニメーションにし、`prefers-reduced-motion: reduce` で止める。
- ロゴの横（ペンライト）にも使う。

補足（「[ダークモードの配色](13-dark-mode-palette.md)」から）：
- 色の値（ライト・ダーク）は、そのチケットの表を使う。ライトのメインはペリウィンクルからミントに変わった。ダークは黒系の背景（`#16161c`）・明るめの灰色のカード（`#3a3a48`）・ペリウィンクル。ダークには飾り（模様・線）を付けない。
- ヘッダーは白ではなく、ページの背景と同じ色（ライトは `#f2fbf8`、ダークは `#24242d`）にし、下の薄い影で分ける。
- マスコットの体の色もテーマで切り替える（`--color-mascot-*`）。
- `DESIGN.md` のコントラストの表は、そのチケットの表から始める。
- 試作で見つけた不具合：grid で並べたカードの中に、1 行で切るテキスト（`white-space: nowrap` と `text-overflow: ellipsis`）があると、カードが画面からはみ出した。grid の要素は、既定では中身より細くならない（`min-width: auto`）ため。一覧の grid は `grid-template-columns: minmax(0, 1fr)` にする（または要素に `min-inline-size: 0`）。

## Answer

**土台を `develop` の作業ツリーに入れた**（未コミット）。部品は「[共通の部品の実装](15-common-components-impl.md)」に分けた。

### 範囲を決めたこと（このチケットの始めに）

- チケットを 2 つに分けた。このチケットは土台と、確認用のヘッダー（ロゴとダークモードのスイッチ）まで。
- 共通の部品として作るもの・縦切りで作るもの・今は作らないものは、「[共通の部品の実装](15-common-components-impl.md)」の問いに書いた。置き場所は `src/components/<部品名>/`。マスコットの投稿の完了の絵をランダムに選ぶのは使う側。

### 作ったもの

- Tailwind（`tailwindcss`・`@tailwindcss/turbopack`）を外し、`next.config.ts` の Turbopack の設定も消した。
- 入れたもの：`@base-ui/react` 1.9.0・`lucide-react` 1.75.0（最新の 1.88.0 は出て 2 日だったので決定どおり）、devDependencies に `storybook`・`@storybook/nextjs-vite`・`@storybook/addon-a11y`・`@storybook/addon-docs`（10.6.8）、`vitest-axe` 0.1.0。もとからあるパッケージで使われるバージョンが変わったものはない（`magic-string` は置き場所が変わっただけ）。
- トークン：`src/styles/tokens/primitive.css`（生の値）と `semantic.css`（意味のトークン）。値は「[ダークモードの配色](13-dark-mode-palette.md)」の表のまま。
- フォント：`src/styles/fonts.ts`（Zen Maru Gothic の 400・700）。
- 全体の CSS（`src/app/globals.css`）：フォーカスの線（3px・2px 離す）、`prefers-reduced-motion` で動きを止める、`scroll-padding` を `--scroll-padding-top`・`--scroll-padding-bottom` で入れる仕組み。
- ダークモード：`src/components/ThemeSwitch/`（`theme.ts`・`ThemeSwitch.tsx`）と `src/components/Header/`。`layout.tsx` の `<head>` に `<meta name="color-scheme">` と、保存した値を `<html data-theme>` に付ける script。
- テスト：`vitest.setup.ts` で `vitest-axe` の `toHaveNoViolations()` を使えるようにし、型は今の Vitest 向けに `src/test/vitest-axe.d.ts` で宣言し直した（vitest-axe の型は古い `Vi` 名前空間の書き方のため）。スイッチのテスト 6 件。道具の確認用の `toolchain.test.tsx` は消した。
- Storybook：`.storybook/`（ツールバーでテーマを「端末に合わせる・ライト・ダーク」で切り替え、本物と同じく `<html data-theme>` を変える。a11y は `test: 'todo'`。送信はオフ〈`disableTelemetry`〉）。`npm run storybook`・`npm run build-storybook`。ストーリーはスイッチとヘッダー。
- ドキュメント：`frontend/DESIGN.md`（トークンの用途・コントラストの表・テーマの仕組み・部品とライブラリの受け持ち）、`docs/accessibility-manual-checks.md`（手で確かめる項目と記録の欄）、`frontend/AGENTS.md` に対応ブラウザ。

### 作りながら決めたこと

- **色は `light-dark(ライト, ダーク)` で持つ**。ダークの値を「端末がダーク」と「スイッチでダーク」の 2 か所に書き写さずに済む。代わりに、`light-dark()` のない Safari 17.4 以前では色が付かない（Next.js 16 自体は Safari 16.4 から）。2026 年 12 月には少ないと見て切り捨てた（推測。割合は未確認。確かめるなら StatCounter などの統計）。影は `light-dark()` が使えない（色だけの関数）ので、影を 2 つ重ねて使わないほうを透明にした。
- **スイッチで端末と同じテーマに戻したら、保存した値を消す**。「[トークンの設計とダークモード](07-tokens-and-dark-mode.md)」の「押したら保存して固定する」を少し改めた。スイッチ 1 つで「端末に合わせる」にも戻れるようにするため（夜だけ自動でダークにしている人など）。端末の設定が後から保存した値と同じになっても、保存した値は消さない。
- **フォントは先読みしない**（`preload: false`）。`subsets: ["latin"]` でも、日本語の文字の範囲ごとのファイル 72 個（約 1.3MB）を全ページで先読みしていた。先読みを切ると、画面で使う文字の範囲のファイルだけを読む。
- **4 軸の `-soft` と、状態の色の成功・情報はまだ定義していない**。使う部品ができたときに足す（作ってから消すより、要るときに足すほうが簡単なため）。

### 確かめたこと

- `npm test`（型チェックとテスト 6 件）・`npm run lint`・`npm run build` が通る。
- ブラウザ（Chromium、幅 390px）：ライト・ダークの見た目、Tab で届いて Space で切り替わる、フォーカスの線が見える、再読み込みしてもダークのまま（ちらつきなし）。幅 320px と 160px（200% 拡大に相当）で横にはみ出さない（160px ではロゴが 2 行に折り返す）。動きを減らす設定でつまみの動きが止まる。
- Storybook 10.6.8 が Next.js 16.4.6・React 19.3・Vite 8・CSS Modules・`next/font/google` で動く（`storybook build` と、開いてダークに切り替えた表示）。見本のページへの切り替えは要らない。
- まだしていない：iPhone の VoiceOver・Mac の Safari での確認（手で確かめる項目の一覧の 1・2）。部品がそろう「[共通の部品の実装](15-common-components-impl.md)」の終わりにまとめて行う。

### 他のチケットへ

- 「[トークンの設計とダークモード](07-tokens-and-dark-mode.md)」：保存した値を消す動きに改めたことを追記した。
- 「[共通の部品の実装](15-common-components-impl.md)」：新しく作った。`-soft` は消すのではなく要るときに足す、に書き換えた。
- CONTEXT.md は変えない。ADR は残さない（`light-dark()` は書き方の選択で、トークンのファイルの中だけで戻せる）。

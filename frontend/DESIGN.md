# DESIGN.md

SEKI-REPO の見た目の正本。トークンの用途・使ってよい組み合わせ・コントラストを書く。値を変えたら、この表とコントラストの表を一緒に直す。

決めた経緯は UI/UX のマップ（`.scratch/ui-ux/`）の「トークンの設計とダークモード」「別の方向性との見比べ（1 回だけ）」「ダークモードの配色」を参照。

## ルール

- 見た目は部品ごとの `*.module.css` に、ふつうの CSS で書く（Tailwind は使わない。ADR 0014）。
- 部品は `src/components/<部品名>/` に、`<部品名>.tsx`・`.module.css`・`.stories.tsx`・`.test.tsx` を並べる。
- クラス名は BEM の完全な形で書き（`.search-field__icon`）、TSX からはブラケット記法で参照する（`styles["search-field__icon"]`）。名前で検索したとき、CSS と TSX の両方がすぐ見つかるようにするため。`&` は `:hover`・`::before`・`[data-*]` をつなぐときだけ使い、`&__icon` のようにクラス名を組み立てない。
- 状態は、HTML の属性 → ARIA 属性 → `data-*` の順で表し（`:disabled`・`[aria-pressed="true"]`・`[data-variant="outline"]`）、状態で変わる値は `--_` で始まる部品の中だけの変数に入れ直す。状態のためのクラス（`.button--disabled`）は作らない。
- 部品は外側の余白（`margin`）を持たない。部品どうしの間は、並べる親が `gap` で決める。部品の `className` は外から渡させない（props から外している）。
- トークンは 2 層。
  - `src/styles/tokens/primitive.css`：生の値。名前は「色相-明るさの段階」（`--mint-500`）。
  - `src/styles/tokens/semantic.css`：意味のトークン。名前は用途で付ける（`--color-text`）。
- **部品からは意味のトークンだけを参照する**。生の値（`--mint-500`）や色の値を部品に直接書かない。
- 余白は 4px 刻みで直接書き、トークンにしない（例外は `--spacing-tap` と `--container-content`）。
- 色だけで情報を伝えない。4 軸の色には軸の名前、星には数字を必ず添える。

## テーマ（ライト・ダーク）

- 色のトークンは `light-dark(ライト, ダーク)` で持つ。`:root` の `color-scheme` でどちらかが選ばれる。
- 既定は端末の設定（`prefers-color-scheme`）に従う。ヘッダーのスイッチで押すと `<html data-theme="light|dark">` が付き、`localStorage`（キー `color-scheme`）に保存する。端末の設定と同じテーマに戻したら、保存した値を消して端末に合わせる。
- 描く前のちらつきを防ぐため、`<head>` の小さな script が保存した値を `<html>` に付ける（`src/components/ThemeSwitch/theme.ts`）。
- 影はライトとダークで広がりも違うので、影を 2 つ重ね、使わないほうを透明にしている（`light-dark()` は色にしか使えないため）。
- 画像（座席レポ・会場の写真）はダークでも暗くしない。ダークには模様や線の飾りを付けない。

## 色のトークン

| トークン | ライト | ダーク | 使う場所 |
|---|---|---|---|
| `--color-bg` | `#f2fbf8` | `#16161c` | ページの背景 |
| `--color-header-bg` | `#f2fbf8` | `#24242d` | ヘッダー（境目は `--shadow-header`） |
| `--color-surface` | `#ffffff` | `#3a3a48` | カード・検索欄・エリアのボタン・スイッチ |
| `--color-text` | `#3f3436` | `#ececf3` | 本文 |
| `--color-text-muted` | `#75676a` | `#b8b8c8` | 日付・件数・1 行のコメント |
| `--color-accent` | `#4fc4a3` | `#949af3` | **塗り専用**。投稿のボタン・押したエリアのボタン・スイッチのつまみ |
| `--color-on-accent` | `#3f3436` | `#16161c` | `--color-accent` の塗りの上の文字 |
| `--color-accent-text` | `#1f7a62` | `#a9aefa` | リンク・ロゴ・エリアのボタンの文字 |
| `--color-border-control` | `#2f9a7c` | `#8288e2` | 操作する部品の枠線（検索欄・ボタン・入力欄・スイッチ）。3:1 以上 |
| `--color-border-card` | `#c4eadd` | `#55556a` | カードの枠線・区切り線。飾り（コントラストの対象外） |
| `--color-tag` | `#ffe2d9` | `#3d302c` | アイドルのタグの地 |
| `--color-on-tag` | `#3f3436` | `#ffd9cc` | アイドルのタグの文字 |
| `--color-star` | `#ffbe2e` | `#ffbe2e` | 点いた星（数字を添えるので 3:1 の対象外） |
| `--color-star-off` | `#d4d4d4` | `#5e5e74` | 消えた星・消えた軸のアイコン |
| `--color-axis-visibility` | `#2e8f6a` | `#3fae84` | 見やすさのアイコン |
| `--color-axis-fan-service` | `#d9577f` | `#e8678f` | ファンサのアイコン |
| `--color-axis-facilities` | `#a8740a` | `#e9a227` | 周辺施設のアイコン |
| `--color-axis-access` | `#3f82c4` | `#5a9bdc` | アクセスのアイコン |
| `--color-error-text` | `#b3123d` | `#ff8a80` | エラーの見出し・文字（アイコンと文字を添える） |
| `--color-warning-text` | `#8a5a00` | `#f0c060` | 注意の文字 |
| `--color-focus-ring` | `#1f7a62` | `#a9aefa` | フォーカスの線 |
| `--color-mascot-outline` | `#3f3436` | `#33344a` | マスコットの輪郭 |
| `--color-mascot-body` | `#aee5d3` | `#c9ccf8` | マスコットの体 |
| `--color-mascot-star` / `-highlight` / `-cheek` / `-sweat` / `-white` | `#ffbe2e` / `#ffe9a8` / `#ff9db3` / `#8fd0f0` / `#ffffff` | ライトと同じ | マスコットの星・ペンライト・明るい筋・ほっぺ・汗・白。飾り |

状態の色（成功・情報）と、4 軸の薄い背景用の色（`-soft`）は、使う部品ができたときに足す。

## コントラストの表

WCAG 2.2 AA：文字は 4.5:1 以上、操作する部品の枠線・意味のあるアイコン・フォーカスの線は 3:1 以上。

| 組み合わせ | ライト | ダーク | 基準 |
|---|---|---|---|
| 本文 対 背景 | 11.35 | 15.32 | 4.5 |
| 本文 対 カード | 11.96 | 9.51 | 4.5 |
| 補足の文字 対 背景 | 5.10 | 9.20 | 4.5 |
| 補足の文字 対 カード | 5.38 | 5.71 | 4.5 |
| リンク・ロゴ 対 背景 | 4.96 | 8.68 | 4.5 |
| リンク 対 カード | 5.23 | 5.39 | 4.5 |
| ロゴ 対 ヘッダー | 4.96 | 7.41 | 4.5 |
| 投稿のボタンの文字（`--color-on-accent` 対 `--color-accent`） | 5.56 | 7.01 | 4.5 |
| アイドルのタグの文字 | 9.76 | 9.68 | 4.5 |
| 検索欄・ボタンの枠線 対 背景 | 3.30 | 5.64 | 3 |
| 入力欄の枠線 対 カード | 3.48 | 3.50 | 3 |
| スイッチの枠線 対 ヘッダー | 3.30 | 4.81 | 3 |
| フォーカスの線 対 背景 | 4.96 | 8.68 | 3 |
| フォーカスの線 対 カード | 5.23 | 5.39 | 3 |
| 見やすさのアイコン 対 カード | 4.00 | 4.04 | 3 |
| ファンサのアイコン 対 カード | 3.74 | 3.60 | 3 |
| 周辺施設のアイコン 対 カード | 4.06 | 5.14 | 3 |
| アクセスのアイコン 対 カード | 4.04 | 3.81 | 3 |
| エラーの文字 対 カード | 6.84 | 4.90 | 4.5 |
| 注意の文字 対 カード | 5.93 | 6.61 | 4.5 |

余裕が小さいのは、ライトのリンク・ロゴ 対 背景（4.96）と、ライトの枠線 対 背景（3.30）。値を微調整するときは、この 2 つを基準より下げない。

## 文字

フォントは Zen Maru Gothic だけ（`next/font/google`、400 と 700）。先読みはしない（日本語のファイルが約 100 個に分かれていて、先読みすると全ページで約 1.3MB を読むため）。

| トークン | 大きさ | 使う場所 |
|---|---|---|
| `--text-caption` | 0.75rem | 件数・注記 |
| `--text-small` | 0.875rem | カードのメタ情報・タグ |
| `--text-body` | 1rem | 本文・入力欄（入力欄は 16px を下回らない） |
| `--text-heading` | 1.25rem | 見出し・ロゴ |
| `--text-title` | 1.5rem | ページの名前（会場名） |
| `--text-seat-number` | 1.625rem・太字 | 座席番号 |

行の高さは `--leading-body`（1.7）と `--leading-heading`（1.3、見出しと座席番号）。大きさは `rem` で書く（200% に拡大しても崩れないように）。

## 形・影・大きさ

| トークン | 値 | 使う場所 |
|---|---|---|
| `--radius-card` | 22px | カード |
| `--radius-control` | 8px | ボタン・検索欄・入力欄 |
| `--radius-tag` | 6px | アイドルのタグ・エリアのボタン |
| `--radius-pill` | 999px | スイッチ |
| `--shadow-card` | ライト `0 4px 8px` 黒 6%／ダーク `0 4px 12px` 黒 35% | カード |
| `--shadow-pop` | ライト `0 4px 10px` ミント 40%／ダーク `0 4px 14px` ペリウィンクル 35% | 画面の下に固定する投稿のボタン |
| `--shadow-header` | `0 1px 4px` 黒（ライト 6%／ダーク 35%） | ヘッダーの下の境目 |
| `--shadow-footer` | `0 -1px 4px` 黒（ライト 6%／ダーク 35%） | フッターの上の境目 |
| `--spacing-tap` | 44px | 主な操作の的の最小の大きさ |
| `--container-content` | 680px | PC での 1 カラムの幅 |

## 全体の仕組み（`src/app/globals.css`）

- `:focus-visible` で、3px の `--color-focus-ring` の線を 2px 離して出す。タップでは出ない。
- `prefers-reduced-motion: reduce` なら、アニメーションとトランジションを止める。
- 上に残す要素・下に固定する要素を作ったら、その高さを `--scroll-padding-top`・`--scroll-padding-bottom` に入れる（フォーカスが裏に隠れないように）。下は `FixedPostLink` が、自分がある画面でだけ `:root:has()` で入れる。上（スクロールしても残す検索欄とエリアのボタン）は、並べ方を決める会場ページ（縦切り 2）で入れる。
- grid で一覧を並べるときは `grid-template-columns: minmax(0, 1fr)` にする。1 行で切る文字があると、既定（`min-width: auto`）ではカードが画面からはみ出す。

## 部品とライブラリの受け持ち

部品を作るたびに、ライブラリ（Base UI）が受け持つことを書き足す。自分で書くのは見た目と、ライブラリが受け持たないことだけ。

| 部品 | Base UI が受け持つこと | 自分で書くこと |
|---|---|---|
| ダークモードのスイッチ（`ThemeSwitch`、`Switch`） | `role="switch"` と `aria-checked`、Tab で届くこと、Space・Enter で切り替え、オンのときの `data-checked` | 名前（`aria-label="ダークモード"`）、太陽・月のアイコン（飾り）、テーマの保存と端末の設定の見張り（`theme.ts`）、44px の的 |
| 入力欄の枠組み（`FormField`・`TextInput`・`Textarea`、`Field`） | ラベルと入力欄の結びつけ（`for`・`id`）、説明とエラーの文を `aria-describedby` で結びつける、`invalid` のときの `aria-invalid`、`match` が真のときだけエラーの文を出す | ラベル・説明・エラーの見た目、エラーのアイコン（飾り）、入力欄の文字を 16px より小さくしない。`Textarea` は `Field.Control` を `<textarea>` で描く（Base UI に複数行の部品はない）。エラーの文は React Hook Form の `fieldState.error?.message` を `error` に渡す |
| エリアのボタン（`ChipToggleGroup`、`ToggleGroup`・`Toggle`） | `aria-pressed`、グループの中を矢印キーで移る（Tab ではグループに 1 回だけ入る）、Space・Enter で押す、1 つだけ押された状態にする | グループの名前（`aria-label`）、押されているボタンをもう一度押しても外さない（Base UI は空にする）、44px の的 |
| カードの外枠（`BubbleCard`、`useRender`） | `render` で要素を差し替える仕組み（一覧ではカード全体をリンクにする） | 吹き出しのしっぽ（`data-shape="bubble"`）、枠線と影 |
| トーストの土台（`ToastRegion`・`useNotify`、`Toast`） | 知らせを `aria-live="polite"` の場所に出して読み上げる、自動で消す（5 秒）、一度に出す数（3）を超えた古いものに `data-limited`、F6 で通知の場所へ移る、「閉じる」は通知の場所にマウスやフォーカスが入ったときだけ読み上げに出す | 通知の場所の名前（`aria-label="お知らせ"`。既定は英語の「Notifications」）、`priority: 'low'` に固定、下に固定する投稿のリンクより上に出す（`--scroll-padding-bottom` を使う）、44px の「閉じる」。エラーには使わない |

Base UI を使わず、HTML の要素だけで作った部品：ボタン（`<button>`。`type="button"` を既定にする）、文字のリンク・下に固定する投稿のリンク（Next.js の `Link`）、検索欄（`<label>` の中に `<input type="search">`。名前は画面に出さず読み上げにだけ残す）、星の評価・アイコンの評価（`role="img"` と「見やすさ 5 段階中 4」の `aria-label`。星やアイコンの数は、画面に出す数字を四捨五入して数える）、アイドルのタグ、マスコット（`aria-hidden` の SVG）、フッター、状態の部品（`StateMessage`・`FormErrorBox`・`SkeletonCardList`・`LoginPrompt`）。

## 状態の部品の使い分け

決めた経緯は UI/UX のマップの「状態の見せ方」。どの `kind` でどの文言を出すかは各画面（縦切り）で決める。

| 部品 | 使う場面 | 読み上げ |
|---|---|---|
| `StateMessage` | 一覧の場所に出す空の一覧・読み込めない、画面ごと置き換える 404・一時停止中・投稿の完了。もちもちは 1 マス 6px | 文言だけを `role` で囲む（エラーは `alert`、空の一覧・投稿の完了は `status`、404・一時停止中はなし）。画面ごと置き換えるときは `titleAs="h1"` |
| `FormErrorBox` | 「投稿する」の上。項目に結びつかないエラー（429・401・`unknown` など） | `role="alert"`。出たときにフォーカスを移す。別のエラーに変わったときは親で `key` を変える |
| `SkeletonCardList` | ブラウザで取る一覧の処理中 | 画面に出さない「座席レポを読み込んでいます」を `role="status"` で |
| `LoginPrompt` | 匿名の人が使えない操作の代わり（「（ログインして感謝を伝える）」） | ふつうのリンク。戻り先は今のページのパス（クエリは付けない） |
| `useNotify` | 消えても困らない軽い知らせだけ（引き継ぎの知らせなど） | `polite` |

4 軸の英語のキー（`visibility`・`fanService`・`facilities`・`access`）は `src/lib/ratingAxes.ts` にまとめた仮の名前。データモデルで列の名前が決まったら合わせる。

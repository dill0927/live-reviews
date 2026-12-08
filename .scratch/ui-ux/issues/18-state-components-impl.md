# 状態の部品の実装

Type: task
Status: resolved（2026-12-08）
Blocked by: 16

## Question

「[状態の見せ方](16-state-presentation.md)」で共通の部品にすると決めたものを `frontend/src/components/` に実装する。縦切りが状態を出すときに、組み合わせるだけで済むところまで。

- `StateMessage`：もちもち（`Mascot`、真ん中は 1 マス 6px）＋見出し＋本文＋操作のボタン。`role`（`status`・`alert`）を受け取る。空の一覧・読み込めない・404・一時停止中・投稿の完了で使う
- `FormErrorBox`：「投稿する」の上の箱。出たときにフォーカスを移し、`role="alert"`
- `SkeletonCardList`：カードの骨組み＋読み上げ用の「読み込んでいます」（`role="status"`）。点滅は `prefers-reduced-motion` で止める
- `LoginPrompt`：「（ログインして〜）」の誘い。「ログイン」を `/login?next=<今のページ>` へのリンクにする（`next` の検証は「[ブラウザでの認証と XSS 対策](../../frontend/issues/05-auth-in-browser.md)」のとおり、`/` で始まり `//` で始まらないパス）
- トーストの土台：Base UI の Toast の Provider と表示場所をレイアウトに置く（`priority: 'low'`・自動で消える知らせだけ）
- 作り方は「[共通の部品の実装](15-common-components-impl.md)」と同じ（CSS Modules の BEM、Storybook のストーリー、vitest-axe、手で確かめる項目を [docs/accessibility-manual-checks.md](../../../docs/accessibility-manual-checks.md) に）
- 見た目は試作 `prototype/state-presentation` の A を土台にし、試作のコードはそのまま持ち込まず書き直す

## Answer

**状態の部品 5 つを `src/components/` に入れ、トーストの土台を `layout.tsx` に置いた**（未コミット）。

### 作った部品

| 部品 | 中身 |
|---|---|
| `StateMessage` | もちもち（1 マス 6px）＋見出し＋本文＋操作。`expression`・`item`・`bouncing`・`title`・`titleAs`（`h1`・`h2`・`p`。既定は `p`）・`body`・`requestId`（「エラー番号：…」を小さく）・`role`（`status`・`alert`）・`children`（ボタン） |
| `FormErrorBox` | 赤い枠の箱。`role="alert"`、出たときに箱へフォーカスを移す。`title` と `children`（次にできること。リンクを含めてよい） |
| `SkeletonCardList` | `BubbleCard` の骨組みを `count` 個（既定 3）。画面に出さない `label`（既定「座席レポを読み込んでいます」）を `role="status"` で。点滅は `prefers-reduced-motion: no-preference` のときだけ |
| `LoginPrompt` | 「（**ログイン**して感謝を伝える）」。`children` に「ログイン」に続く文を渡す。リンクは `/login?next=<今のパス>` |
| `ToastRegion`・`useNotify` | Base UI の Toast の Provider と表示場所。`useNotify()` が返す関数に文言を渡すと、`priority: 'low'` で 5 秒出す |

### 作りながら決めたこと

- **`StateMessage` の読み上げの範囲は文言だけ**にし、操作のボタンは `role` の外に置いた。ボタンの名前まで読み上げると、変わったことが伝わりにくいため。
- **見出しの要素を選べるようにした**（`titleAs`）。画面ごと置き換える 404・一時停止中・投稿の完了ではページの見出し（`h1`）になり、一覧の場所に出す空の一覧などでは見出しにしない。試作は見えない `h1` と見える文言を別々に置いていて、同じ文が 2 回読まれていた。
- **`FormErrorBox` は出たときに 1 回だけフォーカスを移す**。別のエラーに変わったときにも移したいなら、親で `key` を変えて作り直す。フォーカスの線（ミント）が赤い枠の外に出るが、キーボードの人に「ここへ移った」と伝わるので消さない。
- **`LoginPrompt` の戻り先はパスだけ**（`usePathname`）にし、クエリ（`?seat=...` など）は付けない。`useSearchParams` は Cache Components で `<Suspense>` が要る。パスは必ず `/` で始まるので、受け取る側の検証（`/` で始まり `//` で始まらない）にも通る。
- **トーストの「閉じる」は Base UI の作りのまま**にした。Base UI は、通知の場所にマウスやフォーカスが入ったとき（F6 でも入れる）だけ「閉じる」を読み上げに出す。自動で消える軽い知らせだけに使うので、それで足りる。
- **通知の場所の名前を「お知らせ」にした**。Base UI の既定は英語の「Notifications」で、そのままだと日本語のページで英語が読み上げられる。
- **トーストは画面の下に出し、下に固定する投稿のリンクがある画面ではその上に出す**。`FixedPostLink` が入れる `--scroll-padding-bottom` を使う。
- 「X で共有する」のボタン（黒い塗り）は、投稿の完了の画面と一緒に縦切り 3 で作る。Storybook の `Posted` は並びの確認のため、ふつうのボタンで代わりに置いた。
- トークンは足していない（エラーの箱はあるトークンで足りた。成功・情報の色は使う部品がまだない）。

### 確かめたこと

- `npm test`（型チェックとテスト 34 件。部品ごとに vitest-axe）・`npm run lint`・`npm run build`・`npm run build-storybook` が通る。
- Storybook（Chromium、幅 390px）で、`StateMessage`（投稿の完了・エラー番号つきのエラー）・`FormErrorBox`・`SkeletonCardList`・`LoginPrompt` をライト・ダークで見た。トーストは出して、投稿のリンクのない画面で下に出ることを見た。
- `DESIGN.md` に、トーストのライブラリの受け持ちと、状態の部品の使い分けの表を足した。手で確かめる項目に 1-7（エラーの箱へのフォーカス）と 2-5（状態の変化の読み上げ）を足した。

### 手での確認

- **Safari でのキーボード（1-7）と動きを減らす設定（4-1、骨組みの点滅）は未**。iPhone の VoiceOver（2-1・2-5）とあわせて、縦切り 1 の画面ができたときの確認でまとめて行う。

### 他のチケットへ

- 縦切り（フロントエンドのマップ）：各画面の文言と `kind` からの振り分け、投稿の完了の画面（「X で共有する」を含む）、ありがとうのボタン、画像の枠は「[状態の見せ方](16-state-presentation.md)」のとおり縦切りで作る。
- **未確認**：Cache Components で、動的なルート（`/venues/[id]` など）の中の `usePathname` が `<Suspense>` を求めないか。縦切り 1・2 で `LoginPrompt` を置いたときに `npm run build` で確かめる。
- CONTEXT.md は変えない。ADR は残さない（部品の作りはあとから変えられる）。

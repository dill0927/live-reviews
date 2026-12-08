# UI/UX（領域別マップ）

Label: wayfinder:map
Status: 進行中（2026-12-03 作成）
親：[SEKI-REPO リプレイス（メタマップ）](../seki-repo-replace/map.md) の「領域別マップへの引き継ぎ」の 4 番目

## Destination

見た目と操作の方針（デザインの方向性、トークン、UI ライブラリ、ダークモード、アクセシビリティの基準、エラー・処理中・空の状態の見せ方、投稿フローの操作）が決まり、トークンと共通の部品が `frontend/` に実装されている。縦切り 1〜7 の各画面は、このマップへ判断を戻さずに作れる。各画面の実装そのものは縦切りで行う。

## Notes

- **土台は縦切りの前、画面ごとの仕上げは縦切りの後**。メタマップの順番（縦切りの後に UI/UX）を変え、縦切り 1 から「Tailwind だけの仮の見た目」ではなく、このマップで作る土台の上に画面を作る。画面ごとに磨く作業は、対応する縦切りが終わるまで blocked にする（2026-12-03 に決定）。
- **実装を含むマップ**。ただし本物として `develop` に実装するのは「新しい `frontend/` の土台」と「トークンと共通の部品」だけ。方向性・配色・画面の比較など見比べるための試作は捨てる前提で、HTML のページか `prototype/<名前>` ブランチに置き、`develop` にはマージしない。
- 旧 `frontend/` は `develop` から消し、参考に見たいときは `main` ブランチで見る（prod は `main` の旧フロントのまま）。今の見た目（コーラルのブランド色・Zen Maru Gothic）は比べて選んだ記録がないので、方向性から決め直す（結論が「引き継ぐ」でもよい）。
- **Figma**：「デザインの方向性」のチケットで、案の 1 つを任意で Figma で描いてよい（描いたら Figma MCP で読んでコードの試作にする。使うときは claude.ai のコネクタ設定で Figma の認証が要る）。トークンを決めた後は、コードだけを正とする。
- 端末はモバイルファースト。PC は幅を広げても崩れなければよい（詳しくは「使う人と使う場面」で言葉にする）。
- セッションごとに `/grilling` と `/domain-modeling` を使う。research チケットは `/research` のサブエージェントで解決し、結果は `docs/research/` に置く。prototype チケットは `/prototype` を使う。見た目の判断では `frontend-design`・`design-tokens`・`accessibility-a11y`・`modern-web-guidance`、部品の実装では `styling`・`tsx-markup`・`component-design`・`express-ui-state`、Storybook なら `react-storybook` のスキルも参照する。
- 用語は [CONTEXT.md](../../CONTEXT.md) に従う（「座席レポ」「4 軸評価」「アイドル」など。画面の文言も同じ）。ADR の 3 条件（元に戻しにくい・背景なしでは意外・本物のトレードオフ）を満たす判断は `docs/adr/` に残す。
- 学習も兼ねるので、各判断では「なぜそうするか」を言語化する。
- コスト：固定費のかかる道具やサービスは使わない。
- チケットのファイルは `issues/` にある。frontier（今取りかかれるもの）は、`Status: open` で、`Blocked by` のチケットがすべて resolved のもののうち、番号が若い順。取りかかるときは `Status: claimed` にしてから始める。
- 決定済みの前提（チャーティング時に確定）：
  - フロントの構成・ライブラリ・データ取得・フォーム（React Hook Form ＋ zod）・テスト（Vitest・Testing Library・MSW）は [フロントエンド](../frontend/map.md) のマップのとおり。
  - 「会場の平均評価にファンサを含めるか」（メタマップからの申し送り）は、チャーティングの時点では CONTEXT.md のとおり「出さない」だったが、「[別の方向性との見比べ（1 回だけ）](issues/12-alternative-direction-comparison.md)」で「出す」に改めた。
  - 旧サイトの評価軸の色には旧仕様の「音響」（`--sound`）が残っていて、今の 4 軸評価と合っていない。トークンの設計で決め直す。

## Decisions so far

<!-- 解決したチケットごとに1行：[チケット名](issues/NN-xxx.md) — 結論の要約 -->
- [新しい frontend/ の土台を作る](issues/01-new-frontend-scaffold.md) — 旧 frontend/ を消し（旧版は main で見る）、Next.js 16.4.6・Cache Components で作り直した。テストは Vitest・Testing Library・jsdom まで土台に入れ、MSW は縦切り 1 で足す。`make dev`・`make test` を用意
- [UI ライブラリの調査](issues/03-ui-library-research.md) — shadcn/ui は Base UI が既定（Radix・React Aria も選べる）。部品の数は React Aria が最多、Base UI は日付・ファイル選択・並べ替えなし。IME のコンボボックスはどちらも未解決の不具合ありで試作で確認、今の CSP で止まる書き方はなし（調査：[ui-library.md](../../docs/research/ui-library.md)・[ui-libraries.md](../../docs/research/ui-libraries.md)）
- [使う人と使う場面](issues/02-users-and-scenes.md) — 主役は読む人で、最重要の操作は「同じ会場の座席レポを座席番号で探して見比べる」。物差しは「身近さ（洗練されすぎない平成っぽさ、大人っぽすぎない）」と「探しやすさ」。AI っぽさ・ライブラリの既存パーツ感は避け、a11y を優先。PC は中央 1 カラム。マスコットはドット絵で作り直す
- [デザインの方向性](issues/04-design-direction.md) — 今の見た目を引き継ぐ雰囲気（Zen Maru Gothic・大きめの角丸）で、配色はオレンジ＋ラベンダー、白い背景に薄い水玉、カードは枠線付きの吹き出しの形、座席番号は飾りなしの太字、4 軸は軸ごとに色を分ける（ブランド色 1 つの決定を改めた）。座席番号の検索と画面の下の投稿のボタンは必須。会場ページの上に会場の情報と 3 軸の平均を出す
- [アクセシビリティの基準](issues/05-accessibility-baseline.md) — WCAG 2.2 AA（コントラストは文字 4.5:1・枠線など 3:1）に加え、主な操作は 44px、`prefers-reduced-motion` も守る。axe は共通の部品の Vitest にだけ入れ、コントラストはトークンの表で確かめる。手での確認はキーボード・iPhone の VoiceOver・200% 拡大で、部品と縦切りごと。画像の代替テキストは座席レポの情報から組み立てる
- [UI ライブラリとアイコン・トーストの決定](issues/06-ui-library-decision.md) — Base UI を直接入れ、shadcn/ui は見本として読むだけ（[ADR 0013](../../docs/adr/0013-base-ui-without-shadcn.md)）。アイコンは lucide-react（Google・X のロゴは公式の SVG）、トーストは Base UI の Toast。IME のコンボボックスは試作のチケットに分けた。ライブラリが受け持つことは部品ごとに書き出す
- [トークンの設計とダークモード](issues/07-tokens-and-dark-mode.md) — Tailwind をやめて CSS Modules にし（[ADR 0014](../../docs/adr/0014-css-modules-instead-of-tailwind.md)）、トークンは生の値と意味のトークンの 2 層の CSS 変数で、正本は `frontend/DESIGN.md`。部品の形は濃い枠線で見せ、オレンジは塗りと文字で分け、4 軸の色は 3:1 まで暗くする（元の明るい色は薄い背景用）。ダークモードを入れ、雰囲気をガラッと変える。切り替えはヘッダーの太陽・月のスイッチで、最初は端末の設定に従う。色などの値は、別の方向性との見比べ次第で見直す
- [別の方向性との見比べ（1 回だけ）](issues/12-alternative-direction-comparison.md) — 旧サイト寄せの雰囲気（白いヘッダー・Zen Maru Gothic・写真に会場名、情報は写真の下に行で）に今の方向性の吹き出しのカードを合わせ、配色はペリウィンクル（`#949af3`・タグはピーチ。ライトの色は後で「ダークモードの配色」でミントに改めた）。カードは絵文字のラベル＋星と数字、コメントは軸ごとに 1 行。会場の評価は総合評価と 4 軸（ファンサも出す。CONTEXT.md を改めた）で、軸ごとのアイコン。操作する部品の枠線は 3:1、カードは薄い枠線と影に改めた
- [Storybook を入れるか](issues/08-storybook.md) — 入れる（10.6.8・`@storybook/nextjs-vite`、devDependencies）。目的は状態ごとに並べて見ることと部品の作業台。ストーリーは共通の部品だけ。Vitest アドオン・play functions はテストに使わず（Browser Mode が前提のため）、a11y アドオンは警告だけ。公開は CI/CD のマップへ。Next.js 16 で動かなければ見本のページに切り替える（調査：[storybook.md](../../docs/research/storybook.md)）
- [マスコットのドット絵](issues/10-mascot-pixel-art.md) — 「もちもち」（ペリウィンクルの丸い未知の生き物に星のアンテナ）をドット絵の SVG で作る。小物はなし・黄色のペンライト・ハートのうちわの 3 つで、ロゴの横はペンライト。空の一覧・処理中（跳ねる）・エラー・404・一時停止中・投稿の完了（4 つの表情からランダム）の絵を決めた。既存のキャラに似せない
- [日本語 IME でのコンボボックスの確認](issues/11-ime-combobox-prototype.md) — 実機での確認は全部できあがった最後（prod の切り替えの前）に回し、それまでは Base UI の Combobox・Autocomplete で進める（暫定。自分の部品で包んで差し替えやすくする）。試作は `prototype/ime-combobox` に残した
- [ダークモードの配色](issues/13-dark-mode-palette.md) — ダークは黒系の背景（`#16161c`）に明るめの灰色のカード（`#3a3a48`）、メインはペリウィンクル、飾りはなし。あわせてライトのメインをミント（`#4fc4a3`）に、ヘッダーをページの背景と同じ色に改めた。マスコットの体の色もテーマで変わる。ライト・ダークのトークンの値とコントラストの表はチケットに
- [トークンと共通の部品の実装](issues/09-tokens-and-components-impl.md) — 土台だけにして、部品は「[共通の部品の実装](issues/15-common-components-impl.md)」に分けた。Tailwind を外し、トークン（`light-dark()` でライト・ダーク。Safari 17.4 以前は切り捨て）・Zen Maru Gothic（先読みなし）・ダークモードのスイッチとヘッダー・vitest-axe・Storybook（Next.js 16.4 で動いた）・`frontend/DESIGN.md`・手で確かめる項目の一覧を入れた。端末と同じテーマに戻したら保存した値を消す、に改めた
- [座席レポの OG カードとトップの OG 画像の見た目](issues/14-og-card-design.md) — どちらもミントの地に白いチケットの形。座席レポは本体に公演名（なければ会場名）・アイドル・会場・4 軸の評価（軸ごとのアイコン＋星＋数字）、半券に座席とロゴ、うちわを持ったもちもち。長い文字は小さくする・行数で切る・「…」。トップのキャッチコピーは仮で縦切り 1 で決める。試作は `prototype/og-card`
- [共通の部品の実装](issues/15-common-components-impl.md) — 部品 14 個（ボタン・リンク・下に固定する投稿のリンク・入力欄の枠組み・検索欄・エリアのボタン・フッター・カードの外枠・星とアイコンの評価・アイドルのタグ・マスコットなど）を入れた。CSS Modules は BEM の完全なクラス名とブラケット記法にそろえた。エリアのボタンは、中を矢印キーで移る作りのまま。iPhone の VoiceOver の確認は縦切り 1 に回した
- [状態の見せ方](issues/16-state-presentation.md) — エラーはすべて起きた場所のそばに出し、トーストは軽い知らせだけ。投稿の完了は専用の画面（URL は変えない）で「X で共有する」に誘う。処理中は一覧は骨組み・送信中はボタン・画像はその枠で。匿名の人が使えない操作は「（ログインして感謝を伝える）」で誘い、いいねは「ありがとう」に改めた（CONTEXT.md）。部品は「[状態の部品の実装](issues/18-state-components-impl.md)」に分けた。試作は `prototype/state-presentation`
- [投稿フローの操作](issues/17-post-flow-interaction.md) — 1 ページで、4 軸は星のラジオボタン（最初は未選択）、コメント欄は開いたまま。コメントは 4 軸とも必須に改め、音の聞こえ方は見やすさのコメントで補う（CONTEXT.md）。軸の説明はプレースホルダーの問いかけ、軸のカードは角 8px・薄い枠線・影なし。座席番号は「チケットに書いてあるとおりに」、公演名は同じアイドルの既存の公演名を件数順に候補に出す（API は申し送り）。匿名には「匿名ユーザーとして投稿されます。」。`RatingInput` は「[4 軸評価の入力の部品の実装](issues/19-rating-input-impl.md)」に分けた。試作は `prototype/post-flow`
- [状態の部品の実装](issues/18-state-components-impl.md) — `StateMessage`（`role` は文言だけ・`titleAs` で見出しに）・`FormErrorBox`（出たらフォーカス）・`SkeletonCardList`・`LoginPrompt`（戻り先はパスだけ）・トーストの土台（`ToastRegion`・`useNotify`、通知の場所の名前は「お知らせ」）を入れた。Safari と VoiceOver の手での確認は縦切り 1 に回した

## Not yet specified

- **画面ごとの仕上げ**：縦切り 1〜7 の各画面を、縦切りが終わった後に磨く。どの縦切りの後に何をするかは、縦切りが進んでから切る。

## Out of scope

- 各画面の実装：縦切りで行う。
- E2E テスト：CI/CD のマップで扱う。

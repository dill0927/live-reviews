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
  - 「会場の平均評価にファンサを含めるか」（メタマップからの申し送り）は、CONTEXT.md の **ファンサ** に「会場ごとの平均は出さない」とあるので決定済み。
  - 旧サイトの評価軸の色には旧仕様の「音響」（`--sound`）が残っていて、今の 4 軸評価と合っていない。トークンの設計で決め直す。

## Decisions so far

<!-- 解決したチケットごとに1行：[チケット名](issues/NN-xxx.md) — 結論の要約 -->
- [新しい frontend/ の土台を作る](issues/01-new-frontend-scaffold.md) — 旧 frontend/ を消し（旧版は main で見る）、Next.js 16.4.6・Cache Components で作り直した。テストは Vitest・Testing Library・jsdom まで土台に入れ、MSW は縦切り 1 で足す。`make dev`・`make test` を用意
- [UI ライブラリの調査](issues/03-ui-library-research.md) — shadcn/ui は Base UI が既定（Radix・React Aria も選べる）。部品の数は React Aria が最多、Base UI は日付・ファイル選択・並べ替えなし。IME のコンボボックスはどちらも未解決の不具合ありで試作で確認、今の CSP で止まる書き方はなし（調査：[docs/research/ui-library.md](../../docs/research/ui-library.md)）

## Not yet specified

- **状態の見せ方**：エラー（`ApiError` の `kind` ごと）・処理中・空の一覧・一時停止中（HTTP 540）・429 の残り時間・画像の変換中（申し送り：[画像パイプラインの決定](../seki-repo-replace/issues/08-image-pipeline-decision.md)、[データストアと認証基盤の選定](../seki-repo-replace/issues/06-datastore-auth-selection.md)、[ブラウザでの認証と XSS 対策](../frontend/issues/05-auth-in-browser.md)）。トーストに出すか画面に出すかは UI ライブラリとトーストの決定の後でないと決められない。
- **投稿フローの操作**：4 軸評価の入力の仕方、公演名の書き方をそろえる誘導（例の提示、既存の公演名を候補に出す。申し送り：[座席レポのテーブル](../data-model/issues/09-seat-report-table.md)）、アイドルの追加、画像の選択・並べ替え・変換待ち、匿名から本登録へ誘う場面（申し送り：[投稿フォームと画像アップロード](../frontend/issues/14-post-form-and-image-upload.md)）。部品が決まってから試作で決める。
- **画面ごとの仕上げ**：縦切り 1〜7 の各画面を、縦切りが終わった後に磨く。どの縦切りの後に何をするかは、縦切りが進んでから切る。
- **座席レポの OG カードのデザイン**（`next/og`。作り方は [OG 画像・sitemap・generateMetadata](../frontend/issues/13-og-sitemap-metadata.md) で決定済み）。トークンが決まってから。

## Out of scope

- 各画面の実装：縦切りで行う。
- E2E テスト：CI/CD のマップで扱う。

# UI ライブラリの調査

Type: research
Status: resolved（2026-12-03）
Blocked by:

## Question

Next.js 16（React 19.3・Turbopack）と Tailwind v4 で使う UI ライブラリ（見た目のない部品の土台を含む）の候補を、一次情報で比べる。

- 候補：shadcn/ui（Radix 版・Base UI 版）、Radix Primitives、Base UI、React Aria Components、Ark UI / Park UI、Headless UI。ほかに有力なものがあれば足す
- それぞれについて：調査日時点の最新版、React 19・Next.js 16（Server Components・`'use client'` の境目）・Tailwind v4 への対応、メンテナンスの状況（リリースの頻度、Radix の今後など）
- 配り方の違い：コードをコピーして持つ（shadcn/ui）か、パッケージとして入れるか。トークン（CSS 変数）とダークモードの組み込み方
- アクセシビリティ：キーボード操作・フォーカス管理・スクリーンリーダー対応を部品がどこまで持つか。日本語の IME 入力でのコンボボックス（候補の表示）の挙動
- このサービスで要る部品があるか：ダイアログ、ドロワー（スマホの下から出るシート）、コンボボックス（アイドル・公演名の候補）、トースト、タブ、評価の入力（4 軸評価。ラジオグループかスライダーか）、日付の入力（参戦日、未来は不可）、ファイル選択と並べ替え
- React Hook Form との組み合わせ方
- アイコン（react-icons・lucide-react など）とトースト（react-hot-toast・sonner など）の現状。UI ライブラリと組みで使われるもの
- CSP（`'unsafe-inline'` を許した固定の値。[ADR 0012](../../../docs/adr/0012-session-in-localstorage-and-static-csp.md)）で問題になる書き方（インラインの style の注入など）がないか

結果は「UI ライブラリとアイコン・トーストの決定」の判断材料にする。

## Answer

調査：[docs/research/ui-library.md](../../../docs/research/ui-library.md)、[docs/research/ui-libraries.md](../../../docs/research/ui-libraries.md)（同じ問いを 2 つのサブエージェントが別々に調べた。大筋は一致し、矛盾はない。後者は配られている JS を読んで確かめた箇所が多く、2 週間ルールに沿った版と推奨案も書いている）

- **shadcn/ui は 2026-07 から Base UI が既定**（Radix は `-b radix` で選べ、非推奨ではない）。同じ月に React Aria も土台に加わった。配り方はコードのコピーで、Tailwind v4・React 19 に対応済み（OKLCH の CSS 変数＋`@theme inline`、ダークモードは next-themes）。
- **Radix は保守は続く（WorkOS、2026-10 にもコミット）が Combobox・Drawer・日付の入力がない**。shadcn/ui の Radix 版でも Combobox は Base UI、Drawer は保守の止まった `vaul`。
- **Base UI（1.9.0、毎月リリース）** は Dialog・Drawer（スワイプ、スマホのキーボード対応）・Combobox・Toast・Tabs・Radio Group・Slider を持ち、React Hook Form の公式の手引きもある。日付の入力・ファイル選択・並べ替えはない。
- **React Aria Components（1.23.0）** は部品がいちばん多い（DatePicker・FileTrigger・DropZone・ドラッグでの並べ替え・Sheet）。Toast はまだ `UNSTABLE_`。`client-only` なので `'use client'` のファイルから使う。Park UI は Panda CSS 前提、Headless UI は 2026-04 から出ておらず部品も足りない。
- **日本語 IME のコンボボックス**は、Base UI に「変換中に候補をタップすると未確定の文字が残る」（#5574）、React Aria に「Safari で変換を Esc で取り消すとダイアログが閉じる」（#11025）の不具合が open。試作で実機を触って確かめる必要がある。
- **今の固定の CSP（`'unsafe-inline'` あり）で止まる書き方は見つからなかった**（インラインの `<style>`・`style` 属性・next-themes の `<script>` はどれも通る）。
- アイコンは lucide-react（1.87.0、shadcn/ui の例と同じ）、トーストは Sonner（2.0.8、shadcn/ui の全土台で使う）が組みの定番。旧サイトの react-icons・react-hot-toast もリリースは続いている。
- 未確認：IME の実機の挙動、Turbopack・Cache Components の下でのビルド、React Aria の並べ替えのタッチ・読み上げ、CSP の違反がコンソールに出ないか。
- 補足（ui-libraries.md から）：
  - 2 週間ルールに沿った版：@base-ui/react 1.9.0、react-aria-components 1.22.1（1.23.0 は 12-02 公開）、lucide-react 1.75.0、sonner 2.0.8。
  - React Aria の公式の Next.js 手順はルートレイアウトで `headers()` を読み、Cache Components のキャッシュと衝突する。日本語だけなので `ja-JP` 固定で避けられる見込み（未確認）。
  - **lucide-react 1.x ではブランドのロゴ（Google・X など）が削除された**。ログインのボタンのロゴは SVG を自分で置く。
  - 推奨案（決定ではない）：shadcn/ui の Base UI 版、トーストは shadcn の `toast`（Base UI）、アイコンは lucide-react。日付は `<input type="date" max>`、画像の並べ替えは「上へ・下へ」のボタンから。次の候補は React Aria 版。

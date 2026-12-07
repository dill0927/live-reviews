# 座席レポの OG カードとトップの OG 画像の見た目

Type: prototype
Status: open
Blocked by:

## Question

SNS で共有したときに出る、座席レポの OG カード（`next/og`、`app/seat-reports/[id]/opengraph-image.tsx`）と、トップの固定の OG 画像の見た目を、捨てる前提の試作で見比べて決める。

- 載せる情報は「[OG 画像・sitemap・generateMetadata](../../frontend/issues/13-og-sitemap-metadata.md)」で決定済み：アイドル名・会場名・座席・公演名（あれば）・見やすさの評価（★）・サイトのロゴ。投稿者の名前とコメント本文は載せない。その後「[別の方向性との見比べ（1 回だけ）](12-alternative-direction-comparison.md)」で評価が 4 軸＋総合評価になったので、載せる評価を見やすさだけにするか、4 軸か総合評価にするかも、ここで比べる
- 色・フォントは「[ダークモードの配色](13-dark-mode-palette.md)」のライトの値（ミント・Zen Maru Gothic）。SNS の画面はライトとは限らないので、カードはテーマによらず 1 つにする
- マスコット（もちもち）のふつうの顔を載せる（「[マスコットのドット絵](10-mascot-pixel-art.md)」）。小物はここで決める
- 長い座席番号・公演名・アイドル名で崩れないか（1 行に収まらないときの扱い）
- 日本語のフォントは、使う文字だけを Google Fonts から取る（決定済み）。`next/og` で使えない CSS（`next/og` は flexbox の一部だけ）に注意する

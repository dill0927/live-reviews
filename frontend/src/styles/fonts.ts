import { Zen_Maru_Gothic } from "next/font/google";

// 先読みはしない。日本語のフォントは文字の範囲ごとに約 100 個のファイルに分かれていて、
// 先読みにすると全ページで約 1.3MB を読むため。preload を切ると、画面で使う文字の範囲のファイルだけを読む
export const zenMaruGothic = Zen_Maru_Gothic({
  weight: ["400", "700"],
  subsets: ["latin"],
  display: "swap",
  preload: false,
  variable: "--font-zen-maru-gothic",
});

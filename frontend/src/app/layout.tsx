import type { Metadata } from "next";
import { Footer } from "@/components/Footer/Footer";
import { Header } from "@/components/Header/Header";
import { applyStoredThemeScript } from "@/components/ThemeSwitch/theme";
import { ToastRegion } from "@/components/ToastRegion/ToastRegion";
import { zenMaruGothic } from "@/styles/fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "SEKI-REPO",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // data-theme は描く前に <head> の script が付けるので、React との食い違いを許す
    <html lang="ja" className={zenMaruGothic.variable} suppressHydrationWarning>
      <head>
        <meta name="color-scheme" content="light dark" />
        <script dangerouslySetInnerHTML={{ __html: applyStoredThemeScript }} />
      </head>
      <body>
        <ToastRegion>
          <Header />
          {children}
          <Footer />
        </ToastRegion>
      </body>
    </html>
  );
}

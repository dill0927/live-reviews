"use client";

import { usePathname } from "next/navigation";
import { TextLink } from "@/components/TextLink/TextLink";
import styles from "./LoginPrompt.module.css";

type LoginPromptProps = {
  // 「ログイン」に続く文。例：「して感謝を伝える」「すると画像を付けられます」
  children: string;
};

// 匿名の人が使えない操作の代わりに出す誘い。押せないボタンにはせず、ログインへのリンクにする。
// 戻り先（next）は今のページのパス。受け取る側（ログインの画面）で「/ で始まり // で始まらない」ことを確かめる
export function LoginPrompt({ children }: LoginPromptProps) {
  const pathname = usePathname();

  return (
    <span className={styles["login-prompt"]}>
      （<TextLink href={{ pathname: "/login", query: { next: pathname } }}>ログイン</TextLink>
      {children}）
    </span>
  );
}

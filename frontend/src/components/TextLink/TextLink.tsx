import Link from "next/link";
import type { ComponentProps } from "react";
import styles from "./TextLink.module.css";

// 文の中や一覧に置く、文字だけのリンク。色だけに頼らず下線を付ける
export function TextLink(props: Omit<ComponentProps<typeof Link>, "className">) {
  return <Link {...props} className={styles["text-link"]} />;
}

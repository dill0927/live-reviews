import Link from "next/link";
import type { ComponentProps } from "react";
import styles from "./FixedPostLink.module.css";

// 画面の下に固定する、投稿の画面へのリンク。押すと別の画面へ移るので、ボタンではなくリンクにする
export function FixedPostLink(props: Omit<ComponentProps<typeof Link>, "className">) {
  return (
    <div className={styles["fixed-post-link"]}>
      <Link {...props} className={styles["fixed-post-link__link"]} />
    </div>
  );
}

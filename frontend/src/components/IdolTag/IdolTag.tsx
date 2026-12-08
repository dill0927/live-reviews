import type { ComponentProps } from "react";
import styles from "./IdolTag.module.css";

export function IdolTag(props: Omit<ComponentProps<"span">, "className">) {
  return <span {...props} className={styles["idol-tag"]} />;
}

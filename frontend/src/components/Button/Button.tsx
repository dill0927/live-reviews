import type { ComponentProps } from "react";
import styles from "./Button.module.css";

type ButtonProps = Omit<ComponentProps<"button">, "className"> & {
  // filled：その画面で一番押してほしい操作。outline：それ以外
  variant?: "filled" | "outline";
};

export function Button({ variant = "filled", type = "button", ...props }: ButtonProps) {
  return <button {...props} type={type} className={styles["button"]} data-variant={variant} />;
}

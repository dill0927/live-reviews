import { Search } from "lucide-react";
import type { ComponentProps } from "react";
import styles from "./SearchField.module.css";

type SearchFieldProps = Omit<ComponentProps<"input">, "className" | "type"> & {
  // 画面には出さず、読み上げで入力欄の名前として読む（虫眼鏡のアイコンと例の文で見た目は伝わる）
  label: string;
};

export function SearchField({ label, ...props }: SearchFieldProps) {
  return (
    <label className={styles["search-field"]}>
      <Search className={styles["search-field__icon"]} aria-hidden />
      <span className={styles["search-field__label"]}>{label}</span>
      <input {...props} type="search" className={styles["search-field__input"]} />
    </label>
  );
}

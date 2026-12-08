import { Field } from "@base-ui/react/field";
import type { ComponentProps } from "react";
import styles from "./Textarea.module.css";

// FormField の中に置く複数行の入力欄。Base UI に複数行の部品はないので、Field.Control を <textarea> で描く
export function Textarea(props: Omit<ComponentProps<"textarea">, "className">) {
  return <Field.Control render={<textarea {...props} className={styles["textarea"]} />} />;
}

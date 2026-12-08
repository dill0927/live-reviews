import { Field } from "@base-ui/react/field";
import styles from "./TextInput.module.css";

// FormField の中に置く 1 行の入力欄
export function TextInput(props: Omit<Field.Control.Props, "className" | "render">) {
  return <Field.Control {...props} className={styles["text-input"]} />;
}

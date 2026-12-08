import { Field } from "@base-ui/react/field";
import { CircleAlert } from "lucide-react";
import type { ReactNode } from "react";
import styles from "./FormField.module.css";

type FormFieldProps = Omit<Field.Root.Props, "className" | "invalid" | "children"> & {
  label: string;
  description?: string;
  // React Hook Form の fieldState.error?.message をそのまま渡す。あるときだけエラーとして出す
  error?: string;
  // TextInput・Textarea など、Field.Control を使う入力欄
  children: ReactNode;
};

// ラベル・説明・エラーを入力欄に結びつける枠組み。結びつけ（for・aria-describedby・aria-invalid）は Base UI の Field が受け持つ
export function FormField({ label, description, error, children, ...props }: FormFieldProps) {
  return (
    <Field.Root {...props} invalid={Boolean(error)} className={styles["form-field"]}>
      <Field.Label className={styles["form-field__label"]}>{label}</Field.Label>
      {description && (
        <Field.Description className={styles["form-field__description"]}>{description}</Field.Description>
      )}
      {children}
      <Field.Error match={Boolean(error)} className={styles["form-field__error"]}>
        <CircleAlert className={styles["form-field__error-icon"]} aria-hidden />
        {error}
      </Field.Error>
    </Field.Root>
  );
}

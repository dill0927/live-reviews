"use client";

import { CircleAlert } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import styles from "./FormErrorBox.module.css";

type FormErrorBoxProps = {
  title: string;
  // 次にできること。リンク（本登録する など）を含めてよい
  children?: ReactNode;
};

// 「投稿する」の上に出す、項目に結びつかないエラーの箱。
// 出たときにフォーカスを移し、押したボタンから離れた場所に出たことに気づけるようにする。
// 別のエラーに変わったときも移したいなら、親で key を変えて作り直す
export function FormErrorBox({ title, children }: FormErrorBoxProps) {
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    boxRef.current?.focus();
  }, []);

  return (
    <div ref={boxRef} tabIndex={-1} role="alert" className={styles["form-error-box"]}>
      <p className={styles["form-error-box__title"]}>
        <CircleAlert className={styles["form-error-box__icon"]} aria-hidden />
        {title}
      </p>
      {children && <div className={styles["form-error-box__body"]}>{children}</div>}
    </div>
  );
}

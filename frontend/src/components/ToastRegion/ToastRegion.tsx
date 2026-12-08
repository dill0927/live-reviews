"use client";

import { Toast } from "@base-ui/react/toast";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import styles from "./ToastRegion.module.css";

// トーストを出す場所。レイアウトで 1 度だけ、ページ全体を包む
export function ToastRegion({ children }: { children: ReactNode }) {
  return (
    <Toast.Provider>
      {children}
      <Toast.Portal>
        <Toast.Viewport aria-label="お知らせ" className={styles["toast-region"]}>
          <ToastList />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  );
}

// 「閉じる」は、Base UI が通知の場所にマウスやフォーカスが入ったときだけ読み上げに出す（F6 で通知の場所へ移れる）
function ToastList() {
  const { toasts } = Toast.useToastManager();

  return toasts.map((toast) => (
    <Toast.Root key={toast.id} toast={toast} className={styles["toast-region__toast"]}>
      <Toast.Content className={styles["toast-region__content"]}>
        <Toast.Title className={styles["toast-region__title"]} />
        <Toast.Close className={styles["toast-region__close"]} aria-label="閉じる">
          <X className={styles["toast-region__close-icon"]} aria-hidden />
        </Toast.Close>
      </Toast.Content>
    </Toast.Root>
  ));
}

// 消えても困らない軽い知らせ（引き継ぎの知らせなど）を出す。エラーには使わない（起きた場所のそばに出す）
export function useNotify() {
  const toastManager = Toast.useToastManager();

  return (title: string) => toastManager.add({ title, priority: "low" });
}

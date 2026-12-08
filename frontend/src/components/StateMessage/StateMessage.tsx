import type { ReactNode } from "react";
import { Mascot } from "@/components/Mascot/Mascot";
import type { MascotExpression, MascotItem } from "@/components/Mascot/mascotGrid";
import styles from "./StateMessage.module.css";

type StateMessageProps = {
  expression: MascotExpression;
  item?: MascotItem;
  bouncing?: boolean;
  title: string;
  // 画面ごと置き換えるとき（404・一時停止中・投稿の完了）は h1、一覧の場所に出すときは p
  titleAs?: "h1" | "h2" | "p";
  body?: ReactNode;
  // unknown のエラーで、開発者がログを探す手がかりとして小さく出す
  requestId?: string;
  // 出たことを読み上げで伝えるとき。エラーは alert、それ以外は status
  role?: "status" | "alert";
  // 操作のボタン・リンク。読み上げの範囲（role）には含めない
  children?: ReactNode;
};

// 空の一覧・読み込めない・404・一時停止中・投稿の完了で、もちもちと文言を真ん中に出す
export function StateMessage({
  expression,
  item = "none",
  bouncing = false,
  title,
  titleAs: Title = "p",
  body,
  requestId,
  role,
  children,
}: StateMessageProps) {
  return (
    <div className={styles["state-message"]}>
      <Mascot expression={expression} item={item} pixelSize={6} bouncing={bouncing} />
      <div role={role} className={styles["state-message__text"]}>
        <Title className={styles["state-message__title"]}>{title}</Title>
        {body && <p className={styles["state-message__body"]}>{body}</p>}
        {requestId && <p className={styles["state-message__request-id"]}>エラー番号：{requestId}</p>}
      </div>
      {children && <div className={styles["state-message__actions"]}>{children}</div>}
    </div>
  );
}

"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import styles from "./BubbleCard.module.css";

type BubbleCardProps = Omit<useRender.ComponentProps<"div">, "className"> & {
  // bubble：左下にしっぽのある吹き出し（座席レポ）。plain：しっぽなし（「この会場の評価」など）
  shape?: "bubble" | "plain";
};

// カードの外枠だけ。中身は縦切りで作る。
// 一覧ではカード全体をリンクにするので、render={<Link href="..." />} で要素を差し替えられるようにする
export function BubbleCard({ shape = "bubble", render, ...props }: BubbleCardProps) {
  const ownProps: useRender.ElementProps<"div"> & { "data-shape": string } = {
    className: styles["bubble-card"],
    "data-shape": shape,
  };
  return useRender({
    defaultTagName: "div",
    render,
    props: mergeProps<"div">(props, ownProps),
  });
}

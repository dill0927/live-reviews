import { BubbleCard } from "@/components/BubbleCard/BubbleCard";
import styles from "./SkeletonCardList.module.css";

type SkeletonCardListProps = {
  // 読み上げにだけ出す文言。画面には骨組みだけを出す
  label?: string;
  count?: number;
};

// ブラウザで取る一覧（検索・マイページなど）の処理中に、カードの形だけを並べる
export function SkeletonCardList({ label = "座席レポを読み込んでいます", count = 3 }: SkeletonCardListProps) {
  return (
    <div className={styles["skeleton-card-list"]}>
      <p role="status" className={styles["skeleton-card-list__label"]}>
        {label}
      </p>
      <ul className={styles["skeleton-card-list__cards"]} aria-hidden>
        {Array.from({ length: count }, (_, index) => (
          <li key={index}>
            <BubbleCard>
              <div className={styles["skeleton-card-list__lines"]}>
                <div className={styles["skeleton-card-list__line"]} data-width="wide" />
                <div className={styles["skeleton-card-list__line"]} />
                <div className={styles["skeleton-card-list__line"]} data-width="short" />
              </div>
            </BubbleCard>
          </li>
        ))}
      </ul>
    </div>
  );
}

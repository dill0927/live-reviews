import { Star } from "lucide-react";
import { formatRating, litMarkCount, RATING_MAX, ratingAccessibleName } from "@/lib/ratingAxes";
import styles from "./StarRating.module.css";

type StarRatingProps = {
  // 読み上げで評価の前に読む名前（「見やすさ」「総合評価」）
  label: string;
  value: number;
  decimals?: 0 | 1;
  size?: "medium" | "large";
};

// 星だけでは伝わらないので、数字を必ず添える。読み上げは「見やすさ 5 段階中 4」の 1 つにまとめる
export function StarRating({ label, value, decimals = 0, size = "medium" }: StarRatingProps) {
  const litCount = litMarkCount(value, decimals);

  return (
    <span
      className={styles["star-rating"]}
      role="img"
      aria-label={ratingAccessibleName(label, value, decimals)}
      data-size={size}
    >
      <span className={styles["star-rating__stars"]}>
        {Array.from({ length: RATING_MAX }, (_, index) => (
          <Star
            key={index}
            className={styles["star-rating__star"]}
            data-lit={index < litCount ? "true" : "false"}
            aria-hidden
          />
        ))}
      </span>
      <span className={styles["star-rating__value"]}>{formatRating(value, decimals)}</span>
    </span>
  );
}

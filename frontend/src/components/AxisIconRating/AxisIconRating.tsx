import {
  formatRating,
  litMarkCount,
  RATING_AXIS_ICONS,
  RATING_MAX,
  ratingAccessibleName,
  ratingAxisLabel,
  type RatingAxisKey,
} from "@/lib/ratingAxes";
import styles from "./AxisIconRating.module.css";

type AxisIconRatingProps = {
  axis: RatingAxisKey;
  value: number;
  decimals?: 0 | 1;
};

// 「この会場の評価」の 4 軸の行で使う。軸ごとのアイコンを軸の色で 5 つ並べ、数字を添える
export function AxisIconRating({ axis, value, decimals = 0 }: AxisIconRatingProps) {
  const Icon = RATING_AXIS_ICONS[axis];
  const litCount = litMarkCount(value, decimals);

  return (
    <span
      className={styles["axis-icon-rating"]}
      role="img"
      aria-label={ratingAccessibleName(ratingAxisLabel(axis), value, decimals)}
      data-axis={axis}
    >
      <span className={styles["axis-icon-rating__icons"]}>
        {Array.from({ length: RATING_MAX }, (_, index) => (
          <Icon
            key={index}
            className={styles["axis-icon-rating__icon"]}
            data-lit={index < litCount ? "true" : "false"}
            strokeWidth={2.4}
            aria-hidden
          />
        ))}
      </span>
      <span className={styles["axis-icon-rating__value"]}>{formatRating(value, decimals)}</span>
    </span>
  );
}

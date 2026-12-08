"use client";

import { CircleAlert, Star } from "lucide-react";
import { useId, useState, type Ref } from "react";
import { RATING_AXIS_ICONS, RATING_MAX, ratingAxisLabel, type RatingAxisKey } from "@/lib/ratingAxes";
import styles from "./RatingInput.module.css";

type RatingInputProps = {
  axis: RatingAxisKey;
  // ここから下は React Hook Form の Controller の field をそのまま渡す
  name: string;
  // 最初は未選択（null）。初期値を入れると、考えずに送られて平均が真ん中に寄るため
  value: number | null;
  onChange: (value: number) => void;
  onBlur?: () => void;
  // 1 つ目のラジオボタンに付ける。送ったときのエラーで、React Hook Form がここへフォーカスを移す
  ref?: Ref<HTMLInputElement>;
  // React Hook Form の fieldState.error?.message をそのまま渡す。あるときだけエラーとして出す
  error?: string;
};

// 4 軸評価の 1 軸分の入力。星をラベルにした、見えないラジオボタン 5 つ。
// 矢印キーでの移動はブラウザのラジオボタンが受け持つ。読み上げは「見やすさ、グループ」「3、5 段階中、ラジオボタン」
export function RatingInput({ axis, name, value, onChange, onBlur, ref, error }: RatingInputProps) {
  const [hoveredScore, setHoveredScore] = useState<number | null>(null);
  const errorId = useId();
  const Icon = RATING_AXIS_ICONS[axis];
  const litCount = hoveredScore ?? value ?? 0;

  return (
    <fieldset
      className={styles["rating-input"]}
      data-axis={axis}
      // ラジオボタンは aria-invalid に対応していないので、エラーの文はグループに結ぶ
      aria-describedby={error ? errorId : undefined}
    >
      <legend className={styles["rating-input__legend"]}>
        <Icon className={styles["rating-input__axis-icon"]} aria-hidden />
        {ratingAxisLabel(axis)}
      </legend>
      <div className={styles["rating-input__body"]}>
        <div className={styles["rating-input__stars"]} onMouseLeave={() => setHoveredScore(null)}>
          {Array.from({ length: RATING_MAX }, (_, index) => {
            const score = index + 1;
            return (
              <label key={score} className={styles["rating-input__option"]} onMouseEnter={() => setHoveredScore(score)}>
                <input
                  ref={index === 0 ? ref : undefined}
                  type="radio"
                  name={name}
                  value={score}
                  checked={value === score}
                  onChange={() => onChange(score)}
                  onBlur={onBlur}
                  className={styles["rating-input__radio"]}
                />
                <Star
                  className={styles["rating-input__star"]}
                  data-lit={score <= litCount ? "true" : "false"}
                  aria-hidden
                />
                <span className={styles["rating-input__option-label"]}>{`${score}、${RATING_MAX} 段階中`}</span>
              </label>
            );
          })}
        </div>
        {/* 選んだ数字はラジオボタンの名前で読まれるので、ここは見た目だけ */}
        <span className={styles["rating-input__value"]} aria-hidden>
          {value ?? "−"}
        </span>
      </div>
      {error && (
        <p id={errorId} className={styles["rating-input__error"]}>
          <CircleAlert className={styles["rating-input__error-icon"]} aria-hidden />
          {error}
        </p>
      )}
    </fieldset>
  );
}

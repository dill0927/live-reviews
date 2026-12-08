import { Eye, HandHeart, Store, TrainFront, type LucideIcon } from "lucide-react";

// 4 軸評価の軸。キーの英語名は仮（データモデルで決まったら合わせる）。名前は CONTEXT.md に従う
export const RATING_AXES = [
  { key: "visibility", label: "見やすさ", emoji: "👀" },
  { key: "fanService", label: "ファンサ", emoji: "🫶" },
  { key: "facilities", label: "周辺施設", emoji: "🏪" },
  { key: "access", label: "アクセス", emoji: "🚃" },
] as const;

export type RatingAxisKey = (typeof RATING_AXES)[number]["key"];

// 軸ごとのアイコン。評価のアイコン（AxisIconRating）と、評価の入力（RatingInput）の見出しで使う
export const RATING_AXIS_ICONS: Record<RatingAxisKey, LucideIcon> = {
  visibility: Eye,
  fanService: HandHeart,
  facilities: Store,
  access: TrainFront,
};

export const RATING_MAX = 5;

export function ratingAxisLabel(axis: RatingAxisKey) {
  return RATING_AXES.find(({ key }) => key === axis)!.label;
}

// 座席レポの評価は整数、会場の平均は小数 1 桁で見せる
export function formatRating(value: number, decimals: 0 | 1) {
  return value.toFixed(decimals);
}

// 点ける星（アイコン）の数。画面に出す数字（3.46 なら 3.5）から数え、数字と食い違わないようにする
export function litMarkCount(value: number, decimals: 0 | 1) {
  return Math.round(Number(formatRating(value, decimals)));
}

// 読み上げ用。「見やすさ 5 段階中 4」
export function ratingAccessibleName(label: string, value: number, decimals: 0 | 1) {
  return `${label} ${RATING_MAX} 段階中 ${formatRating(value, decimals)}`;
}

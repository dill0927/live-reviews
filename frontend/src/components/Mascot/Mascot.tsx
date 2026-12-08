import type { ComponentProps } from "react";
import { mascotGrid, type MascotExpression, type MascotItem } from "./mascotGrid";
import styles from "./Mascot.module.css";

const CELL_COLORS: Record<string, string> = {
  K: "var(--color-mascot-outline)",
  L: "var(--color-mascot-body)",
  Y: "var(--color-mascot-star)",
  H: "var(--color-mascot-highlight)",
  R: "var(--color-mascot-cheek)",
  A: "var(--color-mascot-sweat)",
  W: "var(--color-mascot-white)",
};

type MascotProps = Omit<ComponentProps<"svg">, "children" | "className"> & {
  expression?: MascotExpression;
  item?: MascotItem;
  // 1 マスの大きさ（px）。ロゴの横は 2、画面の真ん中に置くときは 6 が目安
  pixelSize: number;
  bouncing?: boolean;
};

// 飾りなので読み上げない。状態はそばの文字で伝える
export function Mascot({
  expression = "normal",
  item = "none",
  pixelSize,
  bouncing = false,
  ...props
}: MascotProps) {
  const grid = mascotGrid(expression, item);
  const width = grid[0].length;

  return (
    <svg
      {...props}
      className={styles["mascot"]}
      viewBox={`0 0 ${width} ${grid.length}`}
      width={width * pixelSize}
      height={grid.length * pixelSize}
      shapeRendering="crispEdges"
      aria-hidden
      data-bouncing={bouncing ? "true" : undefined}
    >
      {grid.flatMap((row, y) => runsOf(row).map(({ x, length, cell }) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={length} height={1} fill={CELL_COLORS[cell]} />
      )))}
    </svg>
  );
}

// 同じ色が横に続くマスを 1 つの四角にまとめ、要素の数を減らす
function runsOf(row: string) {
  const runs: { x: number; length: number; cell: string }[] = [];
  let x = 0;
  while (x < row.length) {
    const cell = row[x];
    let length = 1;
    while (row[x + length] === cell) length++;
    if (cell !== ".") runs.push({ x, length, cell });
    x += length;
  }
  return runs;
}

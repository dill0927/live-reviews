// マスコット（もちもち）のドット絵のマス目。1 文字 = 1 マス。
// . 透明 / K 輪郭 / L 体 / Y 星・ペンライト / H 明るい筋 / R ほっぺ・ハート / A 汗 / W 白
// 絵を決めた経緯は UI/UX のマップの「マスコットのドット絵」を参照。

export type MascotExpression =
  | "normal"
  | "troubled"
  | "question"
  | "sleeping"
  | "posted-smile"
  | "posted-wink"
  | "posted-tongue"
  | "posted-wink-tongue";

export type MascotItem = "none" | "penlight" | "uchiwa";

// 投稿の完了の絵。どれを出すかは使う側（画面）で選ぶ
export const POSTED_EXPRESSIONS = [
  "posted-smile",
  "posted-wink",
  "posted-tongue",
  "posted-wink-tongue",
] as const satisfies readonly MascotExpression[];

const BODY = [
  ".......Y........",
  "......YYY.......",
  ".......K........",
  ".......K........",
  "....KKKKKKKK....",
  "...KLLLLLLLLK...",
  "..KLLLLLLLLLLK..",
  ".KLLLKLLLLKLLLK.",
  ".KLLLKLLLLKLLLK.",
  ".KLRLLLKKLLLRLK.",
  ".KLLLLLLLLLLLLK.",
  "KLLLLLLLLLLLLLLK",
  "KLLLLLLLLLLLLLLK",
  ".KLLKLLLLLLKLLK.",
  "..KK.KKKKKK.KK..",
];

const ITEMS: Record<Exclude<MascotItem, "none">, string[]> = {
  penlight: [
    ".KK.",
    "KHYK",
    "KHYK",
    "KHYK",
    "KHYK",
    "KHYK",
    "KHYK",
    "KHYK",
    "KHYK",
    "KHYK",
    "KHYK",
    "KKKK",
    "KKKK",
    "KWKK",
    "KKKK",
  ],
  uchiwa: [
    "..KKKKK..",
    ".KWWWWWK.",
    "KWRRWRRWK",
    "KWRRRRRWK",
    "KWRRRRRWK",
    "KWWRRRWWK",
    "KWWWRWWWK",
    ".KWWWWWK.",
    "..KKKKK..",
    "....K....",
    "....K....",
    "....K....",
    "....K....",
    "....K....",
  ],
};

// 表情は、体のマス目の上書きで描く。[行, 列, 色]
type Cell = [row: number, column: number, color: string];

const CLEAR_FACE: Cell[] = [
  [7, 5, "L"],
  [8, 5, "L"],
  [7, 10, "L"],
  [8, 10, "L"],
  [9, 7, "L"],
  [9, 8, "L"],
];
const SPARKLES: Cell[] = [
  [2, 2, "Y"],
  [3, 1, "Y"],
  [3, 2, "Y"],
  [3, 3, "Y"],
  [4, 2, "Y"],
  [1, 12, "Y"],
  [5, 14, "Y"],
];
const WINK: Cell[] = [
  [7, 10, "L"],
  [8, 10, "K"],
  [8, 11, "K"],
];
const TONGUE: Cell[] = [[10, 8, "R"]];

const EXPRESSION_CELLS: Record<MascotExpression, Cell[]> = {
  normal: [],
  // ＞＜ の目と、右上に水色の汗
  troubled: [
    ...CLEAR_FACE,
    [7, 4, "K"],
    [8, 5, "K"],
    [9, 4, "K"],
    [7, 11, "K"],
    [8, 10, "K"],
    [9, 11, "K"],
    [10, 7, "K"],
    [10, 8, "K"],
    [3, 14, "A"],
    [4, 13, "A"],
    [4, 14, "A"],
    [5, 13, "A"],
    [5, 14, "A"],
  ],
  // 口を 1 マス下げ、左上に「?」（体の輪郭と 1 マス以上離す）
  question: [
    [9, 7, "L"],
    [9, 8, "L"],
    [10, 7, "K"],
    [10, 8, "K"],
    [0, 1, "K"],
    [0, 2, "K"],
    [1, 0, "K"],
    [1, 3, "K"],
    [2, 2, "K"],
    [3, 1, "K"],
    [5, 1, "K"],
  ],
  // 目を横線にし、右上に「Z」
  sleeping: [
    ...CLEAR_FACE,
    [8, 4, "K"],
    [8, 5, "K"],
    [8, 10, "K"],
    [8, 11, "K"],
    [9, 7, "K"],
    [9, 8, "K"],
    [0, 11, "K"],
    [0, 12, "K"],
    [0, 13, "K"],
    [0, 14, "K"],
    [1, 13, "K"],
    [2, 12, "K"],
    [3, 11, "K"],
    [3, 12, "K"],
    [3, 13, "K"],
    [3, 14, "K"],
  ],
  // にっこりの目と、開いた口
  "posted-smile": [
    ...CLEAR_FACE,
    [7, 5, "K"],
    [8, 4, "K"],
    [8, 6, "K"],
    [7, 10, "K"],
    [8, 9, "K"],
    [8, 11, "K"],
    [9, 7, "K"],
    [9, 8, "K"],
    [10, 7, "R"],
    [10, 8, "R"],
  ],
  "posted-wink": [...SPARKLES, ...WINK],
  "posted-tongue": [...SPARKLES, ...TONGUE],
  "posted-wink-tongue": [...SPARKLES, ...WINK, ...TONGUE],
};

// 小物の持ち手を、体の右下に 2 マス重ねる（抱えている形）
const ITEM_OVERLAP = 2;
const CANVAS_HEIGHT = 17;

export function mascotGrid(expression: MascotExpression, item: MascotItem): string[] {
  const body = BODY.map((row) => [...row]);
  for (const [row, column, color] of EXPRESSION_CELLS[expression]) {
    body[row][column] = color;
  }

  const bodyWidth = BODY[0].length;
  const itemGrid = item === "none" ? [] : ITEMS[item];
  const itemLeft = bodyWidth - ITEM_OVERLAP;
  const width = item === "none" ? bodyWidth : itemLeft + itemGrid[0].length;
  const canvas = Array.from({ length: CANVAS_HEIGHT }, () => Array<string>(width).fill("."));

  const draw = (grid: string[][], left: number, top: number) => {
    grid.forEach((row, y) =>
      row.forEach((cell, x) => {
        if (cell !== ".") canvas[top + y][left + x] = cell;
      }),
    );
  };
  draw(body, 0, CANVAS_HEIGHT - BODY.length);
  draw(
    itemGrid.map((row) => [...row]),
    itemLeft,
    CANVAS_HEIGHT - itemGrid.length - 1,
  );

  return canvas.map((row) => row.join(""));
}

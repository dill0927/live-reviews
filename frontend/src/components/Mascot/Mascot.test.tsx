import { render } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { axe } from "vitest-axe";
import { Mascot } from "./Mascot";
import { mascotGrid } from "./mascotGrid";

test("飾りなので読み上げから外し、a11y の違反がない", async () => {
  const { container } = render(<Mascot item="penlight" pixelSize={2} />);

  expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  expect(await axe(container)).toHaveNoViolations();
});

test("1 マスの大きさに合わせて絵の大きさが決まる", () => {
  const { container } = render(<Mascot pixelSize={6} />);

  expect(container.querySelector("svg")).toHaveAttribute("width", String(16 * 6));
  expect(container.querySelector("svg")).toHaveAttribute("height", String(17 * 6));
});

describe("マス目", () => {
  test("小物を持つと、持ち手を体に 2 マス重ねた分だけ横に広がる", () => {
    expect(mascotGrid("normal", "none")[0]).toHaveLength(16);
    expect(mascotGrid("normal", "penlight")[0]).toHaveLength(16 - 2 + 4);
    expect(mascotGrid("normal", "uchiwa")[0]).toHaveLength(16 - 2 + 9);
  });

  test("表情を変えても、行の長さはそろったまま", () => {
    const grid = mascotGrid("troubled", "uchiwa");

    expect(new Set(grid.map((row) => row.length)).size).toBe(1);
  });
});

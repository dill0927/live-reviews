import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { axe } from "vitest-axe";
import { BubbleCard } from "./BubbleCard";

test("要素を差し替えてカード全体をリンクにでき、a11y の違反がない", async () => {
  const { container } = render(
    <BubbleCard render={<a href="/reports/1" />}>
      <p>アリーナ C3 列</p>
    </BubbleCard>,
  );

  const link = screen.getByRole("link", { name: "アリーナ C3 列" });
  expect(link).toHaveAttribute("data-shape", "bubble");
  expect(await axe(container)).toHaveNoViolations();
});

test("しっぽなしの形も選べる", () => {
  render(
    <BubbleCard shape="plain" render={<section aria-label="この会場の評価" />}>
      中身
    </BubbleCard>,
  );

  expect(screen.getByRole("region", { name: "この会場の評価" })).toHaveAttribute("data-shape", "plain");
});

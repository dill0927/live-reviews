import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { axe } from "vitest-axe";
import { StarRating } from "./StarRating";

test("「見やすさ 5 段階中 4」と読まれ、a11y の違反がない", async () => {
  const { container } = render(<StarRating label="見やすさ" value={4} />);

  expect(screen.getByRole("img", { name: "見やすさ 5 段階中 4" })).toHaveTextContent("4");
  expect(await axe(container)).toHaveNoViolations();
});

test("平均は小数 1 桁で見せ、星はその数字を四捨五入した数だけ点ける", () => {
  const { container } = render(<StarRating label="総合評価" value={3.46} decimals={1} size="large" />);

  expect(screen.getByRole("img", { name: "総合評価 5 段階中 3.5" })).toHaveTextContent("3.5");
  expect(container.querySelectorAll('[data-lit="true"]')).toHaveLength(4);
});

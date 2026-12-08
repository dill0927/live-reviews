import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { axe } from "vitest-axe";
import { AxisIconRating } from "./AxisIconRating";

test("軸の名前と数字で読まれ、a11y の違反がない", async () => {
  const { container } = render(<AxisIconRating axis="fanService" value={3.4} decimals={1} />);

  expect(screen.getByRole("img", { name: "ファンサ 5 段階中 3.4" })).toHaveTextContent("3.4");
  expect(container.querySelectorAll('[data-lit="true"]')).toHaveLength(3);
  expect(await axe(container)).toHaveNoViolations();
});

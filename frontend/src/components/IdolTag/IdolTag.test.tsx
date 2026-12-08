import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { axe } from "vitest-axe";
import { IdolTag } from "./IdolTag";

test("アイドルの名前を出し、a11y の違反がない", async () => {
  const { container } = render(<IdolTag>アイドル A</IdolTag>);

  expect(screen.getByText("アイドル A")).toBeInTheDocument();
  expect(await axe(container)).toHaveNoViolations();
});

import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { axe } from "vitest-axe";
import { SearchField } from "./SearchField";

test("名前の付いた検索欄で、a11y の違反がない", async () => {
  const { container } = render(<SearchField label="座席番号で探す" placeholder="例：C3、2階" />);

  expect(screen.getByRole("searchbox", { name: "座席番号で探す" })).toBeInTheDocument();
  expect(await axe(container)).toHaveNoViolations();
});

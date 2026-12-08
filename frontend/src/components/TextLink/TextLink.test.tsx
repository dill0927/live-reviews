import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { axe } from "vitest-axe";
import { TextLink } from "./TextLink";

test("リンクで、a11y の違反がない", async () => {
  const { container } = render(<TextLink href="/terms">利用規約</TextLink>);

  expect(screen.getByRole("link", { name: "利用規約" })).toHaveAttribute("href", "/terms");
  expect(await axe(container)).toHaveNoViolations();
});

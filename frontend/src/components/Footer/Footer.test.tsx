import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { axe } from "vitest-axe";
import { Footer } from "./Footer";

test("規約へのリンクがあり、マスコットは読まれず、a11y の違反がない", async () => {
  const { container } = render(<Footer />);

  expect(screen.getByRole("link", { name: "SEKI-REPO" })).toHaveAttribute("href", "/");
  expect(screen.getByRole("link", { name: "利用規約" })).toHaveAttribute("href", "/terms");
  expect(screen.getByRole("link", { name: "プライバシーポリシー" })).toHaveAttribute("href", "/privacy-policy");
  expect(await axe(container)).toHaveNoViolations();
});

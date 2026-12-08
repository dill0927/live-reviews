import { render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { axe } from "vitest-axe";
import { LoginPrompt } from "./LoginPrompt";

vi.mock("next/navigation", () => ({
  usePathname: () => "/seat-reports/123",
}));

test("ログインへのリンクに今のページを戻り先として付け、a11y の違反がない", async () => {
  const { container } = render(<LoginPrompt>して感謝を伝える</LoginPrompt>);

  expect(container).toHaveTextContent("（ログインして感謝を伝える）");
  expect(screen.getByRole("link", { name: "ログイン" })).toHaveAttribute(
    "href",
    "/login?next=%2Fseat-reports%2F123",
  );
  expect(await axe(container)).toHaveNoViolations();
});

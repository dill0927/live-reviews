import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { axe } from "vitest-axe";
import { FixedPostLink } from "./FixedPostLink";

test("投稿の画面へのリンクで、a11y の違反がない", async () => {
  const { container } = render(<FixedPostLink href="/venues/1/reports/new">この会場のレポを書く</FixedPostLink>);

  expect(screen.getByRole("link", { name: "この会場のレポを書く" })).toBeInTheDocument();
  expect(await axe(container)).toHaveNoViolations();
});

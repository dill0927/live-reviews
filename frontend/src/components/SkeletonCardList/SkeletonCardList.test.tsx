import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { axe } from "vitest-axe";
import { SkeletonCardList } from "./SkeletonCardList";

test("読み上げでは文言だけを伝え、骨組みは読ませない。a11y の違反がない", async () => {
  const { container } = render(<SkeletonCardList count={2} />);

  expect(screen.getByRole("status")).toHaveTextContent("座席レポを読み込んでいます");
  expect(screen.queryByRole("list")).not.toBeInTheDocument();
  expect(container.querySelectorAll("li")).toHaveLength(2);
  expect(await axe(container)).toHaveNoViolations();
});

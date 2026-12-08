import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, test } from "vitest";
import { axe } from "vitest-axe";
import { ChipToggleGroup } from "./ChipToggleGroup";

const AREAS = [
  { value: "all", label: "すべて" },
  { value: "arena", label: "アリーナ" },
  { value: "stand", label: "スタンド" },
];

function AreaFilter() {
  const [area, setArea] = useState("all");
  return <ChipToggleGroup aria-label="エリア" options={AREAS} value={area} onValueChange={setArea} />;
}

test("押したボタンだけが押された状態になり、a11y の違反がない", async () => {
  const user = userEvent.setup();
  const { container } = render(<AreaFilter />);

  await user.click(screen.getByRole("button", { name: "アリーナ" }));

  expect(screen.getByRole("group", { name: "エリア" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "アリーナ" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "すべて" })).toHaveAttribute("aria-pressed", "false");
  expect(await axe(container)).toHaveNoViolations();
});

test("押されているボタンをもう一度押しても、押されたまま", async () => {
  const user = userEvent.setup();
  render(<AreaFilter />);

  await user.click(screen.getByRole("button", { name: "すべて" }));

  expect(screen.getByRole("button", { name: "すべて" })).toHaveAttribute("aria-pressed", "true");
});

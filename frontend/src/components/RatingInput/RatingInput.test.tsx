import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, test } from "vitest";
import { axe } from "vitest-axe";
import { RatingInput } from "./RatingInput";

function VisibilityRating({ error }: { error?: string }) {
  const [value, setValue] = useState<number | null>(null);
  return <RatingInput axis="visibility" name="visibility" value={value} onChange={setValue} error={error} />;
}

test("最初はどれも選ばれておらず、押した星の数字が選ばれ、a11y の違反がない", async () => {
  const user = userEvent.setup();
  const { container } = render(<VisibilityRating />);

  const group = screen.getByRole("group", { name: "見やすさ" });
  expect(screen.queryByRole("radio", { checked: true })).not.toBeInTheDocument();
  expect(group).toHaveTextContent("−");

  await user.click(screen.getByRole("radio", { name: "3、5 段階中" }));

  expect(screen.getByRole("radio", { name: "3、5 段階中" })).toBeChecked();
  expect(container.querySelectorAll('[data-lit="true"]')).toHaveLength(3);
  expect(group).toHaveTextContent("3");
  expect(await axe(container)).toHaveNoViolations();
});

test("矢印キーで選び直せる", async () => {
  const user = userEvent.setup();
  render(<VisibilityRating />);

  await user.click(screen.getByRole("radio", { name: "3、5 段階中" }));
  await user.keyboard("{ArrowRight}");

  expect(screen.getByRole("radio", { name: "4、5 段階中" })).toBeChecked();
});

test("エラーの文はグループの説明として読まれ、ラジオボタンには aria-invalid を付けない", async () => {
  const { container } = render(<VisibilityRating error="評価を選んでください" />);

  expect(screen.getByRole("group", { name: "見やすさ" })).toHaveAccessibleDescription("評価を選んでください");
  expect(screen.getAllByRole("radio")[0]).not.toHaveAttribute("aria-invalid");
  expect(await axe(container)).toHaveNoViolations();
});

test("ref は 1 つ目のラジオボタンに付き、そこへフォーカスを移せる", () => {
  let firstRadio: HTMLInputElement | null = null;
  render(
    <RatingInput
      axis="access"
      name="access"
      value={null}
      onChange={() => {}}
      ref={(element) => {
        firstRadio = element;
      }}
    />,
  );

  firstRadio!.focus();

  expect(screen.getByRole("radio", { name: "1、5 段階中" })).toHaveFocus();
});

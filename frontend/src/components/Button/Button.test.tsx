import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { axe } from "vitest-axe";
import { Button } from "./Button";

test("ふつうのボタンで、a11y の違反がない", async () => {
  const { container } = render(
    <>
      <Button>送信する</Button>
      <Button variant="outline">キャンセル</Button>
    </>,
  );

  expect(screen.getByRole("button", { name: "送信する" })).toHaveAttribute("type", "button");
  expect(await axe(container)).toHaveNoViolations();
});

test("無効のときは押せない", async () => {
  const onClick = vi.fn();
  render(
    <Button disabled onClick={onClick}>
      送信する
    </Button>,
  );

  await userEvent.click(screen.getByRole("button"));

  expect(onClick).not.toHaveBeenCalled();
});

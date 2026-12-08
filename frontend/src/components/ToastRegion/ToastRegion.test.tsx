import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { axe } from "vitest-axe";
import { ToastRegion, useNotify } from "./ToastRegion";

function NotifyButton() {
  const notify = useNotify();
  return (
    <button type="button" onClick={() => notify("匿名で書いた座席レポ 2 件を引き継ぎました")}>
      知らせを出す
    </button>
  );
}

test("知らせを出すと表示され、通知の場所に入ると閉じるボタンで消せる。a11y の違反がない", async () => {
  const user = userEvent.setup();
  render(
    <ToastRegion>
      <NotifyButton />
    </ToastRegion>,
  );

  await user.click(screen.getByRole("button", { name: "知らせを出す" }));

  expect(await screen.findByText("匿名で書いた座席レポ 2 件を引き継ぎました")).toBeInTheDocument();
  expect(await axe(document.body)).toHaveNoViolations();

  expect(screen.getByRole("region", { name: "お知らせ" })).toBeInTheDocument();

  await user.hover(screen.getByText("匿名で書いた座席レポ 2 件を引き継ぎました"));
  await user.click(await screen.findByRole("button", { name: "閉じる" }));

  await expect.poll(() => screen.queryByText("匿名で書いた座席レポ 2 件を引き継ぎました")).toBeNull();
});

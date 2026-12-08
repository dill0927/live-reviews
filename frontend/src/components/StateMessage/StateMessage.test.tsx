import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { axe } from "vitest-axe";
import { Button } from "@/components/Button/Button";
import { StateMessage } from "./StateMessage";

test("読めないときは文言だけを alert で読み上げ、a11y の違反がない", async () => {
  const { container } = render(
    <StateMessage
      expression="troubled"
      role="alert"
      title="座席レポを読み込めませんでした"
      body="時間をおいて、もう一度お試しください。"
      requestId="abc123"
    >
      <Button variant="outline">もう一度読み込む</Button>
    </StateMessage>,
  );

  const alert = screen.getByRole("alert");
  expect(alert).toHaveTextContent("座席レポを読み込めませんでした");
  expect(alert).toHaveTextContent("エラー番号：abc123");
  expect(alert).not.toContainElement(screen.getByRole("button", { name: "もう一度読み込む" }));
  expect(await axe(container)).toHaveNoViolations();
});

test("画面ごと置き換えるときは、見出しをページの名前にできる", () => {
  render(<StateMessage expression="question" titleAs="h1" title="ページが見つかりませんでした" />);

  expect(screen.getByRole("heading", { level: 1, name: "ページが見つかりませんでした" })).toBeInTheDocument();
});

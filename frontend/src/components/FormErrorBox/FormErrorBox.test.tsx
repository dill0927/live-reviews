import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { axe } from "vitest-axe";
import { FormErrorBox } from "./FormErrorBox";

test("出たときに箱へフォーカスが移り、a11y の違反がない", async () => {
  const { container } = render(
    <FormErrorBox title="投稿できませんでした">
      <p>時間をおいて、もう一度「投稿する」を押してください。</p>
    </FormErrorBox>,
  );

  const alert = screen.getByRole("alert");
  expect(alert).toHaveTextContent("投稿できませんでした");
  expect(alert).toHaveFocus();
  expect(await axe(container)).toHaveNoViolations();
});

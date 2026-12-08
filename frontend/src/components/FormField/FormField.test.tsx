import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { axe } from "vitest-axe";
import { TextInput } from "@/components/TextInput/TextInput";
import { Textarea } from "@/components/Textarea/Textarea";
import { FormField } from "./FormField";

test("ラベルと説明が入力欄に結びつき、a11y の違反がない", async () => {
  const { container } = render(
    <FormField label="公演名" description="例：〇〇 LIVE TOUR 2026">
      <TextInput />
    </FormField>,
  );

  const input = screen.getByRole("textbox", { name: "公演名" });
  expect(input).toHaveAccessibleDescription("例：〇〇 LIVE TOUR 2026");
  expect(input).not.toHaveAttribute("aria-invalid");
  expect(await axe(container)).toHaveNoViolations();
});

test("エラーがあるときは、入力欄をエラーにしてエラーの文を結びつける", async () => {
  const { container } = render(
    <FormField label="公演名" error="公演名を入力してください">
      <TextInput />
    </FormField>,
  );

  const input = screen.getByRole("textbox", { name: "公演名" });
  expect(input).toHaveAttribute("aria-invalid", "true");
  expect(input).toHaveAccessibleDescription("公演名を入力してください");
  expect(await axe(container)).toHaveNoViolations();
});

test("エラーがないときは、エラーの文を出さない", () => {
  render(
    <FormField label="公演名">
      <TextInput />
    </FormField>,
  );

  expect(screen.queryByText("公演名を入力してください")).not.toBeInTheDocument();
});

test("複数行の入力欄にも、ラベルとエラーが結びつく", async () => {
  const { container } = render(
    <FormField label="見やすさのコメント" error="500 文字以内で入力してください">
      <Textarea rows={4} />
    </FormField>,
  );

  const textarea = screen.getByRole("textbox", { name: "見やすさのコメント" });
  expect(textarea.tagName).toBe("TEXTAREA");
  expect(textarea).toHaveAttribute("rows", "4");
  expect(textarea).toHaveAttribute("aria-invalid", "true");
  expect(textarea).toHaveAccessibleDescription("500 文字以内で入力してください");
  expect(await axe(container)).toHaveNoViolations();
});

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { axe } from "vitest-axe";
import { ThemeSwitch } from "./ThemeSwitch";
import { THEME_STORAGE_KEY } from "./theme";

// jsdom には matchMedia がないので、端末の設定を差し替えられる偽物を入れる
function stubSystemTheme(theme: "light" | "dark") {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: theme === "dark",
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test("名前が「ダークモード」のスイッチで、a11y の違反がない", async () => {
  stubSystemTheme("light");
  const { container } = render(<ThemeSwitch />);

  expect(screen.getByRole("switch", { name: "ダークモード" })).toBeInTheDocument();
  expect(await axe(container)).toHaveNoViolations();
});

describe("端末の設定がライトのとき", () => {
  beforeEach(() => stubSystemTheme("light"));

  test("最初はオフ", () => {
    render(<ThemeSwitch />);

    expect(screen.getByRole("switch")).not.toBeChecked();
  });

  test("押すとダークにして、その値を保存する", async () => {
    const user = userEvent.setup();
    render(<ThemeSwitch />);

    await user.click(screen.getByRole("switch"));

    expect(screen.getByRole("switch")).toBeChecked();
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
  });

  test("もう一度押すと、保存した値を消して端末の設定に戻す", async () => {
    const user = userEvent.setup();
    render(<ThemeSwitch />);

    await user.click(screen.getByRole("switch"));
    await user.click(screen.getByRole("switch"));

    expect(screen.getByRole("switch")).not.toBeChecked();
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  });
});

describe("端末の設定がダークのとき", () => {
  beforeEach(() => stubSystemTheme("dark"));

  test("最初はオンで、押すとライトにして保存する", async () => {
    const user = userEvent.setup();
    render(<ThemeSwitch />);
    expect(screen.getByRole("switch")).toBeChecked();

    await user.click(screen.getByRole("switch"));

    expect(document.documentElement.dataset.theme).toBe("light");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
  });
});

test("保存した値があれば、端末の設定よりそちらに従う", () => {
  stubSystemTheme("light");
  document.documentElement.dataset.theme = "dark";

  render(<ThemeSwitch />);

  expect(screen.getByRole("switch")).toBeChecked();
});

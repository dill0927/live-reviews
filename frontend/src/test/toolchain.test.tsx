// テストの道具（Vitest・Testing Library・jsdom・jest-dom・user-event）がつながっているかを確かめる。
// 本物の部品のテストができたら消してよい。
import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";

function Counter() {
  const [count, setCount] = useState(0);
  return <button onClick={() => setCount(count + 1)}>押した回数：{count}</button>;
}

test("クリックすると表示が変わる", async () => {
  const user = userEvent.setup();
  render(<Counter />);

  await user.click(screen.getByRole("button"));

  expect(screen.getByRole("button")).toHaveTextContent("押した回数：1");
});

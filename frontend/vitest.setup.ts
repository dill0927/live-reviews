import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, expect } from "vitest";
import * as axeMatchers from "vitest-axe/matchers";

// 共通の部品のテストで toHaveNoViolations() を使う（「アクセシビリティの基準」の決定）
expect.extend(axeMatchers);

// globals: true にしていないので、Testing Library の自動の後片付けが動かない。テストごとに手で片付ける
afterEach(() => {
  cleanup();
});

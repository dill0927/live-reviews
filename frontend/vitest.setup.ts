import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// globals: true にしていないので、Testing Library の自動の後片付けが動かない。テストごとに手で片付ける
afterEach(() => {
  cleanup();
});

import type { Preview } from "@storybook/nextjs-vite";
import { zenMaruGothic } from "../src/styles/fonts";
import "../src/app/globals.css";

const preview: Preview = {
  globalTypes: {
    theme: {
      description: "テーマ",
      toolbar: {
        title: "テーマ",
        icon: "mirror",
        items: [
          { value: "system", title: "端末に合わせる" },
          { value: "light", title: "ライト" },
          { value: "dark", title: "ダーク" },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: {
    theme: "system",
  },
  decorators: [
    // 本物と同じく <html> の data-theme でテーマを切り替える
    (Story, context) => {
      const root = document.documentElement;
      root.classList.add(zenMaruGothic.variable);
      if (context.globals.theme === "light" || context.globals.theme === "dark") {
        root.dataset.theme = context.globals.theme;
      } else {
        delete root.dataset.theme;
      }
      return <Story />;
    },
  ],
  parameters: {
    a11y: {
      // 違反は警告として出すだけにする（テストは Vitest と vitest-axe で行う）
      test: "todo",
    },
  },
};

export default preview;

import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { LoginPrompt } from "./LoginPrompt";

const meta = {
  component: LoginPrompt,
  parameters: {
    nextjs: { appDirectory: true, navigation: { pathname: "/seat-reports/123" } },
  },
} satisfies Meta<typeof LoginPrompt>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Like: Story = { args: { children: "して感謝を伝える" } };
export const Image: Story = { args: { children: "すると画像を付けられます" } };

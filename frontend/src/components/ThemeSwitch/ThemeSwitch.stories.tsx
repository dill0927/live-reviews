import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { ThemeSwitch } from "./ThemeSwitch";

const meta = {
  component: ThemeSwitch,
} satisfies Meta<typeof ThemeSwitch>;

export default meta;

type Story = StoryObj<typeof meta>;

// 押すと、ツールバーのテーマにかかわらず本物と同じように <html> の data-theme が変わる
export const Default: Story = {};

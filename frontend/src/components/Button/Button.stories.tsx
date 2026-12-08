import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Button } from "./Button";

const meta = {
  component: Button,
  args: { children: "投稿する" },
} satisfies Meta<typeof Button>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Filled: Story = {};
export const Outline: Story = { args: { variant: "outline", children: "キャンセル" } };
export const Disabled: Story = { args: { disabled: true } };
export const LongText: Story = { args: { children: "この会場の座席レポをもっと読み込む（長い文字の確認）" } };

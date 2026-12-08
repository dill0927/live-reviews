import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { StarRating } from "./StarRating";

const meta = {
  component: StarRating,
  args: { label: "見やすさ", value: 4 },
  argTypes: { value: { control: { type: "range", min: 1, max: 5, step: 0.1 } } },
} satisfies Meta<typeof StarRating>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Lowest: Story = { args: { value: 1 } };
export const Average: Story = { args: { label: "総合評価", value: 3.46, decimals: 1, size: "large" } };

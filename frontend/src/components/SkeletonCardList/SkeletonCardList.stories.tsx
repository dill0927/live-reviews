import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { SkeletonCardList } from "./SkeletonCardList";

const meta = {
  component: SkeletonCardList,
} satisfies Meta<typeof SkeletonCardList>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const One: Story = { args: { count: 1 } };

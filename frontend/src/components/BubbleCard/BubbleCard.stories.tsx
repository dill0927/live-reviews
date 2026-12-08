import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { BubbleCard } from "./BubbleCard";

const meta = {
  component: BubbleCard,
  args: { children: <p style={{ margin: 0 }}>カードの中身は縦切りで作る</p> },
  decorators: [
    (Story) => (
      <div style={{ maxInlineSize: 360, paddingBlockEnd: 16 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof BubbleCard>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Bubble: Story = {};
export const Plain: Story = { args: { shape: "plain" } };
export const AsLink: Story = { args: { render: <a href="#" /> } };

import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Mascot } from "./Mascot";
import { POSTED_EXPRESSIONS } from "./mascotGrid";

const meta = {
  component: Mascot,
  args: { pixelSize: 6 },
} satisfies Meta<typeof Mascot>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Logo: Story = { args: { item: "penlight", pixelSize: 2 } };
export const Empty: Story = { args: { item: "uchiwa" } };
export const Loading: Story = { args: { item: "penlight", bouncing: true } };
export const Troubled: Story = { args: { expression: "troubled" } };
export const NotFound: Story = { args: { expression: "question" } };
export const Paused: Story = { args: { expression: "sleeping" } };
// 投稿の完了の 4 つ。どれを出すかは画面でランダムに選ぶ
export const Posted: Story = {
  render: (args) => (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
      {POSTED_EXPRESSIONS.map((expression) => (
        <Mascot key={expression} {...args} expression={expression} item="uchiwa" />
      ))}
    </div>
  ),
};

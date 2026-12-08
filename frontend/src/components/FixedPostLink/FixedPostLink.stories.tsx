import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { FixedPostLink } from "./FixedPostLink";

const meta = {
  component: FixedPostLink,
  args: { href: "/venues/1/reports/new", children: "この会場のレポを書く" },
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof FixedPostLink>;

export default meta;

type Story = StoryObj<typeof meta>;

// 画面の下に固定される。後ろの文字がグラデーションで薄く隠れるのを確かめる
export const Default: Story = {
  render: (args) => (
    <>
      <div style={{ padding: 16 }}>
        {Array.from({ length: 30 }, (_, index) => (
          <p key={index}>座席レポの一覧（{index + 1} 行目）</p>
        ))}
      </div>
      <FixedPostLink {...args} />
    </>
  ),
};

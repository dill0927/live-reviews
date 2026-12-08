import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { ChipToggleGroup } from "./ChipToggleGroup";

const AREAS = [
  { value: "all", label: "すべて" },
  { value: "arena", label: "アリーナ" },
  { value: "center", label: "センター席" },
  { value: "stand", label: "スタンド" },
  { value: "balcony", label: "バルコニー" },
];

const meta = {
  component: ChipToggleGroup,
  args: { "aria-label": "エリア", options: AREAS, value: "all", onValueChange: () => {} },
  // 押すと切り替わるよう、ストーリーの中で値を持つ
  render: function Render(args) {
    const [value, setValue] = useState(args.value);
    return <ChipToggleGroup {...args} value={value} onValueChange={setValue} />;
  },
} satisfies Meta<typeof ChipToggleGroup>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const ManyOptions: Story = {
  args: {
    options: [
      ...AREAS,
      { value: "first-floor", label: "1 階スタンド" },
      { value: "second-floor", label: "2 階スタンド" },
      { value: "third-floor", label: "3 階スタンド" },
    ],
  },
};

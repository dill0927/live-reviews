import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { IdolTag } from "./IdolTag";

const meta = {
  component: IdolTag,
  args: { children: "アイドル A" },
} satisfies Meta<typeof IdolTag>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const LongName: Story = {
  args: { children: "とても長いグループの名前のアイドル（長い文字が折り返すかの確認）" },
  decorators: [(Story) => <div style={{ maxInlineSize: 240 }}><Story /></div>],
};

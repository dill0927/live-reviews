import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { TextLink } from "./TextLink";

const meta = {
  component: TextLink,
  args: { href: "/terms", children: "利用規約" },
} satisfies Meta<typeof TextLink>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const InSentence: Story = {
  render: (args) => (
    <p>
      投稿する前に <TextLink {...args} /> を読んでください。
    </p>
  ),
};

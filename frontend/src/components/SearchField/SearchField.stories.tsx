import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { SearchField } from "./SearchField";

const meta = {
  component: SearchField,
  args: { label: "座席番号で探す", placeholder: "座席番号で探す（例：C3、2階）" },
} satisfies Meta<typeof SearchField>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Filled: Story = { args: { defaultValue: "アリーナ C3" } };

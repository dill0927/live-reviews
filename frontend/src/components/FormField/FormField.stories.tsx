import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { TextInput } from "@/components/TextInput/TextInput";
import { Textarea } from "@/components/Textarea/Textarea";
import { FormField } from "./FormField";

const meta = {
  component: FormField,
  args: { label: "公演名", children: <TextInput placeholder="例：〇〇 LIVE TOUR 2026" /> },
} satisfies Meta<typeof FormField>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const WithDescription: Story = { args: { description: "チケットに書いてある公演名をそのまま入れてください" } };
export const WithError: Story = { args: { error: "公演名を入力してください" } };
export const Disabled: Story = { args: { disabled: true } };
export const LongError: Story = {
  args: { error: "公演名は 100 文字以内で入力してください。長いときは、ツアー名だけにするなど短くしてください" },
};
export const MultiLine: Story = {
  args: { label: "見やすさのコメント", children: <Textarea placeholder="ステージや花道の見え方など" /> },
};
export const MultiLineWithError: Story = {
  args: { ...MultiLine.args, error: "500 文字以内で入力してください" },
};

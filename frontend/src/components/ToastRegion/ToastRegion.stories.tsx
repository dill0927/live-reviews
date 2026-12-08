import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Button } from "@/components/Button/Button";
import { ToastRegion, useNotify } from "./ToastRegion";

function NotifyButton() {
  const notify = useNotify();
  return <Button onClick={() => notify("匿名で書いた座席レポ 2 件を引き継ぎました")}>知らせを出す</Button>;
}

const meta = {
  component: ToastRegion,
  args: { children: <NotifyButton /> },
} satisfies Meta<typeof ToastRegion>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { TextLink } from "@/components/TextLink/TextLink";
import { FormErrorBox } from "./FormErrorBox";

const meta = {
  component: FormErrorBox,
} satisfies Meta<typeof FormErrorBox>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Unknown: Story = {
  args: {
    title: "投稿できませんでした",
    children: <p>時間をおいて、もう一度「投稿する」を押してください。書いた内容は残っています。</p>,
  },
};

export const RateLimitedAnonymous: Story = {
  args: {
    title: "いまは投稿できません",
    children: (
      <>
        <p>あと約 3 時間で投稿できます。書いた内容は残っています。</p>
        <p>
          本登録すると、1 日に投稿できる数が 20 件に増えます。<TextLink href="/signup">本登録する</TextLink>
        </p>
      </>
    ),
  },
};

import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Button } from "@/components/Button/Button";
import { StateMessage } from "./StateMessage";

const meta = {
  component: StateMessage,
} satisfies Meta<typeof StateMessage>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Empty: Story = {
  args: {
    expression: "normal",
    item: "uchiwa",
    role: "status",
    title: "この会場の座席レポはまだありません",
    body: "行ったことがあれば、最初の座席レポを書いてみませんか？",
  },
};

export const NetworkError: Story = {
  args: {
    expression: "troubled",
    role: "alert",
    title: "座席レポを読み込めませんでした",
    body: "通信できませんでした。電波のよい場所で、もう一度お試しください。",
    children: <Button variant="outline">もう一度読み込む</Button>,
  },
};

export const UnknownError: Story = {
  args: {
    expression: "troubled",
    role: "alert",
    title: "座席レポを読み込めませんでした",
    body: "時間をおいて、もう一度お試しください。",
    requestId: "8f2c1a9e-4b7d-4c1e-9a3f-2d6b8e0c5f71",
    children: <Button variant="outline">もう一度読み込む</Button>,
  },
};

export const NotFound: Story = {
  args: {
    expression: "question",
    titleAs: "h1",
    title: "ページが見つかりませんでした",
    body: "URL が間違っているか、座席レポが消された可能性があります。",
    children: <Button>トップへ戻る</Button>,
  },
};

export const Paused: Story = {
  args: {
    expression: "sleeping",
    titleAs: "h1",
    title: "SEKI-REPO はいま一時停止中です",
    body: "再開するまで、座席レポを読む・書くことができません。しばらくたってから、もう一度開いてください。",
  },
};

// 本物の「X で共有する」は縦切り 3 で作る。ここでは並びの確認だけ
export const Posted: Story = {
  args: {
    expression: "posted-smile",
    item: "uchiwa",
    titleAs: "h1",
    role: "status",
    title: "座席レポを投稿しました",
    body: "ありがとうございます！X でも共有して、同じ会場に行く人に届けませんか？",
    children: (
      <>
        <Button>X で共有する</Button>
        <Button variant="outline">投稿した座席レポを見る</Button>
        <Button variant="outline">会場のページへ戻る</Button>
      </>
    ),
  },
};

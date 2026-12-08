import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { RATING_AXES } from "@/lib/ratingAxes";
import { AxisIconRating } from "./AxisIconRating";

const meta = {
  component: AxisIconRating,
  args: { axis: "visibility", value: 4.2, decimals: 1 },
  argTypes: { value: { control: { type: "range", min: 1, max: 5, step: 0.1 } } },
} satisfies Meta<typeof AxisIconRating>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
// 4 軸の色とアイコンを並べて見る
export const AllAxes: Story = {
  render: (args) => (
    <div style={{ display: "grid", gap: 8 }}>
      {RATING_AXES.map(({ key }) => (
        <AxisIconRating key={key} {...args} axis={key} />
      ))}
    </div>
  ),
};

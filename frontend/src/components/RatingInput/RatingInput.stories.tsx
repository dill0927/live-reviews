import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { RATING_AXES } from "@/lib/ratingAxes";
import { RatingInput } from "./RatingInput";

const meta = {
  component: RatingInput,
  args: { axis: "visibility", name: "visibility", value: null, onChange: () => {} },
  // 押すと選べるよう、ストーリーの中で値を持つ。フォーカスの線は Tab で入って確かめる
  render: function Render(args) {
    const [value, setValue] = useState(args.value);
    return <RatingInput {...args} value={value} onChange={setValue} />;
  },
} satisfies Meta<typeof RatingInput>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Unselected: Story = {};
export const Selected: Story = { args: { value: 3 } };
export const WithError: Story = { args: { error: "評価を選んでください" } };
export const AllAxes: Story = {
  render: function Render() {
    const [values, setValues] = useState<Record<string, number | null>>({});
    return (
      <div style={{ display: "grid", gap: 16 }}>
        {RATING_AXES.map(({ key }) => (
          <RatingInput
            key={key}
            axis={key}
            name={key}
            value={values[key] ?? null}
            onChange={(value) => setValues((current) => ({ ...current, [key]: value }))}
          />
        ))}
      </div>
    );
  },
};

"use client";

import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";
import styles from "./ChipToggleGroup.module.css";

type ChipToggleGroupProps = {
  // グループの名前（「エリア」）。読み上げでボタンの前に読む
  "aria-label": string;
  options: readonly { value: string; label: string }[];
  value: string;
  onValueChange: (value: string) => void;
};

// エリアのボタンのように、いつも 1 つだけ押されている切り替えのボタンの並び
export function ChipToggleGroup({ options, value, onValueChange, ...props }: ChipToggleGroupProps) {
  return (
    <ToggleGroup
      {...props}
      className={styles["chip-toggle-group"]}
      value={[value]}
      onValueChange={(pressedValues) => {
        // 押されているボタンをもう一度押すと空になるので、そのときは押されたままにする
        if (pressedValues.length > 0) onValueChange(pressedValues[0]);
      }}
    >
      {options.map((option) => (
        <Toggle key={option.value} value={option.value} className={styles["chip-toggle-group__chip"]}>
          {option.label}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}

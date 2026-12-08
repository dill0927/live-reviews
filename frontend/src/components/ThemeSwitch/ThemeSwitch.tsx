"use client";

import { Switch } from "@base-ui/react/switch";
import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";
import { renderedTheme, subscribeTheme, toggleTheme } from "./theme";
import styles from "./ThemeSwitch.module.css";

const isDarkNow = () => renderedTheme() === "dark";
// サーバーではテーマがわからないので、いったんオフで描き、ブラウザで正しい値に描き直す
const isDarkOnServer = () => false;

export function ThemeSwitch() {
  const isDark = useSyncExternalStore(subscribeTheme, isDarkNow, isDarkOnServer);

  return (
    <Switch.Root
      className={styles["theme-switch"]}
      aria-label="ダークモード"
      checked={isDark}
      onCheckedChange={toggleTheme}
    >
      <Switch.Thumb className={styles["theme-switch__thumb"]} />
      <Sun className={styles["theme-switch__icon"]} aria-hidden />
      <Moon className={styles["theme-switch__icon"]} aria-hidden />
    </Switch.Root>
  );
}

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
      className={styles.root}
      aria-label="ダークモード"
      checked={isDark}
      onCheckedChange={toggleTheme}
    >
      <Switch.Thumb className={styles.thumb} />
      <Sun className={styles.icon} aria-hidden />
      <Moon className={styles.icon} aria-hidden />
    </Switch.Root>
  );
}

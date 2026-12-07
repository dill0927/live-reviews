import Link from "next/link";
import { ThemeSwitch } from "@/components/ThemeSwitch/ThemeSwitch";
import styles from "./Header.module.css";

export function Header() {
  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Link href="/" className={styles.logo}>
          SEKI-REPO
        </Link>
        <ThemeSwitch />
      </div>
    </header>
  );
}

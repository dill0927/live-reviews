import Link from "next/link";
import { Mascot } from "@/components/Mascot/Mascot";
import { ThemeSwitch } from "@/components/ThemeSwitch/ThemeSwitch";
import styles from "./Header.module.css";

export function Header() {
  return (
    <header className={styles["header"]}>
      <div className={styles["header__content"]}>
        <Link href="/" className={styles["header__logo"]}>
          <Mascot item="penlight" pixelSize={2} />
          SEKI-REPO
        </Link>
        <ThemeSwitch />
      </div>
    </header>
  );
}

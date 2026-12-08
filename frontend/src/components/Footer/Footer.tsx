import Link from "next/link";
import { Mascot } from "@/components/Mascot/Mascot";
import { TextLink } from "@/components/TextLink/TextLink";
import styles from "./Footer.module.css";

export function Footer() {
  return (
    <footer className={styles["footer"]}>
      <div className={styles["footer__content"]}>
        <div className={styles["footer__brand"]}>
          <Link href="/" className={styles["footer__logo"]}>
            <Mascot item="penlight" pixelSize={2} />
            SEKI-REPO
          </Link>
          <p className={styles["footer__tagline"]}>ライブの座席レポ共有サービス</p>
        </div>
        <nav aria-label="サイトについて">
          <ul className={styles["footer__links"]}>
            <li className={styles["footer__link-item"]}>
              <TextLink href="/terms">利用規約</TextLink>
            </li>
            <li className={styles["footer__link-item"]}>
              <TextLink href="/privacy-policy">プライバシーポリシー</TextLink>
            </li>
          </ul>
        </nav>
        <p className={styles["footer__copyright"]}>
          <small>© SEKI-REPO</small>
        </p>
      </div>
    </footer>
  );
}

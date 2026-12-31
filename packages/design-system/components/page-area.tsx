import type { ReactNode } from "react";
import styles from "./page-area.module.scss";

type PageAreaProps = {
  readonly children: ReactNode;
};

export function PageArea({ children }: PageAreaProps) {
  return (
    <main id="content" className={styles.area}>
      <div className={styles.column}>{children}</div>
    </main>
  );
}

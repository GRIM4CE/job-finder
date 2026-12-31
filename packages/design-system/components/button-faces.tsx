import type { ReactNode } from "react";
import styles from "./button-faces.module.scss";

// All the words a button can show, on top of one another with one of them seen,
// so the button is always as wide as the longest.
export function ButtonFaces({
  faces,
  shown,
  tail,
}: {
  readonly faces: readonly string[];
  readonly shown: string;
  // Drawn right after the words seen, such as moving dots.
  readonly tail?: ReactNode;
}) {
  return (
    <span className={styles.faces}>
      {faces.map((words) =>
        words === shown ? (
          <span key={words} className={styles.face}>
            {words}
            {tail}
          </span>
        ) : (
          <span key={words} className={styles.face} data-room={words} />
        ),
      )}
    </span>
  );
}

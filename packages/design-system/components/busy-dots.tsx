import styles from "./busy-dots.module.scss";

// Three dots after a word such as "Reading", lit in turn while the work runs.
// Hidden from screen readers: the word says it.
export function BusyDots() {
  return (
    <span aria-hidden="true">
      <span className={styles.dot}>.</span>
      <span className={styles.dot}>.</span>
      <span className={styles.dot}>.</span>
    </span>
  );
}

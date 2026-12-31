import { useEffect, useRef, useState } from "react";
import styles from "./clipboard-result.module.scss";

const RESULT_MILLISECONDS = 1500;

export const COPIED_TEXT = "Copied";
export const COPY_FAILED_TEXT = "Could not copy";

export type CopyResult = {
  readonly id: number;
  readonly kind: "copied" | "failed";
};

// The result goes away by itself, and a new press starts the time again.
export function useCopyResult(): [
  CopyResult | undefined,
  (copy: Promise<void>) => Promise<void>,
] {
  const [result, setResult] = useState<CopyResult>();
  const presses = useRef(0);
  useEffect(() => {
    if (result === undefined) {
      return undefined;
    }
    const timer = setTimeout(() => {
      setResult(undefined);
    }, RESULT_MILLISECONDS);
    return () => {
      clearTimeout(timer);
    };
  }, [result]);
  async function show(copy: Promise<void>): Promise<void> {
    presses.current += 1;
    const id = presses.current;
    const kind = await copy.then(
      () => "copied" as const,
      () => "failed" as const,
    );
    if (id === presses.current) {
      setResult({ id, kind });
    }
  }
  return [result, show];
}

// The live region is in the page, empty, before the press, so that a screen
// reader announces the result.
export function CopyAnnouncement({
  result,
}: {
  readonly result: CopyResult | undefined;
}) {
  return (
    <span aria-live="polite" className={styles.announcement}>
      {result === undefined ? null : (
        <span key={result.id}>
          {result.kind === "copied" ? COPIED_TEXT : COPY_FAILED_TEXT}
        </span>
      )}
    </span>
  );
}

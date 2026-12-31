"use client";

import { Button } from "@job-finder/design-system/button";
import {
  COPY_FAILED_TEXT,
  CopyAnnouncement,
  type CopyResult,
  useCopyResult,
} from "@job-finder/design-system/clipboard-result";
import { Text } from "@job-finder/design-system/text";
import { writeToClipboard } from "@job-finder/utilities/clipboard";
import { type RefObject, useLayoutEffect, useRef } from "react";
import { CheckMark } from "../search-filters/menu-icons";
import styles from "./clipboard-button.module.scss";
import { ClipboardIcon } from "./clipboard-icon";

type ClipboardButtonProps = {
  // The button's name, such as "Copy title".
  readonly label: string;
  readonly text: string;
};

// "Could not copy" sits after the line's last word. Where the line has no room
// for it there, it moves left to end at the line's right edge.
function useKeepInsideLine(
  result: CopyResult | undefined,
  anchor: RefObject<HTMLSpanElement | null>,
  button: RefObject<HTMLButtonElement | null>,
): void {
  useLayoutEffect(() => {
    const line = anchor.current?.parentElement;
    if (result?.kind !== "failed" || !line || !button.current) {
      return;
    }
    button.current.style.setProperty("--copy-shift", "0px");
    const overflow =
      button.current.getBoundingClientRect().right -
      line.getBoundingClientRect().right;
    button.current.style.setProperty(
      "--copy-shift",
      `${String(-Math.max(0, overflow))}px`,
    );
  }, [result, anchor, button]);
}

function Face({ kind }: { readonly kind: CopyResult["kind"] | undefined }) {
  if (kind === "copied") {
    return <CheckMark />;
  }
  if (kind === "failed") {
    return (
      <Text as="span" variant="hint-bad">
        {COPY_FAILED_TEXT}
      </Text>
    );
  }
  return <ClipboardIcon />;
}

// It takes no room, after the last word of the line it is in, and the line
// shows it through `data-copy-button`.
export function ClipboardButton({ label, text }: ClipboardButtonProps) {
  const [result, show] = useCopyResult();
  const anchor = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useKeepInsideLine(result, anchor, button);
  return (
    <span ref={anchor} className={styles.anchor}>
      <Button
        ref={button}
        variant="small-icon"
        className={styles.button}
        aria-label={label}
        title={label}
        data-copy-button
        data-state={result?.kind}
        onClick={() => void show(writeToClipboard(text))}
      >
        <Face kind={result?.kind} />
      </Button>
      <CopyAnnouncement result={result} />
    </span>
  );
}

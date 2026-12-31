"use client";

import { useEffect } from "react";

// A popover that is open by hover alone ignores Escape.
export function useEscape(isPinned: boolean, unpin: () => void): void {
  useEffect(() => {
    if (!isPinned) {
      return undefined;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        unpin();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [isPinned, unpin]);
}

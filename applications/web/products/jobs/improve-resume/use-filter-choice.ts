import { useState } from "react";
import { flushSync } from "react-dom";

// In one motion where the browser can, and at once with "reduce motion" set. A
// change made during a motion ends it and starts the next.
function inOneMotion(change: () => void): void {
  const isReduced = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;
  if (isReduced || !("startViewTransition" in document)) {
    change();
    return;
  }
  document.startViewTransition(change);
}

function toggled(keys: ReadonlySet<string>, key: string): Set<string> {
  const next = new Set(keys);
  if (!next.delete(key)) {
    next.add(key);
  }
  return next;
}

// The filters pressed, which nothing keeps over a reload. followTiles runs once
// the tiles of a press are drawn.
export function useFilterChoice(followTiles: () => void) {
  const [pressed, setPressed] = useState<ReadonlySet<string>>(new Set());
  const pressFilter = (key: string) => {
    inOneMotion(() => {
      // Drawn at once, so that the motion ends on the new page.
      flushSync(() => {
        setPressed((current) => toggled(current, key));
      });
      flushSync(followTiles);
    });
  };
  return { pressed, pressFilter };
}

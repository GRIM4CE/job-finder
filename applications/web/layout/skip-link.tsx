"use client";

import { Link } from "@job-finder/design-system/link";

// Next.js ignores a history entry with no state, which a plain #content move
// makes: Back to it would leave the wrong page on screen.
function keepRouterState(): void {
  const state: unknown = window.history.state;
  // After the browser has made the new entry.
  setTimeout(() => window.history.replaceState(state, ""));
}

export function SkipLink() {
  return (
    <Link variant="skip" href="#content" onClick={keepRouterState}>
      Skip to content
    </Link>
  );
}

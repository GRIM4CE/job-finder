"use client";

import {
  type FocusEvent,
  type ReactNode,
  type UIEvent,
  useLayoutEffect,
  useRef,
} from "react";

type ScrollingRowProps = {
  readonly label: string;
  readonly className: string;
  readonly children: ReactNode;
};

// How far a focus ring reaches past its control (styles/focus-ring.scss).
const RING_REACH_PIXELS = 2;

// Where each row stood last. A scroll event comes after the focus event, so at
// the focus this still holds the place from before the browser's own scroll.
const lastPlaces = new WeakMap<Element, number>();

function rememberPlace({ currentTarget }: UIEvent<HTMLElement>) {
  lastPlaces.set(currentTarget, currentTarget.scrollLeft);
}

// Moves the row from where it stood by the least that shows the focused control
// and its ring whole. The browser would center a hidden one and leave a cut one.
function showFocusedWhole({ target, currentTarget }: FocusEvent<HTMLElement>) {
  if (!target.matches(":focus-visible")) {
    return;
  }
  currentTarget.scrollLeft = lastPlaces.get(currentTarget) ?? 0;
  const control = target.getBoundingClientRect();
  const row = currentTarget.getBoundingClientRect();
  const beforeStart = control.left - RING_REACH_PIXELS - row.left;
  const pastEnd = control.right + RING_REACH_PIXELS - row.right;
  if (beforeStart < 0) {
    currentTarget.scrollLeft += Math.floor(beforeStart);
  } else if (pastEnd > 0) {
    currentTarget.scrollLeft += Math.ceil(pastEnd);
  }
  lastPlaces.set(currentTarget, currentTarget.scrollLeft);
}

// For every row that scrolls sideways: a control the keyboard puts the focus on
// is whole. A press with a mouse or a finger moves nothing.
export const wholeOnFocus = {
  onFocus: showFocusedWhole,
  onScroll: rememberPlace,
};

function centerOf(element: Element): number {
  const { left, width } = element.getBoundingClientRect();
  return left + width / 2;
}

// A row of links opens with the current one centered. Only the row moves:
// scrollIntoView could move the page too.
function useCenteredCurrentLink() {
  const rowReference = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const row = rowReference.current;
    const current = row?.querySelector("[aria-current]");
    if (row && current) {
      row.scrollLeft += centerOf(current) - centerOf(row);
      lastPlaces.set(row, row.scrollLeft);
    }
  }, []);
  return rowReference;
}

export function ScrollingRow({
  label,
  className,
  children,
}: ScrollingRowProps) {
  const rowReference = useCenteredCurrentLink();
  return (
    <nav
      ref={rowReference}
      aria-label={label}
      className={className}
      {...wholeOnFocus}
    >
      {children}
    </nav>
  );
}

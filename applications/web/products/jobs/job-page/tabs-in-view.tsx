"use client";

import { type ReactNode, useLayoutEffect, useRef } from "react";
import type { JobTab } from "./job-tabs";

type TabsInViewProps = {
  readonly current: JobTab;
  readonly className: string;
  readonly children: ReactNode;
};

// The area holds the tabs and what is under them. When the open tab changes
// and the page is scrolled past the tabs, the page moves up to them, so the new
// tab starts right under them. It runs before the browser paints.
export function TabsInView({ current, className, children }: TabsInViewProps) {
  const area = useRef<HTMLDivElement>(null);
  const shown = useRef(current);
  useLayoutEffect(() => {
    if (shown.current === current || area.current === null) {
      return;
    }
    shown.current = current;
    const top = area.current.getBoundingClientRect().top + window.scrollY;
    if (window.scrollY > top) {
      window.scrollTo({ top, behavior: "instant" });
    }
  }, [current]);
  return (
    <div ref={area} className={className}>
      {children}
    </div>
  );
}

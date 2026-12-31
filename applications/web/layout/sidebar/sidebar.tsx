"use client";

import lensLogo from "@job-finder/design-system/lens-logo.svg";
import { Text } from "@job-finder/design-system/text";
import type { ReactNode, UIEvent } from "react";
import Image from "next/image";
import { NavigationLinks } from "../header/page-links";
import styles from "./sidebar.module.scss";

const LOGO_SIZE = 28;

// Each route draws its own sidebar, so the one that mounts next starts where
// the last one was scrolled to, and the entry just pressed stays in place.
const lastSidebar = { scrollTop: 0 };

function rememberScroll(event: UIEvent<HTMLElement>): void {
  lastSidebar.scrollTop = event.currentTarget.scrollTop;
}

function restoreScroll(sidebar: HTMLElement | null): void {
  if (sidebar !== null) {
    sidebar.scrollTop = lastSidebar.scrollTop;
  }
}

type SidebarProps = {
  readonly sectionLinks: ReactNode;
  readonly line?: ReactNode;
};

export function Sidebar({ sectionLinks, line }: SidebarProps) {
  return (
    <aside
      ref={restoreScroll}
      className={styles.sidebar}
      onScroll={rememberScroll}
    >
      <Text as="p" variant="brand" className={styles.brand}>
        <Image src={lensLogo} alt="" width={LOGO_SIZE} height={LOGO_SIZE} />
        Job Finder
      </Text>
      <nav aria-label="Pages menu">
        <NavigationLinks sectionLinks={sectionLinks} isAnimated />
      </nav>
      {line === undefined ? undefined : (
        <div className={styles.line}>{line}</div>
      )}
    </aside>
  );
}

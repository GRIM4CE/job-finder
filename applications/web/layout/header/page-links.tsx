"use client";

import { Link } from "@job-finder/design-system/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import styles from "./page-links.module.scss";
import { NavigationDivider } from "../navigation-divider";
import { RouteLink } from "../route-link";
import {
  type SectionChange,
  sectionChange,
  sectionMotion,
  type ShownSections,
  shownSections,
  withoutSection,
} from "../section-pages/section-motion";
import { SectionPages } from "../section-pages/section-pages";
import { findOpenSection, SIDEBAR_PAGES } from "../signed-in-pages";

// Each route draws its own menu, so the one that mounts next reads here which
// lists the last one was still showing.
const lastMenu: { shown: ShownSections } = {
  shown: { hasDrawn: false, paths: [] },
};

function forgetSection(path: string): void {
  lastMenu.shown = withoutSection(lastMenu.shown, path);
}

function useSectionChange(openPath: string | undefined): SectionChange {
  const [change, setChange] = useState(() =>
    sectionChange(lastMenu.shown, openPath),
  );
  if (change.openPath !== openPath) {
    setChange(sectionChange(lastMenu.shown, openPath));
  }
  useEffect(() => {
    lastMenu.shown = shownSections(change);
  }, [change]);
  return change;
}

type PageLinksProps = {
  // The laptop sidebar slides a section's pages open and shut.
  readonly isAnimated: boolean;
};

// The open section's pages are listed under its entry, which is then not current.
function PageLinks({ isAnimated }: PageLinksProps) {
  const pathname = usePathname();
  const openSection = findOpenSection(pathname);
  const change = useSectionChange(openSection?.path);
  const isClosing = useCallback(
    (path: string) => isAnimated && change.closingPaths.includes(path),
    [isAnimated, change],
  );
  return (
    <ul className={styles.list}>
      {SIDEBAR_PAGES.map((page) => {
        const isOpenSection = page === openSection;
        return (
          <li key={page.path}>
            <Link
              as={RouteLink}
              variant="item"
              isCurrent={!isOpenSection && page.path === pathname}
              href={page.path}
            >
              {page.name}
            </Link>
            {isOpenSection || isClosing(page.path) ? (
              <SectionPages
                section={page}
                motion={
                  isAnimated ? sectionMotion(page.path, change) : undefined
                }
                onClosingStart={forgetSection}
              />
            ) : undefined}
          </li>
        );
      })}
    </ul>
  );
}

// The sidebar and the phone's menu both draw this.
export function NavigationLinks({
  sectionLinks,
  isAnimated,
}: PageLinksProps & {
  readonly sectionLinks: ReactNode;
}) {
  return (
    <>
      {sectionLinks}
      <NavigationDivider />
      <PageLinks isAnimated={isAnimated} />
    </>
  );
}

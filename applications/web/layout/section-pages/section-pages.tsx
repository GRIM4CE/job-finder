"use client";

import { Link } from "@job-finder/design-system/link";
import { usePathname } from "next/navigation";
import { useCallback, useState } from "react";
import { RouteLink } from "../route-link";
import type { SignedInPage } from "../signed-in-pages";
import type { SectionMotion } from "./section-motion";
import styles from "./section-pages.module.scss";

type SectionPagesProps = {
  readonly section: SignedInPage;
  // The laptop sidebar slides a list open and shut. The phone's menu does not.
  readonly motion?: SectionMotion;
  readonly onClosingStart?: (path: string) => void;
};

// The style of a list that slides, and what its start and end report.
function useMotion({ section, motion, onClosingStart }: SectionPagesProps) {
  // An opened list drops its motion style, which would clip a focus ring.
  const [isOpened, setIsOpened] = useState(false);
  const onAnimationEnd = useCallback(() => {
    setIsOpened(motion === "opening");
  }, [motion]);
  const onAnimationStart = useCallback(() => {
    if (motion === "closing") {
      onClosingStart?.(section.path);
    }
  }, [motion, onClosingStart, section.path]);
  const className =
    motion === undefined || isOpened ? undefined : styles[motion];
  return { className, onAnimationStart, onAnimationEnd };
}

// A section's pages, listed under the section's entry in the laptop sidebar
// and in the phone's header menu.
export function SectionPages(props: SectionPagesProps) {
  const pathname = usePathname();
  const motion = useMotion(props);
  return (
    <div {...motion}>
      <div className={styles.fold}>
        <ul className={styles.list}>
          {props.section.pages?.map((page) => (
            <li key={page.path}>
              <Link
                as={RouteLink}
                variant="item"
                className={styles.item}
                isCurrent={page.path === pathname}
                href={page.path}
              >
                {page.name}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

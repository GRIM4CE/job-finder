"use client";

import { Button } from "@job-finder/design-system/button";
import { Text } from "@job-finder/design-system/text";
import { usePathname, useSearchParams } from "next/navigation";
import {
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useFocusWhenMenuCloses, useMenuDismissal } from "../popup-menu-hooks";
import { NavigationLinks } from "./page-links";
import { findOpenSection } from "../signed-in-pages";
import styles from "./page-header.module.scss";

const MENU_ID = "page-menu";

// Each route renders its own header, so choosing another page replaces the
// button that had focus. The old header leaves this mark, and the header that
// mounts next takes it and focuses its own button.
const menuChoice = { isPending: false };

function useFocusAfterMenuChoice(
  button: RefObject<HTMLButtonElement | null>,
): void {
  useEffect(() => {
    if (menuChoice.isPending) {
      menuChoice.isPending = false;
      button.current?.focus();
    }
  }, [button]);
}

type PageMenu = {
  readonly isOpen: boolean;
  readonly toggle: () => void;
  readonly close: () => void;
  readonly choose: (event: ReactMouseEvent<HTMLElement>) => void;
  readonly container: RefObject<HTMLDivElement | null>;
  readonly button: RefObject<HTMLButtonElement | null>;
};

function usePageMenu(): PageMenu {
  const pathname = usePathname();
  const address = `${pathname}?${useSearchParams().toString()}`;
  // The menu is open for the address it was opened on, so a change of address
  // shuts it without an effect.
  const [openAddress, setOpenAddress] = useState<string>();
  const isOpen = openAddress === address;
  const container = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => {
    setOpenAddress(undefined);
    button.current?.focus();
  }, []);
  const toggle = useCallback(() => {
    setOpenAddress(isOpen ? undefined : address);
  }, [isOpen, address]);
  const choose = useCallback(
    (event: ReactMouseEvent<HTMLElement>) => {
      const link = (event.target as Element).closest("a");
      const isNewTabClick =
        event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
      if (link === null || isNewTabClick) {
        return;
      }
      if (link.pathname !== pathname) {
        menuChoice.isPending = true;
      }
      close();
    },
    [close, pathname],
  );
  useMenuDismissal(isOpen, container, close);
  useFocusAfterMenuChoice(button);
  useFocusWhenMenuCloses(isOpen, container, button);
  return { isOpen, toggle, close, choose, container, button };
}

function Chevron() {
  return (
    <svg
      className={styles.chevron}
      viewBox="0 0 10 6"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M0 0h10L5 6z" />
    </svg>
  );
}

// A section's first page goes by the section's name, and a later one by its own.
function useMenuButtonName(pageName: string): string {
  const pathname = usePathname();
  const laterPages = findOpenSection(pathname)?.pages?.slice(1);
  const openPage = laterPages?.find((page) => page.path === pathname);
  return openPage?.name ?? pageName;
}

type PageHeaderProps = {
  // The open section or page. A laptop's heading always reads it.
  readonly pageName: string;
  readonly sectionLinks: ReactNode;
  readonly line?: ReactNode;
};

export function PageHeader({ pageName, sectionLinks, line }: PageHeaderProps) {
  const menu = usePageMenu();
  const buttonName = useMenuButtonName(pageName);

  return (
    <header className={styles.header}>
      <div className={styles.menuArea} ref={menu.container}>
        <Text as="h1" variant="page-heading" className={styles.heading}>
          <span className={styles.menuButtonArea}>
            <Button
              ref={menu.button}
              variant="menu"
              aria-expanded={menu.isOpen}
              aria-controls={MENU_ID}
              onClick={menu.toggle}
            >
              {buttonName}
              <Chevron />
            </Button>
          </span>
          <span className={styles.plainHeading}>{pageName}</span>
        </Text>
        <nav
          id={MENU_ID}
          className={styles.menu}
          aria-label="Pages menu"
          hidden={!menu.isOpen}
          onClick={menu.choose}
        >
          <NavigationLinks sectionLinks={sectionLinks} isAnimated={false} />
        </nav>
      </div>
      {line === undefined ? undefined : (
        <div className={styles.line}>{line}</div>
      )}
    </header>
  );
}

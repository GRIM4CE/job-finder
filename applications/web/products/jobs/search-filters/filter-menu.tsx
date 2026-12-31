"use client";

import type { JobsSort } from "@job-finder/database/posting-queries";
import type { SearchSwitches } from "@job-finder/database/search-setting-queries";
import { Badge } from "@job-finder/design-system/badge";
import { Button } from "@job-finder/design-system/button";
import { Link } from "@job-finder/design-system/link";
import { Text } from "@job-finder/design-system/text";
import { usePathname, useSearchParams } from "next/navigation";
import { type RefObject, useCallback, useRef, useState } from "react";
import { RouteLink } from "../../../layout/route-link";
import {
  useFocusWhenMenuCloses,
  useMenuDismissal,
} from "../../../layout/popup-menu-hooks";
import { NEW_LISTS, type NewList } from "../views/jobs-views";
import { viewAddress } from "../views/page-number";
import styles from "./filter-menu.module.scss";
import { HideAgenciesSwitch } from "./hide-agencies-switch";
import { HideContractsSwitch } from "./hide-contracts-switch";
import { LIST_NAMES } from "./list-names";
import { CheckMark, FilterIcon } from "./menu-icons";

const MENU_ID = "search-filters";

type FilterMenuProps = {
  readonly view: NewList;
  readonly counts: Readonly<Record<NewList, number>>;
  readonly sort: JobsSort;
  readonly switches: SearchSwitches;
};

// The switches are the filters. The list that is open is not one.
function filterCountOf(switches: SearchSwitches): number {
  return Object.values(switches).filter(Boolean).length;
}

function buttonName(filterCount: number): string {
  return filterCount === 0 ? "Filters" : `Filters, ${String(filterCount)} on`;
}

function ListLinks({
  view,
  counts,
  sort,
}: Pick<FilterMenuProps, "view" | "counts" | "sort">) {
  return (
    <nav aria-label="Lists">
      <ul className={styles.lists}>
        {NEW_LISTS.map((list) => (
          <li key={list}>
            <Link
              as={RouteLink}
              variant="menu-item"
              className={styles.listLink}
              isCurrent={list === view}
              href={viewAddress(list, undefined, sort)}
            >
              <span className={styles.checkColumn}>
                {list === view ? <CheckMark /> : undefined}
              </span>
              <span className={styles.listName}>{LIST_NAMES[list]}</span>{" "}
              <Text as="span" variant="small-muted">
                {String(counts[list])}
              </Text>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

type MenuState = {
  readonly isOpen: boolean;
  readonly toggle: () => void;
  readonly close: () => void;
  readonly container: RefObject<HTMLDivElement | null>;
  readonly button: RefObject<HTMLButtonElement | null>;
};

// The menu is open for the address it was opened on, so a change of address,
// such as Back, shuts it without an effect.
function useMenuState(): MenuState {
  const pathname = usePathname();
  const address = `${pathname}?${useSearchParams().toString()}`;
  const [openAddress, setOpenAddress] = useState<string>();
  const isOpen = openAddress === address;
  const container = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => {
    setOpenAddress(undefined);
    button.current?.focus();
  }, []);
  const shut = useCallback(() => {
    setOpenAddress(undefined);
  }, []);
  const toggle = useCallback(() => {
    setOpenAddress(isOpen ? undefined : address);
  }, [isOpen, address]);
  useMenuDismissal(isOpen, container, close, shut);
  useFocusWhenMenuCloses(isOpen, container, button);
  return { isOpen, toggle, close, container, button };
}

function FilterButton({
  menu,
  switches,
}: {
  menu: MenuState;
  switches: SearchSwitches;
}) {
  const filterCount = filterCountOf(switches);
  return (
    <Button
      ref={menu.button}
      variant="icon"
      className={styles.button}
      aria-label={buttonName(filterCount)}
      aria-expanded={menu.isOpen}
      aria-controls={MENU_ID}
      onClick={menu.toggle}
    >
      <FilterIcon />
      {filterCount === 0 ? undefined : (
        <Badge tone="pin" className={styles.pin} aria-hidden="true">
          {String(filterCount)}
        </Badge>
      )}
    </Button>
  );
}

export function FilterMenu(props: FilterMenuProps) {
  const menu = useMenuState();

  return (
    <div className={styles.filters} ref={menu.container}>
      <FilterButton menu={menu} switches={props.switches} />
      <div
        id={MENU_ID}
        className={styles.menu}
        hidden={!menu.isOpen}
        onClick={(event) => {
          if ((event.target as Element).closest("a") !== null) {
            menu.close();
          }
        }}
      >
        <ListLinks view={props.view} counts={props.counts} sort={props.sort} />
        <hr className={styles.divider} />
        <HideAgenciesSwitch
          isHiding={props.switches.isHidingAgencies}
          className={styles.switchLine}
        />
        <HideContractsSwitch
          isHiding={props.switches.isHidingContracts}
          className={styles.switchLine}
        />
      </div>
    </div>
  );
}

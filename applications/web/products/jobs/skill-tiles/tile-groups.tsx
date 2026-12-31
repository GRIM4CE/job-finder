"use client";

import { Text } from "@job-finder/design-system/text";
import {
  type MouseEvent,
  type ReactElement,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import styles from "./skill-tiles.module.scss";

// Widths are read in fractions of a pixel, so a row that just fits is one row.
const ROUNDING = 0.1;

// The place, among the tiles of its list, of the last tile in this one's row.
// Reckoned from the widths, so that an open panel in the list changes nothing.
function rowEndOf(pressed: HTMLElement): number {
  const list = pressed.parentElement;
  if (list === null) {
    return 0;
  }
  const tiles = [...list.querySelectorAll<HTMLElement>(":scope > button")];
  const gap = Number.parseFloat(getComputedStyle(list).columnGap);
  const room = list.getBoundingClientRect().width + ROUNDING;
  let used = -gap;
  let row = 0;
  const rows = tiles.map((tile) => {
    const width =
      tile.getBoundingClientRect().width +
      Number.parseFloat(getComputedStyle(tile).marginRight);
    used += gap + width;
    if (used > room) {
      used = width;
      row += 1;
    }
    return row;
  });
  return rows.lastIndexOf(rows[tiles.indexOf(pressed)]);
}

type OpenTile = { readonly key: string; readonly rowEnd: number };

// The open tile's place after the board's tiles changed with no press.
// Undefined when its tile is gone.
function followedTile(
  open: OpenTile | undefined,
  board: HTMLElement,
  tile: RefObject<HTMLButtonElement | null>,
): OpenTile | undefined {
  const buttons = board.querySelectorAll<HTMLButtonElement>("button[value]");
  const pressed = [...buttons].find(({ value }) => value === open?.key);
  if (open === undefined || pressed === undefined) {
    return undefined;
  }
  tile.current = pressed;
  return { ...open, rowEnd: rowEndOf(pressed) };
}

// The one tile whose panel is open, and the place the panel follows.
export function useOpenTile() {
  const [open, setOpen] = useState<OpenTile>();
  const tile = useRef<HTMLButtonElement>(null);
  const press = useCallback(
    (key: string, pressed: HTMLButtonElement) => {
      tile.current = pressed;
      setOpen(
        open?.key === key ? undefined : { key, rowEnd: rowEndOf(pressed) },
      );
    },
    [open],
  );
  const close = useCallback(() => {
    setOpen(undefined);
  }, []);
  const closeAndReturn = useCallback(() => {
    setOpen(undefined);
    tile.current?.focus();
  }, []);
  // The panel follows its tile to its new row, and closes with it.
  const follow = useCallback((board: HTMLElement) => {
    setOpen((now) => followedTile(now, board, tile));
  }, []);
  const isOpen = open !== undefined;
  useEffect(() => {
    const findRow = () => {
      const pressed = tile.current;
      if (pressed !== null) {
        setOpen((now) => now && { ...now, rowEnd: rowEndOf(pressed) });
      }
    };
    if (isOpen) {
      window.addEventListener("resize", findRow);
    }
    return () => {
      window.removeEventListener("resize", findRow);
    };
  }, [isOpen]);
  return { open, press, close, closeAndReturn, follow };
}

// What the board gives the button of each tile.
export type TileButtonProps = {
  readonly value: string;
  readonly isOpen: boolean;
  readonly "aria-controls": string | undefined;
  readonly onClick: (event: MouseEvent<HTMLButtonElement>) => void;
};

export type TileContext<Listed> = {
  readonly open: OpenTile | undefined;
  readonly panelId: string;
  readonly press: (key: string, pressed: HTMLButtonElement) => void;
  readonly tileOf: (tile: Listed, buttonProps: TileButtonProps) => ReactElement;
  // The open tile's panel.
  readonly panelOf: (tile: Listed) => ReactElement;
};

// Large tiles of a group, or its small ones, with the panel after the row of
// the open one.
function TileList<Listed extends { readonly key: string }>({
  tiles,
  context: { open, panelId, press, tileOf, panelOf },
}: {
  readonly tiles: readonly Listed[];
  readonly context: TileContext<Listed>;
}) {
  const onPress = useCallback(
    (event: MouseEvent<HTMLButtonElement>) => {
      press(event.currentTarget.value, event.currentTarget);
    },
    [press],
  );
  const items = tiles.map((tile) =>
    tileOf(tile, {
      value: tile.key,
      isOpen: tile.key === open?.key,
      "aria-controls": tile.key === open?.key ? panelId : undefined,
      onClick: onPress,
    }),
  );
  const opened = tiles.find(({ key }) => key === open?.key);
  if (open !== undefined && opened !== undefined) {
    items.splice(open.rowEnd + 1, 0, panelOf(opened));
  }
  return <div className={styles.tiles}>{items}</div>;
}

// A group's heading over its large tiles and then its small ones.
export function TileGroup<Listed extends { readonly key: string }>({
  title,
  large,
  small,
  context,
}: {
  readonly title: string;
  readonly large: readonly Listed[];
  readonly small: readonly Listed[];
  readonly context: TileContext<Listed>;
}) {
  const headingId = useId();
  return (
    <section className={styles.group} aria-labelledby={headingId}>
      <Text
        as="h2"
        variant="section-heading"
        id={headingId}
        className={styles.words}
      >
        {title}
      </Text>
      {large.length === 0 ? null : <TileList tiles={large} context={context} />}
      {small.length === 0 ? null : <TileList tiles={small} context={context} />}
    </section>
  );
}

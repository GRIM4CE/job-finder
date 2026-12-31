// The room between the card and its tag, and between the card and the screen's
// edges.
const GAP = 8;

type Size = { readonly width: number; readonly height: number };

type TagBox = Size & { readonly top: number; readonly left: number };

export type PanelPlace = {
  readonly top: number;
  readonly left: number;
  readonly side: "under" | "above";
};

// The most a card can be tall and still be inside the window on one side of its
// tag. Whole pixels, so that it still fits there.
export function roomOnSideOf(
  tag: TagBox,
  screen: Size,
  side: PanelPlace["side"],
): number {
  const under = screen.height - GAP - (tag.top + tag.height + GAP);
  const above = tag.top - GAP - GAP;
  return Math.floor(side === "under" ? under : above);
}

// The same on whichever side has more room.
export function roomBesideOf(tag: TagBox, screen: Size): number {
  return Math.max(
    roomOnSideOf(tag, screen, "under"),
    roomOnSideOf(tag, screen, "above"),
  );
}

// Where the card goes, from its tag's box, its own size and the window's, all
// in the window's coordinates. It never covers the tag.
export function panelPlaceOf(
  tag: TagBox,
  panel: Size,
  screen: Size,
): PanelPlace {
  const centered = tag.left + (tag.width - panel.width) / 2;
  const rightmost = screen.width - GAP - panel.width;
  const left = Math.max(GAP, Math.min(centered, rightmost));
  const under = tag.top + tag.height + GAP;
  const above = tag.top - GAP - panel.height;
  const hasRoomUnder = under + panel.height <= screen.height - GAP;
  return !hasRoomUnder && above >= GAP
    ? { top: above, left, side: "above" }
    : { top: under, left, side: "under" };
}

"use client";

import { isObject } from "@job-finder/utilities/type-checks";
import { usePathname, useSearchParams } from "next/navigation";
import { type ComponentProps, useLayoutEffect } from "react";
import { RouteLink } from "../../../layout/route-link";

const STORAGE_PREFIX = "list-place:";

// The title link of each card of a list.
const CARD_LINKS = 'li h2 a[href^="/jobs/"]';

// A card, by its job's address, with its top in the window.
export type CardTop = { readonly job: string; readonly top: number };

type Place = {
  readonly scrollTop: number;
  // The cards that were in view, in the list's order.
  readonly cards: readonly CardTop[];
};

function isCardTop(value: unknown): value is CardTop {
  return (
    isObject(value) &&
    typeof value.job === "string" &&
    typeof value.top === "number"
  );
}

function isPlace(value: unknown): value is Place {
  return (
    isObject(value) &&
    typeof value.scrollTop === "number" &&
    Array.isArray(value.cards) &&
    value.cards.every(isCardTop)
  );
}

// Undefined when nothing is kept, or what is kept cannot be read.
export function readPlace(address: string): Place | undefined {
  try {
    const text = sessionStorage.getItem(`${STORAGE_PREFIX}${address}`);
    const kept: unknown = JSON.parse(text ?? "null");
    return isPlace(kept) ? kept : undefined;
  } catch {
    return undefined;
  }
}

export function writePlace(address: string, place: Place): void {
  try {
    sessionStorage.setItem(
      `${STORAGE_PREFIX}${address}`,
      JSON.stringify(place),
    );
  } catch {
    // Blocked or full storage only loses the place.
  }
}

// How far down to scroll, so that the first kept card still drawn stands where
// it stood. With none left, the kept distance.
export function scrollTopOf(
  place: Place,
  drawn: readonly CardTop[],
  scrollTop: number,
): number {
  for (const kept of place.cards) {
    const card = drawn.find(({ job }) => job === kept.job);
    if (card !== undefined) {
      return scrollTop + card.top - kept.top;
    }
  }
  return place.scrollTop;
}

function drawnCards() {
  return [...document.querySelectorAll<HTMLAnchorElement>(CARD_LINKS)].map(
    (link) => {
      const card = link.closest("li") ?? link;
      const { top, bottom } = card.getBoundingClientRect();
      return { job: link.pathname, top, bottom };
    },
  );
}

function placeNow(): Place {
  const cards = drawnCards()
    .filter(({ top, bottom }) => bottom > 0 && top < window.innerHeight)
    .map(({ job, top }) => ({ job, top }));
  return { scrollTop: window.scrollY, cards };
}

// With no kept place, the top of the list.
function scrollToPlace(place: Place | undefined): void {
  const top =
    place === undefined ? 0 : scrollTopOf(place, drawnCards(), window.scrollY);
  window.scrollTo({ top, behavior: "instant" });
}

// Set when the next list drawn is one gone back to: by a press on a job's page,
// or in the browser's history. Every other list starts as it does by itself.
let arrival: "press" | "history" | undefined;

export function markReturn(): void {
  arrival = "press";
}

function addressShown(): string {
  return `${window.location.pathname}${window.location.search}`;
}

// The browser's address of the list that is up, while one is.
let addressUp: string | undefined;

// In capture, so that it runs before the router draws the list. A step within
// the list that is up, as by the skip link, is not going back to one.
if (typeof window !== "undefined") {
  window.addEventListener(
    "popstate",
    () => {
      const isToList =
        window.location.pathname === "/" && addressShown() !== addressUp;
      arrival = isToList ? "history" : undefined;
    },
    { capture: true },
  );
}

// A list gone back to is put where it was left. The router may scroll to the
// top after this, so it is done once more in the next frame.
function returnToPlace(address: string, shownAt: string): void {
  const way = arrival;
  arrival = undefined;
  const place = readPlace(address);
  if (way === undefined || (way === "history" && place === undefined)) {
    return;
  }
  scrollToPlace(place);
  requestAnimationFrame(() => {
    if (addressShown() === shownAt) {
      scrollToPlace(place);
    }
  });
}

// Draws nothing. It keeps the place in the list at this address while it is
// shown: at each scroll, and at a press, which may be the one that leaves.
export function ListPlace({ address }: { readonly address: string }) {
  // The browser's address can change while the list stays the same, as from
  // "/" to "/?view=new".
  const pathname = usePathname();
  const route = `${pathname}?${useSearchParams().toString()}`;
  useLayoutEffect(() => {
    const shownAt = addressShown();
    addressUp = shownAt;
    returnToPlace(address, shownAt);
    // The browser may scroll for another address while this list is still up.
    const keep = () => {
      if (addressShown() === shownAt) {
        writePlace(address, placeNow());
      }
    };
    window.addEventListener("scroll", keep, { passive: true });
    window.addEventListener("click", keep, { capture: true });
    window.addEventListener("change", keep, { capture: true });
    return () => {
      addressUp = undefined;
      window.removeEventListener("scroll", keep);
      window.removeEventListener("click", keep, { capture: true });
      window.removeEventListener("change", keep, { capture: true });
    };
  }, [address, route]);
  return null;
}

// The link back to a list. The router leaves the scroll, so that ListPlace sets
// it.
export function ListReturnLink(props: ComponentProps<typeof RouteLink>) {
  return <RouteLink {...props} shouldScroll={false} onNavigate={markReturn} />;
}

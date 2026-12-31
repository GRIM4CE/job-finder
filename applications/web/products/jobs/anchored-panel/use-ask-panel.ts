"use client";

import {
  type FormEvent,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
  type SyntheticEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useEscape } from "../popover-dismissal/use-escape";
import { panelPlaceOf, roomBesideOf, roomOnSideOf } from "./panel-place";

const TAG_ATTRIBUTE = "data-ask-tag";
// A card that is bound to the window is never shorter than this.
const LEAST_ROOM = 120;
// Marks the tags, so that a tap on one is not a tap outside the card.
export const TAG_MARK = { [TAG_ATTRIBUTE]: true } as const;

function verticalPaddingOf(panel: HTMLElement): number {
  const style = getComputedStyle(panel);
  return (
    Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom)
  );
}

// The most that content which scrolls inside the card can be tall.
function setRoom(panel: HTMLElement, height: number): void {
  panel.style.setProperty("--panel-room", `${String(height)}px`);
}

// The height is set too, so that it can change along with the place.
function placeAt(panel: HTMLElement, tag: HTMLElement): void {
  const content = panel.firstElementChild;
  if (!(content instanceof HTMLElement)) {
    return;
  }
  const { clientWidth, clientHeight } = document.documentElement;
  const screen = { width: clientWidth, height: clientHeight };
  const box = tag.getBoundingClientRect();
  const padding = verticalPaddingOf(panel);
  // The content's own padding comes on top of the room it is given.
  const around = padding + verticalPaddingOf(content);
  // For content that scrolls inside the card; without it the card is as tall
  // as its content.
  setRoom(panel, Math.max(LEAST_ROOM, roomBesideOf(box, screen) - around));
  const height = content.offsetHeight + padding;
  const { top, left, side } = panelPlaceOf(
    box,
    { width: panel.offsetWidth, height },
    screen,
  );
  panel.dataset.side = side;
  panel.style.top = `${String(top + window.scrollY)}px`;
  panel.style.left = `${String(left + window.scrollX)}px`;
  panel.style.height = `${String(height)}px`;
  // Content that grows from here keeps this side. It stops at this side's room,
  // or at its own height where that is already more.
  const own = Number.parseFloat(getComputedStyle(content).height);
  setRoom(panel, Math.max(own, roomOnSideOf(box, screen, side) - around));
}

// The card takes its content's new height. One above its tag moves its top by
// as much, so that it grows away from the tag.
function fitHeight(panel: HTMLElement): void {
  const content = panel.firstElementChild;
  if (!(content instanceof HTMLElement)) {
    return;
  }
  const height = content.offsetHeight + verticalPaddingOf(panel);
  const change = height - Number.parseFloat(panel.style.height);
  if (change === 0) {
    return;
  }
  delete panel.dataset.glide;
  panel.style.height = `${String(height)}px`;
  if (panel.dataset.side === "above") {
    const top = Number.parseFloat(panel.style.top) - change;
    panel.style.top = `${String(top)}px`;
  }
}

// An open card glides to its new tag; a closed or closing one opens there.
function showAt(panel: HTMLElement, tag: HTMLElement): void {
  const isShown = panel.matches(":popover-open");
  if (isShown && panel.dataset.closing === undefined) {
    panel.dataset.glide = "";
  } else {
    delete panel.dataset.glide;
  }
  delete panel.dataset.closing;
  if (!isShown) {
    panel.showPopover();
  }
  placeAt(panel, tag);
}

// It leaves the top layer once its closing move has ended, at once with none.
async function closeAfterMove(panel: HTMLElement): Promise<void> {
  if (!panel.matches(":popover-open")) {
    return;
  }
  panel.dataset.closing = "";
  // Not its transitions: a glide may still be running under the closing move.
  await Promise.allSettled(
    panel
      .getAnimations()
      .filter((animation) => animation instanceof CSSAnimation)
      .map((animation) => animation.finished),
  );
  // Another tag may have opened it again meanwhile.
  if (panel.dataset.closing !== undefined) {
    delete panel.dataset.closing;
    panel.hidePopover();
  }
}

// A phone's browser changes the window's height as it scrolls, which moves no
// tag, so only a new width places the card again.
function useStayByTag(
  isOpen: boolean,
  panel: RefObject<HTMLElement | null>,
  tag: RefObject<HTMLElement | null>,
): void {
  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }
    let width = window.innerWidth;
    const onResize = () => {
      if (window.innerWidth === width) {
        return;
      }
      width = window.innerWidth;
      if (panel.current !== null && tag.current !== null) {
        delete panel.current.dataset.glide;
        placeAt(panel.current, tag.current);
      }
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
    };
  }, [isOpen, panel, tag]);
}

function ignoreTap(): void {
  // Listening is all it takes.
}

// A click, not a press, so that a scroll that starts on the page leaves the
// card open. A drag that selects the card's text may end outside it.
function useOutsideTap(
  isOpen: boolean,
  panel: RefObject<HTMLElement | null>,
  dismiss: () => void,
): void {
  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }
    let pressed: EventTarget | null = null;
    const isKept = (target: EventTarget | null) =>
      target instanceof Element &&
      (panel.current?.contains(target) === true ||
        target.closest(`[${TAG_ATTRIBUTE}]`) !== null);
    const onPointerDown = (event: globalThis.PointerEvent) => {
      pressed = event.target;
    };
    const onClick = (event: globalThis.MouseEvent) => {
      // A click from the keyboard has no press before it.
      if (!isKept(event.target) && !(event.detail > 0 && isKept(pressed))) {
        dismiss();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("click", onClick);
    // iOS Safari makes no click for a tap on plain content unless something
    // below the body listens.
    const areas = [...document.body.children];
    for (const area of areas) {
      area.addEventListener("click", ignoreTap);
    }
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("click", onClick);
      for (const area of areas) {
        area.removeEventListener("click", ignoreTap);
      }
    };
  }, [isOpen, panel, dismiss]);
}

function boxOf(panel: HTMLElement | null): HTMLTextAreaElement | null {
  return panel?.querySelector("textarea") ?? null;
}

function markUsed({ target }: SyntheticEvent): void {
  if (target instanceof HTMLTextAreaElement) {
    target.dataset.used = "";
  }
}

// A box on the card that has the focus, or holds text and was used: focused or
// changed since its card was drawn. Kept text alone holds no card open.
function isBoxInUse(panel: HTMLElement | null): boolean {
  const box = boxOf(panel);
  return (
    box !== null &&
    (box === document.activeElement ||
      (box.dataset.used !== undefined && box.value !== ""))
  );
}

// A line's card that closes can leave another line under a mouse that has not
// moved. From `hold` to the pointer's next move, `isHeld` is true.
function useStillPointer() {
  const isHeld = useRef(false);
  const release = useCallback(() => {
    isHeld.current = false;
  }, []);
  const hold = useCallback(() => {
    isHeld.current = true;
    document.addEventListener("pointermove", release, {
      capture: true,
      once: true,
    });
  }, [release]);
  return { isHeld, hold };
}

// The pointer's time to cross from a tag to its card.
const LEAVE_MILLISECONDS = 150;

type Shown = {
  // Stays while the card closes, so that it keeps its lines.
  readonly key: string | undefined;
  readonly isOpen: boolean;
  // Opened by pointing, so it closes when the pointer leaves.
  readonly isByPointer: boolean;
  // One more at each opening, so that a card can be drawn anew.
  readonly opening: number;
};

const NOTHING_SHOWN: Shown = {
  key: undefined,
  isOpen: false,
  isByPointer: false,
  opening: 0,
};

// What is open. It is read from a ref too, because a click can follow the
// pointer's arrival before the screen is drawn again.
function useShown(panel: RefObject<HTMLElement | null>) {
  const latest = useRef(NOTHING_SHOWN);
  const [shown, setShown] = useState(NOTHING_SHOWN);
  const leaving = useRef<number>(undefined);
  const stay = useCallback(() => {
    window.clearTimeout(leaving.current);
  }, []);
  const show = useCallback(
    (next: Shown) => {
      stay();
      latest.current = next;
      setShown(next);
    },
    [stay],
  );
  const dismiss = useCallback(() => {
    show({ ...latest.current, isOpen: false });
  }, [show]);
  // While the open card's box is in use, the pointer alone changes nothing.
  const isInUse = () => latest.current.isOpen && isBoxInUse(panel.current);
  const leave = ({ pointerType }: PointerEvent) => {
    if (pointerType === "mouse" && latest.current.isByPointer && !isInUse()) {
      stay();
      leaving.current = window.setTimeout(dismiss, LEAVE_MILLISECONDS);
    }
  };
  useEffect(() => stay, [stay]);
  return { shown, latest, show, dismiss, stay, leave, isInUse };
}

// The one card goes to the open tag, stays by it and is dismissed. `close` is
// for Escape and the card's own buttons: a tag gets back the focus the card had.
// A card with a box is a line's, and closing it holds the pointer.
function useCardByTag(
  { shown, latest, dismiss }: ReturnType<typeof useShown>,
  panel: RefObject<HTMLElement | null>,
  tag: RefObject<HTMLElement | null>,
  hold: () => void,
): () => void {
  const { key, isOpen } = shown;
  useLayoutEffect(() => {
    if (panel.current === null || tag.current === null) {
      return;
    }
    if (isOpen) {
      showAt(panel.current, tag.current);
    } else {
      void closeAfterMove(panel.current);
    }
  }, [isOpen, key, panel, tag]);
  useStayByTag(isOpen, panel, tag);
  const close = useCallback(() => {
    const isFocusInCard =
      panel.current?.contains(document.activeElement) === true;
    const { isByPointer } = latest.current;
    if (boxOf(panel.current) !== null) {
      hold();
    }
    dismiss();
    if (isFocusInCard || !isByPointer) {
      tag.current?.focus({ preventScroll: true });
    }
  }, [panel, tag, latest, dismiss, hold]);
  useEscape(isOpen, close);
  useOutsideTap(isOpen, panel, dismiss);
  return close;
}

// What opens and closes the card for a tag.
function openingOf(
  { latest, show, dismiss }: ReturnType<typeof useShown>,
  tag: RefObject<HTMLElement | null>,
) {
  const isOpenAt = (key: string) =>
    latest.current.isOpen && latest.current.key === key;
  const openAt = (key: string, button: HTMLElement, isByPointer = false) => {
    tag.current = button;
    const opening = latest.current.opening + 1;
    show({ key, isOpen: true, isByPointer, opening });
  };
  const toggle = (key: string, button: HTMLElement) => {
    if (isOpenAt(key)) {
      dismiss();
    } else {
      openAt(key, button);
    }
  };
  return { isOpenAt, openAt, toggle };
}

type Pointer = {
  // What the last press on a tag was made with.
  readonly pressedBy: RefObject<string | undefined>;
  readonly isHeld: RefObject<boolean>;
  // The tag a held mouse rests on.
  readonly restingOn: RefObject<string | undefined>;
};

// A mouse that moves onto a tag opens a closed card and leaves an open one.
function pointingOf(
  { stay, isInUse }: ReturnType<typeof useShown>,
  { isOpenAt, openAt }: ReturnType<typeof openingOf>,
  { isHeld, restingOn }: Pointer,
) {
  return (key: string, event: PointerEvent<HTMLButtonElement>) => {
    if (event.pointerType !== "mouse") {
      return;
    }
    stay();
    restingOn.current = isHeld.current ? key : undefined;
    if (restingOn.current === undefined && !isOpenAt(key) && !isInUse()) {
      openAt(key, event.currentTarget, true);
    }
  };
}

// The handlers of a tag that pointing opens too. A tap or a key, which has no
// press before it, opens and closes.
function pointedTriggerOf(
  state: ReturnType<typeof useShown>,
  opening: ReturnType<typeof openingOf>,
  pointer: Pointer,
) {
  const { isOpenAt, openAt, toggle } = opening;
  const { pressedBy, restingOn } = pointer;
  const point = pointingOf(state, opening, pointer);
  const click = (key: string, event: MouseEvent<HTMLButtonElement>) => {
    const isMouse = event.detail > 0 && pressedBy.current === "mouse";
    pressedBy.current = undefined;
    if (!isMouse) {
      toggle(key, event.currentTarget);
    } else if (!isOpenAt(key)) {
      openAt(key, event.currentTarget);
    }
  };
  return (key: string) => ({
    ...TAG_MARK,
    onPointerEnter: (event: PointerEvent<HTMLButtonElement>) => {
      point(key, event);
    },
    onPointerMove: (event: PointerEvent<HTMLButtonElement>) => {
      if (restingOn.current === key) {
        point(key, event);
      }
    },
    onPointerLeave: state.leave,
    onPointerDown: (event: PointerEvent) => {
      pressedBy.current = event.pointerType;
    },
    onClick: (event: MouseEvent<HTMLButtonElement>) => {
      click(key, event);
    },
  });
}

// Which tag is open, and where the one card is. `toggle` is for a tag that only
// a press opens, and `triggerProps` for one that pointing opens too.
export function useAskPanel() {
  const panel = useRef<HTMLDivElement>(null);
  const tag = useRef<HTMLElement>(null);
  const pressedBy = useRef<string>(undefined);
  const restingOn = useRef<string>(undefined);
  const { isHeld, hold } = useStillPointer();
  const state = useShown(panel);
  const { shown, stay, leave } = state;
  const close = useCardByTag(state, panel, tag, hold);
  const opening = openingOf(state, tag);
  // For the card, so that the pointer can rest on it.
  const panelProps = {
    onPointerEnter: ({ pointerType }: PointerEvent) => {
      if (pointerType === "mouse") {
        stay();
      }
    },
    onPointerLeave: leave,
    onFocus: markUsed,
    // The browser sizes a box as it is typed in, and the card follows it.
    onInput: (event: FormEvent<HTMLElement>) => {
      markUsed(event);
      fitHeight(event.currentTarget);
    },
  };
  return {
    panel,
    panelProps,
    shownKey: shown.key,
    openKey: shown.isOpen ? shown.key : undefined,
    opening: shown.opening,
    close,
    toggle: opening.toggle,
    triggerProps: pointedTriggerOf(state, opening, {
      pressedBy,
      isHeld,
      restingOn,
    }),
  };
}

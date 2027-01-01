"use client";

import { Card, type CardProps } from "@job-finder/design-system/card";
import { useRef } from "react";
import { isTextDrag } from "./text-drag";

// A press on these does its own work and never opens the card's page. A press
// in a card's pop-up reaches the card too, wherever the pop-up is drawn.
const OWN_CONTROLS = "a, button, select, dialog, [data-score-area]";

// A click lands on one of these only when it was also pressed there, so it is
// never the end of a text drag, even when text is selected elsewhere.
const NEVER_DRAGGED = "button, select, dialog";

type Keys = Pick<MouseEvent, "altKey" | "ctrlKey" | "metaKey" | "shiftKey">;

type ClickEvent = Pick<MouseEvent, "detail" | "clientX" | "clientY">;

type Point = { readonly x: number; readonly y: number };

// Sends a click, with the same keys held, to the title's link.
function clickTitleLink(card: HTMLElement | null, keys: Keys): void {
  card?.querySelector<HTMLAnchorElement>("h2 a")?.dispatchEvent(
    new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      view: window,
      altKey: keys.altKey,
      ctrlKey: keys.ctrlKey,
      metaKey: keys.metaKey,
      shiftKey: keys.shiftKey,
    }),
  );
}

function isOn(target: EventTarget, selector: string): boolean {
  return target instanceof Element && target.closest(selector) !== null;
}

function isDragEnd(event: ClickEvent, pressedAt: Point | undefined): boolean {
  return isTextDrag({
    detail: event.detail,
    pressedAt,
    releasedAt: { x: event.clientX, y: event.clientY },
    selectedText: window.getSelection()?.toString() ?? "",
  });
}

// A card whose title's link covers it. The link takes the press on a blank
// part of the card; a press on text lands here and is sent on to the link, so
// that a drag across the text selects it instead.
export function OpeningCard(props: CardProps) {
  const card = useRef<HTMLElement>(null);
  const pressedAt = useRef<Point>(undefined);
  return (
    <Card
      {...props}
      ref={card}
      onMouseDown={(event) => {
        pressedAt.current = { x: event.clientX, y: event.clientY };
      }}
      onClickCapture={(event) => {
        if (
          !isOn(event.target, NEVER_DRAGGED) &&
          isDragEnd(event, pressedAt.current)
        ) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      onClick={(event) => {
        if (!isOn(event.target, OWN_CONTROLS)) {
          clickTitleLink(card.current, event);
        }
      }}
    />
  );
}

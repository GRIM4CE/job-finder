"use client";

import { type RefObject, useEffect, useRef } from "react";

// A press is handled on click, after the browser has moved focus for it, so
// closing can still return focus to the header button. closeOnPress is for a
// menu that leaves the focus on what was pressed.
export function useMenuDismissal(
  isOpen: boolean,
  container: RefObject<HTMLDivElement | null>,
  close: () => void,
  closeOnPress: () => void = close,
): void {
  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }
    function closeOnEscape(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        close();
      }
    }
    function closeOnPressOutside(event: MouseEvent): void {
      if (!container.current?.contains(event.target as Node)) {
        closeOnPress();
      }
    }
    document.addEventListener("keydown", closeOnEscape);
    document.addEventListener("click", closeOnPressOutside);
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
      document.removeEventListener("click", closeOnPressOutside);
    };
  }, [isOpen, container, close, closeOnPress]);
}

// Closing by a change of address, such as Back, leaves focus on the button if
// it was in the menu, which has just gone.
export function useFocusWhenMenuCloses(
  isOpen: boolean,
  container: RefObject<HTMLDivElement | null>,
  button: RefObject<HTMLButtonElement | null>,
): void {
  const wasOpen = useRef(false);
  useEffect(() => {
    const focused = document.activeElement;
    if (
      wasOpen.current &&
      !isOpen &&
      (focused === document.body || container.current?.contains(focused))
    ) {
      button.current?.focus();
    }
    wasOpen.current = isOpen;
  }, [isOpen, container, button]);
}

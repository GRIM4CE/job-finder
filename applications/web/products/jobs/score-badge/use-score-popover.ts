"use client";

import {
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import { useEscape } from "../popover-dismissal/use-escape";

// A phone has no hover, so a tap opens the popover and a second tap closes it.
function canHover(event: ReactPointerEvent): boolean {
  return (
    event.pointerType !== "touch" && window.matchMedia("(hover: hover)").matches
  );
}

function useOutsidePress(
  isPinned: boolean,
  inside: RefObject<HTMLElement | null>,
  unpin: () => void,
): void {
  useEffect(() => {
    if (!isPinned) {
      return undefined;
    }
    const onPointerDown = (event: PointerEvent) => {
      const { target } = event;
      if (target instanceof Node && !inside.current?.contains(target)) {
        unpin();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [isPinned, inside, unpin]);
}

// It shows while hovered or pinned, so a pinned popover under the pointer stays
// open after Escape until the pointer leaves.
export function useScorePopover() {
  const wrapper = useRef<HTMLDivElement>(null);
  const [isHovered, setIsHovered] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const isOpen = isHovered || isPinned;
  useEscape(isPinned, () => {
    setIsPinned(false);
  });
  useOutsidePress(isPinned, wrapper, () => {
    setIsPinned(false);
  });
  return {
    wrapper,
    isOpen,
    onPointerEnter: (event: ReactPointerEvent) => {
      setIsHovered(canHover(event));
    },
    onPointerLeave: () => {
      setIsHovered(false);
    },
    togglePin: () => {
      setIsPinned((isPinnedNow) => !isPinnedNow);
    },
  };
}

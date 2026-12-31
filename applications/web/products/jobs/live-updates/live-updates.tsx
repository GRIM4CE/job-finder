"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const RECONNECT_MILLISECONDS = 5000;

// Draws nothing. While the page is visible it listens for a change, and the
// page then asks for itself again. A failed connection never refreshes: with no
// server behind it, that shows the browser's error page.
export function LiveUpdates({ seenMark }: { readonly seenMark: string }) {
  const router = useRouter();
  useEffect(() => {
    let source: EventSource | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const disconnect = () => {
      clearTimeout(retry);
      source?.close();
    };
    const connect = () => {
      disconnect();
      if (document.visibilityState !== "visible") {
        return;
      }
      const opened = new EventSource(
        `/live-updates?seen=${encodeURIComponent(seenMark)}`,
      );
      opened.addEventListener("changed", () => {
        router.refresh();
      });
      // The browser opens a dropped one again itself, but not one it gave up on.
      opened.addEventListener("error", () => {
        if (opened.readyState === EventSource.CLOSED) {
          retry = setTimeout(connect, RECONNECT_MILLISECONDS);
        }
      });
      source = opened;
    };
    connect();
    document.addEventListener("visibilitychange", connect);
    return () => {
      document.removeEventListener("visibilitychange", connect);
      disconnect();
    };
  }, [router, seenMark]);
  return null;
}

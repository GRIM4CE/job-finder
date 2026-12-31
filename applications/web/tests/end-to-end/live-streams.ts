import type { Page } from "@playwright/test";

// Keeps every stream the page opens, to ask each whether it is closed. Run it
// before the page is loaded.
export async function watchStreams(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const streams: EventSource[] = [];
    window.EventSource = class extends EventSource {
      constructor(address: string | URL, settings?: EventSourceInit) {
        super(address, settings);
        streams.push(this);
      }
    };
    Object.assign(window, { openedStreams: streams });
  });
}

export function countOpenStreams(page: Page): Promise<number> {
  return page.evaluate(() => {
    const streams = Reflect.get(window, "openedStreams") as EventSource[];
    return streams.filter((stream) => stream.readyState !== EventSource.CLOSED)
      .length;
  });
}

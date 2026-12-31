import { readChangeMark } from "@job-finder/database/change-mark-queries";
import { watchChangeSignal } from "@job-finder/database/change-signal";
import { queueTask } from "@job-finder/database/task-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { streamChanges } from "../change-stream";

type Watcher = {
  readonly onSignal: () => void;
  readonly onLost: () => void;
};

const shared = vi.hoisted(
  (): { database: unknown; watchers: Set<unknown> } => ({
    database: undefined,
    watchers: new Set(),
  }),
);

vi.mock("@job-finder/database/database-connection", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSharedDatabase: () => shared.database,
}));
// The signals are given by hand, so that the timers can be faked.
vi.mock("@job-finder/database/change-signal", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  watchChangeSignal: vi.fn(
    (_database: unknown, onSignal: () => void, onLost: () => void) => {
      const watcher = { onSignal, onLost };
      shared.watchers.add(watcher);
      return () => shared.watchers.delete(watcher);
    },
  ),
}));
vi.mock("@job-finder/database/change-mark-queries", async (importOriginal) => {
  const original = await importOriginal<{
    readChangeMark: typeof readChangeMark;
  }>();
  return { readChangeMark: vi.fn(original.readChangeMark) };
});
vi.mock("../../../../request/signed-in-session", () => ({
  requireSignedInSession: () => Promise.resolve({ id: 1 }),
}));

const EVENT = "event: changed\ndata: changed\n\n";
const NOW = new Date("2026-12-10T12:00:00.000Z");
const TEN_MINUTES = 600_000;

let database: ReturnType<typeof openTestDatabase>;
const readers: ReadableStreamDefaultReader<Uint8Array>[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  database = openTestDatabase();
  shared.database = database;
  shared.watchers.clear();
  vi.mocked(readChangeMark).mockClear();
  vi.mocked(watchChangeSignal).mockClear();
});

afterEach(async () => {
  // An open stream would still listen for the process to end.
  for (const reader of readers.splice(0)) {
    await reader.cancel();
  }
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const watchers = () => [...shared.watchers] as Watcher[];

function signal(): void {
  for (const watcher of watchers()) {
    watcher.onSignal();
  }
}

// Saves something the mark follows, and signals it.
function change(): void {
  queueTask(database, "build_resume", {}, NOW, NOW);
  signal();
}

// Read without being counted as one of the stream's own reads.
function markNow(): string {
  const mark = readChangeMark(database);
  vi.mocked(readChangeMark).mockClear();
  return mark;
}

const pass = (milliseconds: number) =>
  vi.advanceTimersByTimeAsync(milliseconds);

// Opens the stream and keeps reading it, as a browser does.
async function listen(seen?: string) {
  const address = new URL("http://localhost/live-updates");
  if (seen !== undefined) {
    address.searchParams.set("seen", seen);
  }
  const response = await streamChanges(new Request(address));
  const reader = (response.body as ReadableStream<Uint8Array>).getReader();
  readers.push(reader);
  const heard = { text: "", isClosed: false };
  const decoder = new TextDecoder();
  const keepReading = async () => {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) {
        heard.isClosed = true;
        return;
      }
      heard.text += decoder.decode(chunk.value);
    }
  };
  void keepReading();
  await pass(0);
  return { response, reader, heard };
}

describe("streamChanges", () => {
  test("has the headers of an event stream that is never stored and ends its connection", async () => {
    const { response } = await listen();

    expect(response.headers.get("Content-Type")).toBe("text/event-stream");
    expect(response.headers.get("Cache-Control")).toBe(
      "no-store, no-transform",
    );
    expect(response.headers.get("Connection")).toBe("close");
  });

  test("sends changed at once when seen differs from the mark, or is missing", async () => {
    change();

    const older = await listen("0-0-0-0");
    const without = await listen();

    expect(older.heard.text).toBe(EVENT);
    expect(without.heard.text).toBe(EVENT);
  });

  test("sends nothing when seen is the mark", async () => {
    const { heard } = await listen(markNow());

    await pass(1000);

    expect(heard.text).toBe("");
  });

  test("watches before it reads the mark for the first time", async () => {
    await listen();

    const [watched] = vi.mocked(watchChangeSignal).mock.invocationCallOrder;
    const [read] = vi.mocked(readChangeMark).mock.invocationCallOrder;
    expect(watched).toBeLessThan(read);
  });

  test("sends one event for a burst of changes within 200 ms, and another for a later one", async () => {
    const { heard } = await listen(markNow());

    change();
    await pass(100);
    change();
    await pass(99);
    expect(heard.text).toBe("");
    await pass(1);
    expect(heard.text).toBe(EVENT);
    await pass(200);
    // The first read, and one for the burst.
    expect(readChangeMark).toHaveBeenCalledTimes(2);

    change();
    await pass(200);

    expect(heard.text).toBe(EVENT + EVENT);
  });

  test("sends nothing for a signal that leaves the mark as it was", async () => {
    const { heard } = await listen(markNow());

    signal();
    await pass(200);

    expect(readChangeMark).toHaveBeenCalledTimes(2);
    expect(heard.text).toBe("");
  });

  test("sends a comment line every 30 seconds", async () => {
    const { heard } = await listen(markNow());

    await pass(29_999);
    expect(heard.text).toBe("");
    await pass(1);
    expect(heard.text).toBe(": keep-alive\n\n");
    await pass(30_000);

    expect(heard.text).toBe(": keep-alive\n\n: keep-alive\n\n");
  });

  test("does not read the mark again without a signal, however long it is open", async () => {
    await listen();

    await pass(TEN_MINUTES);

    expect(readChangeMark).toHaveBeenCalledTimes(1);
  });
});

const listenerCounts = () => ({
  terminate: process.listenerCount("SIGTERM"),
  interrupt: process.listenerCount("SIGINT"),
});

function failNextRead(): void {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(readChangeMark).mockImplementationOnce(() => {
    throw new Error("disk I/O error");
  });
}

const ENDINGS: readonly [string, () => void][] = [
  [
    "a read of the mark that throws",
    () => {
      failNextRead();
      signal();
    },
  ],
  [
    "a lost watch",
    () => {
      watchers()[0].onLost();
    },
  ],
  ["SIGTERM", () => process.emit("SIGTERM", "SIGTERM")],
  ["SIGINT", () => process.emit("SIGINT", "SIGINT")],
];

describe("the end of streamChanges", () => {
  test.each(ENDINGS)(
    "closes the stream and leaves nothing behind after %s",
    async (_name, end) => {
      const listenersBefore = listenerCounts();
      const { heard } = await listen();
      signal();

      end();
      await pass(200);

      expect(heard.isClosed).toBe(true);
      expect(watchers()).toEqual([]);
      expect(vi.getTimerCount()).toBe(0);
      expect(listenerCounts()).toEqual(listenersBefore);
    },
  );

  test("closes the stream when the first read throws", async () => {
    const listenersBefore = listenerCounts();
    failNextRead();

    const { heard } = await listen();

    expect(heard.isClosed).toBe(true);
    expect(watchers()).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
    expect(listenerCounts()).toEqual(listenersBefore);
    expect(console.error).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining("disk I/O error"),
    );
  });

  test("leaves nothing behind once the reader cancels", async () => {
    const listenersBefore = listenerCounts();
    const { reader } = await listen();
    signal();
    expect(watchers()).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(2);

    await reader.cancel();

    expect(watchers()).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
    expect(listenerCounts()).toEqual(listenersBefore);
  });
});

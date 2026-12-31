// The stream an open page of jobs listens on. It sends "changed" when the
// change mark is no longer the one the page was drawn with.
import { readChangeMark } from "@job-finder/database/change-mark-queries";
import { watchChangeSignal } from "@job-finder/database/change-signal";
import {
  type Database,
  getSharedDatabase,
} from "@job-finder/database/database-connection";
import { errorMessage } from "@job-finder/utilities/error-message";
import { requireSignedInSession } from "../../../request/signed-in-session";

// Signals that come this close together are answered with one read.
const SIGNAL_WAIT_MILLISECONDS = 200;
// A write now and then is how a device that vanished is noticed.
const KEEP_ALIVE_MILLISECONDS = 30_000;
// The server cannot end while a stream is open, so these close it.
const END_SIGNALS = ["SIGTERM", "SIGINT"] as const;
const CHANGED_EVENT = "event: changed\ndata: changed\n\n";
const KEEP_ALIVE_COMMENT = ": keep-alive\n\n";

// Returns what takes the listener off again.
function listenForServerEnd(listener: () => void): () => void {
  for (const signal of END_SIGNALS) {
    process.on(signal, listener);
  }
  return () => {
    for (const signal of END_SIGNALS) {
      process.off(signal, listener);
    }
  };
}

// Returns what reads the mark and sends the event when it is not the last one
// known.
function changeSender(
  database: Database,
  seenMark: string,
  send: (text: string) => void,
): () => void {
  let knownMark = seenMark;
  return () => {
    const mark = readChangeMark(database);
    if (mark !== knownMark) {
      knownMark = mark;
      send(CHANGED_EVENT);
    }
  };
}

// The first signal starts a wait, the ones that come during it join it, and
// the work is done once when it ends.
function joinSignals(work: () => void) {
  let wait: NodeJS.Timeout | undefined;
  return {
    signal: () => {
      wait ??= setTimeout(() => {
        wait = undefined;
        work();
      }, SIGNAL_WAIT_MILLISECONDS);
    },
    drop: () => {
      clearTimeout(wait);
    },
  };
}

// Returns what ends it once the browser has gone away.
function followChanges(
  database: Database,
  seenMark: string,
  controller: ReadableStreamDefaultController<Uint8Array>,
): () => void {
  const encoder = new TextEncoder();
  const send = (text: string) => {
    controller.enqueue(encoder.encode(text));
  };
  const sendIfChanged = changeSender(database, seenMark, send);
  const readAndSend = () => {
    try {
      sendIfChanged();
    } catch (error) {
      console.error(
        `Job Finder could not read the change mark. ${errorMessage(error)}`,
      );
      close();
    }
  };
  const signals = joinSignals(readAndSend);
  // Watching starts before the first read, so no change falls between them.
  const stopWatching = watchChangeSignal(database, signals.signal, close);
  const keepAlive = setInterval(() => {
    send(KEEP_ALIVE_COMMENT);
  }, KEEP_ALIVE_MILLISECONDS);
  const stopListening = listenForServerEnd(close);
  function stop(): void {
    stopWatching();
    stopListening();
    signals.drop();
    clearInterval(keepAlive);
  }
  function close(): void {
    stop();
    controller.close();
  }
  readAndSend();
  return stop;
}

export async function streamChanges(request: Request): Promise<Response> {
  await requireSignedInSession();
  const database = getSharedDatabase(process.env);
  // Only ever compared with a mark, never put in SQL, a log or the answer.
  const seenMark = new URL(request.url).searchParams.get("seen") ?? "";
  let stop: (() => void) | undefined;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      stop = followChanges(database, seenMark, controller);
    },
    cancel() {
      stop?.();
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store, no-transform",
      // The connection ends with the stream. Kept open, the browser asks again
      // on it while the server is ending, and the server then never ends.
      Connection: "close",
    },
  });
}

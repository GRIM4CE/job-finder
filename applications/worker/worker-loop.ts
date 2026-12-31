const WAIT_MILLISECONDS = 5000;

// "idle" means no task could be taken. "threw" means the tick itself failed, as
// a database error does.
export type TickResult = "idle" | "done" | "failed" | "threw";

export type WorkerLoop = {
  run(): Promise<void>;
  end(): void;
};

// A signal is seen in a later turn of the event loop, so the process gets one
// between two tasks.
function giveProcessATurn(): Promise<void> {
  return new Promise((resolve) => {
    setImmediate(resolve);
  });
}

export function createWorkerLoop(tick: () => Promise<TickResult>): WorkerLoop {
  let isEnding = false;
  let wake: () => void = () => undefined;
  const wait = () =>
    new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, WAIT_MILLISECONDS);
      wake = () => {
        clearTimeout(timer);
        resolve();
      };
    });
  return {
    // The task in hand is finished before the worker ends.
    async run() {
      while (!isEnding) {
        const result = await tick();
        if (!isEnding) {
          await (result === "idle" || result === "threw"
            ? wait()
            : giveProcessATurn());
        }
      }
    },
    end() {
      isEnding = true;
      wake();
    },
  };
}

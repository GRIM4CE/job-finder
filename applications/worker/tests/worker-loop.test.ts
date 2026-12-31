import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createWorkerLoop, type TickResult } from "../worker-loop.ts";

const WAIT_MILLISECONDS = 5000;

// setImmediate stays real: the loop gives the process a turn with it.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});

afterEach(() => {
  vi.useRealTimers();
});

function ticking(...results: readonly TickResult[]) {
  const queue = [...results];
  return vi.fn((): Promise<TickResult> =>
    Promise.resolve(queue.shift() ?? "idle"),
  );
}

async function settle(): Promise<void> {
  for (let turn = 0; turn < 10; turn += 1) {
    await new Promise<void>((resolve) => {
      setImmediate(resolve);
    });
  }
}

async function expectToWaitFiveSeconds(tick: ReturnType<typeof ticking>) {
  const calls = tick.mock.calls.length;
  await vi.advanceTimersByTimeAsync(WAIT_MILLISECONDS - 1);
  expect(tick).toHaveBeenCalledTimes(calls);
  await vi.advanceTimersByTimeAsync(1);
  expect(tick).toHaveBeenCalledTimes(calls + 1);
}

describe("the worker loop", () => {
  test("runs three due tasks with no wait between them, the second of which fails, and then waits 5 seconds", async () => {
    const tick = ticking("done", "failed", "done", "idle");
    const loop = createWorkerLoop(tick);

    const running = loop.run();
    await settle();

    expect(tick).toHaveBeenCalledTimes(4);
    expect(vi.getTimerCount()).toBe(1);
    await expectToWaitFiveSeconds(tick);
    loop.end();
    await running;
  });

  test("waits 5 seconds after a tick that threw", async () => {
    const tick = ticking("threw");
    const loop = createWorkerLoop(tick);

    const running = loop.run();
    await settle();

    expect(tick).toHaveBeenCalledTimes(1);
    await expectToWaitFiveSeconds(tick);
    loop.end();
    await running;
  });

  test("finishes the task in hand and starts no other when told to end while tasks are due", async () => {
    let finishTask: (result: TickResult) => void = () => undefined;
    const tick = vi.fn(
      () =>
        new Promise<TickResult>((resolve) => {
          finishTask = resolve;
        }),
    );
    const loop = createWorkerLoop(tick);
    let isRunEnded = false;
    const running = loop.run().then(() => {
      isRunEnded = true;
    });
    await settle();
    expect(tick).toHaveBeenCalledTimes(1);

    loop.end();
    await settle();
    expect(isRunEnded).toBe(false);

    finishTask("done");
    await running;
    expect(tick).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  test("ends at once when told to end during its wait", async () => {
    const tick = ticking("idle");
    const loop = createWorkerLoop(tick);
    const running = loop.run();
    await settle();
    expect(vi.getTimerCount()).toBe(1);

    loop.end();
    await running;

    expect(tick).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});

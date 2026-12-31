import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import {
  DEV_GROUP,
  describeTask,
  isActive,
  isRunning,
  type PueueTask,
  readTasks,
  taskFor,
  withoutCredentials,
} from "./pueue-tasks.ts";

const USAGE =
  "Usage: pnpm dev:start | dev:status | dev:logs [--follow] | dev:stop";
const LOG_LINES = "100";
const STOP_CHECKS = 20;
const STOP_CHECK_MILLISECONDS = 500;

const checkout = realpathSync(process.cwd());
const webFolder = path.join(checkout, "applications", "web");

function run(command: string, commandArguments: readonly string[]) {
  return spawnSync(command, commandArguments, { encoding: "utf8" });
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function readPueue(): { tasks: PueueTask[]; groups: string[] } | null {
  const result = run("pueue", ["status", "--json"]);
  if (result.error !== undefined || result.status !== 0) {
    return null;
  }
  const parsed = JSON.parse(result.stdout) as {
    groups?: Record<string, unknown>;
  };
  return {
    tasks: readTasks(result.stdout),
    groups: Object.keys(parsed.groups ?? {}),
  };
}

function isPueueInstalled(): boolean {
  return run("pueue", ["--version"]).error === undefined;
}

function startedPueue(): { tasks: PueueTask[]; groups: string[] } {
  if (!isPueueInstalled()) {
    fail("Pueue is not installed. Install it with: brew install pueue");
  }
  const running = readPueue();
  if (running !== null) {
    return running;
  }
  run("pueued", ["--daemonize"]);
  return readPueue() ?? fail("Pueue's daemon did not start.");
}

function address(): string {
  const result = spawnSync("pnpm", ["exec", "portless", "get", "job-finder"], {
    cwd: webFolder,
    encoding: "utf8",
  });
  return result.status === 0
    ? result.stdout.trim()
    : "(Portless could not say)";
}

function start(): void {
  const { tasks, groups } = startedPueue();
  const current = taskFor(tasks, checkout);
  if (current !== undefined && isActive(current)) {
    console.log(
      `The dev server is already ${describeTask(current)} at ${address()}`,
    );
    return;
  }
  if (!groups.includes(DEV_GROUP)) {
    run("pueue", ["group", "add", DEV_GROUP, "--parallel", "0"]);
  }
  const label = path.basename(checkout);
  const added = spawnSync(
    "pueue",
    [
      "add",
      "--print-task-id",
      "--group",
      DEV_GROUP,
      "--label",
      label,
      "--working-directory",
      checkout,
      "--",
      "pnpm",
      "dev",
    ],
    { encoding: "utf8", env: withoutCredentials(process.env) },
  );
  if (added.status !== 0) {
    fail(`Pueue did not add the dev server: ${added.stderr}`);
  }
  console.log(`Started the dev server. It will be at ${address()}`);
}

function status(): void {
  const pueue = isPueueInstalled() ? readPueue() : null;
  const task = pueue === null ? undefined : taskFor(pueue.tasks, checkout);
  const state = describeTask(task);
  console.log(
    task !== undefined && isActive(task) ? `${state} at ${address()}` : state,
  );
}

function logs(isFollowing: boolean): void {
  const task = taskFor(startedPueue().tasks, checkout);
  if (task === undefined) {
    fail("This checkout has no dev server task.");
  }
  const commandArguments = isFollowing
    ? ["follow", String(task.id)]
    : ["log", String(task.id), "--lines", LOG_LINES];
  const result = spawnSync("pueue", commandArguments, { stdio: "inherit" });
  process.exit(result.status ?? 1);
}

async function waitUntilStopped(id: number): Promise<boolean> {
  for (let check = 0; check < STOP_CHECKS; check += 1) {
    const task = readPueue()?.tasks.find((candidate) => candidate.id === id);
    if (task === undefined || !isRunning(task)) {
      return true;
    }
    await sleep(STOP_CHECK_MILLISECONDS);
  }
  return false;
}

// Never `pueue kill` without an id: that kills every task in the default group.
async function stop(): Promise<void> {
  const pueue = isPueueInstalled() ? readPueue() : null;
  const task = pueue === null ? undefined : taskFor(pueue.tasks, checkout);
  if (task === undefined) {
    console.log("No dev server task belongs to this checkout.");
    return;
  }
  if (isRunning(task)) {
    // SIGTERM, not Pueue's default SIGKILL, so the dev server can pass it on.
    run("pueue", ["kill", "--signal", "SIGTERM", String(task.id)]);
    if (!(await waitUntilStopped(task.id))) {
      fail(`Task ${String(task.id)} is still running after the kill.`);
    }
  }
  const finished = (pueue?.tasks ?? [])
    .filter(
      (candidate) =>
        candidate.group === DEV_GROUP && candidate.path === checkout,
    )
    .map((candidate) => String(candidate.id));
  run("pueue", ["remove", ...finished]);
  console.log("Stopped the dev server.");
}

const [command, ...flags] = process.argv.slice(2);
switch (command) {
  case "start": {
    start();
    break;
  }
  case "status": {
    status();
    break;
  }
  case "logs": {
    logs(flags.includes("--follow"));
    break;
  }
  case "stop": {
    await stop();
    break;
  }
  default: {
    fail(USAGE);
  }
}

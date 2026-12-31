export const DEV_GROUP = "job-finder-dev";

// Pueue keeps the environment of the command that added a task and prints it
// in `pueue status --json`. The dev server reads its secrets from .env instead.
const CREDENTIAL_WORDS = ["KEY", "TOKEN", "SECRET", "PASSWORD", "CREDENTIAL"];

export function isCredentialName(name: string): boolean {
  const upper = name.toUpperCase();
  return CREDENTIAL_WORDS.some((word) => upper.includes(word));
}

export function withoutCredentials(
  environment: Readonly<Record<string, string | undefined>>,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(environment).filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined && !isCredentialName(entry[0]),
    ),
  );
}

export type PueueTask = {
  readonly id: number;
  readonly path: string;
  readonly group: string;
  readonly state: string;
  readonly result: string | null;
};

type RawTask = {
  readonly id: number;
  readonly path: string;
  readonly group: string;
  readonly status: string | Record<string, { readonly result?: unknown }>;
};

// Pueue writes a result as a word ("Killed") or as a word with a value
// ({ "Failed": 1 } for an exit code).
function resultName(result: unknown): string | null {
  if (typeof result === "string") {
    return result;
  }
  if (typeof result === "object" && result !== null) {
    return Object.keys(result)[0] ?? null;
  }
  return null;
}

function toTask(raw: RawTask): PueueTask {
  const base = { id: raw.id, path: raw.path, group: raw.group };
  if (typeof raw.status === "string") {
    return { ...base, state: raw.status, result: null };
  }
  const [state = "Unknown", details] = Object.entries(raw.status)[0] ?? [];
  return { ...base, state, result: resultName(details?.result) };
}

export function readTasks(statusJson: string): PueueTask[] {
  const parsed = JSON.parse(statusJson) as { tasks?: Record<string, RawTask> };
  return Object.values(parsed.tasks ?? {}).map(toTask);
}

const RUNNING_STATES = new Set(["Running", "Paused"]);
const WAITING_STATES = new Set(["Queued", "Stashed", "Locked"]);

export function isRunning(task: PueueTask): boolean {
  return RUNNING_STATES.has(task.state);
}

export function isActive(task: PueueTask): boolean {
  return isRunning(task) || WAITING_STATES.has(task.state);
}

// A checkout has one dev server: the newest task in the dev group that runs
// in its folder.
export function taskFor(
  tasks: readonly PueueTask[],
  checkout: string,
): PueueTask | undefined {
  return tasks
    .filter((task) => task.group === DEV_GROUP && task.path === checkout)
    .toSorted((first, second) => second.id - first.id)[0];
}

export function describeTask(task: PueueTask | undefined): string {
  if (task === undefined) {
    return "stopped";
  }
  if (task.result !== null) {
    return `stopped (${task.result.toLowerCase()})`;
  }
  return task.state.toLowerCase();
}

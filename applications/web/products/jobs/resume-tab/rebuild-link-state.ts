// What the Rebuild link says and does, by the job's newest build and by what
// this page has seen and pressed since it was loaded. No database.
import type { ResumeRow } from "@job-finder/database/resume-queries";
import type { ResumeNotes } from "./resume-notes";
import { PRESS_FAILED_TEXT } from "./unbuilt-resume.ts";

export const OUT_OF_DATE_TEXT = "This resume is out of date.";
export const REBUILD_TEXT = "Rebuild";
export const REBUILDING_TEXT = "Rebuilding";
export const REBUILD_OVER_BUDGET_TEXT = "Rebuild over budget";
// Only a screen reader has it: the link it would stand on is gone.
export const REBUILT_TEXT = "Rebuilt";

export type NewestBuild = Pick<ResumeRow, "id" | "state">;

export type RebuildPress = {
  // The newest build when the link was pressed.
  readonly rowIdBefore: number;
  readonly isBudgetIgnored: boolean;
  // It went wrong, so it added no build.
  readonly hasFailed: boolean;
};

export type RebuildMemory = {
  // The newest build that ran while the page was open.
  readonly ranRowId?: number;
  // The build a press here added past the budget.
  readonly ignoringRowId?: number;
  readonly lastPress?: RebuildPress;
};

export const NOTHING_SEEN: RebuildMemory = {};

// The press whose answer has just arrived, if it added the build now shown.
function addingPressOf(
  memory: RebuildMemory,
  newest: NewestBuild,
  lastPress: RebuildPress | undefined,
): RebuildPress | undefined {
  if (lastPress === memory.lastPress || lastPress?.hasFailed !== false) {
    return undefined;
  }
  return newest.id > lastPress.rowIdBefore ? lastPress : undefined;
}

// The memory with what the page shows now, and the same one when there is
// nothing new to keep. A press's answer comes with the build it added.
export function memoryAfter(
  memory: RebuildMemory,
  newest: NewestBuild,
  lastPress: RebuildPress | undefined,
): RebuildMemory {
  const added = addingPressOf(memory, newest, lastPress);
  const hasRun = added !== undefined || newest.state === "building";
  const ranRowId = hasRun ? newest.id : memory.ranRowId;
  if (lastPress === memory.lastPress && ranRowId === memory.ranRowId) {
    return memory;
  }
  const ignoringRowId =
    added?.isBudgetIgnored === true ? newest.id : memory.ignoringRowId;
  return { lastPress, ranRowId, ignoringRowId };
}

export type RebuildLinkState = {
  readonly words: string;
  // The red look of a press or a build that failed.
  readonly isFailed: boolean;
  readonly isOff: boolean;
  // What a press sends.
  readonly isBudgetIgnored: boolean;
};

const AT_REST: RebuildLinkState = {
  words: REBUILD_TEXT,
  isFailed: false,
  isOff: false,
  isBudgetIgnored: false,
};

function failedState(isBudgetIgnored: boolean): RebuildLinkState {
  return {
    ...AT_REST,
    words: PRESS_FAILED_TEXT,
    isFailed: true,
    isBudgetIgnored,
  };
}

// The first that holds. A build that failed or was skipped shows only on a page
// that was open while it ran (record 0140).
export function rebuildLinkStateOf(
  { id, state }: NewestBuild,
  { ranRowId, ignoringRowId, lastPress }: RebuildMemory,
): RebuildLinkState {
  if (state === "building") {
    return { ...AT_REST, words: REBUILDING_TEXT, isOff: true };
  }
  if (lastPress?.hasFailed === true && lastPress.rowIdBefore === id) {
    return failedState(lastPress.isBudgetIgnored);
  }
  if (ranRowId !== id || state === "built") {
    return AT_REST;
  }
  return state === "failed"
    ? failedState(ignoringRowId === id)
    : { ...AT_REST, words: REBUILD_OVER_BUDGET_TEXT, isBudgetIgnored: true };
}

// What the card reads out once it changes: the link's words, or that a rebuild
// this page watched left a resume that is not out of date.
export function readOutWordsOf(
  newest: NewestBuild,
  memory: RebuildMemory,
  isOutOfDate: boolean,
): string {
  const isRebuilt =
    memory.ranRowId === newest.id && newest.state === "built" && !isOutOfDate;
  return isRebuilt ? REBUILT_TEXT : rebuildLinkStateOf(newest, memory).words;
}

// The two things of the newest build that the browser is given.
export function newestBuildOf(
  newest: NewestBuild | undefined,
): NewestBuild | undefined {
  return newest && { id: newest.id, state: newest.state };
}

// A built resume is rebuilt while a newer row is building. The badge and the
// notes link then leave their places empty.
export function isRebuilding(newest: NewestBuild | undefined): boolean {
  return newest?.state === "building";
}

// The notes on the sheet: none while they are off, or while it is rebuilt.
export function sheetNotesOf(
  notes: ResumeNotes | "off" | undefined,
  isUnderWay: boolean,
): ResumeNotes | undefined {
  return isUnderWay || notes === "off" ? undefined : notes;
}

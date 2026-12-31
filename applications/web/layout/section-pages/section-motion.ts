export type SectionMotion = "opening" | "closing";

// The lists the last menu drawn was showing: the open section's, and each one
// still waiting to slide shut.
export type ShownSections = {
  readonly hasDrawn: boolean;
  readonly paths: readonly string[];
};

export type SectionChange = {
  readonly openPath: string | undefined;
  readonly closingPaths: readonly string[];
  readonly isOpening: boolean;
};

// What a menu draws after the last one: every list that one was still showing
// slides shut, and the open section's slides open unless it was among them.
export function sectionChange(
  shown: ShownSections,
  openPath: string | undefined,
): SectionChange {
  return {
    openPath,
    closingPaths: shown.paths.filter((path) => path !== openPath),
    isOpening:
      shown.hasDrawn &&
      openPath !== undefined &&
      !shown.paths.includes(openPath),
  };
}

export function shownSections(change: SectionChange): ShownSections {
  const openPaths = change.openPath === undefined ? [] : [change.openPath];
  return { hasDrawn: true, paths: [...openPaths, ...change.closingPaths] };
}

// A list that started to slide shut is no longer one to keep.
export function withoutSection(
  shown: ShownSections,
  path: string,
): ShownSections {
  return { ...shown, paths: shown.paths.filter((other) => other !== path) };
}

export function sectionMotion(
  path: string,
  change: SectionChange,
): SectionMotion | undefined {
  if (change.closingPaths.includes(path)) {
    return "closing";
  }
  return change.isOpening ? "opening" : undefined;
}

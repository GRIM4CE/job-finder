// The parts of App quality, and their addresses (records 0139, 0150).
export type QualityPartId = "skill-names" | "resume-reviews" | "reading";

const PAGE_PATH = "/analytics/app-quality";

type AddressParameter = string | string[] | undefined;

// Skill names without a part, and with a word that names none.
export function readQualityPart(value: AddressParameter): QualityPartId {
  return value === "resume-reviews" || value === "reading"
    ? value
    : "skill-names";
}

export function qualityPartAddress(part: QualityPartId): string {
  return `${PAGE_PATH}?${new URLSearchParams({ part }).toString()}`;
}

// The batches of resume reviews that were archived (record 0152).
export function archivedReviewsAddress(): string {
  return `${qualityPartAddress("resume-reviews")}&archived=on`;
}

export function skillNameAddress(skill: string): string {
  return `${qualityPartAddress("skill-names")}&${new URLSearchParams({ skill }).toString()}`;
}

export function qualityPartsOf(
  picked: QualityPartId,
  counts: {
    readonly skillNameCount: number;
    // The entries on the list of Resume reviews.
    readonly reviewEntryCount: number;
    // Undefined while there is nothing to judge by.
    readonly foundShare: string | undefined;
  },
) {
  const parts = [
    {
      id: "skill-names",
      name: "Skill names",
      count: String(counts.skillNameCount),
    },
    {
      id: "resume-reviews",
      name: "Resume reviews",
      count: String(counts.reviewEntryCount),
    },
    { id: "reading", name: "Reading", count: counts.foundShare },
  ] as const;
  return parts.map((part) => ({
    ...part,
    href: qualityPartAddress(part.id),
    isCurrent: part.id === picked,
  }));
}

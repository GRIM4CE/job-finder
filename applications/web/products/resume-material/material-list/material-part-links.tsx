import { PartLinks } from "../../../layout/part-links/part-links";
import type { MaterialPart, MaterialPartId } from "./material-parts";

const PAGE_PATH = "/profile/resume-material";

function partAddress(id: MaterialPartId): string {
  return id === "all"
    ? PAGE_PATH
    : `${PAGE_PATH}?${new URLSearchParams({ part: id }).toString()}`;
}

export function MaterialPartLinks({
  parts,
  pickedId,
}: {
  readonly parts: readonly MaterialPart[];
  readonly pickedId: MaterialPartId;
}) {
  // A divider sets the bullets apart from the rest.
  return (
    <PartLinks
      label="Bank parts"
      parts={parts.map((part) => ({
        ...part,
        href: partAddress(part.id),
        isCurrent: part.id === pickedId,
        hasDividerBefore: part.id === "summaries",
      }))}
    />
  );
}

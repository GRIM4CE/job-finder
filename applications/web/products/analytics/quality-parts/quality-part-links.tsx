import { PartLinks } from "../../../layout/part-links/part-links";
import type { qualityPartsOf } from "./quality-parts";

export function QualityPartLinks({
  parts,
}: {
  readonly parts: ReturnType<typeof qualityPartsOf>;
}) {
  return <PartLinks label="App quality parts" parts={parts} />;
}

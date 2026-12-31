import { getSharedDatabase } from "@job-finder/database/database-connection";
import { listTechnologyPairs } from "@job-finder/database/technology-rule-queries";
import { SectionCard } from "@job-finder/design-system/section-card";
import { requireSignedInSession } from "../../../request/signed-in-session";
import { PairForm } from "./pair-form";
import { pairRowOf } from "./pair-words";
import { removeTechnologyPair } from "./remove-technology-pair-action";
import { RuleRows } from "./rule-rows";

const SECTIONS = [
  { strength: "proof", heading: "Counts as proof" },
  { strength: "close", heading: "Comes close" },
] as const;

export async function TechnologyPairsSection() {
  await requireSignedInSession();
  const pairs = listTechnologyPairs(getSharedDatabase(process.env));
  return SECTIONS.map(({ strength, heading }) => (
    <SectionCard key={strength} heading={heading}>
      <RuleRows
        rows={pairs.filter((pair) => pair.strength === strength).map(pairRowOf)}
        remove={removeTechnologyPair}
      >
        <PairForm strength={strength} />
      </RuleRows>
    </SectionCard>
  ));
}

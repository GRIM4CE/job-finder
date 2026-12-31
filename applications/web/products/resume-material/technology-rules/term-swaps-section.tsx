import { getSharedDatabase } from "@job-finder/database/database-connection";
import { listTermSwaps } from "@job-finder/database/technology-rule-queries";
import { SectionCard } from "@job-finder/design-system/section-card";
import { requireSignedInSession } from "../../../request/signed-in-session";
import { removeTermSwap } from "./remove-term-swap-action";
import { RuleRows } from "./rule-rows";
import { SwapForm } from "./swap-form";

export async function TermSwapsSection() {
  await requireSignedInSession();
  const rows = listTermSwaps(getSharedDatabase(process.env)).map(
    ({ id, term, equal_term }) => ({
      id,
      first: term,
      between: "is the same as",
      second: equal_term,
    }),
  );
  return (
    <SectionCard heading="Term swaps">
      <RuleRows rows={rows} remove={removeTermSwap}>
        <SwapForm />
      </RuleRows>
    </SectionCard>
  );
}

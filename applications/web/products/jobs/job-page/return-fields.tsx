import type { JobsView } from "@job-finder/database/saved-job-queries";
import type { JobTab } from "./job-tabs";

type ReturnFieldsProps = {
  // Where Dismiss returns: the list the link back names, and its page.
  readonly view: JobsView;
  // The list the address names, which any other change keeps there.
  readonly openedFrom: JobsView | undefined;
  readonly page: number;
  // The tab that stays open after any other change.
  readonly tab: JobTab;
};

export function ReturnFields({
  view,
  openedFrom,
  page,
  tab,
}: ReturnFieldsProps) {
  return (
    <>
      <input type="hidden" name="view" value={view} />
      <input type="hidden" name="openedFrom" value={openedFrom ?? ""} />
      <input type="hidden" name="page" value={page} />
      <input type="hidden" name="tab" value={tab} />
    </>
  );
}

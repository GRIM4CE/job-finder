"use client";

import { Select } from "@job-finder/design-system/select";
import type { ChangeEvent } from "react";
import { changeAgency } from "./change-agency-action";
import styles from "./agency-select.module.scss";
import { AGENCY_NO, AGENCY_YES } from "./agency-choice";

type AgencySelectProps = {
  readonly postingId: number;
  readonly isAgency: boolean;
};

function submitOnChange(event: ChangeEvent<HTMLSelectElement>): void {
  event.currentTarget.form?.requestSubmit();
}

// The key and autoComplete="off" do for the choice what they do for a status:
// the select shows what is stored, also after a save that failed.
export function AgencySelect({ postingId, isAgency }: AgencySelectProps) {
  return (
    <form action={changeAgency} className={styles.form}>
      <input type="hidden" name="postingId" value={postingId} />
      <Select
        key={String(isAgency)}
        variant="plain"
        label="Agency"
        name="isAgency"
        autoComplete="off"
        defaultValue={isAgency ? AGENCY_YES : AGENCY_NO}
        onChange={submitOnChange}
      >
        <option value={AGENCY_YES}>Yes</option>
        <option value={AGENCY_NO}>No</option>
      </Select>
    </form>
  );
}

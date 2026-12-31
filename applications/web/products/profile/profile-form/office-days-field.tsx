import { Select } from "@job-finder/design-system/select";
import { Text } from "@job-finder/design-system/text";
import { useId } from "react";
import styles from "./profile-form.module.scss";
import { OFFICE_DAY_VALUES } from "./read-picks";

const LABEL = "Most office days a week";

function optionText(days: number): string {
  if (days === 0) {
    return "Remote only";
  }
  return days === 1 ? "1 day" : `${String(days)} days`;
}

export function OfficeDaysField({
  savedDays,
}: {
  readonly savedDays: number | undefined;
}) {
  const id = useId();
  return (
    <div className={styles.officeDays}>
      <label htmlFor={id}>
        <Text as="span" variant="strong-body">
          {LABEL}
        </Text>
      </label>
      <Select
        id={id}
        label={LABEL}
        name="mostOfficeDays"
        autoComplete="off"
        defaultValue={savedDays === undefined ? "" : String(savedDays)}
      >
        <option value="">No limit</option>
        {OFFICE_DAY_VALUES.map((days) => (
          <option key={days} value={String(days)}>
            {optionText(days)}
          </option>
        ))}
      </Select>
    </div>
  );
}

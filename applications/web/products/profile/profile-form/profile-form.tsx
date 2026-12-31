import { picksOf } from "@job-finder/database/profile-picks";
import type { ProfileVersionRow } from "@job-finder/database/profile-version-queries";
import { Button } from "@job-finder/design-system/button";
import { Card } from "@job-finder/design-system/card";
import { EntryField } from "@job-finder/design-system/entry-field";
import { SectionCard } from "@job-finder/design-system/section-card";
import { TextArea } from "@job-finder/design-system/text-area";
import { TextField } from "@job-finder/design-system/text-field";
import styles from "./profile-form.module.scss";
import { PHONE_PATTERN } from "./read-phone-number";
import { SalaryField } from "./salary-field";
import { salaryFieldText } from "./profile-words";
import { saveProfile } from "./save-profile-action";

const BODY_ROWS = 10;

// The cards of lists, down the left column of a laptop.
const PICK_CARDS = [
  {
    heading: "Roles",
    lists: [
      { key: "rolesWanted", label: "Want" },
      { key: "rolesRuledOut", label: "Rule out" },
    ],
  },
  {
    heading: "Industries",
    lists: [
      { key: "industriesPreferred", label: "Prefer" },
      { key: "industriesRuledOut", label: "Rule out" },
    ],
  },
  {
    heading: "Technologies",
    lists: [
      { key: "technologiesWanted", label: "Want" },
      { key: "technologiesRuledOut", label: "Rule out" },
    ],
  },
] as const;

type ProfileFormProps = {
  readonly version: ProfileVersionRow | undefined;
  readonly phone: string | undefined;
};

function PickCards({
  version,
}: {
  readonly version: ProfileVersionRow | undefined;
}) {
  const picks = version === undefined ? undefined : picksOf(version);
  return PICK_CARDS.map(({ heading, lists }) => (
    <SectionCard key={heading} heading={heading} className={styles.section}>
      {lists.map(({ key, label }) => (
        <EntryField
          key={key}
          label={label}
          name={key}
          savedEntries={picks?.[key] ?? []}
        />
      ))}
    </SectionCard>
  ));
}

function PayAndContactCards({ version, phone }: ProfileFormProps) {
  return (
    <>
      <SectionCard heading="Pay and office" className={styles.section}>
        <SalaryField
          label="Lowest salary"
          initialText={salaryFieldText(version?.minimum_salary_cents)}
        />
      </SectionCard>
      <SectionCard heading="Contact" className={styles.section}>
        <TextField
          label="Phone number"
          type="text"
          isShort
          name="phoneNumber"
          autoComplete="tel"
          pattern={PHONE_PATTERN}
          title="Enter a phone number, such as (555) 010-0142"
          defaultValue={phone ?? ""}
        />
      </SectionCard>
    </>
  );
}

// The key makes a new version or number a new form, so every field shows the
// saved values.
export function ProfileForm({ version, phone }: ProfileFormProps) {
  return (
    <form
      key={`${String(version?.id)} ${phone ?? ""}`}
      action={saveProfile}
      className={styles.form}
    >
      <Card as="div">
        <TextArea
          label="About you and what you want"
          hint="Free text. Scoring reads it as written."
          name="body"
          rows={BODY_ROWS}
          defaultValue={version?.body ?? ""}
        />
      </Card>
      <div className={styles.columns}>
        <div className={styles.column}>
          <PickCards version={version} />
        </div>
        <div className={styles.column}>
          <PayAndContactCards version={version} phone={phone} />
        </div>
      </div>
      <Button variant="primary" type="submit" className={styles.save}>
        Save
      </Button>
    </form>
  );
}

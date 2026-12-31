import { picksOf } from "@job-finder/database/profile-picks";
import type { ProfileVersionRow } from "@job-finder/database/profile-version-queries";
import { Button } from "@job-finder/design-system/button";
import { EntryField } from "@job-finder/design-system/entry-field";
import { SectionCard } from "@job-finder/design-system/section-card";
import { TextField } from "@job-finder/design-system/text-field";
import { Fragment, type ReactNode } from "react";
import type { RoleFacts } from "../suggested-roles/role-choices";
import {
  RoleListField,
  RoleListsProvider,
} from "../suggested-roles/role-lists";
import { SuggestedRolesCard } from "../suggested-roles/suggested-roles-card";
import { OfficeDaysField } from "./office-days-field";
import styles from "./profile-form.module.scss";
import { PHONE_PATTERN } from "./read-phone-number";
import { SalaryField } from "./salary-field";
import { salaryFieldText } from "./profile-words";
import { saveProfile } from "./save-profile-action";

// The cards of lists, down the left column of a laptop.
const PICK_CARDS = [
  {
    heading: "Roles",
    lists: [
      { key: "rolesWanted", label: "Want" },
      { key: "rolesRuledOut", label: "Rule out" },
      { key: "levelsWanted", label: "Level" },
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
  readonly roleFacts: RoleFacts;
};

function PickList({
  listKey,
  label,
  savedEntries,
}: {
  readonly listKey: (typeof PICK_CARDS)[number]["lists"][number]["key"];
  readonly label: string;
  readonly savedEntries: readonly string[];
}) {
  return listKey === "rolesWanted" || listKey === "rolesRuledOut" ? (
    <RoleListField
      listKey={listKey}
      label={label}
      savedEntries={savedEntries}
    />
  ) : (
    <EntryField label={label} name={listKey} savedEntries={savedEntries} />
  );
}

function PickCards({
  version,
  afterRoles,
}: {
  readonly version: ProfileVersionRow | undefined;
  readonly afterRoles: ReactNode;
}) {
  const picks = version === undefined ? undefined : picksOf(version);
  return PICK_CARDS.map(({ heading, lists }) => (
    <Fragment key={heading}>
      <SectionCard heading={heading} className={styles.section}>
        {lists.map(({ key, label }) => (
          <PickList
            key={key}
            listKey={key}
            label={label}
            savedEntries={picks?.[key] ?? []}
          />
        ))}
      </SectionCard>
      {heading === "Roles" ? afterRoles : null}
    </Fragment>
  ));
}

function PayCard({
  version,
}: {
  readonly version: ProfileVersionRow | undefined;
}) {
  const picks = version === undefined ? undefined : picksOf(version);
  return (
    <SectionCard heading="Pay and office" className={styles.section}>
      <div className={styles.salaries}>
        <SalaryField
          label="Lowest salary"
          name="minimumSalary"
          initialText={salaryFieldText(version?.minimum_salary_cents)}
        />
        <SalaryField
          label="Salary I want"
          name="targetSalary"
          initialText={salaryFieldText(picks?.targetSalaryCents)}
        />
      </div>
      <OfficeDaysField savedDays={picks?.mostOfficeDays} />
    </SectionCard>
  );
}

function PayAndContactCards({
  version,
  phone,
}: Omit<ProfileFormProps, "roleFacts">) {
  return (
    <>
      <PayCard version={version} />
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

// The suggested roles stand right after Roles on a phone and at the top of the
// right column on a laptop. The card is at both places and shown at one, so
// that the Tab order is the order on the screen at both widths.
function Columns({ version, phone, roleFacts }: ProfileFormProps) {
  const picks = version === undefined ? undefined : picksOf(version);
  return (
    <RoleListsProvider
      savedWanted={picks?.rolesWanted ?? []}
      savedRuledOut={picks?.rolesRuledOut ?? []}
    >
      <div className={styles.columns}>
        <div className={styles.column}>
          <PickCards
            version={version}
            afterRoles={
              <SuggestedRolesCard
                facts={roleFacts}
                className={styles.onPhone}
              />
            }
          />
        </div>
        <div className={styles.column}>
          <SuggestedRolesCard facts={roleFacts} className={styles.onLaptop} />
          <PayAndContactCards version={version} phone={phone} />
        </div>
      </div>
    </RoleListsProvider>
  );
}

// The key makes a new version or number a new form, so every field shows the
// saved values.
export function ProfileForm(props: ProfileFormProps) {
  return (
    <form
      key={`${String(props.version?.id)} ${props.phone ?? ""}`}
      action={saveProfile}
      className={styles.form}
    >
      <Columns {...props} />
      <Button variant="primary" type="submit" className={styles.save}>
        Save
      </Button>
    </form>
  );
}

import { getSharedDatabase } from "@job-finder/database/database-connection";
import { readWeeklyGoal } from "@job-finder/database/weekly-goal-queries";
import { Button } from "@job-finder/design-system/button";
import { SectionCard } from "@job-finder/design-system/section-card";
import { TextField } from "@job-finder/design-system/text-field";
import { requireSignedInSession } from "../../../request/signed-in-session";
import { saveWeeklyGoal } from "./save-weekly-goal-action";
import { MAXIMUM_GOAL, MINIMUM_GOAL } from "./weekly-goal-field";
import styles from "./weekly-goal-section.module.scss";

export async function WeeklyGoalSection() {
  await requireSignedInSession();
  const goal = readWeeklyGoal(getSharedDatabase(process.env));
  return (
    <SectionCard heading="Weekly goal">
      <form key={goal} action={saveWeeklyGoal} className={styles.form}>
        <TextField
          label="Applications a week"
          type="number"
          isShort
          isInline
          name="goal"
          min={MINIMUM_GOAL}
          max={MAXIMUM_GOAL}
          step={1}
          required
          defaultValue={goal}
        />
        <Button variant="primary" type="submit">
          Save
        </Button>
      </form>
    </SectionCard>
  );
}

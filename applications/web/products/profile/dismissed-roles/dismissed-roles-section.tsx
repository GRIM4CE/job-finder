import { getSharedDatabase } from "@job-finder/database/database-connection";
import { listDismissedRoles } from "@job-finder/database/suggested-role-queries";
import { Button } from "@job-finder/design-system/button";
import { SectionCard } from "@job-finder/design-system/section-card";
import { ValueRow, ValueRows } from "@job-finder/design-system/value-rows";
import { requireSignedInSession } from "../../../request/signed-in-session";
import { removeRole } from "./remove-dismissed-role-action";

// Every row's button has the same name, so the role's name describes it.
function nameIdOf(id: number): string {
  return `dismissed-role-${String(id)}`;
}

export async function DismissedRolesSection() {
  await requireSignedInSession();
  const roles = listDismissedRoles(getSharedDatabase(process.env));
  if (roles.length === 0) {
    return null;
  }
  return (
    <SectionCard heading="Dismissed roles">
      <ValueRows>
        {roles.map(({ id, name }) => (
          <ValueRow key={id} name={<span id={nameIdOf(id)}>{name}</span>}>
            <form action={removeRole}>
              <input type="hidden" name="id" value={id} />
              <Button
                variant="text"
                type="submit"
                aria-describedby={nameIdOf(id)}
              >
                Remove
              </Button>
            </form>
          </ValueRow>
        ))}
      </ValueRows>
    </SectionCard>
  );
}

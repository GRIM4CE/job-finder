"use server";

import {
  type Database,
  getSharedDatabase,
} from "@job-finder/database/database-connection";
import {
  listClearedSkills,
  listUnprovenAsks,
  saveClearedSkill,
} from "@job-finder/database/growth-queries";
import { readTechnologyRules } from "@job-finder/posting-reading/technology-match";
import { revalidatePath } from "next/cache";
import { readFormText } from "../../../request/read-form-text";
import { requireSignedInAction } from "../../../request/signed-in-session";
import { rankedSkillsOf } from "./growth-ranking";
import { GROWTH_PATH } from "./growth-text";

// Only a skill on the list is cleared, so a second press writes nothing.
function listedSkillOf(database: Database, kind: string, clearedName: string) {
  const { swaps } = readTechnologyRules(database);
  return rankedSkillsOf(
    listUnprovenAsks(database),
    swaps,
    listClearedSkills(database),
  ).find((skill) => skill.kind === kind && skill.clearedName === clearedName);
}

export async function clearSkill(formData: FormData): Promise<void> {
  if ((await requireSignedInAction()) === undefined) {
    return;
  }
  const database = getSharedDatabase(process.env);
  const skill = listedSkillOf(
    database,
    readFormText(formData.get("kind")),
    readFormText(formData.get("name")),
  );
  if (skill !== undefined) {
    saveClearedSkill(database, {
      kind: skill.kind,
      name: skill.clearedName,
      clearedAt: new Date().toISOString(),
    });
  }
  revalidatePath(GROWTH_PATH);
}

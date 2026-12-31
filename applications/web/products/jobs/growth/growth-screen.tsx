import { findBankVersion } from "@job-finder/database/bank-version-queries";
import {
  type Database,
  getSharedDatabase,
} from "@job-finder/database/database-connection";
import {
  countJobsWithBuiltResume,
  listClearedSkills,
  listUnprovenAsks,
} from "@job-finder/database/growth-queries";
import { readStoredBank } from "@job-finder/portfolio-client/stored-bank";
import { readTechnologyRules } from "@job-finder/posting-reading/technology-match";
import { requireSignedInSession } from "../../../request/signed-in-session";
import { type BulletTags, tagsByBulletOf } from "../resume-tab/resume-gaps";
import { type RankedSkill, rankedSkillsOf } from "./growth-ranking";
import {
  closestWordsOf,
  countLineWordsOf,
  growthStateOf,
  type SkillTile,
} from "./growth-text";
import { DotKey, TileDots } from "./job-dots";
import { SkillDetails } from "./skill-details";
import { type ShownSkill, type ShownSkills, SkillsBoard } from "./skills-board";

// Of the copy of the bank the closest bullet's resume was built from.
function closestTagsOf(database: Database, { closest }: RankedSkill) {
  const version =
    closest === undefined
      ? undefined
      : findBankVersion(database, closest.bankVersionId);
  const tags: BulletTags =
    version === undefined ? new Map() : tagsByBulletOf(readStoredBank(version));
  return tags;
}

function shownSkillOf(
  database: Database,
  { key, skill, boxes, dots, counts, spokenName }: SkillTile,
): ShownSkill {
  const tags = closestTagsOf(database, skill);
  return {
    key,
    kind: skill.kind,
    name: skill.name,
    clearedName: skill.clearedName,
    spokenName,
    boxes,
    dots: <TileDots kind={skill.kind} dots={dots} counts={counts} />,
    details: (
      <SkillDetails skill={skill} closestWords={closestWordsOf(skill, tags)} />
    ),
  };
}

function shownSkillsOf(database: Database): ShownSkills {
  const { swaps } = readTechnologyRules(database);
  const jobCount = countJobsWithBuiltResume(database);
  const skills = rankedSkillsOf(
    listUnprovenAsks(database),
    swaps,
    listClearedSkills(database),
  );
  const state = growthStateOf({ skills, jobCount });
  if (state.kind === "message") {
    return state;
  }
  const shownOf = (tile: SkillTile) => shownSkillOf(database, tile);
  return {
    kind: "tiles",
    jobCount,
    countWords: countLineWordsOf(jobCount),
    dotKey: <DotKey />,
    groups: state.groups.map(({ large, small, ...group }) => ({
      ...group,
      large: large.map(shownOf),
      small: small.map(shownOf),
    })),
  };
}

export async function GrowthScreen() {
  await requireSignedInSession();
  return <SkillsBoard shown={shownSkillsOf(getSharedDatabase(process.env))} />;
}

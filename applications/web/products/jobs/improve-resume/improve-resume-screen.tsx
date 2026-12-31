import {
  type Database,
  getSharedDatabase,
} from "@job-finder/database/database-connection";
import {
  type CountedPosting,
  listCountedPostings,
  listPostingAsks,
} from "@job-finder/database/posting-ask-queries";
import {
  hasOpenRatingTask,
  listSkillRatings,
} from "@job-finder/database/skill-rating-queries";
import { listSuggestedPostingAsks } from "@job-finder/database/suggested-skill-name-queries";
import { readNewestBank } from "@job-finder/portfolio-client/stored-bank";
import { Card } from "@job-finder/design-system/card";
import { Text } from "@job-finder/design-system/text";
import { askedSkillsOf } from "@job-finder/posting-reading/asked-skills";
import { laterNamedAsks } from "@job-finder/posting-reading/later-named-asks";
import { SKILL_LIST } from "@job-finder/posting-reading/skill-list";
import {
  readTechnologyRules,
  type TechnologyRules,
} from "@job-finder/posting-reading/technology-match";
import {
  missingRatingsOf,
  type RatingSources,
  skillRatingOf,
} from "@job-finder/resume-building/skill-ratings";
import { requireSignedInSession } from "../../../request/signed-in-session";
import { readFilterState } from "./filter-state";
import { MissingLine, type MissingState } from "./missing-line";
import { panelLinesOf } from "./posting-lines";
import { choicePartsOf, FILTER_LINE_WORDS } from "./profile-filters";
import { RatingKey } from "./rating-key";
import { retryFilters } from "./retry-filters-action";
import { SkillBoard } from "./skill-board";
import tileStyles from "../skill-tiles/skill-tiles.module.scss";

export const NO_SAVED_JOBS_TEXT = "No saved jobs read yet.";

// Undefined with no copy of the bank.
function ratingSourcesOf(
  database: Database,
  rules: TechnologyRules,
): RatingSources | undefined {
  const bank = readNewestBank(database);
  return bank && { bank, rules, ratings: listSkillRatings(database) };
}

// Undefined with no rating missing.
function missingStateOf(
  database: Database,
  { bank, ratings }: RatingSources,
): MissingState | undefined {
  if (missingRatingsOf(bank, ratings).length === 0) {
    return undefined;
  }
  return hasOpenRatingTask(database) ? "being_made" : "failed";
}

function FilterLine({ state }: { readonly state: MissingState }) {
  return (
    <MissingLine state={state} words={FILTER_LINE_WORDS} retry={retryFilters} />
  );
}

// Only what the browser draws from: plain objects, and no quote or text.
function panelSkillsOf(
  database: Database,
  postings: readonly CountedPosting[],
  {
    rules,
    sources,
    parts,
  }: {
    readonly rules: TechnologyRules;
    readonly sources: RatingSources | undefined;
    readonly parts: readonly ReadonlySet<number>[];
  },
) {
  const byId = new Map(postings.map((posting) => [posting.id, posting]));
  const asks = [
    ...listPostingAsks(database),
    ...laterNamedAsks(listSuggestedPostingAsks(database), SKILL_LIST),
  ];
  return askedSkillsOf(asks, rules.swaps).map(
    ({ key, kind, name, group, asks: own }) => ({
      key,
      name,
      group,
      asks: own.map(({ postingId }) => ({ postingId })),
      lines: panelLinesOf(own, byId, parts),
      rating: sources && skillRatingOf({ key, kind, name }, sources),
    }),
  );
}

export async function ImproveResumeScreen() {
  await requireSignedInSession();
  const database = getSharedDatabase(process.env);
  const postings = listCountedPostings(database);
  if (postings.length === 0) {
    return (
      <Card as="div">
        <Text as="p" variant="small-body" className={tileStyles.words}>
          {NO_SAVED_JOBS_TEXT}
        </Text>
      </Card>
    );
  }
  const countedPostingIds = postings.map(({ id }) => id);
  const { filters, line } = readFilterState(database, postings);
  const rules = readTechnologyRules(database);
  const sources = ratingSourcesOf(database, rules);
  const skills = panelSkillsOf(database, postings, {
    rules,
    sources,
    parts: choicePartsOf(filters, countedPostingIds),
  });
  return (
    <SkillBoard
      skills={skills}
      countedPostingIds={countedPostingIds}
      filters={filters}
      filterLine={line && <FilterLine state={line} />}
      ratingKey={
        sources && <RatingKey missing={missingStateOf(database, sources)} />
      }
    />
  );
}

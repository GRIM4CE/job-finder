import { insertDeviceInvite } from "@job-finder/database/device-invite-queries";
import type { Database } from "@job-finder/database/database-connection";
import { recordModelCall } from "@job-finder/database/model-call-queries";
import { insertOauthState } from "@job-finder/database/oauth-state-queries";
import { saveOwnerPhone } from "@job-finder/database/owner-contact-queries";
import { savePostingReader } from "@job-finder/database/posting-reader-queries";
import type { ProfilePicks } from "@job-finder/database/profile-picks";
import {
  insertProfileVersion,
  type ProfileVersionRow,
} from "@job-finder/database/profile-version-queries";
import { setListSort } from "@job-finder/database/list-sort-queries";
import { setHidingAgencies } from "@job-finder/database/search-setting-queries";
import { dismissRole } from "@job-finder/database/suggested-role-queries";
import {
  insertTechnologyPair,
  insertTermSwap,
} from "@job-finder/database/technology-rule-queries";
import { insertWebauthnChallenge } from "@job-finder/database/webauthn-challenge-queries";
import { saveWeeklyGoal } from "@job-finder/database/weekly-goal-queries";
import { daysAgo, hoursAgo } from "./seed-time.ts";

const EXPIRY_DAYS = 30;
const PROFILE_AGE_DAYS = 60;
const MINIMUM_SALARY_CENTS = 15_000_000;
const TARGET_SALARY_CENTS = 17_500_000;
const MOST_OFFICE_DAYS = 2;
const WEEKLY_GOAL = 10;
// Invented: no number that starts 555-01 reaches anyone.
const PHONE_NUMBER = "(555) 010-0142";

// Invented picks, with a value for every key.
const PICKS: ProfilePicks = {
  rolesWanted: ["Frontend", "Design systems", "Design engineer"],
  rolesRuledOut: ["Mostly backend", "Native mobile"],
  industriesPreferred: ["Education", "Health", "Music"],
  industriesRuledOut: ["Gambling", "Adtech"],
  technologiesWanted: ["Vue", "React", "TypeScript"],
  technologiesRuledOut: ["Java", "C#"],
  levelsWanted: ["Senior", "Staff"],
  mostOfficeDays: MOST_OFFICE_DAYS,
  targetSalaryCents: TARGET_SALARY_CENTS,
};

// One of each kind, the oldest first.
const TECHNOLOGY_PAIRS = [
  {
    technology: "React",
    countsFor: "HTML",
    strength: "proof",
    isBothWays: false,
  },
  {
    technology: "NestJS",
    countsFor: "Node.js",
    strength: "close",
    isBothWays: false,
  },
  {
    technology: "React",
    countsFor: "Vue",
    strength: "close",
    isBothWays: true,
  },
] as const;

// The oldest first.
const TERM_SWAPS = [
  { term: "React", equalTerm: "React.js" },
  { term: "K8s", equalTerm: "Kubernetes" },
] as const;

// The oldest first, neither one among the fake client's suggestions.
const DISMISSED_ROLES = [
  { name: "Technical writer", daysAgo: 20 },
  { name: "Solutions engineer", daysAgo: 2 },
] as const;

type ModelSpend = {
  readonly feature:
    "agency_check" | "listing_reading" | "location_check" | "scoring";
  readonly provider: "anthropic" | "typesafe";
  readonly model: string;
  readonly cacheWriteTokens?: number;
  readonly cacheReadTokens?: number;
  readonly costMicrodollars: number;
  readonly daysAgo: number;
};

const MODEL_SPEND: readonly ModelSpend[] = [
  {
    feature: "listing_reading",
    provider: "anthropic",
    model: "claude-haiku-5-5",
    costMicrodollars: 450,
    daysAgo: 13,
  },
  {
    feature: "scoring",
    provider: "anthropic",
    model: "claude-opus-5-6",
    costMicrodollars: 32_000,
    daysAgo: 12,
  },
  {
    feature: "location_check",
    provider: "typesafe",
    model: "jev-1.16.0",
    costMicrodollars: 42,
    daysAgo: 12,
  },
  {
    feature: "scoring",
    provider: "anthropic",
    model: "claude-opus-5-6",
    costMicrodollars: 32_000,
    daysAgo: 9,
  },
  {
    feature: "agency_check",
    provider: "typesafe",
    model: "jev-1.16.0",
    costMicrodollars: 42,
    daysAgo: 9,
  },
  {
    feature: "listing_reading",
    provider: "anthropic",
    model: "claude-haiku-5-5",
    costMicrodollars: 450,
    daysAgo: 6,
  },
  {
    feature: "scoring",
    provider: "anthropic",
    model: "claude-opus-5-6",
    costMicrodollars: 32_000,
    daysAgo: 5,
  },
  {
    feature: "scoring",
    provider: "anthropic",
    model: "claude-opus-5-6",
    cacheWriteTokens: 2500,
    cacheReadTokens: 0,
    costMicrodollars: 34_500,
    daysAgo: 3,
  },
  {
    feature: "location_check",
    provider: "typesafe",
    model: "jev-1.16.0",
    costMicrodollars: 42,
    daysAgo: 2,
  },
  {
    feature: "scoring",
    provider: "anthropic",
    model: "claude-opus-5-6",
    cacheWriteTokens: 0,
    cacheReadTokens: 2500,
    costMicrodollars: 22_500,
    daysAgo: 1,
  },
];

export function seedProfile(database: Database): ProfileVersionRow {
  return insertProfileVersion(database, {
    body: "",
    minimumSalaryCents: MINIMUM_SALARY_CENTS,
    picks: PICKS,
    createdAt: daysAgo(PROFILE_AGE_DAYS),
  });
}

function seedModelSpend(database: Database): void {
  for (const spend of MODEL_SPEND) {
    recordModelCall(database, {
      feature: spend.feature,
      provider: spend.provider,
      model: spend.model,
      inputTokens: undefined,
      outputTokens: undefined,
      cacheWriteTokens: spend.cacheWriteTokens,
      cacheReadTokens: spend.cacheReadTokens,
      costMicrodollars: spend.costMicrodollars,
      postingId: undefined,
      createdAt: daysAgo(spend.daysAgo),
    });
  }
}

// No passkey, and so no session: /setup enrolls the first passkey only while
// none exists, and a screen check signs in that way.
function seedSignIn(database: Database): void {
  const expiresAt = daysAgo(-EXPIRY_DAYS);
  insertWebauthnChallenge(database, {
    challenge: "seeded-challenge",
    purpose: "authentication",
    expiresAt,
  });
  insertDeviceInvite(database, {
    codeHash: "seeded-invite-code-hash",
    createdAt: hoursAgo(1),
    expiresAt,
  });
  insertOauthState(database, { state: "seeded-oauth-state", expiresAt });
}

// Haiku, picked before any posting was read. Only a change is stored, so it is
// picked back from Sonnet.
function seedPostingReader(database: Database): void {
  const pickedAt = new Date(daysAgo(PROFILE_AGE_DAYS));
  savePostingReader(database, "sonnet", pickedAt);
  savePostingReader(database, "haiku", pickedAt);
}

function seedTechnologyRules(database: Database): void {
  const addedAt = daysAgo(PROFILE_AGE_DAYS);
  for (const pair of TECHNOLOGY_PAIRS) {
    insertTechnologyPair(database, pair, addedAt);
  }
  for (const swap of TERM_SWAPS) {
    insertTermSwap(database, swap, addedAt);
  }
}

function seedDismissedRoles(database: Database): void {
  for (const role of DISMISSED_ROLES) {
    dismissRole(database, role.name, new Date(daysAgo(role.daysAgo)));
  }
}

export function seedOtherTables(database: Database): void {
  seedDismissedRoles(database);
  seedTechnologyRules(database);
  seedPostingReader(database);
  seedModelSpend(database);
  setHidingAgencies(database, false);
  setListSort(database, "saved", "score");
  saveWeeklyGoal(database, WEEKLY_GOAL);
  saveOwnerPhone(database, PHONE_NUMBER, new Date(daysAgo(PROFILE_AGE_DAYS)));
  seedSignIn(database);
}

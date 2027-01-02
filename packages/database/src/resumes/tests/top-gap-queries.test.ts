import { afterEach, beforeEach, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import { findOrAddBankBullets } from "../bullet-grade-queries.ts";
import { findBuildingResume, startResume } from "../resume-queries.ts";
import { findTopGaps, insertTopGaps } from "../top-gap-queries.ts";
import {
  addBank,
  addSavedWithText,
  addSaveRead,
  NOW,
  REACT_ASK,
} from "./resume-state.ts";

let database: Database;
let bankVersionId: number;

beforeEach(() => {
  database = openTestDatabase();
  bankVersionId = addBank(database);
});

afterEach(() => {
  database.close();
});

// A resume with its read's one ask.
function addResume(key: string) {
  const job = addSavedWithText(database, key);
  const { askId } = addSaveRead(database, job.posting_id, [
    { ...REACT_ASK, label: "critical", quotes: ["Deep React", "React"] },
  ]);
  startResume(database, {
    savedJobId: job.id,
    now: NOW,
    isBudgetIgnored: false,
  });
  const id = findBuildingResume(database, job.posting_id)?.id ?? 0;
  return { id, askId };
}

test("a resume's rows are kept and given back with the ask's and the bullet's facts", () => {
  const resume = addResume("a");
  const other = addResume("b");
  const [bullet] = findOrAddBankBullets(database, {
    bankVersionId,
    bullets: [{ key: "lumen-feed", text: "Built a feed [in React]." }],
    now: NOW,
  });
  const { askId } = resume;

  insertTopGaps(database, resume.id, [
    { kind: "no_result_line", askId, bankBulletId: bullet.id },
    { kind: "no_bullet", askId, bankBulletId: null },
    { kind: "few_result_lines", askId: null, bankBulletId: null },
  ]);
  insertTopGaps(database, other.id, [
    { kind: "no_fit_phrase", askId: other.askId, bankBulletId: null },
  ]);

  const ask = {
    resume_id: resume.id,
    ask_id: askId,
    name: "React",
    ask_kind: "technology",
    label: "critical",
    position: 0,
    quotes: '["Deep React","React"]',
  };
  const noBullet = { bank_bullet_id: null, bullet_key: null, text: null };
  expect(findTopGaps(database, resume.id)).toMatchObject([
    {
      ...ask,
      kind: "no_result_line",
      bank_bullet_id: bullet.id,
      bullet_key: "lumen-feed",
      text: "Built a feed [in React].",
    },
    { ...ask, ...noBullet, kind: "no_bullet" },
    {
      ...noBullet,
      kind: "few_result_lines",
      ask_id: null,
      name: null,
      quotes: null,
    },
  ]);
});

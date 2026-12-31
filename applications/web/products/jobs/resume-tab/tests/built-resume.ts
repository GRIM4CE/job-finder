// A built resume as the database returns it, for the tests of what the screen
// says of one.
import type {
  BuiltResume,
  BuiltResumeAsk,
  BuiltResumeBullet,
} from "@job-finder/database/resume-queries";

export function askOf(
  askId: number,
  coverage: BuiltResumeAsk["coverage"],
  facts: Partial<BuiltResumeAsk> = {},
): BuiltResumeAsk {
  return {
    id: askId,
    resume_id: 1,
    ask_id: askId,
    coverage,
    label: "required",
    name: `Tool ${String(askId)}`,
    kind: "technology",
    position: askId,
    quotes: "[]",
    ...facts,
  };
}

export function rowOf(
  bankBulletId: number,
  placement: BuiltResumeBullet["placement"],
  askId: number,
  facts: Partial<BuiltResumeBullet> = {},
): BuiltResumeBullet {
  return {
    id: 1,
    resume_id: 1,
    bank_bullet_id: bankBulletId,
    placement,
    entry_key: "lumen",
    position: 1,
    tweaks: "[]",
    ask_id: askId,
    match: "soft",
    reason: null,
    bullet_key: `bullet-${String(bankBulletId)}`,
    wording: `Wording ${String(bankBulletId)}.`,
    ...facts,
  };
}

// The page holds these lines, in this order.
export function builtOf(
  facts: Partial<BuiltResume>,
  lineIds: readonly number[] = [],
): BuiltResume {
  const lines = lineIds.map((bankBulletId) => ({
    bankBulletId,
    text: `Line ${String(bankBulletId)}.`,
  }));
  return {
    id: 1,
    saved_job_id: 1,
    deep_read_id: 1,
    bank_version_id: 1,
    state: "built",
    last_error: null,
    grade: "B",
    created_at: "2026-12-20T11:00:00.000Z",
    finished_at: "2026-12-20T12:00:00.000Z",
    page_count: 1,
    phone: null,
    built_from: null,
    review_state: null,
    bankVersion: "3.1.0",
    content: {
      jobs: [{ heading: "Engineer", dates: null, lines }],
      projects: [],
    },
    bullets: [],
    asks: [],
    ...facts,
  };
}

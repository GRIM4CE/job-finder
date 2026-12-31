import type { PostingRead } from "@job-finder/database/deep-read-queries";
import { describe, expect, test } from "vitest";
import { asksStateOf } from "../asks-state.ts";

const TOO_SHORT: PostingRead = {
  latest: {
    id: 1,
    posting_id: 1,
    kind: "arrival",
    state: "too_short",
    model: "a-model",
    skill_list_version: 1,
    text_hash: "a-hash",
    is_ai_focused: null,
    knockouts: null,
    instructions: null,
    last_error: null,
    framework_lead: null,
    job_group: null,
    clean_title: null,
    created_at: "2026-12-11T12:00:00.000Z",
  },
  asks: [],
};

describe("asksStateOf, with a too_short read", () => {
  test("says there is too little text to trust the score, with no Retry", () => {
    expect(
      asksStateOf({ read: TOO_SHORT, isWaiting: false, description: "" }),
    ).toEqual({
      kind: "message",
      text: "Too little text to trust the score.",
      isBad: false,
      canRetry: false,
    });
  });
});
